/**
 * One production Mobile Web page inside an isolated WebView.
 * Native screens stay in place. This screen does not read cookies or tokens.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { WebView } from "react-native-webview";
import { addAndroidHardwareBackListener } from "../lib/android-hardware-back";
import {
  SESSION_PROBE_SCRIPT,
  WEB_CRM_MODULES,
  WEB_SIGN_IN_URL,
  activeWebSignInUrl,
  alignSession,
  alignmentHosts,
  loadDecision,
  moduleAllowed,
  moduleStartUrl,
  pageHostKind,
  parseSessionProbe,
  type WebCrmModuleId,
} from "../lib/web-crm-session";
import { appDisplayName, isDevFlavor } from "../lib/variant-flags";
import { clearIntegratedWebSession } from "../lib/web-crm-native";

type WebCrmHandle = {
  goBack: () => void;
  injectJavaScript: (script: string) => void;
};

type WebCrmScreenProps = {
  moduleId: WebCrmModuleId;
  role: string;
  email: string;
  userId: string;
  workspaceId: string;
  slug: string;
  publicOrigin?: string | null;
  resourcePath?: string;
  onClose: () => void;
};

export function WebCrmScreen({
  moduleId,
  role,
  email,
  userId,
  workspaceId,
  slug,
  publicOrigin,
  resourcePath,
  onClose,
}: WebCrmScreenProps) {
  const hosts = useMemo(
    () => alignmentHosts({ slug, publicOrigin }),
    [slug, publicOrigin],
  );
  const startUrl = moduleStartUrl(moduleId, hosts, resourcePath);
  const allowed = moduleAllowed(moduleId, role);
  const moduleMeta = WEB_CRM_MODULES[moduleId];
  const webRef = useRef<WebCrmHandle | null>(null);
  const canGoBackRef = useRef(false);
  const signInUrl = isDevFlavor() ? activeWebSignInUrl() : WEB_SIGN_IN_URL;
  const pageUrlRef = useRef(startUrl ?? signInUrl ?? "about:blank");
  const directedRef = useRef(false);
  const [uri, setUri] = useState(startUrl ?? signInUrl ?? "about:blank");
  const [aligned, setAligned] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(
    !allowed
      ? "This workspace role cannot open that Mobile Web page."
      : !startUrl
        ? "This workspace has no verified HouzzatPRO host, so the page stays closed."
        : null,
  );
  const [loading, setLoading] = useState(allowed && Boolean(startUrl));
  const [renderFailed, setRenderFailed] = useState(false);
  const [webAttempt, setWebAttempt] = useState(0);
  const [hostKind, setHostKind] = useState(
    pageHostKind(startUrl ?? signInUrl ?? "about:blank", hosts),
  );
  const [foreground, setForeground] = useState(AppState.currentState === "active");

  const close = useCallback(() => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setForeground(next === "active");
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const sub = addAndroidHardwareBackListener(() => {
      if (canGoBackRef.current && webRef.current) {
        webRef.current.goBack();
        return true;
      }
      close();
      return true;
    }, "web-crm");
    return () => sub.remove();
  }, [close]);

  const block = useCallback((message: string) => {
    clearIntegratedWebSession();
    directedRef.current = false;
    setAligned(false);
    setBlocked(message);
    setLoading(false);
  }, []);

  const onMessage = useCallback(
    (event: { nativeEvent: { data?: string } }) => {
      const probe = parseSessionProbe(event.nativeEvent.data ?? "");
      if (!probe) return;
      const alignment = alignSession({
        probe,
        nativeEmail: email,
        nativeUserId: userId,
        nativeWorkspaceId: workspaceId,
        pageUrl: pageUrlRef.current,
        alignmentHosts: hosts,
      });
      if (alignment === "mismatch") {
        block(
          "The website signed in as a different account or workspace. That session was cleared.",
        );
        return;
      }
      if (alignment !== "match" || !startUrl) return;
      setAligned(true);
      setBlocked(null);
      if (!directedRef.current && !pageUrlRef.current.startsWith(startUrl)) {
        directedRef.current = true;
        setUri(startUrl);
      }
    },
    [block, email, hosts, startUrl, userId, workspaceId],
  );

  const onShouldStart = useCallback(
    (request: { url: string }) => {
      try {
        const decision = loadDecision(request.url, aligned ? hosts : null);
        if (decision === "allow") return true;
        if (decision === "external") {
          void Linking.openURL(request.url).catch(() => undefined);
        }
        return false;
      } catch {
        return true;
      }
    },
    [aligned, hosts],
  );

  return (
    <View style={styles.root}>
      <View style={styles.bar}>
        <TouchableOpacity onPress={close} style={styles.closeBtn}>
          <Text style={styles.closeText}>Close</Text>
        </TouchableOpacity>
        <View style={styles.titles}>
          <Text style={styles.title} numberOfLines={1}>
            Mobile Web · {moduleMeta.title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {aligned
              ? "Signed in for this workspace"
              : "Sign in on the website if asked. The app does not see the password."}
          </Text>
        </View>
      </View>
      {blocked ? (
        <View style={styles.blocked}>
          <Text style={styles.blockedText}>{blocked}</Text>
          <TouchableOpacity onPress={close} style={styles.retry}>
            <Text style={styles.retryText}>Back to the app</Text>
          </TouchableOpacity>
        </View>
      ) : renderFailed ? (
        <View style={styles.blocked}>
          <Text style={styles.blockedText}>
            This page closed before it finished opening.
          </Text>
          <TouchableOpacity
            onPress={() => {
              setRenderFailed(false);
              setWebAttempt((current) => current + 1);
            }}
            style={styles.retry}
          >
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : !foreground ? (
        <View style={styles.blocked}>
          <Text style={styles.blockedText}>
            The website view is closed while {appDisplayName()} is in the background. It opens again on this page when you return. Unsaved entries on that page are not stored.
          </Text>
        </View>
      ) : (
        <WebView
          key={webAttempt}
          ref={(node) => {
            webRef.current = node;
          }}
          source={{ uri }}
          style={styles.web}
          originWhitelist={["https://*"]}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled={false}
          setSupportMultipleWindows={false}
          geolocationEnabled
          injectedJavaScript={SESSION_PROBE_SCRIPT}
          onMessage={onMessage}
          onShouldStartLoadWithRequest={onShouldStart}
          onNavigationStateChange={(state) => {
            try {
              pageUrlRef.current = state.url;
              canGoBackRef.current = state.canGoBack;
              const kind = pageHostKind(state.url, hosts);
              setHostKind(kind);
              if (kind !== "workspace") setAligned(false);
              webRef.current?.injectJavaScript(SESSION_PROBE_SCRIPT);
            } catch {
              setRenderFailed(true);
              setLoading(false);
            }
          }}
          onRenderProcessGone={() => {
            setRenderFailed(true);
            setLoading(false);
          }}
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.loading}>
              <ActivityIndicator color="#0F6B4C" />
            </View>
          )}
        />
      )}
      {!blocked && foreground && hostKind === "workspace" && !aligned ? (
        <View style={styles.cover}>
          <ActivityIndicator color="#0F6B4C" />
          <Text style={styles.coverText}>
            Checking that this website session is the same account and workspace.
          </Text>
        </View>
      ) : null}
      {loading && !blocked ? (
        <View style={styles.loadingBar}>
          <ActivityIndicator color="#0F6B4C" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#1E2A38",
  },
  closeBtn: { paddingVertical: 6, paddingRight: 12 },
  closeText: { color: "#63D9BD", fontSize: 15, fontWeight: "600" },
  titles: { flex: 1 },
  title: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  subtitle: { color: "#CBD5E1", fontSize: 11, marginTop: 2 },
  web: { flex: 1 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingBar: {
    position: "absolute",
    top: 64,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  cover: {
    ...StyleSheet.absoluteFillObject,
    top: 64,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  coverText: {
    marginTop: 12,
    color: "#1E2A38",
    fontSize: 15,
    lineHeight: 21,
    textAlign: "center",
  },
  blocked: { flex: 1, padding: 24, justifyContent: "center" },
  blockedText: { color: "#1E2A38", fontSize: 16, lineHeight: 22 },
  retry: {
    marginTop: 16,
    alignSelf: "flex-start",
    backgroundColor: "#0F6B4C",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
});
