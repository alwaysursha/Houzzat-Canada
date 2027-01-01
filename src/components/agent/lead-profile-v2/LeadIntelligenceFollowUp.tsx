"use client";

import { useState } from "react";

export function LeadIntelligenceFollowUp({
  leadId,
  action,
}: {
  leadId: string;
  action: string;
}) {
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createTask() {
    if (pending || done) return;
    setPending(true);
    setError(null);
    const dueAt = new Date();
    dueAt.setHours(dueAt.getHours() + 2);
    try {
      const res = await fetch("/api/agent/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId,
          type: "TODO",
          title: action.slice(0, 200),
          dueAt: dueAt.toISOString(),
        }),
      });
      if (!res.ok) {
        setError("Could not create follow-up task");
        return;
      }
      setDone(true);
    } catch {
      setError("Could not create follow-up task");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => void createTask()}
        disabled={pending || done}
        className="inline-flex min-h-9 items-center rounded-md bg-[#1e2a38] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
      >
        {done ? "Follow-up task created" : pending ? "Creating…" : "Create follow-up task"}
      </button>
      {error ? <p className="mt-1 text-xs text-[#b91c1c]">{error}</p> : null}
    </div>
  );
}
