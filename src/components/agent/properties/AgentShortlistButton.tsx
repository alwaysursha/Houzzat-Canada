"use client";

import { Heart } from "lucide-react";
import { cn } from "@/lib/utils";

export function AgentShortlistButton({
  saved,
  pending,
  compact = false,
  onPress,
}: {
  saved: boolean;
  pending: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onPress();
      }}
      disabled={pending}
      aria-pressed={saved}
      aria-label={saved ? "Remove from shortlist" : "Add to shortlist"}
      className={cn(
        "inline-flex items-center justify-center rounded-full border transition",
        compact ? "h-8 w-8" : "h-10 px-3 gap-2",
        saved
          ? "border-teal-700 bg-teal-700 text-white"
          : "border-line bg-surface text-ink/70 hover:border-teal-700/40",
        pending && "opacity-60",
      )}
    >
      <Heart className={cn("h-4 w-4", saved && "fill-current")} />
      {compact ? null : (
        <span className="text-sm font-medium">
          {saved ? "Shortlisted" : "Shortlist"}
        </span>
      )}
    </button>
  );
}
