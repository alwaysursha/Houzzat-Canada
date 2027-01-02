"use client";

import { useMemo, useState } from "react";
import {
  Copy,
  MessageSquare,
  Phone,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type {
  AiSalesChannel,
  AiSalesPurpose,
  AiSalesTone,
} from "@/lib/ai-sales-assistant/policy";
import type {
  AiSalesAssistantGenerateResult,
  AiSalesAssistantStatus,
} from "@/lib/ai-sales-assistant/types";

const TONES: AiSalesTone[] = ["friendly", "professional", "concise"];
const CHANNELS: AiSalesChannel[] = ["sms", "email", "chat"];
const PURPOSES: Array<{ id: AiSalesPurpose; label: string }> = [
  { id: "first_contact", label: "First contact" },
  { id: "follow_up", label: "Follow-up" },
  { id: "reactivation", label: "Reactivation" },
  { id: "viewing", label: "Viewing" },
  { id: "property_recommendation", label: "Property" },
  { id: "seller_follow_up", label: "Seller" },
];

export function AiSalesAssistantPanel({
  status,
  result,
  loading,
  generating,
  error,
  onGenerate,
  onTransferEmail,
  onTransferMessage,
}: {
  status: AiSalesAssistantStatus | null;
  result: AiSalesAssistantGenerateResult | null;
  loading: boolean;
  generating: boolean;
  error: string | null;
  onGenerate: (input: {
    feature: "summary" | "message" | "call_prep";
    tone?: AiSalesTone;
    channel?: AiSalesChannel;
    purpose?: AiSalesPurpose;
    regenerate?: boolean;
  }) => Promise<AiSalesAssistantGenerateResult | null>;
  onTransferEmail: (draft: { subject: string; body: string }) => void;
  onTransferMessage: (draft: { body: string; channel: "CHAT" | "SMS" }) => void;
}) {
  const [tone, setTone] = useState<AiSalesTone>("professional");
  const [channel, setChannel] = useState<AiSalesChannel>("email");
  const [purpose, setPurpose] = useState<AiSalesPurpose>("follow_up");
  const [editedBody, setEditedBody] = useState<string | null>(null);
  const [editedSubject, setEditedSubject] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const messageBody = editedBody ?? result?.message?.body ?? "";
  const messageSubject = editedSubject ?? result?.message?.subject ?? "";
  const disabled = !status?.available || generating;
  const featureOff = useMemo(() => {
    if (!status) return false;
    return (
      !status.features.summary &&
      !status.features.messages &&
      !status.features.callPrep
    );
  }, [status]);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Copied.");
    } catch {
      setNotice("Copy failed.");
    }
  }

  return (
    <section className="rounded-lg border border-[#e2e8f0] bg-white px-4 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-[#1e2a38]">
          <Sparkles className="h-3.5 w-3.5 text-[#0f766e]" />
          AI Sales Assistant
        </h3>
        {status ? (
          <span className="text-[11px] text-[#64748b]">
            {status.usage.usedThisMonth}/{status.usage.monthlyLimit} this month
          </span>
        ) : null}
      </div>

      {loading ? (
        <p className="text-[12px] text-[#64748b]">Checking availability…</p>
      ) : null}
      {error ? <p className="text-[12px] text-[#b91c1c]">{error}</p> : null}
      {status && !status.available ? (
        <p className="text-[12px] text-[#64748b]">
          {status.disabledReason ?? "AI Sales Assistant is unavailable."}
        </p>
      ) : null}
      {status?.available && featureOff ? (
        <p className="text-[12px] text-[#64748b]">
          Features stay off until Master Admin enables them for this workspace.
        </p>
      ) : null}

      {status?.available ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled || !status.features.summary}
            onClick={() =>
              void onGenerate({
                feature: "summary",
                regenerate: Boolean(result?.summary),
              })
            }
            className="rounded-md bg-[#0f766e] px-2.5 py-1 text-[12px] font-semibold text-white disabled:opacity-50"
          >
            {result?.summary ? "Regenerate summary" : "Generate summary"}
          </button>
          <button
            type="button"
            disabled={disabled || !status.features.callPrep}
            onClick={() =>
              void onGenerate({
                feature: "call_prep",
                regenerate: Boolean(result?.callPrep),
              })
            }
            className="inline-flex items-center gap-1 rounded-md border border-[#cbd5e1] px-2.5 py-1 text-[12px] font-semibold text-[#1e2a38] disabled:opacity-50"
          >
            <Phone className="h-3 w-3" />
            Prepare for Call
          </button>
        </div>
      ) : null}

      {generating ? (
        <p className="mt-2 flex items-center gap-1 text-[12px] text-[#64748b]">
          <RefreshCw className="h-3 w-3 animate-spin" />
          Generating from the facts on file…
        </p>
      ) : null}

      {result?.summary ? (
        <div className="mt-3 space-y-2 text-[12px] text-[#475569]">
          <p>{result.summary.customerSummary}</p>
          <FactList
            title="Confirmed preferences"
            items={result.summary.confirmedPreferences}
            empty="None confirmed."
          />
          <FactList
            title="Inferred interests"
            items={result.summary.inferredInterests}
            empty="None inferred."
          />
          <p>
            <span className="font-semibold text-[#1e2a38]">Engagement:</span>{" "}
            {result.summary.engagement}
          </p>
          <p>
            <span className="font-semibold text-[#1e2a38]">Readiness:</span>{" "}
            {result.summary.purchaseReadiness}
          </p>
          <p>
            <span className="font-semibold text-[#1e2a38]">Communication:</span>{" "}
            {result.summary.communicationSummary}
          </p>
          <FactList
            title="Missing information"
            items={result.summary.missingInformation}
            empty="No major gaps identified."
          />
          <FactList
            title="Opportunities"
            items={result.summary.opportunities}
            empty="No current opportunities."
          />
          <p>
            <span className="font-semibold text-[#1e2a38]">Next action:</span>{" "}
            {result.summary.recommendedAction}
          </p>
          <p>{result.summary.why}</p>
          <FactList
            title="Evidence"
            items={result.summary.evidence}
            empty="No supporting evidence on file."
          />
        </div>
      ) : status?.available && status.features.summary && !generating ? (
        <p className="mt-2 text-[12px] text-[#94a3b8]">
          Generate a summary when you need it. Nothing is created on profile load.
        </p>
      ) : null}

      {status?.available && status.features.messages ? (
        <div className="mt-3 border-t border-[#e2e8f0] pt-3">
          <p className="mb-2 flex items-center gap-1 text-[12px] font-semibold text-[#1e2a38]">
            <MessageSquare className="h-3 w-3" />
            Message draft
          </p>
          <div className="flex flex-wrap gap-1.5">
            {TONES.map((item) => (
              <Chip
                key={item}
                active={tone === item}
                onClick={() => setTone(item)}
                label={item}
              />
            ))}
            {CHANNELS.map((item) => (
              <Chip
                key={item}
                active={channel === item}
                onClick={() => setChannel(item)}
                label={item}
              />
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {PURPOSES.map((item) => (
              <Chip
                key={item.id}
                active={purpose === item.id}
                onClick={() => setPurpose(item.id)}
                label={item.label}
              />
            ))}
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setEditedBody(null);
              setEditedSubject(null);
              void onGenerate({
                feature: "message",
                tone,
                channel,
                purpose,
                regenerate: Boolean(result?.message),
              });
            }}
            className="mt-2 rounded-md border border-[#cbd5e1] px-2.5 py-1 text-[12px] font-semibold text-[#1e2a38] disabled:opacity-50"
          >
            {result?.message ? "Regenerate draft" : "Generate draft"}
          </button>
          {result?.message ? (
            <div className="mt-2 space-y-2">
              {result.message.channel === "email" ? (
                <input
                  value={messageSubject}
                  onChange={(event) => setEditedSubject(event.target.value)}
                  className="w-full rounded-md border border-[#e2e8f0] px-2 py-1 text-[12px]"
                />
              ) : null}
              <textarea
                value={messageBody}
                onChange={(event) => setEditedBody(event.target.value)}
                rows={5}
                className="w-full rounded-md border border-[#e2e8f0] px-2 py-1 text-[12px] text-[#1e2a38]"
              />
              <p className="text-[11px] text-[#64748b]">
                Draft only. Sending still requires your approval in the existing
                composer.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copy(messageBody)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#cbd5e1] px-2 py-1 text-[12px]"
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (result.message?.channel === "email") {
                      onTransferEmail({
                        subject: messageSubject,
                        body: messageBody,
                      });
                    } else {
                      onTransferMessage({
                        body: messageBody,
                        channel:
                          result.message?.channel === "sms" ? "SMS" : "CHAT",
                      });
                    }
                    setNotice("Draft transferred. Review it before sending.");
                  }}
                  className="rounded-md bg-[#1e2a38] px-2 py-1 text-[12px] font-semibold text-white"
                >
                  Transfer to composer
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {result?.callPrep ? (
        <div className="mt-3 space-y-2 border-t border-[#e2e8f0] pt-3 text-[12px] text-[#475569]">
          <p className="font-semibold text-[#1e2a38]">Call preparation</p>
          <p>{result.callPrep.customerSummary}</p>
          <p>
            <span className="font-semibold text-[#1e2a38]">Last interaction:</span>{" "}
            {result.callPrep.lastInteraction}
          </p>
          <FactList
            title="Property interests"
            items={result.callPrep.propertyInterests}
            empty="None on file."
          />
          <FactList
            title="Unanswered questions"
            items={result.callPrep.unansweredQuestions}
            empty="None outstanding."
          />
          <p>
            <span className="font-semibold text-[#1e2a38]">Opening:</span>{" "}
            {result.callPrep.openingLine}
          </p>
          <FactList
            title="Talking points"
            items={result.callPrep.talkingPoints}
            empty="None."
          />
          <FactList
            title="Clarify"
            items={result.callPrep.questionsToClarify}
            empty="None."
          />
          <p>
            <span className="font-semibold text-[#1e2a38]">Objective:</span>{" "}
            {result.callPrep.objective}
          </p>
        </div>
      ) : null}

      {notice ? <p className="mt-2 text-[11px] text-[#0f766e]">{notice}</p> : null}
    </section>
  );
}

function FactList({
  title,
  items,
  empty,
}: {
  title: string;
  items: string[];
  empty: string;
}) {
  return (
    <div>
      <p className="font-semibold text-[#1e2a38]">{title}</p>
      {items.length > 0 ? (
        <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </div>
  );
}

function Chip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-2 py-0.5 text-[11px] capitalize ${
        active
          ? "bg-[#0f766e] text-white"
          : "border border-[#e2e8f0] text-[#475569]"
      }`}
    >
      {label}
    </button>
  );
}
