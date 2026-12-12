/**
 * Stage 5.11 — NativeModule bridge for HouzzatProFcm (Android).
 */

import { NativeEventEmitter, NativeModules, Platform } from "react-native";

type FcmNative = {
  ensureProAlertsChannel(): Promise<boolean>;
  getToken(): Promise<string>;
  getInitialNotification(): Promise<{
    href?: string;
    type?: string;
    leadId?: string;
    conversationId?: string;
    messageId?: string;
  } | null>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
};

const NativeFcm = NativeModules.HouzzatProFcm as FcmNative | undefined;

export function isFcmBridgeAvailable(): boolean {
  if (!NativeFcm) return false;
  return Platform.OS === "android" || Platform.OS === "ios";
}

export async function ensureProAlertsChannel(): Promise<void> {
  if (!NativeFcm) return;
  try {
    await NativeFcm.ensureProAlertsChannel();
  } catch {
    // Channel creation is best-effort; FCM may still deliver.
  }
}

export async function getFcmToken(): Promise<string | null> {
  if (!NativeFcm) return null;
  try {
    const token = await NativeFcm.getToken();
    if (typeof token !== "string" || token.trim().length < 16) return null;
    return token.trim();
  } catch {
    return null;
  }
}

export type NativePushOpen = {
  href: string;
  type: string;
  leadId: string;
  conversationId: string;
  messageId: string;
};

function readPushOpen(raw: unknown): NativePushOpen | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as {
    href?: unknown;
    type?: unknown;
    leadId?: unknown;
    conversationId?: unknown;
    messageId?: unknown;
  };
  const href = typeof row.href === "string" ? row.href : "";
  const type = typeof row.type === "string" ? row.type : "";
  const leadId = typeof row.leadId === "string" ? row.leadId : "";
  const conversationId = typeof row.conversationId === "string" ? row.conversationId : "";
  const messageId = typeof row.messageId === "string" ? row.messageId : "";
  if (!href && !type && !leadId) return null;
  return { href, type, leadId, conversationId, messageId };
}

export async function getInitialPushNotification(): Promise<NativePushOpen | null> {
  if (!NativeFcm) return null;
  try {
    return readPushOpen(await NativeFcm.getInitialNotification());
  } catch {
    return null;
  }
}

export function subscribeFcmTokenRefresh(
  onToken: (token: string) => void,
): () => void {
  if (!NativeFcm) return () => {};
  const emitter = new NativeEventEmitter(NativeModules.HouzzatProFcm);
  const sub = emitter.addListener("houzzatpro_fcm_token", (event: unknown) => {
    if (!event || typeof event !== "object") return;
    const token = (event as { token?: unknown }).token;
    if (typeof token === "string" && token.trim().length >= 16) {
      onToken(token.trim());
    }
  });
  return () => sub.remove();
}

export function subscribeFcmOpened(
  onOpened: (payload: NativePushOpen) => void,
): () => void {
  if (!NativeFcm) return () => {};
  const emitter = new NativeEventEmitter(NativeModules.HouzzatProFcm);
  const sub = emitter.addListener("houzzatpro_fcm_opened", (event: unknown) => {
    const payload = readPushOpen(event);
    if (payload) onOpened(payload);
  });
  return () => sub.remove();
}
