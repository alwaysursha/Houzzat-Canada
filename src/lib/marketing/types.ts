import type {
  MarketingCampaignChannel,
  MarketingCampaignStatus,
  MarketingDeliveryStatus,
  MarketingEnrollmentStatus,
  MarketingStepChannel,
} from "@prisma/client";

export const MARKETING_CAMPAIGN_CHANNELS = [
  "EMAIL",
  "SMS",
  "COMBINED",
] as const satisfies readonly MarketingCampaignChannel[];

export const MARKETING_STEP_CHANNELS = [
  "EMAIL",
  "SMS",
  "TASK",
] as const satisfies readonly MarketingStepChannel[];

export const MARKETING_CAMPAIGN_STATUSES = [
  "DRAFT",
  "ACTIVE",
  "PAUSED",
  "ARCHIVED",
] as const satisfies readonly MarketingCampaignStatus[];

export type MarketingStepInput = {
  channel: MarketingStepChannel;
  delayMinutes: number;
  subject?: string | null;
  body: string;
};

export type MarketingPauseState = {
  globalPaused: boolean;
  workspaceEnabled: boolean;
  workspacePaused: boolean;
  campaignStatus: MarketingCampaignStatus | null;
};

export type MarketingSendDecision =
  | { ok: true }
  | { ok: false; reason: string; exitEnrollment: boolean };

export type MarketingWorkerResult = {
  processed: number;
  sent: number;
  skipped: number;
  failed: number;
  paused: boolean;
  overlapped: boolean;
};

export function marketingDeliveryIdempotencyKey(
  enrollmentId: string,
  stepId: string,
): string {
  return `${enrollmentId}:${stepId}`;
}

export function isEligibleMarketingWorkspaceStatus(
  status: string | null | undefined,
): boolean {
  return status === "ACTIVE" || status === "TRIAL";
}

export function campaignChannelAllowsStep(
  campaignChannel: MarketingCampaignChannel,
  stepChannel: MarketingStepChannel,
): boolean {
  switch (campaignChannel) {
    case "EMAIL":
      return stepChannel === "EMAIL" || stepChannel === "TASK";
    case "SMS":
      return stepChannel === "SMS" || stepChannel === "TASK";
    case "COMBINED":
      return (
        stepChannel === "EMAIL" ||
        stepChannel === "SMS" ||
        stepChannel === "TASK"
      );
    default: {
      const exhaustive: never = campaignChannel;
      return exhaustive;
    }
  }
}

export function validateCampaignSteps(
  channel: MarketingCampaignChannel,
  steps: MarketingStepInput[],
): string | null {
  if (steps.length === 0) return "Add at least one step.";
  if (steps.length > 20) return "A campaign can have at most 20 steps.";
  let hasEmail = false;
  let hasSms = false;
  for (const step of steps) {
    if (
      step.channel !== "TASK" &&
      !campaignChannelAllowsStep(channel, step.channel)
    ) {
      return "Step channel does not match the campaign channel.";
    }
    if (!Number.isInteger(step.delayMinutes) || step.delayMinutes < 0) {
      return "Step delay must be a whole number of minutes.";
    }
    if (step.delayMinutes > 60 * 24 * 90) {
      return "Step delay cannot exceed 90 days.";
    }
    const body = step.body.trim();
    if (!body) return "Each step needs a message body.";
    if (step.channel === "EMAIL") {
      hasEmail = true;
      if (!step.subject?.trim()) return "Email steps need a subject.";
      if (body.length > 20000) return "Email body is too long.";
    } else if (step.channel === "SMS") {
      hasSms = true;
      if (body.length > 1600) return "SMS body is too long.";
    }
  }
  if (channel === "COMBINED" && (!hasEmail || !hasSms)) {
    return "Combined campaigns need at least one email step and one SMS step.";
  }
  return null;
}

export function workerMaySend(state: MarketingPauseState): boolean {
  if (state.globalPaused) return false;
  if (!state.workspaceEnabled) return false;
  if (state.workspacePaused) return false;
  return state.campaignStatus === "ACTIVE";
}

export function deliveryAlreadySettled(
  status: MarketingDeliveryStatus,
): boolean {
  return status === "SENT" || status === "SKIPPED";
}

export function deliveryMustNotResend(
  status: MarketingDeliveryStatus,
): boolean {
  return status === "SENDING" || status === "SENT" || status === "SKIPPED";
}

export type MarketingHistoryKind =
  | "campaign_created"
  | "campaign_activated"
  | "campaign_paused"
  | "campaign_archived"
  | "enrolled"
  | "exited"
  | "email_sent"
  | "sms_sent"
  | "skipped"
  | "failed"
  | "workspace_paused"
  | "workspace_resumed"
  | "global_paused"
  | "global_resumed";

export type { MarketingEnrollmentStatus };
