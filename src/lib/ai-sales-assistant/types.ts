import type {
  AiSalesChannel,
  AiSalesFeature,
  AiSalesPurpose,
  AiSalesTone,
} from "@/lib/ai-sales-assistant/policy";

export type GroundedLeadFacts = {
  leadId: string;
  workspaceId: string;
  displayName: string;
  side: "BUYER" | "SELLER" | "BOTH";
  status: string;
  agentName: string;
  agentEmail: string;
  workspaceName: string;
  confirmedPreferences: string[];
  inferredInterests: string[];
  missingInformation: string[];
  recentActivity: string[];
  communicationSummary: string;
  lastInteraction: string | null;
  unansweredQuestions: string[];
  propertyInterests: string[];
  opportunities: string[];
  engagementLabel: string;
  purchaseReadiness: string;
  recommendedAction: string;
  why: string;
  evidence: string[];
  insufficient: boolean;
  notes: string[];
  messages: string[];
};

export type AiSummaryResult = {
  customerSummary: string;
  confirmedPreferences: string[];
  inferredInterests: string[];
  recentActivity: string[];
  engagement: string;
  purchaseReadiness: string;
  communicationSummary: string;
  missingInformation: string[];
  opportunities: string[];
  recommendedAction: string;
  why: string;
  evidence: string[];
  insufficient: boolean;
};

export type AiMessageDraft = {
  channel: AiSalesChannel;
  purpose: AiSalesPurpose;
  tone: AiSalesTone;
  subject: string | null;
  body: string;
  evidence: string[];
  requiresApproval: true;
};

export type AiCallPrepResult = {
  customerSummary: string;
  lastInteraction: string;
  propertyInterests: string[];
  unansweredQuestions: string[];
  openingLine: string;
  talkingPoints: string[];
  questionsToClarify: string[];
  objective: string;
  evidence: string[];
};

export type AiSalesAssistantStatus = {
  excluded: boolean;
  readOnly: boolean;
  available: boolean;
  disabledReason: string | null;
  features: {
    summary: boolean;
    messages: boolean;
    callPrep: boolean;
  };
  usage: {
    usedThisMonth: number;
    monthlyLimit: number;
    estimatedCostUsd: number;
  };
  provider: "openai" | "template";
  providerConfigured: boolean;
};

export type AiSalesAssistantGenerateRequest = {
  feature: AiSalesFeature;
  tone?: AiSalesTone;
  channel?: AiSalesChannel;
  purpose?: AiSalesPurpose;
  regenerate?: boolean;
};

export type AiSalesAssistantGenerateResult = {
  feature: AiSalesFeature;
  model: string;
  provider: "openai" | "template";
  cached: boolean;
  generatedAt: string;
  summary: AiSummaryResult | null;
  message: AiMessageDraft | null;
  callPrep: AiCallPrepResult | null;
};
