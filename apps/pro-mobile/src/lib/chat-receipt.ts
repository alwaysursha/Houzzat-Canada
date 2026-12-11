/**
 * Same tick rules as the consumer chat.
 * One grey tick, two grey after a second or a real delivery, two blue once the lead has read.
 */

const ACK_MS = 1000;

export type ChatReceiptVisual = "sent" | "acked" | "delivered" | "read";

export function presentChatReceiptVisualStatus(input: {
  isOwnMessage: boolean;
  messageCreatedAt: string;
  deliveredAt: string | null | undefined;
  peerLastReadAt: string | null | undefined;
  nowMs?: number;
}): ChatReceiptVisual | null {
  if (!input.isOwnMessage) return null;
  const createdAt = Date.parse(input.messageCreatedAt);
  if (!Number.isFinite(createdAt)) return "acked";
  const peerReadAt = input.peerLastReadAt ? Date.parse(input.peerLastReadAt) : Number.NaN;
  if (Number.isFinite(peerReadAt) && peerReadAt >= createdAt) return "read";
  if (input.deliveredAt && Number.isFinite(Date.parse(input.deliveredAt))) return "delivered";
  const now = input.nowMs ?? Date.now();
  if (now - createdAt >= ACK_MS) return "acked";
  return "sent";
}

export function chatReceiptVisualLabel(status: ChatReceiptVisual): string {
  switch (status) {
    case "sent":
    case "acked":
      return "Sent";
    case "delivered":
      return "Delivered";
    case "read":
      return "Read";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function chatReceiptAckRemainingMs(input: {
  visual: ChatReceiptVisual | null;
  messageCreatedAt: string;
  nowMs?: number;
}): number {
  if (input.visual !== "sent") return 0;
  const createdAt = Date.parse(input.messageCreatedAt);
  const now = input.nowMs ?? Date.now();
  if (!Number.isFinite(createdAt)) return 0;
  return Math.max(0, ACK_MS - (now - createdAt));
}
