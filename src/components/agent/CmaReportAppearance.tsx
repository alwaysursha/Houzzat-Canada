"use client";

import { useEffect, useState } from "react";
import {
  CMA_REPORT_COLORS,
  normalizeReportHex,
} from "@/lib/cma/report-appearance";

export function CmaReportAppearance({
  workspaceColor,
  neutralFallback,
  reportColor,
  agentDefault,
  pending,
  onApply,
}: {
  workspaceColor: string;
  neutralFallback: boolean;
  reportColor: string;
  agentDefault: string | null;
  pending: boolean;
  onApply: (input: {
    color: string;
    saveAsDefault: boolean;
    resetToWorkspace: boolean;
  }) => Promise<void>;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const selected = normalizeReportHex(reportColor) ?? workspaceColor;
  const selectedHex = `#${selected.replace("#", "").toUpperCase()}`;
  const [custom, setCustom] = useState(selectedHex);
  const customHex = normalizeReportHex(custom);

  useEffect(() => {
    setCustom(selectedHex);
  }, [selectedHex]);

  async function choose(color: string, saveAsDefault: boolean, resetToWorkspace: boolean) {
    setMessage(null);
    await onApply({ color, saveAsDefault, resetToWorkspace });
    setMessage(
      resetToWorkspace
        ? "This report now uses the workspace colour."
        : saveAsDefault
          ? "Saved as your default for new reports."
          : "This report uses the selected colour.",
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-[#1c1917]/10 bg-white p-5">
      <div>
        <h3 className="text-lg font-medium text-[#1c1917]">Report appearance</h3>
        <p className="mt-1 text-sm text-[#1c1917]/70">
          {neutralFallback
            ? "This report starts blue because the workspace has no saved brand colour. The standard blue is only a fallback. Your choice stays on this report and does not change the public website."
            : "The workspace colour is the starting point. Your choice applies to this CMA and does not change the public website or another agent."}
        </p>
      </div>
      <div
        className="overflow-hidden rounded-xl border border-[#1c1917]/10 bg-[#fafaf9]"
        style={{ maxWidth: 420 }}
      >
        <div className="px-4 py-3 text-white" style={{ background: selected }}>
          <p className="text-xs font-medium uppercase tracking-wider">Comparative Market Analysis</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">$725,000</p>
        </div>
        <div className="space-y-1 px-4 py-3 text-sm text-[#1c1917]">
          <p className="font-medium">Subject property</p>
          <p className="tabular-nums text-[#1c1917]/70">Sold $700,000 · Adjusted $712,000</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {CMA_REPORT_COLORS.map((color) => {
          const active = selected === color.hex.toLowerCase();
          return (
            <button
              key={color.id}
              type="button"
              disabled={pending}
              className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm disabled:opacity-60"
              style={{ borderColor: active ? color.hex : "#e7e5e4" }}
              onClick={() => {
                setCustom(color.hex.toUpperCase());
                void choose(color.hex, false, false);
              }}
            >
              <span className="h-4 w-4 rounded-full" style={{ background: color.hex }} />
              {color.label}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          Custom HEX
          <input
            className="mt-1 block w-36 rounded-lg border border-[#1c1917]/15 px-3 py-2 font-mono"
            value={custom}
            placeholder="#RRGGBB"
            onChange={(event) => setCustom(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-60"
          disabled={pending || !customHex}
          onClick={() => {
            if (customHex) void choose(customHex, false, false);
          }}
        >
          Use custom colour
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-lg bg-[#1c1917] px-3 py-2 text-sm text-white disabled:opacity-60"
          disabled={pending}
          onClick={() => {
            void choose(selected, true, false);
          }}
        >
          Save as my default
        </button>
        <button
          type="button"
          className="rounded-lg border px-3 py-2 text-sm disabled:opacity-60"
          disabled={pending}
          onClick={() => {
            void choose(workspaceColor, false, true);
          }}
        >
          Reset to workspace branding
        </button>
      </div>
      <p className="text-sm text-[#1c1917]/70">
        {agentDefault
          ? `Your saved default is ${agentDefault}. New reports start there. This report keeps ${selected} until you change it.`
          : "No personal default is saved yet. New reports start from the workspace colour."}
      </p>
      {message ? <p className="text-sm text-[#1c1917]">{message}</p> : null}
    </section>
  );
}
