"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ChatSearchHit = {
  id: string;
  body: string;
  senderName: string;
  createdAt: string;
};

export function ChatConversationSearch({
  onSearch,
  onSelect,
  prestige = false,
}: {
  onSearch: (
    query: string,
    cursor?: string | null,
  ) => Promise<{
    hits: ChatSearchHit[];
    page: { hasMore: boolean; nextCursor: string | null };
  }>;
  onSelect: (messageId: string) => void;
  prestige?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<ChatSearchHit[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [box, setBox] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    if (!open) return undefined;
    function place() {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const width = Math.min(320, window.innerWidth - 24);
      const left = Math.max(
        12,
        Math.min(rect.right - width, window.innerWidth - width - 12),
      );
      setBox({ top: rect.bottom + 6, left, width });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  async function runSearch(nextQuery: string, cursor?: string | null) {
    const q = nextQuery.trim();
    if (!q) {
      setHits([]);
      setNextCursor(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await onSearch(q, cursor);
      setHits((prev) => (cursor ? [...prev, ...result.hits] : result.hits));
      setNextCursor(result.page.nextCursor);
    } catch {
      setError("Couldn’t search messages.");
    } finally {
      setBusy(false);
    }
  }

  const panel =
    open && box && typeof document !== "undefined"
      ? createPortal(
          <div
            data-prestige-chat={prestige ? "" : undefined}
            style={{ position: "fixed", top: box.top, left: box.left, width: box.width, zIndex: 80 }}
            className={cn(
              "overflow-hidden rounded-xl border border-canopy/15 bg-white shadow-lg",
              prestige && "rounded-none border-[rgba(201,168,106,0.35)] bg-[#111114] text-[#f2eee6] shadow-[0_22px_48px_-28px_rgba(0,0,0,0.9)]",
            )}
          >
          <div className="flex items-center gap-2 border-b border-line/70 p-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void runSearch(query);
                }
              }}
              placeholder="Search messages"
              aria-label="Search messages"
              className="min-w-0 flex-1 rounded-lg border border-line bg-mist/40 px-2.5 py-1.5 text-sm outline-none ring-canopy/30 focus:ring-2"
            />
            <button
              type="button"
              aria-label="Close search"
              onClick={() => setOpen(false)}
              className="inline-flex size-8 items-center justify-center rounded-lg text-ink/45 hover:bg-mist"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div className="max-h-64 overflow-y-auto p-2">
            {error ? (
              <p className="px-1 py-2 text-xs text-signal">{error}</p>
            ) : hits.length === 0 ? (
              <p className="px-1 py-2 text-xs text-ink/45">
                {busy ? "Searching…" : "Type a phrase and press Enter."}
              </p>
            ) : (
              <ul className="space-y-1">
                {hits.map((hit) => (
                  <li key={hit.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(hit.id);
                        setOpen(false);
                      }}
                      className={cn(
                        "w-full rounded-lg px-2 py-1.5 text-left hover:bg-mist",
                      )}
                    >
                      <p className="truncate text-[11px] font-semibold text-ink/55">
                        {hit.senderName} ·{" "}
                        {new Date(hit.createdAt).toLocaleString("en-CA")}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-sm text-ink">
                        {hit.body}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {nextCursor ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runSearch(query, nextCursor)}
                className="mt-2 w-full rounded-lg border border-line px-2 py-1.5 text-xs font-semibold text-ink/60 hover:bg-mist disabled:opacity-50"
              >
                {busy ? "Loading…" : "Load more"}
              </button>
            ) : null}
          </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label="Search conversation"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-8 items-center justify-center rounded-lg text-ink/55 hover:bg-mist hover:text-ink"
      >
        <Search className="size-4" aria-hidden />
      </button>
      {panel}
    </>
  );
}
