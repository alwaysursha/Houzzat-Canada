export const CHAT_EMOJI = [
  "😀",
  "🙂",
  "👍",
  "🙏",
  "🎉",
  "✅",
  "📞",
  "🏠",
  "📅",
  "🔑",
] as const;

export type LocalQuickReply = { id: string; text: string };

const sessionReplies: LocalQuickReply[] = [
  { id: "thanks", text: "Thanks for reaching out. I will follow up shortly." },
  { id: "showing", text: "I can arrange a showing. What day works for you?" },
];

export function localQuickReplies(): LocalQuickReply[] {
  return sessionReplies.map((reply) => ({ ...reply }));
}

export function addLocalQuickReply(text: string): LocalQuickReply | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const reply = { id: `local-${sessionReplies.length + 1}`, text: trimmed };
  sessionReplies.push(reply);
  return reply;
}

export function messagesMatchingQuery<T extends { body: string | null }>(
  messages: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...messages];
  return messages.filter((message) => (message.body ?? "").toLowerCase().includes(needle));
}

export function listingLinkMessage(input: { address: string; url: string }): string {
  return `${input.address}\n${input.url}\n\nLink only. This chat will not show a listing card.`;
}
