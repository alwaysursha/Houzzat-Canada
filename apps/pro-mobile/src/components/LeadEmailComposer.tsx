/**
 * Full-page lead email composer.
 * Same fields as the web CRM composer, sent through the existing
 * POST /api/mobile/v2/leads/[leadId]/conversations path.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Dimensions,
  Keyboard,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { mobileApiClient } from "../api/client";
import { setPlayUpdateBusy } from "../lib/play-app-update";
import { unwrapComposer } from "../lib/conversation-response";
import { invalidateCommunicationsCachesAfterSend } from "../lib/lead-tab-cache";

const topHeaderPadding =
  Platform.OS === "android" ? Math.max(StatusBar.currentHeight || 0, 42) + 4 : 8;

export function LeadEmailComposer({
  leadId,
  workspaceId,
  recipientName,
  customerEmail,
  contactConsentAt,
  customerCaslConsentAt,
  emailAlertsEnabled,
  profileReady,
  embedded,
  onClose,
  onBindClose,
}: {
  leadId: string;
  workspaceId: string | undefined;
  recipientName: string | null;
  customerEmail?: string | null;
  contactConsentAt?: string | null;
  customerCaslConsentAt?: string | null;
  emailAlertsEnabled?: boolean | null;
  /** False while the lead profile request is still in flight. */
  profileReady: boolean;
  embedded: boolean;
  onClose: () => void;
  onBindClose: (close: (() => void) | null) => void;
}) {
  const profileEmail = customerEmail?.trim() || null;
  const profileConsent = Boolean(contactConsentAt || customerCaslConsentAt);
  const profileAlerts = emailAlertsEnabled !== false;
  const [serverEmail, setServerEmail] = useState<string | null | undefined>(undefined);
  const [serverConsent, setServerConsent] = useState<boolean | undefined>(undefined);
  const [serverAlerts, setServerAlerts] = useState<boolean | undefined>(undefined);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    setPlayUpdateBusy("email-composer", true);
    return () => setPlayUpdateBusy("email-composer", false);
  }, []);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<"success" | "error" | "info" | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [keyboardLift, setKeyboardLift] = useState(0);
  const frameRef = useRef<{
    measureInWindow: (
      callback: (x: number, y: number, width: number, height: number) => void,
    ) => void;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setServerEmail(undefined);
    setServerConsent(undefined);
    setServerAlerts(undefined);
    void (async () => {
      const res = await mobileApiClient.get<unknown>(
        `/leads/${encodeURIComponent(leadId)}/conversations`,
        { cache: "reload" },
      );
      if (cancelled || !res.ok) return;
      const composer = unwrapComposer(res.data);
      setServerEmail(composer.toEmail);
      setServerConsent(composer.consented);
      setServerAlerts(composer.alertsEnabled);
    })();
    return () => {
      cancelled = true;
    };
  }, [leadId]);

  const requestClose = useCallback(() => {
    if (pending) return;
    if (discardOpen) {
      setDiscardOpen(false);
      return;
    }
    if (subject.trim().length > 0 || body.trim().length > 0) {
      setDiscardOpen(true);
      return;
    }
    onClose();
  }, [body, discardOpen, onClose, pending, subject]);

  useEffect(() => {
    onBindClose(requestClose);
    return () => onBindClose(null);
  }, [onBindClose, requestClose]);

  useEffect(() => {
    const apply = (event?: { endCoordinates?: { height?: number; screenY?: number } }) => {
      const frame = frameRef.current;
      const keyboardHeight = event?.endCoordinates?.height ?? 0;
      if (!frame || keyboardHeight <= 0) {
        setKeyboardLift(0);
        return;
      }
      const screenY = event?.endCoordinates?.screenY;
      frame.measureInWindow((_x, y, _width, height) => {
        const bottom = y + height;
        const windowHeight = Dimensions.get("window").height;
        const screenHeight = Dimensions.get("screen").height;
        const overlap = Math.max(
          0,
          bottom - (windowHeight - keyboardHeight),
          bottom - (screenHeight - keyboardHeight),
          typeof screenY === "number" ? bottom - screenY : 0,
        );
        setKeyboardLift(Math.round(overlap + 40));
      });
    };
    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      apply(event);
    });
    const change = Keyboard.addListener("keyboardDidChangeFrame", (event) => {
      apply(event);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardLift(0);
    });
    return () => {
      show.remove();
      change.remove();
      hide.remove();
    };
  }, []);

  const toEmail = serverEmail || profileEmail;
  const consented = serverConsent ?? profileConsent;
  const alertsEnabled = serverAlerts ?? profileAlerts;
  const addressMissing = (profileReady || serverEmail !== undefined) && !toEmail;
  const footerMessage =
    statusMessage ?? (addressMissing ? "This lead has no email address." : null);
  const footerTone = statusMessage ? statusTone : addressMissing ? "error" : null;
  const recipientLabel = recipientName?.trim()
    ? toEmail
      ? `${recipientName.trim()} <${toEmail}>`
      : recipientName.trim()
    : toEmail || "No email address";
  const canSend =
    Boolean(toEmail) &&
    consented &&
    alertsEnabled &&
    subject.trim().length > 0 &&
    body.trim().length > 0 &&
    !pending;

  const send = async () => {
    if (!canSend || !toEmail) return;
    setPending(true);
    setStatusMessage(null);
    setStatusTone(null);
    try {
      const res = await mobileApiClient.post<unknown>(
        `/leads/${encodeURIComponent(leadId)}/conversations`,
        { subject: subject.trim(), body: body.trim() },
      );
      if (!res.ok) {
        setStatusMessage(res.message || "Send failed.");
        setStatusTone("error");
        return;
      }
      invalidateCommunicationsCachesAfterSend(workspaceId, leadId);
      setSubject("");
      setBody("");
      setStatusMessage("Email sent and logged.");
      setStatusTone("success");
    } catch (err: unknown) {
      setStatusMessage(err instanceof Error ? err.message : "Send failed.");
      setStatusTone("error");
    } finally {
      setPending(false);
    }
  };

  return (
    <View ref={frameRef as never} style={styles.page}>
      <View style={{ flex: 1, paddingBottom: keyboardLift }}>
        <StatusBar barStyle="light-content" backgroundColor="#1E2A38" />
        <View style={[styles.header, embedded && styles.headerFull]}>
          <Text style={styles.title} numberOfLines={1}>
            New message
          </Text>
          <TouchableOpacity
            onPress={requestClose}
            disabled={pending}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Close email"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.closeText}>✕</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.toRow}>
          <Text style={styles.fieldLabel}>To</Text>
          <Text style={styles.toValue} numberOfLines={1}>
            {recipientLabel}
          </Text>
        </View>
        {!toEmail ? null : !consented ? (
          <Text style={styles.consent}>
            No CASL consent — sending is blocked until consent is recorded.
          </Text>
        ) : !alertsEnabled ? (
          <Text style={styles.consent}>Customer opted out of agent email.</Text>
        ) : null}

        <View style={styles.subjectRow}>
          <Text style={styles.fieldLabel}>Subject</Text>
          <TextInput
            value={subject}
            onChangeText={setSubject}
            placeholder="Subject"
            placeholderTextColor="#94A3B8"
            editable={!pending}
            maxLength={200}
            style={styles.subjectInput}
            accessibilityLabel="Email subject"
          />
        </View>

        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder="Write your message…"
          placeholderTextColor="#94A3B8"
          editable={!pending}
          multiline
          maxLength={20000}
          textAlignVertical="top"
          style={styles.body}
          accessibilityLabel="Email body"
        />

        <View style={styles.footer}>
          <Text
            style={[
              styles.status,
              footerTone === "success" && styles.statusSuccess,
              footerTone === "error" && styles.statusError,
              footerTone === "info" && styles.statusInfo,
            ]}
          >
            {footerMessage ||
              "Signature and legal footer are added automatically when sent."}
          </Text>
          <TouchableOpacity
            style={[styles.send, !canSend && styles.sendDisabled]}
            disabled={!canSend}
            onPress={() => void send()}
            accessibilityRole="button"
            accessibilityLabel="Send"
          >
            <Text style={styles.sendText}>{pending ? "Sending…" : "Send"}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {discardOpen ? (
        <View style={styles.discardScrim}>
          <View style={styles.discardCard}>
            <Text style={styles.discardTitle}>Discard this message?</Text>
            <Text style={styles.discardBody}>
              Your unsent subject and message will be cleared for this lead.
            </Text>
            <View style={styles.discardActions}>
              <TouchableOpacity
                style={styles.keep}
                onPress={() => setDiscardOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Keep editing"
              >
                <Text style={styles.keepText}>Keep editing</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.discard}
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Discard"
              >
                <Text style={styles.discardText}>Discard</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    backgroundColor: "#FFFFFF",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#1E2A38",
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 16,
  },
  headerFull: {
    paddingTop: topHeaderPadding,
  },
  title: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
  },
  close: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
  },
  toRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  fieldLabel: {
    width: 64,
    color: "#64748B",
    fontSize: 15,
    fontWeight: "600",
  },
  toValue: {
    flex: 1,
    color: "#1E2A38",
    fontSize: 16,
    fontWeight: "500",
  },
  consent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    color: "#B45309",
    fontSize: 12,
    fontWeight: "600",
  },
  subjectRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    paddingHorizontal: 16,
  },
  subjectInput: {
    flex: 1,
    color: "#1E2A38",
    fontSize: 17,
    paddingVertical: 12,
  },
  body: {
    flex: 1,
    color: "#1E2A38",
    fontSize: 17,
    lineHeight: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
  },
  status: {
    color: "#94A3B8",
    fontSize: 13,
    lineHeight: 18,
  },
  statusSuccess: {
    color: "#047857",
    fontWeight: "600",
  },
  statusError: {
    color: "#B91C1C",
    fontWeight: "600",
  },
  statusInfo: {
    color: "#B45309",
    fontWeight: "600",
  },
  send: {
    alignSelf: "flex-start",
    borderRadius: 8,
    backgroundColor: "#0F766E",
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  sendDisabled: {
    opacity: 0.45,
  },
  sendText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  discardScrim: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15,23,42,0.45)",
    padding: 20,
  },
  discardCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    padding: 16,
  },
  discardTitle: {
    color: "#1E2A38",
    fontSize: 16,
    fontWeight: "700",
  },
  discardBody: {
    marginTop: 6,
    color: "#64748B",
    fontSize: 13,
    lineHeight: 18,
  },
  discardActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 16,
  },
  keep: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D8DEE6",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  keepText: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "700",
  },
  discard: {
    borderRadius: 8,
    backgroundColor: "#DC2626",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  discardText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
});
