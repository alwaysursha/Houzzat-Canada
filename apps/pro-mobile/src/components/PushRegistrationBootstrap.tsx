/**
 * Stage 5.11 — Bootstrap FCM registration + tap handling when workspace is active.
 */

import { useEffect } from "react";
import { AppState } from "react-native";
import {
  getInitialPushNotification,
  subscribeFcmOpened,
  subscribeFcmTokenRefresh,
} from "../lib/fcm-bridge";
import { publishPushNavigation } from "../lib/push-navigation";
import {
  onFcmTokenRefresh,
  registerHouzzatProPush,
} from "../lib/push-registration";
import { useAuth } from "../state/AuthContext";

export function PushRegistrationBootstrap() {
  const { state, user } = useAuth();
  const userId = user?.id ?? null;
  const active = state === "WORKSPACE_ACTIVE" && Boolean(userId);

  useEffect(() => {
    if (!active || !userId) return;
    void registerHouzzatProPush(userId);
  }, [active, userId]);

  // If the user grants POST_NOTIFICATIONS in Settings, re-get token + upsert now.
  useEffect(() => {
    if (!active || !userId) return;
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void registerHouzzatProPush(userId);
      }
    });
    return () => sub.remove();
  }, [active, userId]);

  useEffect(() => {
    if (!active || !userId) return;
    return subscribeFcmTokenRefresh((token) => {
      void onFcmTokenRefresh(token, userId);
    });
  }, [active, userId]);

  useEffect(() => {
    const deliver = (payload: {
      href: string;
      type: string;
      leadId: string;
      conversationId: string;
      messageId: string;
    }) => {
      publishPushNavigation(payload);
    };
    const unsub = subscribeFcmOpened((payload) => {
      deliver(payload);
      // The tap is also stored for cold start. Drop that copy so a later
      // resume does not open the conversation again.
      void getInitialPushNotification();
    });
    const readInitial = () => {
      void getInitialPushNotification().then((initial) => {
        if (initial) deliver(initial);
      });
    };
    readInitial();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") readInitial();
    });
    return () => {
      unsub();
      sub.remove();
    };
  }, []);

  return null;
}
