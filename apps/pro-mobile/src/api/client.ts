/**
 * Stage 4.0 — HouzzatPRO Mobile v2 Centralized API Client.
 *
 * Configured for:
 * - Origin: https://app.houzzatpro.com/api/mobile/v2
 * - Bearer token authorization
 * - Workspace isolation via header (x-workspace-id)
 * - Timeout handling & typed errors
 * - Silent 401 → refresh → retry (WhatsApp-style keep-alive)
 */

import { addPerfLatency, countPerf } from "../lib/dev-perf";
import { resolveMobileApiBase, mobileRequestAllowed } from "../lib/mobile-api-base";
import { configuredStagingWebOrigin, isDevFlavor, isStagingMode } from "../lib/variant-flags";
import { clearLaunchpadCache } from "../lib/lead-tab-cache";
import {
  invalidateReadCache,
  peekReadCache,
  shouldKeepReadResult,
  storeReadCache,
} from "../lib/read-cache";
import {
  MOBILE_V2_API_BASE_URL,
  type ApiErrorCode,
  type ApiErrorResponse,
  type ApiResponse,
  type RequestOptions,
} from "../types/api";

export class MobileApiClient {
  private baseUrl: string;
  private tokenProvider?: () => Promise<string | null>;
  private workspaceIdProvider?: () => string | null;
  /** Returns true when a fresh access token was obtained. */
  private unauthorizedHandler?: () => Promise<boolean>;
  private accountScopeProvider?: () => { accountId: string; role: string };
  private inflightGets = new Map<string, Promise<ApiResponse<unknown>>>();

  constructor(options?: {
    baseUrl?: string;
    tokenProvider?: () => Promise<string | null>;
    workspaceIdProvider?: () => string | null;
  }) {
    this.baseUrl = (options?.baseUrl ?? MOBILE_V2_API_BASE_URL).replace(/\/+$/, "");
    this.tokenProvider = options?.tokenProvider;
    this.workspaceIdProvider = options?.workspaceIdProvider;
  }

  public setTokenProvider(provider: () => Promise<string | null>): void {
    this.tokenProvider = provider;
  }

  public setWorkspaceIdProvider(provider: () => string | null): void {
    this.workspaceIdProvider = provider;
  }

  public setAccountScopeProvider(
    provider: () => { accountId: string; role: string },
  ): void {
    this.accountScopeProvider = provider;
  }

  public workspaceStill(workspaceId: string): boolean {
    return (this.workspaceIdProvider?.() ?? "") === workspaceId && workspaceId.length > 0;
  }

  private readScope(workspaceId: string): {
    accountId: string;
    role: string;
    workspaceId: string;
  } {
    const account = this.accountScopeProvider?.() ?? { accountId: "", role: "" };
    return {
      accountId: account.accountId,
      role: account.role,
      workspaceId,
    };
  }

  private cacheScopeKey(scope: {
    accountId: string;
    role: string;
    workspaceId: string;
  }): string {
    return `${scope.accountId}:${scope.role}:${scope.workspaceId}`;
  }

  public setUnauthorizedHandler(handler: () => Promise<boolean>): void {
    this.unauthorizedHandler = handler;
  }

  private endpointUrl(
    endpoint: string,
    apiBase?: string,
  ): { ok: true; url: string } | { ok: false; code: ApiErrorCode; message: string } {
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const stagingMode = isStagingMode();
    const refuseCrossEnvironment = (
      target: string,
    ): { ok: false; code: ApiErrorCode; message: string } | null => {
      if (mobileRequestAllowed(target, stagingMode)) return null;
      return {
        ok: false,
        code: "NETWORK_ERROR",
        message: stagingMode
          ? "Staging mode refused a request to another server."
          : "This build refused a request to the staging server.",
      };
    };
    if (apiBase) {
      const refused = refuseCrossEnvironment(apiBase);
      if (refused) return refused;
      return { ok: true, url: `${apiBase.replace(/\/+$/, "")}${cleanEndpoint}` };
    }
    if (this.baseUrl !== MOBILE_V2_API_BASE_URL) {
      const refused = refuseCrossEnvironment(this.baseUrl);
      if (refused) return refused;
      return { ok: true, url: `${this.baseUrl}${cleanEndpoint}` };
    }
    const decision = resolveMobileApiBase({
      devFlavor: isDevFlavor(),
      configuredOrigin: configuredStagingWebOrigin(),
    });
    if (!decision.ok) {
      return { ok: false, code: "NETWORK_ERROR", message: decision.reason };
    }
    return { ok: true, url: `${decision.base}${cleanEndpoint}` };
  }

  public async request<T>(
    endpoint: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<T>> {
    const located = this.endpointUrl(endpoint, options.apiBase);
    if (!located.ok) return located;
    const url = located.url;
    const timeoutMs = options.timeoutMs ?? 15000;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = new Headers(options.headers || {});
      headers.set("Accept", options.binary ? "*/*" : "application/json");

      if (options.body && typeof options.body === "string" && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }

      // 1. Bearer Token Auth
      if (!options.skipAuth) {
        const token = options.token ?? (this.tokenProvider ? await this.tokenProvider() : null);
        if (token) {
          headers.set("Authorization", `Bearer ${token}`);
        }
      }

      // 2. Multi-tenant workspace isolation header
      const wsId = options.workspaceId ?? (this.workspaceIdProvider ? this.workspaceIdProvider() : null);
      if (wsId) {
        headers.set("x-workspace-id", wsId);
      }

      const res = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (options.binary && res.ok) {
        return { ok: true, data: (await res.arrayBuffer()) as T };
      }

      let payload: unknown;
      const contentType = res.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        payload = await res.json();
      } else {
        payload = await res.text();
      }

      if (!res.ok) {
        const mapped = this.mapHttpError(res.status, payload);

        // Silent keep-alive: refresh once, then retry the original request.
        if (
          mapped.code === "AUTH_REQUIRED" &&
          !options.skipAuth &&
          !options._authRetried &&
          this.unauthorizedHandler
        ) {
          const refreshed = await this.unauthorizedHandler();
          if (refreshed) {
            return this.request<T>(endpoint, {
              ...options,
              token: undefined,
              _authRetried: true,
            });
          }
        }

        return mapped;
      }

      // Some routes return HTTP 200 with { ok:false, message } — treat as error.
      if (
        payload &&
        typeof payload === "object" &&
        "ok" in payload &&
        (payload as { ok: unknown }).ok === false
      ) {
        const body = payload as { code?: unknown; message?: unknown };
        const codeRaw = typeof body.code === "string" ? body.code : "SERVER_ERROR";
        const code: ApiErrorCode =
          codeRaw === "AUTH_REQUIRED" ||
          codeRaw === "INVALID_CREDENTIALS" ||
          codeRaw === "RATE_LIMITED" ||
          codeRaw === "WORKSPACE_FORBIDDEN" ||
          codeRaw === "NOT_FOUND" ||
          codeRaw === "VALIDATION_ERROR" ||
          codeRaw === "TIMEOUT" ||
          codeRaw === "NETWORK_ERROR" ||
          codeRaw === "SERVER_ERROR"
            ? codeRaw
            : "SERVER_ERROR";
        return {
          ok: false,
          code,
          message:
            typeof body.message === "string" && body.message.trim()
              ? body.message.trim()
              : "Request failed",
          details: payload,
        };
      }

      return {
        ok: true,
        data: payload as T,
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === "AbortError") {
        return {
          ok: false,
          code: "TIMEOUT",
          message: `Request timed out after ${timeoutMs}ms`,
        };
      }
      return {
        ok: false,
        code: "NETWORK_ERROR",
        message: err instanceof Error ? err.message : "Network error occurred",
      };
    }
  }

  public static staleSessionMessage = "stale-session";

  public dropInflight(): void {
    this.inflightGets.clear();
  }

  public async get<T>(endpoint: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    if (options?.token || options?._authRetried) {
      return this.request<T>(endpoint, { ...options, method: "GET" });
    }
    const workspaceId =
      options?.workspaceId ?? this.workspaceIdProvider?.() ?? "";
    const captured = this.readScope(workspaceId);
    const scopeKey = this.cacheScopeKey(captured);
    countPerf("gets");
    if (options?.cache !== "reload" && captured.accountId && captured.workspaceId) {
      const hit = peekReadCache(scopeKey, endpoint);
      if (hit) {
        countPerf("cacheHit");
        return hit as ApiResponse<T>;
      }
    }
    countPerf("cacheMiss");
    const key = `${scopeKey} ${endpoint}`;
    const current = this.inflightGets.get(key);
    if (current) return current as Promise<ApiResponse<T>>;
    const started = Date.now();
    const pending = this.request<T>(endpoint, { ...options, method: "GET" }).then(
      (result) => {
        addPerfLatency(Date.now() - started);
        const currentScope = this.readScope(this.workspaceIdProvider?.() ?? "");
        if (!shouldKeepReadResult(captured, currentScope)) {
          countPerf("staleDrops");
          return {
            ok: false as const,
            code: "NETWORK_ERROR" as const,
            message: MobileApiClient.staleSessionMessage,
          };
        }
        if (result.ok) storeReadCache(scopeKey, endpoint, result);
        return result;
      },
    ).finally(
      () => {
        this.inflightGets.delete(key);
      },
    );
    this.inflightGets.set(key, pending as Promise<ApiResponse<unknown>>);
    return pending;
  }

  private rememberMutation(endpoint: string, options: RequestOptions | undefined, ok: boolean): void {
    if (!ok) return;
    const workspaceId = options?.workspaceId ?? this.workspaceIdProvider?.() ?? "";
    if (!workspaceId) return;
    invalidateReadCache(workspaceId, endpoint);
    const root = endpoint.split("?")[0]?.split("/").filter(Boolean)[0];
    if (
      root === "leads" ||
      root === "tasks" ||
      root === "appointments" ||
      root === "activity" ||
      root === "conversations"
    ) {
      clearLaunchpadCache(workspaceId);
    }
  }

  public async postForm<T>(
    endpoint: string,
    body: FormData,
    options?: RequestOptions,
  ): Promise<ApiResponse<T>> {
    return this.request<T>(endpoint, { ...options, method: "POST", body });
  }

  public async post<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    const result = await this.request<T>(endpoint, {
      ...options,
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    });
    this.rememberMutation(endpoint, options, result.ok);
    return result;
  }

  public async patch<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    const result = await this.request<T>(endpoint, {
      ...options,
      method: "PATCH",
      body: body ? JSON.stringify(body) : undefined,
    });
    this.rememberMutation(endpoint, options, result.ok);
    return result;
  }

  public async put<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    const result = await this.request<T>(endpoint, {
      ...options,
      method: "PUT",
      body: body ? JSON.stringify(body) : undefined,
    });
    this.rememberMutation(endpoint, options, result.ok);
    return result;
  }

  public async delete<T>(endpoint: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    const result = await this.request<T>(endpoint, { ...options, method: "DELETE" });
    this.rememberMutation(endpoint, options, result.ok);
    return result;
  }

  /**
   * Stage 5.12B — binary PDF download (application/pdf).
   * Longer timeout — Browser Rendering is slower than JSON APIs.
   */
  public async getPdf(
    endpoint: string,
    options?: RequestOptions,
  ): Promise<
    | { ok: true; bytes: ArrayBuffer; filename: string | null }
    | ApiErrorResponse
  > {
    const located = this.endpointUrl(endpoint, options?.apiBase);
    if (!located.ok) return located;
    const url = located.url;
    const timeoutMs = options?.timeoutMs ?? 90000;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = new Headers(options?.headers || {});
      headers.set("Accept", "application/pdf");

      if (!options?.skipAuth) {
        const token =
          options?.token ??
          (this.tokenProvider ? await this.tokenProvider() : null);
        if (token) {
          headers.set("Authorization", `Bearer ${token}`);
        }
      }

      const wsId =
        options?.workspaceId ??
        (this.workspaceIdProvider ? this.workspaceIdProvider() : null);
      if (wsId) {
        headers.set("x-workspace-id", wsId);
      }

      const res = await fetch(url, {
        method: "GET",
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        let payload: unknown = null;
        const ct = res.headers.get("content-type") ?? "";
        if (ct.includes("application/json")) {
          payload = await res.json();
        } else {
          payload = await res.text();
        }
        const mapped = this.mapHttpError(res.status, payload);

        if (
          mapped.code === "AUTH_REQUIRED" &&
          !options?.skipAuth &&
          !options?._authRetried &&
          this.unauthorizedHandler
        ) {
          const refreshed = await this.unauthorizedHandler();
          if (refreshed) {
            return this.getPdf(endpoint, {
              ...options,
              token: undefined,
              _authRetried: true,
            });
          }
        }
        return mapped;
      }

      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("application/pdf")) {
        return {
          ok: false,
          code: "SERVER_ERROR",
          message: "Couldn't generate PDF",
        };
      }

      const bytes = await res.arrayBuffer();
      const signature = new Uint8Array(bytes.slice(0, 4));
      const isPdf =
        bytes.byteLength >= 5 &&
        signature[0] === 0x25 &&
        signature[1] === 0x50 &&
        signature[2] === 0x44 &&
        signature[3] === 0x46;
      if (!isPdf) {
        return {
          ok: false,
          code: "SERVER_ERROR",
          message: "Couldn't generate PDF",
        };
      }

      const disposition = res.headers.get("content-disposition") ?? "";
      const match = /filename="([^"]+)"/i.exec(disposition);
      return {
        ok: true,
        bytes,
        filename: match?.[1] ?? null,
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === "AbortError") {
        return {
          ok: false,
          code: "TIMEOUT",
          message: `Request timed out after ${timeoutMs}ms`,
        };
      }
      return {
        ok: false,
        code: "NETWORK_ERROR",
        message: err instanceof Error ? err.message : "Network error occurred",
      };
    }
  }

  private mapHttpError(status: number, payload: unknown): ApiErrorResponse {
    let code: ApiErrorCode = "SERVER_ERROR";
    let message = `Request failed with status ${status}`;

    const bodyCode =
      payload && typeof payload === "object" && "code" in payload
        ? String((payload as { code: unknown }).code)
        : "";

    if (payload && typeof payload === "object" && "message" in payload) {
      message = String((payload as { message: unknown }).message);
    }

    if (
      bodyCode === "AUTH_REQUIRED" ||
      bodyCode === "INVALID_CREDENTIALS" ||
      bodyCode === "RATE_LIMITED" ||
      bodyCode === "WORKSPACE_FORBIDDEN" ||
      bodyCode === "NOT_FOUND" ||
      bodyCode === "VALIDATION_ERROR" ||
      bodyCode === "TIMEOUT" ||
      bodyCode === "NETWORK_ERROR" ||
      bodyCode === "SERVER_ERROR"
    ) {
      code = bodyCode;
    } else if (status === 401) {
      code = "AUTH_REQUIRED";
    } else if (status === 403) {
      code = "WORKSPACE_FORBIDDEN";
    } else if (status === 404) {
      code = "NOT_FOUND";
    } else if (status === 429) {
      code = "RATE_LIMITED";
      if (!message || message.startsWith("Request failed with status")) {
        message = "Too many sign-in attempts. Please try again later.";
      }
    } else if (status === 400 || status === 422) {
      code = "VALIDATION_ERROR";
    } else if (status >= 500) {
      code = "SERVER_ERROR";
    }

    return {
      ok: false,
      code,
      message,
      details: payload,
    };
  }
}

export const mobileApiClient = new MobileApiClient();
