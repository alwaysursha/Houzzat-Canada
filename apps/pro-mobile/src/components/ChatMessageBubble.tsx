import React, { useEffect, useRef, useState } from "react";
import { Animated, Image, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, Vibration, View } from "react-native";
import {
  chatReceiptAckRemainingMs,
  chatReceiptVisualLabel,
  presentChatReceiptVisualStatus,
} from "../lib/chat-receipt";
import {
  formatChatBubbleTime,
  formatChatDayLabel,
} from "../../../../src/lib/chat/chat-date";
import {
  formatListingPrice,
  formatVoiceDuration,
  PEER_TYPING_SNAPSHOT_MS,
  peerTypingStillVisible,
  readChatReply,
  readChatReactions,
  readChatVoiceNote,
  readListingShare,
  type ChatListingShareView,
} from "../lib/chat-message-view";
import type { MobileChatMessage } from "../lib/chats-response";
import { ChatVoiceNote } from "./ChatVoiceNote";

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "😡"];

function ReactionTray({ onPick }: { onPick: (key: string) => void }) {
  const scales = useRef(QUICK_REACTIONS.map(() => new Animated.Value(0.35))).current;
  useEffect(() => {
    Animated.parallel(
      scales.map((scale, index) =>
        Animated.timing(scale, {
          toValue: 1,
          duration: 220,
          delay: index * 32,
          useNativeDriver: false,
        }),
      ),
    ).start();
  }, [scales]);
  return (
    <View style={styles.reactTray}>
      {QUICK_REACTIONS.map((key, index) => (
        <Pressable
          key={key}
          style={styles.reactChoice}
          onPress={() => {
            Animated.timing(scales[index]!, {
              toValue: 1.7,
              duration: 140,
              useNativeDriver: false,
            }).start(() => onPick(key));
          }}
          accessibilityRole="button"
          accessibilityLabel={`React ${key}`}
        >
          <Animated.View style={{ transform: [{ scale: scales[index]! }] }}>
            <Text style={styles.reactGlyph}>{key}</Text>
          </Animated.View>
        </Pressable>
      ))}
    </View>
  );
}

function ReactionBadge({
  emoji,
  count,
  mine,
  burst,
  onPress,
}: {
  emoji: string;
  count: number;
  mine: boolean;
  burst: boolean;
  onPress?: () => void;
}) {
  const scale = useRef(new Animated.Value(burst ? 0.4 : 1)).current;
  useEffect(() => {
    if (!burst) return;
    scale.setValue(0.4);
    Animated.timing(scale, {
      toValue: 1,
      duration: 240,
      useNativeDriver: false,
    }).start();
  }, [burst, scale]);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`React ${emoji}`}
    >
      <Animated.View style={[styles.reaction, mine && styles.reactionMine, { transform: [{ scale }] }]}>
        <Text style={styles.reactionEmoji}>{emoji}</Text>
        <Text style={styles.reactionCount}>{count}</Text>
      </Animated.View>
    </Pressable>
  );
}

const TICK_STROKE = 1.7;

function TickLine({
  x1,
  y1,
  x2,
  y2,
  color,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  return (
    <View
      style={{
        position: "absolute",
        left: midX - length / 2,
        top: midY - TICK_STROKE / 2,
        width: length,
        height: TICK_STROKE,
        borderRadius: TICK_STROKE / 2,
        backgroundColor: color,
        transform: [{ rotate: `${angle}deg` }],
      }}
    />
  );
}

function ReceiptGlyph({ doubled, color }: { doubled: boolean; color: string }) {
  const pad = 1.2;
  return (
    <View style={doubled ? styles.glyphDouble : styles.glyphSingle}>
      {doubled ? (
        <>
          <TickLine x1={1 + pad} y1={6 + pad} x2={4.2 + pad} y2={9 + pad} color={color} />
          <TickLine x1={4.2 + pad} y1={9 + pad} x2={10.5 + pad} y2={2 + pad} color={color} />
          <TickLine x1={6.5 + pad} y1={6.5 + pad} x2={9 + pad} y2={9 + pad} color={color} />
          <TickLine x1={9 + pad} y1={9 + pad} x2={16.5 + pad} y2={1.5 + pad} color={color} />
        </>
      ) : (
        <>
          <TickLine x1={1.5 + pad} y1={5.5 + pad} x2={5 + pad} y2={9 + pad} color={color} />
          <TickLine x1={5 + pad} y1={9 + pad} x2={12.5 + pad} y2={1.5 + pad} color={color} />
        </>
      )}
    </View>
  );
}

function ChatReceiptMark({
  createdAt,
  deliveredAt,
  peerLastReadAt,
}: {
  createdAt: string;
  deliveredAt: string | null;
  peerLastReadAt?: string | null;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const visual = presentChatReceiptVisualStatus({
    isOwnMessage: true,
    messageCreatedAt: createdAt,
    deliveredAt,
    peerLastReadAt,
    nowMs,
  });
  useEffect(() => {
    const remaining = chatReceiptAckRemainingMs({
      visual,
      messageCreatedAt: createdAt,
      nowMs: Date.now(),
    });
    if (remaining <= 0) return;
    const timer = setTimeout(() => setNowMs(Date.now()), remaining + 16);
    return () => clearTimeout(timer);
  }, [createdAt, deliveredAt, peerLastReadAt, visual]);
  if (!visual) return null;
  const read = visual === "read";
  return (
    <View accessibilityLabel={chatReceiptVisualLabel(visual)}>
      <ReceiptGlyph doubled={visual !== "sent"} color={read ? "#2563EB" : "#64748B"} />
    </View>
  );
}

function ChatMessageBubbleComponent({
  message,
  onToggleReaction,
  onReply,
  onPlayVoice,
  onSeekVoice,
  onVoiceSpeed,
  onOpenListing,
  peerLastReadAt,
  voiceProgress,
  voicePaused,
  voiceBusy,
}: {
  message: MobileChatMessage;
  onToggleReaction?: (messageId: string, key: string) => void;
  onReply?: (message: MobileChatMessage) => void;
  onPlayVoice?: (messageId: string, attachmentId: string, speed: number) => void;
  onSeekVoice?: (messageId: string, attachmentId: string, positionMs: number) => void;
  onVoiceSpeed?: (messageId: string, speed: number) => void;
  onOpenListing?: (share: ChatListingShareView) => void;
  peerLastReadAt?: string | null;
  voiceProgress?: { messageId: string; positionMs: number; durationMs: number } | null;
  voicePaused?: boolean;
  voiceBusy?: boolean;
}) {
  const { width: screenWidth } = useWindowDimensions();
  const bubbleMax = Math.max(220, Math.round(screenWidth * 0.78));
  const isAgent =
    message.senderKind === "AGENT" || message.senderKind === "SYSTEM";
  const isDeleted = Boolean(message.deletedAt);
  const voice = isDeleted ? null : readChatVoiceNote(message.attachments);
  const share = isDeleted || voice ? null : readListingShare(message.payload);
  const reply = isDeleted ? null : readChatReply(message.replyTo);
  const reactions = isDeleted ? [] : readChatReactions(message.reactions);
  const body = isDeleted
    ? "This message was deleted"
    : share === "fallback"
      ? "A property was shared"
      : share
        ? ""
        : voice
          ? ""
          : message.body?.trim() ||
            (message.kind === "SYSTEM_CARD" ? "Update" : "");
  const duration = voice ? formatVoiceDuration(voice.durationMs) : null;

  const clock = formatChatBubbleTime(message.createdAt);
  const sms = message.channel === "SMS";
  const [reactOpen, setReactOpen] = useState(false);
  const [burstKey, setBurstKey] = useState<string | null>(null);
  const [shift, setShift] = useState(0);
  const replyRef = useRef(onReply);
  const messageRef = useRef(message);
  replyRef.current = onReply;
  messageRef.current = message;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_event, gesture) =>
        gesture.dx > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderMove: (_event, gesture) => {
        setShift(Math.max(0, Math.min(gesture.dx, 72)));
      },
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dx >= 56) replyRef.current?.(messageRef.current);
        setShift(0);
      },
      onPanResponderTerminate: () => setShift(0),
    }),
  ).current;

  return (
    <View
      style={[
        styles.wrap,
        isAgent ? styles.wrapAgent : styles.wrapCustomer,
        { maxWidth: bubbleMax, transform: [{ translateX: shift }] },
      ]}
      {...pan.panHandlers}
    >
      {reactOpen && onToggleReaction && !isDeleted ? (
        <ReactionTray
          onPick={(key) => {
            setBurstKey(key);
            onToggleReaction(message.id, key);
            setReactOpen(false);
          }}
        />
      ) : null}
      {isAgent ? (
        <Text style={styles.youLine}>
          <Text style={styles.you}>You</Text>
          {sms ? <Text style={styles.smsTag}>  SMS</Text> : null}
          {sms && message.deliveredAt ? (
            <Text style={styles.delivered}>  Delivered</Text>
          ) : null}
        </Text>
      ) : message.senderName ? (
        <Text style={styles.incomingName}>{message.senderName}</Text>
      ) : null}
      <Pressable
        delayLongPress={420}
        onLongPress={() => {
          if (isDeleted || !onToggleReaction) return;
          Vibration.vibrate(12);
          setReactOpen((open) => !open);
        }}
        onPress={() => {
          if (reactOpen) setReactOpen(false);
        }}
      >
      <View
        style={[
          styles.bubble,
          { maxWidth: bubbleMax },
          isAgent ? styles.bubbleAgent : styles.bubbleCustomer,
          share && share !== "fallback" && styles.bubbleShare,
          isDeleted && styles.bubbleDeleted,
        ]}
      >
        {reply ? (
          <View style={styles.quote}>
            <Text style={styles.quoteName} numberOfLines={1}>
              {reply.senderName}
            </Text>
            <Text style={styles.quoteBody} numberOfLines={2}>
              {reply.body}
            </Text>
          </View>
        ) : null}
        {voice ? (
          onPlayVoice ? (
            <ChatVoiceNote
              durationMs={
                voiceProgress?.messageId === message.id && voiceProgress.durationMs > 0
                  ? voiceProgress.durationMs
                  : voice.durationMs
              }
              positionMs={voiceProgress?.messageId === message.id ? voiceProgress.positionMs : 0}
              playing={voiceProgress?.messageId === message.id}
              paused={Boolean(voicePaused)}
              busy={voiceBusy}
              tone={isAgent ? "outgoing" : "incoming"}
              onToggle={(speed) => onPlayVoice(message.id, voice.id, speed)}
              onSeek={
                onSeekVoice
                  ? (positionMs) => onSeekVoice(message.id, voice.id, positionMs)
                  : undefined
              }
              onSpeed={
                onVoiceSpeed
                  ? (speed) => onVoiceSpeed(message.id, speed)
                  : undefined
              }
            />
          ) : (
            <Text style={styles.limit}>
              Voice note{duration ? ` · ${duration}` : ""}. Open the conversation to play it.
            </Text>
          )
        ) : null}
        {share && share !== "fallback" ? (
          <Pressable
            style={styles.shareCard}
            onPress={() => onOpenListing?.(share)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${share.addressLine}`}
          >
            <View style={styles.sharePhotoWrap}>
              {share.primaryImageUrl ? (
                <Image source={{ uri: share.primaryImageUrl }} style={styles.sharePhoto} />
              ) : (
                <View style={styles.sharePhoto} />
              )}
              <Text style={styles.shareBadge}>{shareStatusLabel(share.status, share.transactionType)}</Text>
            </View>
            <Text style={styles.sharePrice}>{formatListingPrice(share.listPrice)}</Text>
            <Text style={styles.shareAddress} numberOfLines={2}>{share.addressLine}</Text>
            <Text style={styles.shareMeta} numberOfLines={2}>
              {[share.city, share.propertyType ? shareTypeLabel(share.propertyType) : "", `${share.beds} bd`, `${share.baths} ba`]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </Pressable>
        ) : null}
        <View style={styles.messageLine}>
          {body && body !== "An agent shared a property with you." ? (
            <Text
              style={[
                styles.body,
                isAgent ? styles.bodyAgent : styles.bodyCustomer,
                isDeleted && styles.deleted,
              ]}
            >
              {body}
            </Text>
          ) : null}
          <View style={styles.timeRow}>
            <Text style={[styles.time, isAgent ? styles.timeAgent : styles.timeCustomer]}>
              {clock}
            </Text>
            {isAgent ? (
              <ChatReceiptMark
                createdAt={message.createdAt}
                deliveredAt={message.deliveredAt}
                peerLastReadAt={peerLastReadAt}
              />
            ) : null}
          </View>
        </View>
      </View>
      </Pressable>
        {reactions.length > 0 ? (
        <View style={styles.reactions}>
          {reactions.map((reaction) => (
            <ReactionBadge
              key={reaction.key}
              emoji={reaction.key}
              count={reaction.count}
              mine={reaction.reactedByMe}
              burst={burstKey === reaction.key}
              onPress={
                onToggleReaction
                  ? () => onToggleReaction(message.id, reaction.key)
                  : undefined
              }
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export const ChatMessageBubble = React.memo(ChatMessageBubbleComponent);

export function ChatDaySeparator({ createdAt }: { createdAt: string }) {
  const label = formatChatDayLabel(createdAt);
  if (!label) return null;
  return (
    <View style={styles.dayWrap}>
      <Text style={styles.dayPill}>{label}</Text>
    </View>
  );
}

export function PeerTypingNotice({
  active,
  receivedAt,
}: {
  active: boolean;
  receivedAt: number | null;
}) {
  const [expired, setExpired] = useState(true);

  useEffect(() => {
    if (!active || receivedAt == null) {
      setExpired(true);
      return;
    }
    const remain = PEER_TYPING_SNAPSHOT_MS - (Date.now() - receivedAt);
    if (remain <= 0 || !peerTypingStillVisible(active, receivedAt, Date.now())) {
      setExpired(true);
      return;
    }
    setExpired(false);
    const timer = setTimeout(() => setExpired(true), remain);
    return () => clearTimeout(timer);
  }, [active, receivedAt]);

  if (!active || expired) return null;
  return <Text style={styles.typing}>Customer is typing</Text>;
}

function shareStatusLabel(status: string, transactionType: string): string {
  if (status === "SOLD_CONDITIONAL") {
    return transactionType === "LEASE" ? "Leased conditional" : "Sold conditional";
  }
  return transactionType === "LEASE" ? "For lease" : "For sale";
}

function shareTypeLabel(value: string): string {
  switch (value) {
    case "SEMI_DETACHED":
      return "Semi-detached";
    case "CONDO_APT":
      return "Condo apt";
    case "CONDO_TOWNHOUSE":
      return "Condo townhouse";
    case "VACANT_LAND":
      return "Vacant land";
    default:
      return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
  }
}

const styles = StyleSheet.create({
  reactTray: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-end",
    gap: 0,
    marginBottom: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  reactChoice: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  reactGlyph: {
    fontSize: 28,
    lineHeight: 34,
    color: "#000000",
    opacity: 1,
  },
  wrap: {
    marginBottom: 8,
    flexShrink: 1,
  },
  youLine: {
    fontSize: 13,
    marginBottom: 4,
    marginRight: 8,
  },
  you: {
    color: "#0F6B4C",
    fontWeight: "600",
  },
  incomingName: {
    marginBottom: 4,
    marginLeft: 6,
    color: "#111111",
    fontSize: 14,
    fontWeight: "500",
  },
  smsTag: {
    color: "#0F6B4C",
    fontWeight: "700",
    fontSize: 10,
  },
  delivered: {
    color: "#5B7A6C",
    fontWeight: "600",
    fontSize: 10,
  },
  messageLine: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    maxWidth: "100%",
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: 4,
    marginBottom: 1,
  },
  time: {
    fontSize: 11,
    lineHeight: 14,
  },
  timeAgent: {
    color: "#667781",
  },
  timeCustomer: {
    color: "#667781",
  },
  glyphSingle: {
    width: 16,
    height: 14,
  },
  glyphDouble: {
    width: 20,
    height: 14,
  },
  dayWrap: {
    alignItems: "center",
    marginVertical: 10,
  },
  dayPill: {
    overflow: "hidden",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#D7E8DF",
    backgroundColor: "#FFFFFF",
    color: "#5B7A6C",
    fontSize: 11,
    fontWeight: "600",
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  wrapAgent: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  wrapCustomer: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  bubble: {
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 9,
    gap: 4,
  },
  bubbleAgent: {
    backgroundColor: "#D8F3E7",
  },
  bubbleCustomer: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E6E6E6",
  },
  bubbleShare: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D7E8DF",
    borderRadius: 16,
    padding: 8,
  },
  bubbleDeleted: {
    backgroundColor: "#EEF8F3",
  },
  quote: {
    borderLeftWidth: 2,
    borderLeftColor: "#0F6B4C",
    paddingLeft: 8,
  },
  quoteName: {
    fontSize: 11,
    fontWeight: "700",
    color: "#0F6B4C",
  },
  quoteBody: {
    fontSize: 12,
    color: "#546479",
  },
  body: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 20,
  },
  bodyAgent: {
    color: "#111111",
  },
  bodyCustomer: {
    color: "#111111",
  },
  deleted: {
    fontStyle: "italic",
    color: "#5B7A6C",
  },
  limit: {
    fontSize: 11,
    color: "#546479",
  },
  shareCard: {
    width: 230,
    gap: 2,
  },
  sharePhotoWrap: {
    borderRadius: 10,
    overflow: "hidden",
    marginBottom: 6,
  },
  sharePhoto: {
    width: 230,
    height: 128,
    backgroundColor: "#E4EFE9",
  },
  shareBadge: {
    position: "absolute",
    left: 8,
    top: 8,
    overflow: "hidden",
    borderRadius: 4,
    backgroundColor: "#0F6B4C",
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    textTransform: "uppercase",
  },
  sharePrice: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0F6B4C",
  },
  shareAddress: {
    fontSize: 14,
    fontWeight: "600",
    color: "#152336",
  },
  shareMeta: {
    fontSize: 12,
    color: "#546479",
  },
  meta: {
    fontSize: 11,
    alignSelf: "flex-end",
  },
  metaAgent: {
    color: "#3D6A57",
  },
  metaCustomer: {
    color: "#5B7A6C",
  },
  reactions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginTop: 4,
  },
  reaction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderWidth: 1,
    borderColor: "#DCE4ED",
    backgroundColor: "#FFFFFF",
    borderRadius: 999,
    paddingLeft: 6,
    paddingRight: 8,
    paddingVertical: 2,
    marginTop: -10,
  },
  reactionMine: {
    borderColor: "#0F6B4C",
    backgroundColor: "#E7F6EF",
  },
  reactionEmoji: {
    fontSize: 20,
    lineHeight: 24,
    color: "#000000",
    opacity: 1,
  },
  reactionCount: {
    fontSize: 12,
    fontWeight: "700",
    color: "#152336",
  },
  play: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0F6B4C",
  },
  typing: {
    alignSelf: "flex-start",
    marginBottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#EEF8F3",
    color: "#3D6A57",
    fontSize: 12,
    fontWeight: "600",
    overflow: "hidden",
  },
});
