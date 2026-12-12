/**
 * Native Chats — workspace-scoped Conversation inbox + thread.
 *
 * Web authority: /agent/chats (AgentChatsInbox) + lead conversation APIs.
 * Data: GET /api/mobile/v2/conversations
 *       GET/POST /api/mobile/v2/leads/[leadId]/conversation[...]
 *
 * Not Communications / sent-email activity.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  NativeEventEmitter,
  NativeModules,
  PermissionsAndroid,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MobileApiClient, mobileApiClient } from "../api/client";
import { setPlayUpdateBusy } from "../lib/play-app-update";
import { messageComposerBlocksPlayUpdate } from "../lib/play-app-update-policy";
import { subscribeAppResume } from "../lib/app-resume";
import { ConversationKeyboardFrame } from "../components/ConversationKeyboardFrame";
import {
  beginConversationRequest,
  mergeLatestConversation,
  peekConversationSession,
  writeConversationSession,
} from "../lib/conversation-session";
import { useVisibleScreen } from "../hooks/useVisibleScreen";
import { notePerf } from "../lib/dev-perf";
import { WebWorkflowSheet } from "../components/WebWorkflowSheet";
import {
  CHAT_EMOJI,
  messagesMatchingQuery,
} from "../lib/chat-composer";
import { ChatPropertySuggest } from "../components/ChatPropertySuggest";
import { PropertyDetailModal } from "../components/PropertyDetailModal";
import { usePropertySavedListings } from "../hooks/usePropertySavedListings";
import { formatVoiceDuration, type ChatListingShareView } from "../lib/chat-message-view";
import { base64ToBytes, voiceMultipart } from "../lib/voice-upload";
import { ChatQuickReplyPanel } from "../components/ChatQuickReplyPanel";
import type { MobileListingCard } from "../types/property";
import {
  ChatBookmarkMark,
  ChatEmojiMark,
  ChatHouseMark,
  ChatMicMark,
  ChatSearchMark,
  ChatSendMark,
} from "../components/ChatComposerMarks";
import {
  ChatDaySeparator,
  ChatMessageBubble,
  PeerTypingNotice,
} from "../components/ChatMessageBubble";
import { shouldShowChatDaySeparator } from "../../../../src/lib/chat/chat-date";
import {
  buildChatsInboxQuery,
  chatsInboxInitials,
  formatChatsInboxTime,
  unwrapChatPanel,
  unwrapChatSentMessage,
  unwrapChatsInboxList,
  type MobileChatMessage,
  type MobileChatPanel,
  type MobileChatsInboxRow,
} from "../lib/chats-response";
import {
  clearChatsInboxCache,
  getChatsInboxCache,
  setChatsInboxCache,
} from "../lib/chats-inbox-cache";
import {
  chatsDiagnosticLooksSafe,
  classifyChatsFailure,
  formatChatsLoadError,
  inspectAccessTokenClaims,
  type ChatsRequestDiagnostic,
} from "../lib/chats-diagnostics";
import { isDevFlavor } from "../lib/variant-flags";
import { pushAndroidBackHandler } from "../lib/android-back-stack";
import { addAndroidHardwareBackListener } from "../lib/android-hardware-back";
import { useAuth } from "../state/AuthContext";
import { mobileAuthController } from "../state/auth-controller";

type Filter = "all" | "unread";

type ChatsScreenProps = {
  onOpenLead?: (leadId: string) => void;
  /** Notify AgentShell when a conversation thread is open (hardware-back fallback). */
  onThreadOpenChange?: (open: boolean) => void;
  /** Shell can invoke the same close-thread path as green Back. */
  threadCloseRef?: React.MutableRefObject<(() => void) | null>;
  openConversation?: { leadId: string; title: string } | null;
  onConversationOpened?: () => void;
  routeNotice?: string | null;
  onRouteNoticeClear?: () => void;
  onKeyboardOpenChange?: (open: boolean) => void;
  onOpenWebTools?: () => void;
  reloadToken?: number;
};

export function ChatsScreen({
  onOpenLead,
  onThreadOpenChange,
  threadCloseRef,
  openConversation,
  onConversationOpened,
  routeNotice,
  onRouteNoticeClear,
  onKeyboardOpenChange,
  onOpenWebTools,
  reloadToken = 0,
}: ChatsScreenProps) {
  const { activeWorkspace } = useAuth();
  const workspaceId = activeWorkspace?.id;

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  const [inboxEpoch, setInboxEpoch] = useState(0);

  const closeThread = useCallback(() => {
    setSelectedLeadId(null);
    setSelectedTitle(null);
    setInboxEpoch((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!openConversation?.leadId) return;
    setSelectedLeadId(openConversation.leadId);
    setSelectedTitle(openConversation.title);
    onRouteNoticeClear?.();
    onConversationOpened?.();
  }, [openConversation, onConversationOpened, onRouteNoticeClear]);

  useEffect(() => {
    if (!threadCloseRef) return;
    threadCloseRef.current = closeThread;
    return () => {
      if (threadCloseRef.current === closeThread) {
        threadCloseRef.current = null;
      }
    };
  }, [threadCloseRef, closeThread]);

  useEffect(() => {
    if (selectedLeadId) notePerf("conversation-open");
    onThreadOpenChange?.(Boolean(selectedLeadId));
  }, [selectedLeadId, onThreadOpenChange]);

  useEffect(() => {
    return () => onThreadOpenChange?.(false);
  }, [onThreadOpenChange]);

  // Direct hardwareBackPress while a thread is open (ViewingsPlanner pattern).
  // Registered after the shell listener → LIFO wins → one press closes thread only.
  useEffect(() => {
    if (Platform.OS !== "android" || !selectedLeadId) return;
    const sub = addAndroidHardwareBackListener(() => {
      closeThread();
      return true;
    }, "chats-thread");
    return () => sub.remove();
  }, [selectedLeadId, closeThread]);

  // Keep overlay stack as secondary path for shell runAndroidBackStack().
  useEffect(() => {
    if (!selectedLeadId) return;
    return pushAndroidBackHandler(() => {
      closeThread();
      return true;
    });
  }, [selectedLeadId, closeThread]);

  return (
    <View style={styles.root}>
      <ChatInboxList
        workspaceId={workspaceId}
        onOpenWebTools={onOpenWebTools}
        routeNotice={routeNotice}
        onRouteNoticeClear={onRouteNoticeClear}
        reloadToken={reloadToken}
        inboxEpoch={inboxEpoch}
        onSelect={(row) => {
          setSelectedLeadId(row.leadId);
          setSelectedTitle(row.lead.displayName || "Chat");
        }}
      />
      {selectedLeadId ? (
        <ConversationKeyboardFrame active>
          <View style={styles.conversationHeader}>
            <TouchableOpacity
              onPress={closeThread}
              style={styles.conversationBack}
              accessibilityRole="button"
              accessibilityLabel="Back to chats"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.conversationBackText}>←</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.conversationTitleWrap}
              activeOpacity={onOpenLead ? 0.7 : 1}
              onPress={() => onOpenLead?.(selectedLeadId)}
              disabled={!onOpenLead}
              accessibilityRole="button"
              accessibilityLabel="Open lead"
            >
              <Text style={styles.conversationKicker}>Chat</Text>
              <Text style={styles.conversationTitle} numberOfLines={1}>
                {selectedTitle ?? "Chat"}
              </Text>
            </TouchableOpacity>
          </View>
          <ChatThread
            embedded
            leadId={selectedLeadId}
            title={selectedTitle ?? "Chat"}
            workspaceId={workspaceId}
            onBack={closeThread}
            onOpenLead={onOpenLead}
            onKeyboardOpenChange={onKeyboardOpenChange}
          />
        </ConversationKeyboardFrame>
      ) : null}
    </View>
  );
}

function ChatInboxList({
  workspaceId,
  onSelect,
  onOpenWebTools,
  routeNotice,
  onRouteNoticeClear,
  reloadToken = 0,
  inboxEpoch = 0,
}: {
  workspaceId?: string;
  onSelect: (row: MobileChatsInboxRow) => void;
  onOpenWebTools?: () => void;
  routeNotice?: string | null;
  onRouteNoticeClear?: () => void;
  reloadToken?: number;
  inboxEpoch?: number;
}) {
  const visible = useVisibleScreen();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [rows, setRows] = useState<MobileChatsInboxRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [queryInput, setQueryInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [diagHint, setDiagHint] = useState<string | null>(null);
  const [richChatOpen, setRichChatOpen] = useState(false);
  const fetchGenRef = useRef(0);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  useEffect(() => {
    const handle = setTimeout(() => {
      setDebouncedQ(queryInput.trim());
    }, 300);
    return () => clearTimeout(handle);
  }, [queryInput]);

  const loadList = useCallback(
    async (opts?: { cursor?: string | null; soft?: boolean; force?: boolean }) => {
      if (!workspaceId) return;
      const cursor = opts?.cursor ?? null;
      const isMore = Boolean(cursor);
      const gen = ++fetchGenRef.current;

      if (!isMore && !opts?.force && !opts?.soft) {
        const cached = getChatsInboxCache({
          workspaceId,
          filter,
          q: debouncedQ,
        });
        if (cached) {
          setRows(cached.rows);
          setHasMore(cached.hasMore);
          setNextCursor(cached.nextCursor);
          setError(null);
          setDiagHint(null);
          setLoading(false);
          return;
        }
      }

      if (isMore) setLoadingMore(true);
      else if (!opts?.soft && rowsRef.current.length === 0) {
        setLoading(true);
        setError(null);
        setDiagHint(null);
      } else {
        setRefreshing(true);
        if (!isMore) {
          setError(null);
          setDiagHint(null);
        }
      }

      const qs = buildChatsInboxQuery({
        q: debouncedQ || undefined,
        filter,
        cursor,
      });

      const snap = mobileAuthController.getSnapshot();
      const tokenInspect = inspectAccessTokenClaims(snap.tokens?.accessToken);
      const diagBase = {
        requestAttempted: true as const,
        accessTokenPresent: tokenInspect.present,
        tokenType: tokenInspect.type,
        workspaceIdPresent: tokenInspect.workspaceIdPresent,
        role: tokenInspect.role,
        tokenExpiryState: tokenInspect.expiryState,
        initialHttpStatus: null as number | null,
        refreshAttempted: false,
        refreshSucceeded: null as boolean | null,
        retryHttpStatus: null as number | null,
        serverCode: null as string | null,
        serverMessage: null as string | null,
        unwrapSucceeded: null as boolean | null,
        diagClass: "UNKNOWN" as const,
      };

      const res = await mobileApiClient.get<unknown>(`/conversations${qs}`, {
        cache: opts?.force ? "reload" : "default",
      });
      if (gen !== fetchGenRef.current) return;

      if (
        !workspaceId ||
        !mobileApiClient.workspaceStill(workspaceId) ||
        (!res.ok && res.message === MobileApiClient.staleSessionMessage)
      ) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        return;
      }
      if (!res.ok) {
        if (!isMore) {
          const details =
            res.details && typeof res.details === "object"
              ? (res.details as Record<string, unknown>)
              : null;
          const status =
            typeof details?.status === "number"
              ? details.status
              : res.code === "AUTH_REQUIRED"
                ? 401
                : res.code === "WORKSPACE_FORBIDDEN" || res.code === "NOT_FOUND"
                  ? res.code === "NOT_FOUND"
                    ? 404
                    : 403
                  : res.code === "SERVER_ERROR"
                    ? 500
                    : null;
          const diag: ChatsRequestDiagnostic = {
            ...diagBase,
            initialHttpStatus: status,
            refreshAttempted: res.code === "AUTH_REQUIRED",
            refreshSucceeded:
              res.code === "AUTH_REQUIRED" ? false : null,
            serverCode: res.code,
            serverMessage: res.message,
            unwrapSucceeded: null,
            diagClass: classifyChatsFailure({
              httpStatus: status,
              code: res.code,
              network: res.code === "NETWORK_ERROR",
              timeout: res.code === "TIMEOUT",
            }),
          };
          void chatsDiagnosticLooksSafe(diag);
          if (isDevFlavor() && chatsDiagnosticLooksSafe(diag)) {
            console.warn("[chats-diag]", JSON.stringify(diag));
          }
          if (rowsRef.current.length === 0) {
            setError(formatChatsLoadError(diag));
            setDiagHint(
              isDevFlavor()
                ? `diag ${diag.diagClass} · token=${diag.accessTokenPresent ? "yes" : "no"} · type=${diag.tokenType ?? "?"} · wsClaim=${diag.workspaceIdPresent ? "yes" : "no"} · exp=${diag.tokenExpiryState}`
                : null,
            );
            setRows([]);
            setHasMore(false);
            setNextCursor(null);
          }
        }
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        return;
      }

      const data = unwrapChatsInboxList(res.data);
      if (!data) {
        if (!isMore) {
          const diag: ChatsRequestDiagnostic = {
            ...diagBase,
            initialHttpStatus: 200,
            serverCode: null,
            serverMessage: null,
            unwrapSucceeded: false,
            diagClass: "RESPONSE_SHAPE",
          };
          void chatsDiagnosticLooksSafe(diag);
          if (isDevFlavor() && chatsDiagnosticLooksSafe(diag)) {
            console.warn("[chats-diag]", JSON.stringify(diag));
          }
          if (rowsRef.current.length === 0) {
            setError(formatChatsLoadError(diag));
            setDiagHint(isDevFlavor() ? "diag RESPONSE_SHAPE · unwrap failed" : null);
            setRows([]);
          }
        }
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        return;
      }

      setRows((prev) =>
        isMore ? mergeRows(prev, data.conversations) : data.conversations,
      );
      setHasMore(data.page.hasMore);
      setNextCursor(data.page.nextCursor);
      setError(null);
      setDiagHint(null);
      if (!isMore) {
        setChatsInboxCache({
          workspaceId,
          rows: data.conversations,
          nextCursor: data.page.nextCursor,
          hasMore: data.page.hasMore,
          filter,
          q: debouncedQ,
        });
      }
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    },
    [debouncedQ, filter, workspaceId],
  );

  useEffect(() => {
    if (!reloadToken) return;
    void loadList({ force: true });
  }, [reloadToken, loadList]);

  useEffect(() => {
    if (!workspaceId) {
      setRows([]);
      setLoading(false);
      return;
    }
    void loadList();
  }, [workspaceId, loadList]);

  useEffect(() => {
    if (!inboxEpoch) return;
    void loadList({ soft: true, force: true });
  }, [inboxEpoch, loadList]);

  useEffect(() => {
    return subscribeAppResume(() => {
      if (!visibleRef.current) return;
      void loadList({ soft: true });
    });
  }, [loadList]);

  return (
    <View style={styles.root}>
      {routeNotice ? (
        <View style={styles.routeNotice}>
          <Text style={styles.routeNoticeText}>{routeNotice}</Text>
          <TouchableOpacity
            onPress={onRouteNoticeClear}
            accessibilityRole="button"
            accessibilityLabel="Dismiss conversation notice"
          >
            <Text style={styles.routeNoticeDismiss}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      <WebWorkflowSheet
        visible={richChatOpen}
        title="Rich messages"
        choices={[
          {
            id: "chats",
            label: "Play voice, react, and upload attachments",
            detail:
              "This chat already shows replies, reaction counts, voice length, listing cards, and delivery time. Playback, reaction taps, attachment upload, and server search stay on the website chat.",
          },
        ]}
        onClose={() => setRichChatOpen(false)}
        onChoose={() => {
          setRichChatOpen(false);
          onOpenWebTools?.();
        }}
      />
      <View style={styles.topBar}>
        <Text style={styles.topTitle}>Chats</Text>
      </View>

      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, email, or phone"
            placeholderTextColor="#94A3B8"
            value={queryInput}
            onChangeText={setQueryInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {queryInput.length > 0 ? (
            <TouchableOpacity
              onPress={() => setQueryInput("")}
              style={styles.clearBtn}
            >
              <Text style={styles.clearBtnText}>✕</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View style={styles.filterRow}>
        <FilterChip
          label="All"
          active={filter === "all"}
          onPress={() => setFilter("all")}
        />
        {onOpenWebTools ? (
          <FilterChip label="Rich messages" active={false} onPress={() => setRichChatOpen(true)} />
        ) : null}
        <FilterChip
          label="Unread"
          active={filter === "unread"}
          onPress={() => setFilter("unread")}
        />
      </View>

      {loading && rows.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#0F766E" />
        </View>
      ) : error && rows.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>{error}</Text>
          {isDevFlavor() && diagHint ? (
            <Text style={styles.diagHint} selectable>
              {diagHint}
            </Text>
          ) : null}
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => {
              if (workspaceId) clearChatsInboxCache(workspaceId);
              void loadList({ force: true });
            }}
          >
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.conversationId}
          extraData={`${filter}:${loadingMore}`}
          contentContainerStyle={
            rows.length === 0 ? styles.emptyList : styles.listContent
          }
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={7}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                if (workspaceId) clearChatsInboxCache(workspaceId);
                void loadList({ soft: true, force: true });
              }}
              tintColor="#0F766E"
            />
          }
          ListEmptyComponent={
            <View style={styles.centerBox}>
              <Text style={styles.emptyTitle}>
                {filter === "unread" ? "No unread chats" : "No chats yet"}
              </Text>
              <Text style={styles.muted}>
                Customer conversations for this workspace appear here.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.row}
                activeOpacity={0.7}
                onPress={() => onSelect(item)}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {chatsInboxInitials(item.lead.displayName || "L")}
                  </Text>
                </View>
                <View style={styles.rowBody}>
                  <View style={styles.rowTop}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {item.lead.displayName || "Lead"}
                    </Text>
                    <Text style={styles.rowTime}>
                      {formatChatsInboxTime(item.lastMessageAt)}
                    </Text>
                  </View>
                  <View style={styles.rowBottom}>
                    <Text
                      style={[
                        styles.rowPreview,
                        item.unread.count > 0 && styles.rowPreviewUnread,
                      ]}
                      numberOfLines={1}
                    >
                      {item.latestMessage?.preview?.trim() || "No messages yet"}
                    </Text>
                    {item.unread.count > 0 ? (
                      <View style={styles.unreadBadge}>
                        <Text style={styles.unreadBadgeText}>
                          {item.unread.count > 99 ? "99+" : item.unread.count}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </TouchableOpacity>
          )}
          ListFooterComponent={
            hasMore && nextCursor ? (
              <TouchableOpacity
                style={styles.loadMoreBtn}
                disabled={loadingMore}
                onPress={() => void loadList({ cursor: nextCursor })}
              >
                <Text style={styles.loadMoreText}>
                  {loadingMore ? "Loading…" : "Load more"}
                </Text>
              </TouchableOpacity>
            ) : null
          }
        />
      )}
    </View>
  );
}

export function ChatListingDetail({
  listing,
  visible,
  workspaceId,
  onClose,
}: {
  listing: MobileListingCard | null;
  visible: boolean;
  workspaceId?: string;
  onClose: () => void;
}) {
  const saved = usePropertySavedListings(workspaceId);
  return (
    <PropertyDetailModal
      visible={visible}
      preview={listing}
      workspaceId={workspaceId}
      saved={listing ? saved.isSaved(listing.mlsNumber) : false}
      savedPending={listing != null && saved.pendingMls === listing.mlsNumber}
      onClose={onClose}
      onToggleShortlist={(mls) => {
        void saved.toggleSaved(mls);
      }}
      onSavedChange={saved.setSavedLocal}
    />
  );
}

export function ChatThread({
  leadId,
  title,
  workspaceId,
  onBack,
  onOpenLead,
  onOpenListing,
  embedded = false,
}: {
  leadId: string;
  title: string;
  workspaceId?: string;
  onBack: () => void;
  onOpenLead?: (leadId: string) => void;
  onOpenListing?: (share: ChatListingShareView) => void;
  onKeyboardOpenChange?: (open: boolean) => void;
  /** Parent already draws the close bar. */
  embedded?: boolean;
}) {
  const visible = useVisibleScreen();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const [panel, setPanel] = useState<MobileChatPanel | null>(null);
  const [typingAt, setTypingAt] = useState<number | null>(null);
  const [voiceProgress, setVoiceProgress] = useState<{
    messageId: string;
    positionMs: number;
    durationMs: number;
  } | null>(null);
  const [recording, setRecording] = useState(false);
  const [pendingVoice, setPendingVoice] = useState<{ path: string; durationMs: number } | null>(null);
  const [voiceBusyId, setVoiceBusyId] = useState<string | null>(null);
  const [recordLabel, setRecordLabel] = useState("0:00");
  const [serverHits, setServerHits] = useState<Array<{ id: string; body: string }>>([]);
  const typingSentAt = useRef(0);
  const playingId = useRef<string | null>(null);
  const voicePaused = useRef(false);
  const voiceSendLock = useRef(false);
  const [pausedMessageId, setPausedMessageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [threadQuery, setThreadQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const [tools, setTools] = useState<"none" | "emoji" | "replies" | "property">("none");
  const [channel, setChannel] = useState<"CHAT" | "SMS">("CHAT");
  const [replyTo, setReplyTo] = useState<MobileChatMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const composing = messageComposerBlocksPlayUpdate({
    draft,
    sending,
    recording,
    pendingVoice: pendingVoice != null,
    replying: replyTo != null,
  });
  useEffect(() => {
    setPlayUpdateBusy("chat", composing);
    return () => setPlayUpdateBusy("chat", false);
  }, [composing]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const markedReadRef = useRef<string | null>(null);

  const loadThread = useCallback(
    async (cursor?: string | null) => {
      if (!workspaceId) return;
      const isOlder = Boolean(cursor);
      const cached = peekConversationSession(workspaceId, leadId);
      if (isOlder) setLoadingOlder(true);
      else if (!cached) {
        setLoading(true);
        setError(null);
      }
      const qs = cursor
        ? `?cursor=${encodeURIComponent(cursor)}`
        : "";
      const requestKey = `${workspaceId}\n${leadId}\n${cursor ?? ""}`;
      const res = await beginConversationRequest(requestKey, () =>
        mobileApiClient.get<unknown>(
          `/leads/${encodeURIComponent(leadId)}/conversation${qs}`,
          isOlder ? undefined : { cache: "reload" },
        ),
      );
      if (!res.ok) {
        if (res.message === MobileApiClient.staleSessionMessage) {
          setLoading(false);
          setLoadingOlder(false);
          return;
        }
        if (!isOlder && !peekConversationSession(workspaceId, leadId)) {
          setError(
            res.code === "NOT_FOUND" || res.code === "WORKSPACE_FORBIDDEN"
              ? "This conversation isn't available."
              : res.message || "Couldn’t load conversation.",
          );
        }
        setLoading(false);
        setLoadingOlder(false);
        return;
      }
      const data = unwrapChatPanel(res.data);
      if (!data) {
        if (!isOlder && !peekConversationSession(workspaceId, leadId)) {
          setError("Couldn’t load conversation.");
        }
        setLoading(false);
        setLoadingOlder(false);
        return;
      }
      if (!isOlder) setTypingAt(Date.now());
      setPanel((prev) => {
        if (isOlder && prev) {
          const seen = new Set(prev.messages.map((m) => m.id));
          const older = data.messages.filter((m) => !seen.has(m.id));
          return {
            ...prev,
            messages: [...older, ...prev.messages],
            page: data.page,
          };
        }
        if (prev && prev.messages.length > 0) return mergeLatestConversation(prev, data);
        return data;
      });
      setError(null);
      setLoading(false);
      setLoadingOlder(false);
    },
    [leadId, workspaceId],
  );

  useEffect(() => {
    if (!visible) setKeyboardOpen(false);
  }, [visible]);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => {
      if (!visibleRef.current) return;
      setKeyboardOpen(true);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardOpen(false);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const refreshOpenThread = useCallback(async () => {
    if (!workspaceId) return;
    const res = await beginConversationRequest(`${workspaceId}\n${leadId}\n`, () =>
      mobileApiClient.get<unknown>(
        `/leads/${encodeURIComponent(leadId)}/conversation`,
        { cache: "reload" },
      ),
    );
    if (!res.ok) return;
    const data = unwrapChatPanel(res.data);
    if (!data) return;
    setPanel((prev) => {
      if (!prev) return data;
      const seen = new Set(prev.messages.map((row) => row.id));
      const incoming = data.messages.filter((row) => !seen.has(row.id));
      const nextRead = data.conversation.customerLastReadAt ?? null;
      const prevRead = prev.conversation.customerLastReadAt ?? null;
      const nextMs = nextRead ? Date.parse(nextRead) : Number.NaN;
      const prevMs = prevRead ? Date.parse(prevRead) : Number.NaN;
      const customerLastReadAt =
        Number.isFinite(nextMs) && (!Number.isFinite(prevMs) || nextMs >= prevMs)
          ? nextRead
          : prevRead;
      if (incoming.length === 0 && customerLastReadAt === prevRead) return prev;
      return {
        ...prev,
        conversation: {
          ...prev.conversation,
          customerLastReadAt,
        },
        messages: incoming.length > 0 ? [...prev.messages, ...incoming] : prev.messages,
      };
    });
  }, [leadId, workspaceId]);

  const openedLeadRef = useRef("");
  useLayoutEffect(() => {
    const token = `${workspaceId ?? ""}:${leadId}`;
    const leadChanged = openedLeadRef.current !== token;
    if (leadChanged) {
      openedLeadRef.current = token;
      markedReadRef.current = null;
      setTypingAt(null);
      setDraft("");
      setChannel("CHAT");
      setReplyTo(null);
      setSendError(null);
      setTools("none");
    }
    if (!workspaceId) {
      setPanel(null);
      setLoading(false);
      return;
    }
    const cached = peekConversationSession(workspaceId, leadId);
    if (!visible) {
      if (leadChanged) {
        setPanel(cached);
        setLoading(cached == null);
      }
      return;
    }
    if (cached) {
      setPanel((prev) => {
        if (!prev || leadChanged) return cached;
        if (prev === cached) return prev;
        return mergeLatestConversation(prev, cached);
      });
      setLoading(false);
      setError(null);
    } else if (leadChanged) {
      setPanel(null);
      setLoading(true);
    }
    if (leadChanged || !cached) void loadThread();
    else void refreshOpenThread();
  }, [leadId, loadThread, refreshOpenThread, visible, workspaceId]);

  useEffect(() => {
    if (!workspaceId || !panel) return;
    if (peekConversationSession(workspaceId, leadId) === panel) return;
    writeConversationSession(workspaceId, leadId, panel);
  }, [leadId, panel, workspaceId]);

  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => {
      if (!visibleRef.current) return;
      void refreshOpenThread();
    }, 6000);
    return () => clearInterval(timer);
  }, [refreshOpenThread, visible]);

  useEffect(() => {
    return subscribeAppResume(() => {
      if (!visibleRef.current) return;
      void refreshOpenThread();
    });
  }, [refreshOpenThread]);

  useEffect(() => {
    return () => {
      void NativeModules.HouzzatProVoice?.release?.();
    };
  }, [leadId]);

  useEffect(() => {
    if (!recording) {
      setRecordLabel("0:00");
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      const seconds = Math.min(120, Math.floor((Date.now() - started) / 1000));
      const minutes = Math.floor(seconds / 60);
      setRecordLabel(`${minutes}:${String(seconds % 60).padStart(2, "0")}`);
    }, 250);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    const native = NativeModules.HouzzatProVoice;
    if (!native) return;
    const events = new NativeEventEmitter(native);
    const sub = events.addListener("HouzzatProVoiceProgress", (event) => {
      const messageId = playingId.current;
      if (!messageId || !event || typeof event !== "object") return;
      const row = event as { positionMs?: number; durationMs?: number; ended?: boolean };
      if (row.ended) {
        playingId.current = null;
        voicePaused.current = false;
        setPausedMessageId(null);
        setVoiceProgress(null);
        return;
      }
      setVoiceProgress({
        messageId,
        positionMs: row.positionMs ?? 0,
        durationMs: row.durationMs ?? 0,
      });
    });
    return () => sub.remove();
  }, []);

  const toggleReaction = useCallback(async (messageId: string, key: string) => {
    const res = await mobileApiClient.post<{ data?: { reactions?: unknown } }>(
      `/leads/${encodeURIComponent(leadId)}/conversation/messages/${encodeURIComponent(messageId)}/reactions`,
      { key },
    );
    if (!res.ok || !res.data?.data?.reactions) return;
    const reactions = res.data.data.reactions;
    setPanel((prev) =>
      prev
        ? {
            ...prev,
            messages: prev.messages.map((message) =>
              message.id === messageId ? { ...message, reactions } : message,
            ),
          }
        : prev,
    );
  }, [leadId]);

  const playVoice = useCallback(async (messageId: string, attachmentId: string, speed = 1) => {
    const native = NativeModules.HouzzatProVoice;
    if (!native?.play || !native.writeCache) return;
    if (playingId.current === messageId) {
      if (voicePaused.current) {
        await native.resume();
        voicePaused.current = false;
        setPausedMessageId(null);
        if (native.setSpeed) await native.setSpeed(speed);
      } else {
        await native.pause();
        voicePaused.current = true;
        setPausedMessageId(messageId);
      }
      return;
    }
    setVoiceBusyId(messageId);
    const audio = await mobileApiClient.request<ArrayBuffer>(
      `/leads/${encodeURIComponent(leadId)}/conversation/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}/audio`,
      { method: "GET", binary: true, cache: "reload" },
    );
    if (!audio.ok || !(audio.data instanceof ArrayBuffer)) {
      setVoiceBusyId(null);
      setSendError("Couldn’t play this voice note.");
      return;
    }
    const bytes = new Uint8Array(audio.data);
    let binary = "";
    for (let index = 0; index < bytes.length; index += 1024) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 1024));
    }
    const path = await native.writeCache(btoa(binary), "m4a");
    voicePaused.current = false;
    setPausedMessageId(null);
    playingId.current = messageId;
    await native.play(path);
    if (native.setSpeed) await native.setSpeed(speed);
    setVoiceBusyId(null);
  }, [leadId]);

  const seekVoice = useCallback(async (messageId: string, attachmentId: string, positionMs: number) => {
    const native = NativeModules.HouzzatProVoice;
    if (!native?.seekTo) return;
    if (playingId.current !== messageId) {
      await playVoice(messageId, attachmentId, 1);
    }
    setVoiceProgress((current) => ({
      messageId,
      positionMs,
      durationMs: current?.messageId === messageId ? current.durationMs : 0,
    }));
    await native.seekTo(positionMs);
  }, [playVoice]);

  const changeVoiceSpeed = useCallback(async (messageId: string, speed: number) => {
    if (playingId.current !== messageId) return;
    await NativeModules.HouzzatProVoice?.setSpeed?.(speed);
  }, []);

  const startVoice = async () => {
    const native = NativeModules.HouzzatProVoice;
    if (!native?.startRecording || channel !== "CHAT") return;
    if (Platform.OS === "android") {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) return;
    }
    try {
      await native.startRecording();
    } catch {
      setSendError("Microphone access is needed to record a voice note.");
      return;
    }
    setRecording(true);
  };

  const uploadVoice = async (note: { path: string; durationMs: number }) => {
    if (sending) return;
    const native = NativeModules.HouzzatProVoice;
    if (!native?.readBase64) {
      setSendError("Couldn’t read the voice note.");
      return;
    }
    setSending(true);
    setSendError(null);
    let audio: Uint8Array;
    try {
      audio = base64ToBytes(await native.readBase64(note.path));
    } catch {
      setSending(false);
      setSendError("Couldn’t read the voice note.");
      return;
    }
    const uploadId = `vn${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    const packed = voiceMultipart({
      audio,
      durationMs: note.durationMs,
      uploadId,
      replyToMessageId: channel === "CHAT" ? replyTo?.id : null,
    });
    const res = await mobileApiClient.request<unknown>(
      `/leads/${encodeURIComponent(leadId)}/conversation/voice-notes`,
      {
        method: "POST",
        headers: { "Content-Type": packed.contentType },
        body: packed.bytes.buffer.slice(
          packed.bytes.byteOffset,
          packed.bytes.byteOffset + packed.bytes.byteLength,
        ) as ArrayBuffer,
        timeoutMs: 30000,
      },
    );
    setSending(false);
    const message = res.ok ? unwrapChatSentMessage(res.data) : null;
    if (!res.ok || !message) {
      setSendError(
        res.ok
          ? "Couldn’t send the voice note."
          : res.message || "Couldn’t send the voice note.",
      );
      return;
    }
    setPendingVoice(null);
    setReplyTo(null);
    await NativeModules.HouzzatProVoice?.discard?.(note.path);
    setPanel((prev) => {
      if (!prev) return prev;
      if (prev.messages.some((row) => row.id === message.id)) return prev;
      return {
        ...prev,
        messages: [...prev.messages, message],
        conversation: {
          ...prev.conversation,
          lastMessageAt: message.createdAt,
        },
      };
    });
  };

  const sendVoice = async () => {
    const native = NativeModules.HouzzatProVoice;
    if (!native?.stopRecording || sending || voiceSendLock.current) return;
    voiceSendLock.current = true;
    try {
    let recorded: { path?: string; durationMs?: number; byteSize?: number } | null = null;
    try {
      recorded = await native.stopRecording();
    } catch {
      setSendError("Couldn’t finish the recording.");
      return;
    }
    setRecording(false);
    if (!recorded?.path) {
      setSendError("Couldn’t finish the recording.");
      return;
    }
    const durationMs = Math.round(recorded.durationMs ?? 0);
    if (typeof recorded.byteSize === "number" && recorded.byteSize > 5 * 1024 * 1024) {
      await native.discard?.(recorded.path);
      setSendError("Voice note must be 5 MB or smaller.");
      return;
    }
    if (durationMs < 400) {
      await native.discard?.(recorded.path);
      setSendError("Hold a little longer, then send.");
      return;
    }
    const note = { path: recorded.path, durationMs };
    setPendingVoice(note);
    await uploadVoice(note);
    } finally {
      voiceSendLock.current = false;
    }
  };

  const onDraftChange = (value: string) => {
    setDraft(value);
    if (channel !== "CHAT") return;
    const now = Date.now();
    if (now - typingSentAt.current < 3000) return;
    typingSentAt.current = now;
    void mobileApiClient.post(
      `/leads/${encodeURIComponent(leadId)}/conversation/typing`,
      { active: value.trim().length > 0 },
    );
  };

  useEffect(() => {
    if (!panel || markedReadRef.current === leadId) return;
    if (!panel.viewer.canMarkRead || panel.unread.count <= 0) return;
    markedReadRef.current = leadId;
    void mobileApiClient
      .post(`/leads/${encodeURIComponent(leadId)}/conversation/read`)
      .then((res) => {
        if (res.ok) {
          setPanel((prev) =>
            prev
              ? {
                  ...prev,
                  unread: {
                    ...prev.unread,
                    count: 0,
                    dividerMessageId: null,
                  },
                }
              : prev,
          );
        }
      });
  }, [panel, leadId]);

  const canSend = Boolean(panel?.viewer.canMarkRead);
  const smsEnabled = panel?.smsSend?.enabled === true;
  const canSubmit =
    canSend &&
    !sending &&
    draft.trim().length > 0 &&
    draft.trim().length <= 4000 &&
    (channel !== "SMS" || smsEnabled);

  async function postChatBody(body: string, nextChannel: "CHAT" | "SMS" = channel) {
    setSending(true);
    setSendError(null);
    const res = await mobileApiClient.post<unknown>(
      `/leads/${encodeURIComponent(leadId)}/conversation/messages`,
      {
        body,
        channel: nextChannel,
        ...(replyTo && nextChannel === "CHAT" ? { replyToMessageId: replyTo.id } : {}),
      },
    );
    setSending(false);
    if (!res.ok) {
      setSendError(res.message || "Failed to send.");
      return;
    }
    const message = unwrapChatSentMessage(res.data);
    setDraft("");
    setReplyTo(null);
    if (message) {
      setPanel((prev) => {
        if (!prev) return prev;
        if (prev.messages.some((m) => m.id === message.id)) return prev;
        return {
          ...prev,
          messages: [...prev.messages, message],
          conversation: {
            ...prev.conversation,
            lastMessageAt: message.createdAt,
          },
          unread: {
            ...prev.unread,
            count: 0,
            dividerMessageId: null,
          },
        };
      });
    } else {
      void loadThread();
    }
  }

  async function handleSend() {
    if (!canSubmit) return;
    pinBottom.current = true;
    await postChatBody(draft.trim(), channel);
  }

  async function sendProperty(listing: MobileListingCard) {
    if (!canSend || sending || channel !== "CHAT") return;
    pinBottom.current = true;
    setSending(true);
    setSendError(null);
    const res = await mobileApiClient.post<unknown>(
      `/leads/${encodeURIComponent(leadId)}/conversation/listing-share`,
      {
        mlsNumber: listing.mlsNumber,
        idempotencyKey: `m-${listing.mlsNumber}-${Date.now()}`,
      },
    );
    setSending(false);
    const message = res.ok ? unwrapChatSentMessage(res.data) : null;
    if (!res.ok || !message) {
      setSendError(
        res.ok
          ? "Couldn’t send the property card."
          : res.message || "Couldn’t send the property card.",
      );
      return;
    }
    setTools("none");
    if (message) {
      setPanel((prev) => {
        if (!prev) return prev;
        if (prev.messages.some((row) => row.id === message.id)) return prev;
        return {
          ...prev,
          messages: [...prev.messages, message],
          conversation: {
            ...prev.conversation,
            lastMessageAt: message.createdAt,
          },
        };
      });
      return;
    }
    void loadThread();
  }

  const threadMessages = messagesMatchingQuery(panel?.messages ?? [], threadQuery);
  const threadRows = threadMessages.map((message, index) => ({
    message,
    showDay: shouldShowChatDaySeparator({
      previousCreatedAt: index > 0 ? threadMessages[index - 1]?.createdAt ?? null : null,
      currentCreatedAt: message.createdAt,
    }),
  }));
  const visibleRows = [...threadRows].reverse();
  const listRef = useRef<{
    scrollToOffset: (options: { offset: number; animated?: boolean }) => void;
  } | null>(null);
  const pinBottom = useRef(true);

  const latestMessageId = threadMessages[threadMessages.length - 1]?.id ?? "";
  useEffect(() => {
    if (!latestMessageId || !pinBottom.current) return;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [latestMessageId]);

  useEffect(() => {
    if (!keyboardOpen || !pinBottom.current) return;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [keyboardOpen]);
  const navInset = embedded ? Math.min(insets.bottom, 12) : 0;
  const composerBottom = keyboardOpen ? 6 : 8 + navInset;
  const showMic =
    channel === "CHAT" &&
    !recording &&
    draft.trim().length === 0 &&
    Boolean(NativeModules.HouzzatProVoice);

  function searchAllMessages() {
    const query = threadQuery.trim();
    if (query.length < 1) return;
    void mobileApiClient
      .get<{ data?: { hits?: Array<{ id?: string; body?: string }> } }>(
        `/leads/${encodeURIComponent(leadId)}/conversation/search?q=${encodeURIComponent(query)}`,
        { cache: "reload" },
      )
      .then((res) => {
        const rows = res.ok ? res.data?.data?.hits ?? [] : [];
        setServerHits(
          rows
            .filter((row) => typeof row.id === "string")
            .map((row) => ({ id: row.id as string, body: row.body ?? "" })),
        );
      });
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
    >
      <View style={styles.threadFrame}>
      {embedded ? null : (
      <View style={styles.threadTopBar}>
        <TouchableOpacity
          onPress={onBack}
          activeOpacity={0.75}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.threadTitleWrap}
          activeOpacity={onOpenLead ? 0.7 : 1}
          onPress={() => onOpenLead?.(leadId)}
          disabled={!onOpenLead}
        >
          <Text style={styles.topTitle} numberOfLines={1}>
            {title}
          </Text>
        </TouchableOpacity>
        <View style={styles.topSpacer} />
      </View>
      )}

      <View style={styles.threadSearchBar}>
        {searchOpen ? (
          <View style={styles.searchOpen}>
            <View style={styles.searchFieldRow}>
              <TextInput
                style={styles.threadSearchInput}
                placeholder="Search messages"
                placeholderTextColor="#94A3B8"
                value={threadQuery}
                onChangeText={setThreadQuery}
                onSubmitEditing={searchAllMessages}
                autoFocus
                returnKeyType="search"
              />
              <TouchableOpacity
                onPress={searchAllMessages}
                accessibilityRole="button"
                accessibilityLabel="Search all messages"
              >
                <Text style={styles.searchAction}>Search</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setSearchOpen(false);
                  setThreadQuery("");
                  setServerHits([]);
                }}
                accessibilityRole="button"
                accessibilityLabel="Close search"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.searchClose}>✕</Text>
              </TouchableOpacity>
            </View>
            {serverHits.slice(0, 6).map((hit) => (
              <TouchableOpacity
                key={hit.id}
                onPress={() => setThreadQuery(hit.body)}
              >
                <Text style={styles.searchHit} numberOfLines={2}>{hit.body}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : (
          <View style={styles.searchIconRow}>
            <TouchableOpacity
              onPress={() => setSearchOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Search conversation"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.searchIconBtn}
            >
              <ChatSearchMark />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {loading && !panel ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#0F766E" />
        </View>
      ) : error && !panel ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={() => void loadThread()}
          >
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <PeerTypingNotice
            active={panel?.peerTyping === true}
            receivedAt={typingAt}
          />
          <FlatList
            ref={listRef as never}
            inverted
            style={styles.threadList}
            contentContainerStyle={styles.threadContent}
            data={visibleRows}
            onContentSizeChange={() => {
              if (!pinBottom.current) return;
              listRef.current?.scrollToOffset({ offset: 0, animated: false });
            }}
            onScrollBeginDrag={() => {
              pinBottom.current = false;
            }}
            onScroll={(event) => {
              const native = event.nativeEvent as {
                contentOffset?: { y?: number };
              };
              if ((native.contentOffset?.y ?? 0) < 80) pinBottom.current = true;
            }}
            scrollEventThrottle={64}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item) => item.message.id}
            extraData={`${threadQuery}:${voiceProgress?.messageId ?? ""}:${voiceProgress?.positionMs ?? ""}:${pausedMessageId ?? ""}:${voiceBusyId ?? ""}:${panel?.conversation.customerLastReadAt ?? ""}`}
            initialNumToRender={20}
            maxToRenderPerBatch={12}
            windowSize={9}
            ListFooterComponent={
              <>
                {panel?.page.hasMore ? (
                  <TouchableOpacity
                    style={styles.loadOlderBtn}
                    disabled={loadingOlder}
                    onPress={() => {
                      if (panel.page.nextCursor) {
                        void loadThread(panel.page.nextCursor);
                      }
                    }}
                  >
                    <Text style={styles.loadOlderText}>
                      {loadingOlder ? "Loading…" : "Load earlier messages"}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {threadQuery.trim() ? (
                  <Text style={styles.muted}>
                    Showing loaded messages that match. Search looks through the whole conversation.
                  </Text>
                ) : null}
              </>
            }
            ListEmptyComponent={
              <View style={styles.centerBox}>
                <Text style={styles.muted}>
                  {threadQuery.trim() ? "No loaded message matches." : "No messages yet."}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              return (
                <View style={styles.messageInset}>
                  {item.showDay ? <ChatDaySeparator createdAt={item.message.createdAt} /> : null}
                  <ChatMessageBubble
                    message={item.message}
                    onToggleReaction={toggleReaction}
                    onReply={(target) => {
                      if (channel !== "CHAT") return;
                      setReplyTo(target);
                    }}
                    onOpenListing={onOpenListing}
                    onPlayVoice={NativeModules.HouzzatProVoice ? playVoice : undefined}
                    onSeekVoice={NativeModules.HouzzatProVoice ? seekVoice : undefined}
                    onVoiceSpeed={NativeModules.HouzzatProVoice ? changeVoiceSpeed : undefined}
                    voiceProgress={voiceProgress?.messageId === item.message.id ? voiceProgress : null}
                    voicePaused={pausedMessageId === item.message.id}
                    voiceBusy={voiceBusyId === item.message.id}
                    peerLastReadAt={panel?.conversation.customerLastReadAt ?? null}
                  />
                </View>
              );
            }}
          />

          {canSend ? (
            <View style={[styles.composer, { paddingBottom: composerBottom }]}>
              <View style={styles.channelToggle}>
                <TouchableOpacity
                  style={[styles.channelBtn, channel === "CHAT" && styles.channelBtnOn]}
                  onPress={() => setChannel("CHAT")}
                  accessibilityRole="button"
                  accessibilityLabel="Chat"
                >
                  <Text style={[styles.channelBtnText, channel === "CHAT" && styles.channelBtnTextOn]}>Chat</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.channelBtn, channel === "SMS" && styles.channelBtnOn]}
                  onPress={() => setChannel("SMS")}
                  accessibilityRole="button"
                  accessibilityLabel="SMS"
                >
                  <Text style={[styles.channelBtnText, channel === "SMS" && styles.channelBtnTextOn]}>SMS</Text>
                </TouchableOpacity>
              </View>
              {channel === "SMS" && !smsEnabled ? (
                <Text style={styles.smsHint}>
                  SMS unavailable
                  {panel?.smsSend?.reason
                    ? ` · ${panel.smsSend.reason}`
                    : ""}
                </Text>
              ) : null}
              {tools === "emoji" ? (
                <View style={styles.emojiRow}>
                  {CHAT_EMOJI.map((emoji) => (
                    <ComposerEmoji
                      key={emoji}
                      emoji={emoji}
                      onPick={(picked) => setDraft((current) => `${current}${picked}`)}
                    />
                  ))}
                </View>
              ) : null}
              {tools === "replies" && channel === "CHAT" ? (
                <View style={styles.auxPanel}>
                  <TouchableOpacity
                    onPress={() => setTools("none")}
                    accessibilityRole="button"
                    accessibilityLabel="Close quick replies"
                    style={styles.auxClose}
                  >
                    <Text style={styles.searchClose}>Close</Text>
                  </TouchableOpacity>
                  <ChatQuickReplyPanel
                    endpoint="/quick-replies"
                    onInsert={(text) => {
                      if (draft.length + text.length + 1 > 4000) return false;
                      setDraft((current) => current.trim() ? `${current.trimEnd()}\n${text}` : text);
                      setTools("none");
                      return true;
                    }}
                  />
                </View>
              ) : null}
              {tools === "property" && channel === "CHAT" ? (
                <View style={styles.auxPanel}>
                  <TouchableOpacity
                    onPress={() => setTools("none")}
                    accessibilityRole="button"
                    accessibilityLabel="Close listing share"
                    style={styles.auxClose}
                  >
                    <Text style={styles.searchClose}>Close</Text>
                  </TouchableOpacity>
                  <ChatPropertySuggest
                    sending={sending}
                    error={sendError}
                    onSend={(listing) => void sendProperty(listing)}
                  />
                </View>
              ) : null}
              {replyTo && channel === "CHAT" ? (
                <View style={styles.replyBar}>
                  <View style={styles.replyCopy}>
                    <Text style={styles.replyName} numberOfLines={1}>
                      Replying to {replyTo.senderKind === "AGENT" ? "You" : replyTo.senderName || "Message"}
                    </Text>
                    <Text style={styles.replyBody} numberOfLines={1}>
                      {replyTo.body?.trim() || "Message"}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setReplyTo(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel reply"
                  >
                    <Text style={styles.searchClose}>✕</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
              {recording ? (
                <View style={styles.pill}>
                  <Text style={styles.recordLabel}>Recording {recordLabel}</Text>
                  <TouchableOpacity
                    onPress={() => {
                      void NativeModules.HouzzatProVoice?.cancelRecording();
                      setRecording(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel recording"
                    style={styles.recordCancel}
                  >
                    <Text style={styles.searchAction}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.micBtn}
                    onPress={() => void sendVoice()}
                    accessibilityRole="button"
                    accessibilityLabel="Send voice note"
                  >
                    <ChatSendMark />
                  </TouchableOpacity>
                </View>
              ) : pendingVoice ? (
                <View style={styles.pill}>
                  <Text style={styles.recordLabel}>
                    {sending
                      ? "Sending voice note…"
                      : `Voice note ${formatVoiceDuration(pendingVoice.durationMs) ?? ""}`}
                  </Text>
                  <TouchableOpacity
                    disabled={sending}
                    onPress={() => {
                      void NativeModules.HouzzatProVoice?.discard?.(pendingVoice.path);
                      setPendingVoice(null);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel voice note"
                    style={styles.recordCancel}
                  >
                    <Text style={styles.searchAction}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.micBtn}
                    disabled={sending}
                    onPress={() => void uploadVoice(pendingVoice)}
                    accessibilityRole="button"
                    accessibilityLabel="Send voice note"
                  >
                    {sending ? <Text style={styles.micBusy}>…</Text> : <ChatSendMark />}
                  </TouchableOpacity>
                </View>
              ) : (
              <View style={styles.pill}>
                <TouchableOpacity
                  style={styles.toolBtn}
                  onPress={() => setTools((current) => current === "emoji" ? "none" : "emoji")}
                  accessibilityRole="button"
                  accessibilityLabel="Emoji"
                >
                  <ChatEmojiMark color={tools === "emoji" ? "#0F6B4C" : "#5B7A6C"} />
                </TouchableOpacity>
                {channel === "CHAT" ? (
                  <TouchableOpacity
                    style={styles.toolBtn}
                    onPress={() => setTools((current) => current === "replies" ? "none" : "replies")}
                    accessibilityRole="button"
                    accessibilityLabel="Quick replies"
                  >
                    <ChatBookmarkMark color={tools === "replies" ? "#0F6B4C" : "#5B7A6C"} />
                  </TouchableOpacity>
                ) : null}
                {channel === "CHAT" ? (
                  <TouchableOpacity
                    style={styles.toolBtn}
                    onPress={() => setTools((current) => current === "property" ? "none" : "property")}
                    accessibilityRole="button"
                    accessibilityLabel="Property link"
                  >
                    <ChatHouseMark color={tools === "property" ? "#0F6B4C" : "#5B7A6C"} />
                  </TouchableOpacity>
                ) : null}
                <TextInput
                  style={styles.pillInput}
                  placeholder={
                    channel === "SMS" ? "Write an SMS…" : "Write a message…"
                  }
                  placeholderTextColor="#94A3B8"
                  value={draft}
                  onChangeText={onDraftChange}
                  onFocus={() => {
                    if (!pinBottom.current) return;
                    listRef.current?.scrollToOffset({ offset: 0, animated: false });
                  }}
                  onBlur={() => {
                    if (channel !== "CHAT") return;
                    typingSentAt.current = Date.now();
                    void mobileApiClient.post(
                      `/leads/${encodeURIComponent(leadId)}/conversation/typing`,
                      { active: false },
                    );
                  }}
                  multiline
                  textAlignVertical="center"
                  maxLength={4000}
                />
                <TouchableOpacity
                  style={[
                    styles.micBtn,
                    !showMic && !canSubmit && styles.sendBtnDisabled,
                  ]}
                  disabled={!showMic && !canSubmit}
                  onPress={() => {
                    if (showMic) void startVoice();
                    else void handleSend();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={showMic ? "Record voice note" : "Send"}
                >
                  {sending ? (
                    <Text style={styles.micBusy}>…</Text>
                  ) : showMic ? (
                    <ChatMicMark />
                  ) : (
                    <ChatSendMark />
                  )}
                </TouchableOpacity>
              </View>
              )}
              {sendError && tools !== "property" ? (
                <Text style={styles.sendError}>{sendError}</Text>
              ) : null}
            </View>
          ) : (
            <View style={[styles.composerLocked, { paddingBottom: composerBottom }]}>
              <Text style={styles.muted}>
                Only the assigned agent can send in this conversation.
              </Text>
            </View>
          )}
        </>
      )}
      </View>
    </KeyboardAvoidingView>
  );
}

function ComposerEmoji({
  emoji,
  onPick,
}: {
  emoji: string;
  onPick: (emoji: string) => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  return (
    <TouchableOpacity
      activeOpacity={1}
      onPress={() => {
        scale.setValue(0.72);
        Animated.timing(scale, {
          toValue: 1,
          duration: 180,
          useNativeDriver: false,
        }).start();
        onPick(emoji);
      }}
      accessibilityRole="button"
      accessibilityLabel={`Insert ${emoji}`}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Text style={styles.emojiText}>{emoji}</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[styles.filterChip, active && styles.filterChipActive]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      <Text
        style={[
          styles.filterChipText,
          active && styles.filterChipTextActive,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

function mergeRows(
  prev: MobileChatsInboxRow[],
  next: MobileChatsInboxRow[],
): MobileChatsInboxRow[] {
  const seen = new Set(prev.map((r) => r.conversationId));
  return [...prev, ...next.filter((r) => !seen.has(r.conversationId))];
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#F5F7FA",
  },
  threadFrame: {
    flex: 1,
  },
  conversationHeader: {
    backgroundColor: "#1E2A38",
    paddingTop: Platform.OS === "android" ? Math.max(StatusBar.currentHeight || 0, 42) + 4 : 8,
    paddingBottom: 8,
    paddingHorizontal: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  conversationBack: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  conversationBackText: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "600",
  },
  conversationTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  conversationKicker: {
    color: "#94A3B8",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  conversationTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  auxPanel: {
    maxHeight: 200,
  },
  auxClose: {
    alignSelf: "flex-end",
    paddingHorizontal: 8,
    paddingBottom: 4,
  },
  routeNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#FEF3C7",
  },
  routeNoticeText: {
    flex: 1,
    fontSize: 13,
    color: "#92400E",
  },
  routeNoticeDismiss: {
    fontSize: 13,
    fontWeight: "700",
    color: "#92400E",
  },
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  threadTopBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    gap: 8,
  },
  topTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1E2A38",
  },
  threadTitleWrap: {
    flex: 1,
  },
  topSpacer: {
    width: 56,
  },
  backText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#0F766E",
    width: 56,
  },
  searchContainer: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: "#FFFFFF",
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F1F5F9",
    borderRadius: 10,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  searchIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    paddingVertical: Platform.OS === "ios" ? 10 : 8,
    fontSize: 14,
    color: "#1E2A38",
  },
  clearBtn: {
    padding: 6,
  },
  clearBtnText: {
    color: "#94A3B8",
    fontSize: 12,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  filterChip: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#FFFFFF",
  },
  filterChipActive: {
    borderColor: "#0F766E",
    backgroundColor: "#ECFDF5",
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#64748B",
  },
  filterChipTextActive: {
    color: "#0F766E",
  },
  listContent: {
    paddingBottom: 24,
  },
  emptyList: {
    flexGrow: 1,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1E2A38",
  },
  muted: {
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
  },
  errorText: {
    fontSize: 14,
    color: "#B91C1C",
    textAlign: "center",
  },
  diagHint: {
    fontSize: 11,
    color: "#64748B",
    textAlign: "center",
    marginTop: 4,
  },
  retryBtn: {
    marginTop: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
  },
  retryText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1E2A38",
  },
  row: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#334155",
  },
  rowBody: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rowName: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: "#1E2A38",
  },
  rowTime: {
    fontSize: 11,
    color: "#94A3B8",
  },
  rowBottom: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rowPreview: {
    flex: 1,
    fontSize: 13,
    color: "#64748B",
  },
  rowPreviewUnread: {
    color: "#1E2A38",
    fontWeight: "600",
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#0F766E",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  unreadBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  loadMoreBtn: {
    alignItems: "center",
    paddingVertical: 14,
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#0F766E",
  },
  threadList: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  threadSearchBar: {
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E6F0EA",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  searchIconRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
  searchIconBtn: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  searchOpen: {
    gap: 6,
  },
  searchFieldRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  threadSearchInput: {
    flex: 1,
    minHeight: 36,
    borderWidth: 1,
    borderColor: "#D7E8DF",
    borderRadius: 10,
    paddingHorizontal: 10,
    fontSize: 14,
    color: "#12241C",
    backgroundColor: "#F7FBFA",
  },
  searchAction: {
    color: "#0F6B4C",
    fontSize: 13,
    fontWeight: "700",
  },
  searchClose: {
    color: "#64748B",
    fontSize: 16,
    fontWeight: "600",
  },
  searchHit: {
    fontSize: 13,
    color: "#12241C",
    paddingVertical: 4,
  },
  threadContent: {
    paddingVertical: 12,
  },
  messageInset: {
    width: "100%",
    paddingHorizontal: 18,
    alignItems: "stretch",
  },
  loadOlderBtn: {
    alignItems: "center",
    paddingVertical: 8,
    marginBottom: 8,
  },
  loadOlderText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#0F766E",
  },
  bubbleWrap: {
    marginBottom: 8,
    flexDirection: "row",
  },
  bubbleWrapAgent: {
    justifyContent: "flex-end",
  },
  bubbleWrapCustomer: {
    justifyContent: "flex-start",
  },
  bubble: {
    maxWidth: "82%",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bubbleAgent: {
    backgroundColor: "#0F766E",
    borderBottomRightRadius: 4,
  },
  bubbleCustomer: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderBottomLeftRadius: 4,
  },
  bubbleSender: {
    fontSize: 11,
    fontWeight: "600",
    color: "#64748B",
    marginBottom: 2,
  },
  bubbleBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  bubbleBodyAgent: {
    color: "#FFFFFF",
  },
  bubbleBodyCustomer: {
    color: "#1E2A38",
  },
  bubbleDeleted: {
    fontStyle: "italic",
    opacity: 0.8,
  },
  bubbleMeta: {
    marginTop: 4,
    fontSize: 10,
  },
  bubbleMetaAgent: {
    color: "rgba(255,255,255,0.75)",
    textAlign: "right",
  },
  bubbleMetaCustomer: {
    color: "#94A3B8",
  },
  composer: {
    borderTopWidth: 1,
    borderTopColor: "#D7E8DF",
    backgroundColor: "#F4FAF7",
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 8,
  },
  channelToggle: {
    alignSelf: "flex-start",
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D7E8DF",
    borderRadius: 8,
    padding: 2,
  },
  channelBtn: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  channelBtnOn: {
    backgroundColor: "#0F6B4C",
  },
  channelBtnText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#5B7A6C",
  },
  channelBtnTextOn: {
    color: "#FFFFFF",
  },
  emojiRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D7E8DF",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  emojiText: {
    fontSize: 28,
    lineHeight: 34,
    color: "#000000",
    opacity: 1,
  },
  recordCancel: {
    paddingHorizontal: 12,
    marginRight: 10,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D7E8DF",
    borderRadius: 24,
    paddingLeft: 4,
    paddingRight: 4,
    paddingVertical: 4,
  },
  toolBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  pillInput: {
    flex: 1,
    minHeight: 36,
    maxHeight: 110,
    paddingHorizontal: 6,
    paddingVertical: 6,
    fontSize: 16,
    color: "#000000",
  },
  micBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#0F6B4C",
    alignItems: "center",
    justifyContent: "center",
  },
  micBusy: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  recordLabel: {
    flex: 1,
    paddingLeft: 12,
    fontSize: 14,
    fontWeight: "600",
    color: "#12241C",
  },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderLeftWidth: 3,
    borderLeftColor: "#0F6B4C",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  replyCopy: {
    flex: 1,
  },
  replyName: {
    fontSize: 12,
    fontWeight: "700",
    color: "#0F6B4C",
  },
  replyBody: {
    marginTop: 2,
    fontSize: 12,
    color: "#64748B",
  },
  composerLocked: {
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    padding: 14,
  },
  channelRow: {
    flexDirection: "row",
    gap: 8,
  },
  smsHint: {
    fontSize: 11,
    color: "#B45309",
  },
  voiceBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },
  composerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  composerInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#1E2A38",
    backgroundColor: "#F8FAFC",
  },
  sendBtn: {
    backgroundColor: "#0F766E",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  sendBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  sendError: {
    fontSize: 12,
    color: "#B91C1C",
  },
});
