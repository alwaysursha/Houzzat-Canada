import { auth } from "@/auth.edge";
import { isComingSoonEnabled } from "@/lib/coming-soon";
import {
  APP_SHELL_COOKIE,
  HOUZZATPRO_STAFF_ONLY_PATH,
  HOUZZATPRO_START_PATH,
  OPEN_HOUZZAT_PRO_PATH,
  isStaffAppPath,
  resolveRequestAppShell,
  shouldGateStaffRoutesForConsumerShell,
  shouldRedirectStaffAccountToCrm,
} from "@/lib/mobile/app-shell";
import {
  isPlatformMobileBootstrapHost,
  shouldRedirectUnauthenticatedProToSignIn,
} from "@/lib/mobile/platform-bootstrap";
import { isVowOnlyMlsMode } from "@/lib/proptx/config";
import { shouldDeferStaffWebRoleToHostnameMembership } from "@/lib/auth/pro-sign-in-routing";
import {
  canAccessSellerTools,
  isAdminRole,
  isAgentRole,
} from "@/lib/roles";
import { HIGH_OCTANE_COMMUNITY_GUIDES } from "@/lib/tenancy/templates/high-octane-community-guides";
import { HIGH_OCTANE_STAGING_WORKSPACE_SLUG } from "@/lib/tenancy/templates/high-octane-staging-slug";
import { isCmaStagingHostname } from "@/lib/staging/isolation";
import { NextResponse, type NextRequest } from "next/server";

const HIGH_OCTANE_COMMUNITY_SLUGS = new Set(
  HIGH_OCTANE_COMMUNITY_GUIDES.map((guide) => guide.slug),
);

function unknownHighOctaneCommunity(request: NextRequest) {
  const host = request.headers.get("host")?.split(":")[0]?.trim().toLowerCase() ?? "";
  if (host !== `${HIGH_OCTANE_STAGING_WORKSPACE_SLUG}.houzzatpro.com`) return null;
  const match = request.nextUrl.pathname.match(/^\/communities\/([^/]+)\/?$/);
  if (!match) return null;
  const slug = decodeURIComponent(match[1] ?? "").toLowerCase();
  if (HIGH_OCTANE_COMMUNITY_SLUGS.has(slug)) return null;
  return new NextResponse(
    `<!DOCTYPE html><html lang="en-CA"><head><meta name="robots" content="noindex"/><title>404 | This page could not be found.</title></head><body><h1>404 | This page could not be found.</h1></body></html>`,
    {
      status: 404,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "x-robots-tag": "noindex",
        "cache-control": "private, no-cache, no-store, max-age=0, must-revalidate",
      },
    },
  );
}

function isHouzzatProPlatformRootHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().split(":")[0] ?? "";
  return normalized === "houzzatpro.com" || normalized === "www.houzzatpro.com";
}

function withStagingRobots(request: NextRequest, response: NextResponse) {
  if (isCmaStagingHostname(request.headers.get("host"))) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return response;
}

function redirectToSignIn(
  request: NextRequest,
  callbackPath: string,
  options?: { pro?: boolean },
) {
  const signInUrl = request.nextUrl.clone();
  signInUrl.pathname = options?.pro ? "/pro/sign-in" : "/auth/sign-in";
  signInUrl.search = "";
  signInUrl.searchParams.set("callbackUrl", callbackPath);
  return withStagingRobots(request, NextResponse.redirect(signInUrl));
}

function redirectToPath(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  return withStagingRobots(request, NextResponse.redirect(url));
}

function isComingSoonBypass(pathname: string) {
  if (pathname === "/coming-soon") return true;
  if (pathname === OPEN_HOUZZAT_PRO_PATH) return true;
  if (pathname === "/pro" || pathname.startsWith("/pro/")) return true;
  if (pathname.startsWith("/api/")) return true;
  if (pathname.startsWith("/auth/")) return true;
  if (pathname.startsWith("/admin")) return true;
  if (pathname.startsWith("/platform")) return true;
  if (pathname === "/support") return true;
  if (pathname.startsWith("/technical")) return true;
  if (pathname === "/book-a-demo") return true;
  if (pathname.startsWith("/subscribe/")) return true;
  if (pathname.startsWith("/agent")) return true;
  if (pathname.startsWith("/account")) return true;
  if (pathname.startsWith("/owner")) return true;
  if (pathname.startsWith("/images/")) return true;
  if (pathname === "/favicon.ico") return true;
  if (pathname === "/robots.txt") return true;
  if (pathname === "/sitemap.xml") return true;
  if (pathname.startsWith("/sitemap/")) return true;
  return false;
}

function isPublicFsboSearch(request: NextRequest) {
  return request.nextUrl.searchParams.get("dataSource") === "fsbo";
}

/**
 * UX-only shell resolution. Never used for authorization.
 *
 * A native shell must prove itself with the User-Agent marker injected by the
 * Capacitor config; the cookie alone is ignored so a stale or hand-crafted
 * `houzzat_shell` in an ordinary browser cannot gate staff web routes.
 */
function readShellHint(request: NextRequest) {
  return resolveRequestAppShell({
    userAgent: request.headers.get("user-agent"),
    cookieValue: request.cookies.get(APP_SHELL_COOKIE)?.value,
  });
}

export default auth((request) => {
  const unknownCommunity = unknownHighOctaneCommunity(request);
  if (unknownCommunity) return unknownCommunity;

  const { pathname } = request.nextUrl;
  if (pathname === "/home-preview") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return withStagingRobots(request, NextResponse.redirect(url, 308));
  }
  const session = request.auth;
  const shellHint = readShellHint(request);

  if (pathname === "/favicon.ico") {
    const host = request.headers.get("host")?.split(":")[0] ?? "";
    if (host && !isHouzzatProPlatformRootHost(host)) {
      const url = request.nextUrl.clone();
      url.pathname = "/api/tenancy/favicon";
      return withStagingRobots(request, NextResponse.rewrite(url));
    }
  }

  if (isComingSoonEnabled() && !isComingSoonBypass(pathname)) {
    return redirectToPath(request, "/coming-soon");
  }

  // IDX mode: /search is public. VOW-only legacy: require a registered client.
  if (
    isVowOnlyMlsMode() &&
    pathname === "/search" &&
    !isPublicFsboSearch(request)
  ) {
    if (!session?.user) {
      const callback = `${pathname}${request.nextUrl.search}`;
      return redirectToSignIn(request, callback, {
        pro: shellHint === "houzzatpro",
      });
    }
  }

  // Consumer / unrecognized native shell: never render Admin/CRM (UX gate only).
  if (
    shouldGateStaffRoutesForConsumerShell(shellHint) &&
    isStaffAppPath(pathname) &&
    pathname !== OPEN_HOUZZAT_PRO_PATH
  ) {
    return redirectToPath(request, OPEN_HOUZZAT_PRO_PATH);
  }

  // Application bootstrap host (app.houzzatpro.com): unauthenticated /pro → sign-in.
  // Browser has no HouzzatPRO UA shell; do not wait for client Capacitor bootstrap.
  // ?diag=1 freezes auto-redirect for on-device diagnostics.
  {
    const host =
      request.headers.get("host")?.split(":")[0]?.trim().toLowerCase() ?? "";
    if (
      shouldRedirectUnauthenticatedProToSignIn({
        pathname,
        hostname: host,
        authenticated: Boolean(session?.user),
        diagParam: request.nextUrl.searchParams.get("diag"),
      })
    ) {
      return redirectToSignIn(request, HOUZZATPRO_START_PATH, { pro: true });
    }
  }

  // HouzzatPro cold-start: workspace bootstrap handles authenticated routing.
  if (
    shellHint === "houzzatpro" &&
    (pathname === HOUZZATPRO_START_PATH || pathname === `${HOUZZATPRO_START_PATH}/`)
  ) {
    if (!session?.user) {
      return redirectToSignIn(request, HOUZZATPRO_START_PATH, { pro: true });
    }
    return withStagingRobots(request, NextResponse.next());
  }

  if (pathname.startsWith("/admin")) {
    if (!session?.user) {
      const callback = `${pathname}${request.nextUrl.search}`;
      return redirectToSignIn(request, callback, {
        pro: shellHint === "houzzatpro",
      });
    }
    // Staff only at middleware. Platform vs tenant Command Centre auth is
    // enforced in admin layout (hostname + WorkspaceMember OWNER/ADMIN).
    // Tenant CRM hosts (and the exact Vercel test host): defer User.role —
    // layout still authorizes ACTIVE WorkspaceMember on the hostname workspace.
    const host =
      request.headers.get("host")?.split(":")[0]?.trim().toLowerCase() ?? "";
    if (
      !shouldDeferStaffWebRoleToHostnameMembership(host) &&
      !isAgentRole(session.user.role)
    ) {
      if (shellHint === "houzzatpro") {
        return redirectToPath(request, HOUZZATPRO_STAFF_ONLY_PATH);
      }
      return redirectToPath(request, "/account");
    }

    // Non-platform hosts: only tenant-safe /admin modules (layout enforces membership).
    const isPlatformRoot =
      host === "houzzatpro.com" || host === "www.houzzatpro.com";
    if (host && !isPlatformRoot) {
      const pathOnly = pathname.split("?")[0] || "/";
      const tenantAdminAllowed =
        pathOnly === "/admin" ||
        pathOnly === "/admin/mls" ||
        pathOnly === "/admin/lead-routing" ||
        pathOnly === "/admin/people" ||
        pathOnly === "/admin/analytics" ||
        pathOnly === "/admin/notifications" ||
        pathOnly === "/admin/search" ||
        pathOnly === "/admin/email-templates" ||
        pathOnly.startsWith("/admin/email-templates/");
      if (!tenantAdminAllowed) {
        return redirectToPath(request, "/admin");
      }
    }
  }

  if (
    pathname === "/pro/technical" ||
    (pathname.startsWith("/pro/technical/") &&
      pathname !== "/pro/technical/sign-in" &&
      !pathname.startsWith("/pro/technical/sign-in/"))
  ) {
    if (!session?.user) {
      return redirectToPath(request, "/pro/technical/sign-in");
    }
  }

  if (pathname.startsWith("/technical")) {
    const supportCookie = request.cookies.get("hz_tech_support")?.value;
    if (!supportCookie) {
      return redirectToSignIn(request, pathname, { pro: true });
    }
    return withStagingRobots(request, NextResponse.next());
  }

  if (pathname.startsWith("/agent")) {
    const supportCookie = request.cookies.get("hz_tech_support")?.value;
    if (!session?.user && !supportCookie) {
      const callback = `${pathname}${request.nextUrl.search}`;
      return redirectToSignIn(request, callback, {
        pro: shellHint === "houzzatpro",
      });
    }
    if (supportCookie) {
      return withStagingRobots(request, NextResponse.next());
    }
    if (!session?.user) {
      const callback = `${pathname}${request.nextUrl.search}`;
      return redirectToSignIn(request, callback, {
        pro: shellHint === "houzzatpro",
      });
    }
    const agentHost =
      request.headers.get("host")?.split(":")[0]?.trim().toLowerCase() ?? "";
    if (
      !shouldDeferStaffWebRoleToHostnameMembership(agentHost) &&
      !isAgentRole(session.user.role)
    ) {
      if (shellHint === "houzzatpro") {
        if (isAdminRole(session.user.role)) {
          return redirectToPath(request, "/admin");
        }
        return redirectToPath(request, HOUZZATPRO_STAFF_ONLY_PATH);
      }
      return redirectToPath(request, "/account");
    }
  }

  if (pathname.startsWith("/account")) {
    if (!session?.user) {
      const callback = `${pathname}${request.nextUrl.search}`;
      return redirectToSignIn(request, callback, {
        pro: shellHint === "houzzatpro",
      });
    }
    // Web + HouzzatPro: staff account → CRM. Consumer Houzzat: stay on /account.
    if (shouldRedirectStaffAccountToCrm(shellHint)) {
      if (session.user.role === "AGENT") {
        return redirectToPath(request, "/agent");
      }
      if (session.user.role === "ADMIN") {
        return redirectToPath(request, "/admin");
      }
    }
  }

  if (pathname.startsWith("/owner")) {
    if (!session?.user) {
      const callback = `${pathname}${request.nextUrl.search}`;
      return redirectToSignIn(request, callback, {
        pro: shellHint === "houzzatpro",
      });
    }
    if (session.user.role === "AGENT") {
      // Consumer shell: do not dump agents into CRM via /owner either.
      if (shouldGateStaffRoutesForConsumerShell(shellHint)) {
        return redirectToPath(request, OPEN_HOUZZAT_PRO_PATH);
      }
      return redirectToPath(request, "/agent");
    }
    if (
      !canAccessSellerTools({
        role: session.user.role,
        isSeller: session.user.isSeller,
      })
    ) {
      return redirectToPath(request, "/account");
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-houzzat-request-path", pathname);
  requestHeaders.set("x-houzzat-request-search", request.nextUrl.search);
  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set("x-houzzat-request-path", pathname);
  if (isCmaStagingHostname(request.headers.get("host"))) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  // Private commercial proposals must never be shared-cacheable across users.
  if (pathname.startsWith("/subscribe/") || pathname.startsWith("/cma/")) {
    response.headers.set(
      "Cache-Control",
      "private, no-store, no-cache, max-age=0, must-revalidate",
    );
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Vary", "Cookie, Authorization, Host");
  }
  return response;
});

export const config = {
  matcher: [
    /*
     * Match all paths except Next static assets and common image files.
     * Coming-soon gate + role guards run here.
     *
     * Exclude /api/auth/logout and /api/auth/signout — Auth.js middleware
     * re-issues session cookies, which undoes hard cookie clears on sign-out.
     * Also exclude browse-state sync: in-flight PUTs during logout must not
     * refresh the JWT after /api/auth/logout has expired it.
     */
    "/((?!_next/static|_next/image|api/auth/logout|api/auth/signout|api/account/browse-state|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
