"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchV2Json } from "@/lib/agent/lead-profile-v2/fetch-json";
import {
  isV2AbortError,
  type LeadProfileV2Session,
} from "@/lib/agent/lead-profile-v2/request-gate";
import type {
  AiSalesAssistantGenerateRequest,
  AiSalesAssistantGenerateResult,
  AiSalesAssistantStatus,
} from "@/lib/ai-sales-assistant/types";

export const V2_AI_ASSISTANT_RESOURCE_KEY = "ai-assistant";

export function useLeadProfileV2AiAssistant(
  session: LeadProfileV2Session,
  leadId: string,
  enabled: boolean,
) {
  const [status, setStatus] = useState<AiSalesAssistantStatus | null>(null);
  const [result, setResult] = useState<AiSalesAssistantGenerateResult | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeLeadId, setActiveLeadId] = useState(leadId);
  const leadIdRef = useRef(leadId);
  const epochRef = useRef(0);
  const loadedForLeadRef = useRef<string | null>(null);

  if (leadId !== activeLeadId) {
    setActiveLeadId(leadId);
    setStatus(null);
    setResult(null);
    setError(null);
    setBusy(false);
    setGenerating(false);
  }

  const fetchStatus = useCallback(() => {
    epochRef.current += 1;
    const stamp = { leadId, epoch: epochRef.current };
    session.abort(V2_AI_ASSISTANT_RESOURCE_KEY);
    session.request(
      V2_AI_ASSISTANT_RESOURCE_KEY,
      leadId,
      async (id, signal) => {
        const apply = () =>
          stamp.leadId === leadIdRef.current && stamp.epoch === epochRef.current;
        setBusy(true);
        setError(null);
        try {
          const json = await fetchV2Json<AiSalesAssistantStatus>(
            `/api/agent/leads-v2/${id}/ai-assistant`,
            "/api/agent/leads-v2/[id]/ai-assistant",
            signal,
          );
          if (!apply() || signal.aborted) return;
          loadedForLeadRef.current = id;
          setStatus(json);
        } catch (err) {
          if (isV2AbortError(err) || signal.aborted) return;
          if (!apply()) return;
          setError("Unable to load AI Sales Assistant.");
        } finally {
          if (apply()) setBusy(false);
        }
      },
    );
  }, [leadId, session]);

  const generate = useCallback(
    async (request: AiSalesAssistantGenerateRequest) => {
      setGenerating(true);
      setError(null);
      try {
        const response = await fetch(`/api/agent/leads-v2/${leadId}/ai-assistant`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request),
        });
        const json = (await response.json()) as AiSalesAssistantGenerateResult & {
          error?: string;
        };
        if (!response.ok) {
          throw new Error(json.error || "Unable to generate");
        }
        setResult(json);
        return json;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unable to generate";
        setError(message);
        return null;
      } finally {
        setGenerating(false);
      }
    },
    [leadId],
  );

  useEffect(() => {
    leadIdRef.current = leadId;
    if (loadedForLeadRef.current !== leadId) {
      loadedForLeadRef.current = null;
    }
    if (!enabled) {
      session.abort(V2_AI_ASSISTANT_RESOURCE_KEY);
      return;
    }
    if (loadedForLeadRef.current === leadId) return;
    fetchStatus();
  }, [enabled, leadId, fetchStatus, session]);

  return {
    status,
    result,
    loading: enabled && !error && (busy || status === null),
    generating,
    error,
    generate,
  };
}
