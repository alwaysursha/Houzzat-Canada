import { hostname } from "node:os";
import { Prisma } from "@prisma/client";
import { computeHotnessMap } from "@/lib/agent/hotness";
import { INTELLIGENCE_HOT_MIN } from "@/lib/agent/lead-intelligence";
import { loadWorkspaceMatchingOpportunities } from "@/lib/agent/load-launchpad-opportunities";
import { openLeadHandoffHref } from "@/lib/agent/lead-profile-query";
import { recordLeadActivityOnce } from "@/lib/crm/record-lead-activity";
import {
  claimIntelligentAutomationWorkerLock,
  ensureIntelligentAutomationDefaults,
  readIntelligentAutomationGlobalControl,
  readIntelligentAutomationWorkspaceControl,
  releaseIntelligentAutomationWorkerLock,
  stampIntelligentAutomationWorkerRun,
} from "@/lib/intelligent-automation/control";
import {
  automationIdempotencyKey,
  automationTaskMarker,
  dayStamp,
  defaultRuleFor,
  existingTaskBlocksAutomation,
  inQuietHours,
  isUnansweredCustomerMessage,
  leadEligibleForAutomation,
  triggerIsAfterActivation,
  type IntelligentAutomationRuleKey,
} from "@/lib/intelligent-automation/policy";
import { isPushTypeEnabled } from "@/lib/notifications/catalog";
import { sendPushToUser } from "@/lib/notifications/push";
import { prisma } from "@/lib/prisma";
import { authorizeStaffRecipientForLead } from "@/lib/workspace-notification-recipients";

const WORKSPACE_BATCH = 8;
const CANDIDATE_BATCH = 25;
const PENDING_RETRY_MS = 2 * 60_000;

export type IntelligentAutomationWorkerResult = {
  skipped: boolean;
  reason?: string;
  workspaces: number;
  created: number;
  notified: number;
  skippedActions: number;
  failed: number;
};

type Candidate = {
  ruleKey: IntelligentAutomationRuleKey;
  leadId: string | null;
  agentId: string | null;
  triggerAt: Date;
  stamp: string;
  title: string;
  reason: string;
  href: string;
};

const leadSelect = {
  id: true,
  workspaceId: true,
  organizationId: true,
  assignedAgentId: true,
  customerId: true,
  status: true,
  score: true,
  createdAt: true,
  firstRespondedAt: true,
  source: true,
  inquiryTag: true,
  intent: true,
  isBuyer: true,
  isSeller: true,
  prospectName: true,
  customer: { select: { name: true, email: true, workspaceId: true } },
} as const;

function leadName(lead: {
  prospectName: string | null;
  customer: { name: string | null; email: string | null } | null;
}): string {
  return (
    lead.customer?.name?.trim() ||
    lead.prospectName?.trim() ||
    lead.customer?.email?.trim() ||
    "Lead"
  );
}

function isUniqueConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

async function loadHotness(leads: Array<{
  id: string;
  customerId: string | null;
  status: string;
  score: number;
  createdAt: Date;
  firstRespondedAt: Date | null;
  workspaceId: string | null;
  source: string | null;
  inquiryTag: string | null;
  intent: string | null;
  isBuyer: boolean | null;
  isSeller: boolean | null;
}>) {
  return computeHotnessMap(
    leads.map((lead) => ({
      id: lead.id,
      customerId: lead.customerId,
      status: lead.status,
      score: lead.score,
      createdAt: lead.createdAt,
      firstRespondedAt: lead.firstRespondedAt,
      workspaceId: lead.workspaceId,
      source: lead.source,
      inquiryTag: lead.inquiryTag,
      intent: lead.intent,
      isBuyer: lead.isBuyer,
      isSeller: lead.isSeller,
    })),
  );
}

async function collectCandidates(input: {
  workspaceId: string;
  activatedAt: Date;
  now: Date;
  timeZone: string;
  rule: {
    key: string;
    delayMinutes: number;
    threshold: number | null;
  };
}): Promise<Candidate[]> {
  const ruleKey = input.rule.key as IntelligentAutomationRuleKey;
  const defaults = defaultRuleFor(ruleKey);
  if (!defaults) return [];
  const delayMs = Math.max(0, input.rule.delayMinutes) * 60_000;
  const dueBefore = new Date(input.now.getTime() - delayMs);

  switch (ruleKey) {
    case "new_lead_uncontacted": {
      const leads = await prisma.lead.findMany({
        where: {
          workspaceId: input.workspaceId,
          status: "NEW_LEAD",
          firstRespondedAt: null,
          createdAt: { gte: input.activatedAt, lte: dueBefore },
          assignedAgentId: { not: null },
        },
        select: leadSelect,
        take: CANDIDATE_BATCH,
        orderBy: { createdAt: "asc" },
      });
      return leads.map((lead) => ({
        ruleKey,
        leadId: lead.id,
        agentId: lead.assignedAgentId,
        triggerAt: lead.createdAt,
        stamp: "once",
        title: `Call uncontacted lead: ${leadName(lead)}`,
        reason: "New lead has not been contacted within the configured delay.",
        href: openLeadHandoffHref(lead.id),
      }));
    }
    case "hot_threshold":
    case "reactivated": {
      const leads = await prisma.lead.findMany({
        where: {
          workspaceId: input.workspaceId,
          assignedAgentId: { not: null },
          status: { not: "UNSUBSCRIBED" },
        },
        select: leadSelect,
        take: 80,
        orderBy: { updatedAt: "desc" },
      });
      const hotMap = await loadHotness(leads);
      const out: Candidate[] = [];
      for (const lead of leads) {
        const snap = hotMap.get(lead.id);
        if (!snap) continue;
        if (ruleKey === "hot_threshold" && snap.classification !== "HOT") {
          continue;
        }
        if (ruleKey === "reactivated" && !snap.reactivated) continue;
        const triggerAt = snap.lastSeenAt ?? lead.createdAt;
        if (!triggerIsAfterActivation({ triggerAt, activatedAt: input.activatedAt })) {
          continue;
        }
        out.push({
          ruleKey,
          leadId: lead.id,
          agentId: lead.assignedAgentId,
          triggerAt,
          stamp: dayStamp(input.now, input.timeZone),
          title:
            ruleKey === "hot_threshold"
              ? `Follow up hot lead: ${leadName(lead)}`
              : `Follow up reactivated lead: ${leadName(lead)}`,
          reason:
            ruleKey === "hot_threshold"
              ? `Lead crossed the Hot intelligence threshold (${INTELLIGENCE_HOT_MIN}).`
              : "Lead reactivated after a quiet period.",
          href: openLeadHandoffHref(lead.id),
        });
        if (out.length >= CANDIDATE_BATCH) break;
      }
      return out;
    }
    case "unanswered_chat_sms": {
      const conversations = await prisma.conversation.findMany({
        where: { workspaceId: input.workspaceId, status: "OPEN" },
        select: {
          id: true,
          leadId: true,
          lastMessageAt: true,
          lead: { select: leadSelect },
        },
        take: 80,
        orderBy: { lastMessageAt: "desc" },
      });
      const out: Candidate[] = [];
      for (const conversation of conversations) {
        const lead = conversation.lead;
        if (!lead || lead.workspaceId !== input.workspaceId) continue;
        const [lastCustomer, lastAgent] = await Promise.all([
          prisma.message.findFirst({
            where: {
              workspaceId: input.workspaceId,
              conversationId: conversation.id,
              senderKind: "CUSTOMER",
              deletedAt: null,
              channel: { in: ["CHAT", "SMS"] },
            },
            orderBy: { createdAt: "desc" },
            select: { id: true, createdAt: true, channel: true },
          }),
          prisma.message.findFirst({
            where: {
              workspaceId: input.workspaceId,
              conversationId: conversation.id,
              senderKind: "AGENT",
              deletedAt: null,
            },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true },
          }),
        ]);
        if (
          !isUnansweredCustomerMessage({
            lastCustomerAt: lastCustomer?.createdAt ?? null,
            lastAgentAt: lastAgent?.createdAt ?? null,
          })
        ) {
          continue;
        }
        if (!lastCustomer) continue;
        if (lastCustomer.createdAt > dueBefore) continue;
        if (
          !triggerIsAfterActivation({
            triggerAt: lastCustomer.createdAt,
            activatedAt: input.activatedAt,
          })
        ) {
          continue;
        }
        out.push({
          ruleKey,
          leadId: lead.id,
          agentId: lead.assignedAgentId,
          triggerAt: lastCustomer.createdAt,
          stamp: lastCustomer.id,
          title: `Reply to unanswered ${lastCustomer.channel === "SMS" ? "SMS" : "chat"}: ${leadName(lead)}`,
          reason:
            "Latest customer chat or SMS has no agent reply. Reading the thread is not a reply.",
          href: openLeadHandoffHref(lead.id),
        });
        if (out.length >= CANDIDATE_BATCH) break;
      }
      return out;
    }
    case "multiple_saved_properties": {
      const since = new Date(input.now.getTime() - 7 * 24 * 60 * 60_000);
      const threshold = input.rule.threshold ?? defaults.threshold ?? 3;
      const leads = await prisma.lead.findMany({
        where: {
          workspaceId: input.workspaceId,
          assignedAgentId: { not: null },
          customerId: { not: null },
        },
        select: leadSelect,
        take: 80,
        orderBy: { updatedAt: "desc" },
      });
      const out: Candidate[] = [];
      for (const lead of leads) {
        if (!lead.customerId) continue;
        if (lead.customer?.workspaceId !== input.workspaceId) continue;
        const saves = await prisma.savedListing.findMany({
          where: { userId: lead.customerId, createdAt: { gte: since } },
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 20,
        });
        if (saves.length < threshold) continue;
        const triggerAt = saves[0]?.createdAt ?? input.now;
        if (!triggerIsAfterActivation({ triggerAt, activatedAt: input.activatedAt })) {
          continue;
        }
        out.push({
          ruleKey,
          leadId: lead.id,
          agentId: lead.assignedAgentId,
          triggerAt,
          stamp: dayStamp(input.now, input.timeZone),
          title: `Follow up saved homes: ${leadName(lead)}`,
          reason: `Lead saved ${saves.length} properties in the last 7 days.`,
          href: openLeadHandoffHref(lead.id),
        });
        if (out.length >= CANDIDATE_BATCH) break;
      }
      return out;
    }
    case "viewing_request": {
      const [appointments, tours, inquiries] = await Promise.all([
        prisma.appointment.findMany({
          where: {
            lead: { workspaceId: input.workspaceId },
            type: { in: ["SHOWING", "VIRTUAL_VIEWING"] },
            status: { in: ["REQUESTED", "CONFIRMED", "RESCHEDULED"] },
            createdAt: { gte: input.activatedAt },
          },
          select: {
            id: true,
            leadId: true,
            createdAt: true,
            lead: { select: leadSelect },
          },
          take: CANDIDATE_BATCH,
          orderBy: { createdAt: "desc" },
        }),
        prisma.viewingTour.findMany({
          where: {
            workspaceId: input.workspaceId,
            status: "REQUESTED",
            requestedAt: { gte: input.activatedAt },
          },
          select: {
            id: true,
            leadId: true,
            requestedAt: true,
            createdAt: true,
            lead: { select: leadSelect },
          },
          take: CANDIDATE_BATCH,
        }),
        prisma.lead.findMany({
          where: {
            workspaceId: input.workspaceId,
            createdAt: { gte: input.activatedAt },
            OR: [{ source: "SHOWING_REQUEST" }, { inquiryTag: "VIEWING" }],
          },
          select: leadSelect,
          take: CANDIDATE_BATCH,
        }),
      ]);
      const out: Candidate[] = [];
      const seen = new Set<string>();
      for (const row of appointments) {
        if (!row.leadId || !row.lead || seen.has(row.leadId)) continue;
        seen.add(row.leadId);
        out.push({
          ruleKey,
          leadId: row.leadId,
          agentId: row.lead.assignedAgentId,
          triggerAt: row.createdAt,
          stamp: row.id,
          title: `Schedule viewing: ${leadName(row.lead)}`,
          reason: "Verified viewing or showing request.",
          href: openLeadHandoffHref(row.leadId),
        });
      }
      for (const row of tours) {
        if (!row.leadId || !row.lead || seen.has(row.leadId)) continue;
        seen.add(row.leadId);
        const triggerAt = row.requestedAt ?? row.createdAt;
        out.push({
          ruleKey,
          leadId: row.leadId,
          agentId: row.lead.assignedAgentId,
          triggerAt,
          stamp: row.id,
          title: `Schedule viewing: ${leadName(row.lead)}`,
          reason: "Verified viewing tour request.",
          href: openLeadHandoffHref(row.leadId),
        });
      }
      for (const lead of inquiries) {
        if (seen.has(lead.id)) continue;
        seen.add(lead.id);
        out.push({
          ruleKey,
          leadId: lead.id,
          agentId: lead.assignedAgentId,
          triggerAt: lead.createdAt,
          stamp: lead.id,
          title: `Schedule viewing: ${leadName(lead)}`,
          reason: "Verified viewing inquiry.",
          href: openLeadHandoffHref(lead.id),
        });
      }
      return out.slice(0, CANDIDATE_BATCH);
    }
    case "seller_valuation": {
      const [leads, appointments] = await Promise.all([
        prisma.lead.findMany({
          where: {
            workspaceId: input.workspaceId,
            createdAt: { gte: input.activatedAt },
            OR: [{ source: "HOME_VALUATION" }, { inquiryTag: "HOME_VALUE" }],
          },
          select: leadSelect,
          take: CANDIDATE_BATCH,
        }),
        prisma.appointment.findMany({
          where: {
            lead: { workspaceId: input.workspaceId },
            type: "VALUATION_CALL",
            createdAt: { gte: input.activatedAt },
          },
          select: {
            id: true,
            leadId: true,
            createdAt: true,
            lead: { select: leadSelect },
          },
          take: CANDIDATE_BATCH,
        }),
      ]);
      const out: Candidate[] = [];
      const seen = new Set<string>();
      for (const lead of leads) {
        seen.add(lead.id);
        out.push({
          ruleKey,
          leadId: lead.id,
          agentId: lead.assignedAgentId,
          triggerAt: lead.createdAt,
          stamp: lead.id,
          title: `Follow up valuation: ${leadName(lead)}`,
          reason: "Verified seller home valuation request.",
          href: openLeadHandoffHref(lead.id),
        });
      }
      for (const row of appointments) {
        if (!row.leadId || !row.lead || seen.has(row.leadId)) continue;
        seen.add(row.leadId);
        out.push({
          ruleKey,
          leadId: row.leadId,
          agentId: row.lead.assignedAgentId,
          triggerAt: row.createdAt,
          stamp: row.id,
          title: `Follow up valuation: ${leadName(row.lead)}`,
          reason: "Verified valuation appointment request.",
          href: openLeadHandoffHref(row.leadId),
        });
      }
      return out.slice(0, CANDIDATE_BATCH);
    }
    case "overdue_follow_up": {
      const tasks = await prisma.agentTask.findMany({
        where: {
          workspaceId: input.workspaceId,
          status: "OPEN",
          dueAt: { lt: dueBefore, gte: input.activatedAt },
          leadId: { not: null },
        },
        select: {
          id: true,
          leadId: true,
          title: true,
          body: true,
          dueAt: true,
          assigneeId: true,
        },
        take: CANDIDATE_BATCH,
        orderBy: { dueAt: "asc" },
      });
      return tasks
        .filter((task) => !task.body?.includes("automation:overdue_follow_up"))
        .map((task) => ({
          ruleKey,
          leadId: task.leadId,
          agentId: task.assigneeId,
          triggerAt: task.dueAt,
          stamp: task.id,
          title: `Overdue follow-up: ${task.title}`,
          reason: "An existing follow-up task is overdue.",
          href: task.leadId ? openLeadHandoffHref(task.leadId) : "/agent/tasks",
        }));
    }
    case "daily_priority_summary": {
      const leads = await prisma.lead.findMany({
        where: {
          workspaceId: input.workspaceId,
          assignedAgentId: { not: null },
          status: { notIn: ["UNSUBSCRIBED", "PAST_CLIENT"] },
        },
        select: leadSelect,
        take: 120,
      });
      const hotMap = await loadHotness(leads);
      const byAgent = new Map<string, number>();
      for (const lead of leads) {
        if (!lead.assignedAgentId) continue;
        const snap = hotMap.get(lead.id);
        if (!snap) continue;
        if (snap.classification === "HOT" || snap.followUpUrgency >= 40) {
          byAgent.set(
            lead.assignedAgentId,
            (byAgent.get(lead.assignedAgentId) ?? 0) + 1,
          );
        }
      }
      const stamp = dayStamp(input.now, input.timeZone);
      return [...byAgent.entries()].slice(0, CANDIDATE_BATCH).map(
        ([agentId, count]) => ({
          ruleKey,
          leadId: null,
          agentId,
          triggerAt: input.now,
          stamp,
          title: "Daily priority summary",
          reason: `${count} priority lead${count === 1 ? "" : "s"} need follow-up today.`,
          href: "/agent",
        }),
      );
    }
    case "new_high_match":
    case "price_reduction_interest":
    case "high_intent_reactivation":
    case "property_specific_follow_up": {
      const opportunities = await loadWorkspaceMatchingOpportunities(
        input.workspaceId,
      );
      const kind =
        ruleKey === "new_high_match"
          ? "NEW_HIGH_MATCH"
          : ruleKey === "price_reduction_interest"
            ? "PRICE_REDUCTION"
            : ruleKey === "high_intent_reactivation"
              ? "REACTIVATED_HIGH_INTENT"
              : null;
      const filtered = opportunities.filter((row) => {
        if (kind) return row.kind === kind;
        return row.kind === "REPEAT_INTEREST" || row.kind === "VIEWING_FOLLOW_UP";
      });
      const leadIds = [
        ...new Set(filtered.map((row) => row.leadId)),
      ].slice(0, CANDIDATE_BATCH);
      if (leadIds.length === 0) return [];
      const leads = await prisma.lead.findMany({
        where: { workspaceId: input.workspaceId, id: { in: leadIds } },
        select: leadSelect,
      });
      const byId = new Map(leads.map((lead) => [lead.id, lead]));
      return filtered.slice(0, CANDIDATE_BATCH).flatMap((row) => {
        const lead = byId.get(row.leadId);
        if (!lead) return [];
        const triggerAt = new Date(row.recencyAt);
        if (
          !triggerIsAfterActivation({
            triggerAt,
            activatedAt: input.activatedAt,
          })
        ) {
          return [];
        }
        return [
          {
            ruleKey,
            leadId: lead.id,
            agentId: lead.assignedAgentId,
            triggerAt,
            stamp: `${row.kind}:${row.mlsNumber ?? "lead"}`,
            title: `${row.recommendedAction}: ${leadName(lead)}`,
            reason: row.reason,
            href: openLeadHandoffHref(lead.id),
          },
        ];
      });
    }
    default: {
      const _exhaustive: never = ruleKey;
      return _exhaustive;
    }
  }
}

async function skipRun(input: {
  runId: string;
  reason: string;
  summary: string;
}) {
  await prisma.intelligentAutomationRun.update({
    where: { id: input.runId },
    data: {
      status: "SKIPPED",
      skipReason: input.reason,
      summary: input.summary,
    },
  });
}

async function processCandidate(input: {
  workspaceId: string;
  now: Date;
  control: Awaited<ReturnType<typeof readIntelligentAutomationWorkspaceControl>>;
  rule: {
    key: string;
    createTask: boolean;
    notifyStaff: boolean;
    taskType: "CALL" | "EMAIL" | "TODO";
    dueMinutes: number;
    cooldownMinutes: number;
  };
  candidate: Candidate;
}): Promise<"created" | "notified" | "skipped" | "failed"> {
  const defaults = defaultRuleFor(input.candidate.ruleKey);
  if (!defaults) return "skipped";
  const idempotencyKey = automationIdempotencyKey({
    workspaceId: input.workspaceId,
    ruleKey: input.candidate.ruleKey,
    subjectId: input.candidate.leadId ?? input.candidate.agentId ?? "none",
    stamp: input.candidate.stamp,
  });

  let runId: string | null = null;
  try {
    const created = await prisma.intelligentAutomationRun.create({
      data: {
        workspaceId: input.workspaceId,
        ruleKey: input.candidate.ruleKey,
        leadId: input.candidate.leadId,
        agentId: input.candidate.agentId,
        status: "PENDING",
        idempotencyKey,
        summary: input.candidate.reason,
      },
      select: { id: true },
    });
    runId = created.id;
  } catch (error) {
    if (!isUniqueConflict(error)) throw error;
    const existing = await prisma.intelligentAutomationRun.findUnique({
      where: { idempotencyKey },
      select: { id: true, status: true, taskId: true, createdAt: true },
    });
    if (
      existing &&
      existing.status === "PENDING" &&
      !existing.taskId &&
      input.now.getTime() - existing.createdAt.getTime() >= PENDING_RETRY_MS
    ) {
      runId = existing.id;
    } else {
      return "skipped";
    }
  }

  if (!runId) return "skipped";

  try {
    const lead = input.candidate.leadId
      ? await prisma.lead.findUnique({
          where: { id: input.candidate.leadId },
          select: leadSelect,
        })
      : null;
    if (input.candidate.leadId) {
      if (!lead || lead.workspaceId !== input.workspaceId) {
        await skipRun({
          runId,
          reason: "WORKSPACE_MISMATCH",
          summary: "Lead is no longer in this workspace.",
        });
        return "skipped";
      }
      const eligibility = leadEligibleForAutomation({
        status: lead.status,
        serviceFlow: defaults.serviceFlow,
      });
      if (!eligibility.ok) {
        await skipRun({
          runId,
          reason: eligibility.reason,
          summary: `Skipped: ${eligibility.reason}`,
        });
        return "skipped";
      }
    }

    const assigneeId = lead?.assignedAgentId ?? input.candidate.agentId;
    if (!assigneeId) {
      await skipRun({
        runId,
        reason: "UNASSIGNED",
        summary: "No assigned agent at action time.",
      });
      return "skipped";
    }

    const member = await prisma.workspaceMember.findFirst({
      where: {
        workspaceId: input.workspaceId,
        userId: assigneeId,
        status: "ACTIVE",
        user: { disabledAt: null },
      },
      select: {
        user: {
          select: {
            id: true,
            pushNotificationPrefs: true,
            agentProfile: { select: { availabilityPreference: true } },
          },
        },
      },
    });
    if (!member) {
      await skipRun({
        runId,
        reason: "AGENT_INELIGIBLE",
        summary: "Assigned agent is not an active workspace member.",
      });
      return "skipped";
    }

    const dayStart = new Date(input.now);
    dayStart.setHours(0, 0, 0, 0);
    const [workspaceActions, leadActions] = await Promise.all([
      prisma.intelligentAutomationRun.count({
        where: {
          workspaceId: input.workspaceId,
          createdAt: { gte: dayStart },
          status: { in: ["CREATED", "NOTIFIED"] },
        },
      }),
      input.candidate.leadId
        ? prisma.intelligentAutomationRun.count({
            where: {
              workspaceId: input.workspaceId,
              leadId: input.candidate.leadId,
              createdAt: { gte: dayStart },
              status: { in: ["CREATED", "NOTIFIED"] },
            },
          })
        : Promise.resolve(0),
    ]);
    if (workspaceActions >= input.control.maxActionsPerDay) {
      await skipRun({
        runId,
        reason: "DAILY_LIMIT",
        summary: "Workspace daily automation limit reached.",
      });
      return "skipped";
    }
    if (
      input.candidate.leadId &&
      leadActions >= input.control.maxActionsPerLeadPerDay
    ) {
      await skipRun({
        runId,
        reason: "LEAD_DAILY_LIMIT",
        summary: "Lead daily automation limit reached.",
      });
      return "skipped";
    }

    const cooldownSince = new Date(
      input.now.getTime() - input.rule.cooldownMinutes * 60_000,
    );
    const recent = await prisma.intelligentAutomationRun.findFirst({
      where: {
        workspaceId: input.workspaceId,
        ruleKey: input.candidate.ruleKey,
        leadId: input.candidate.leadId,
        agentId: assigneeId,
        status: { in: ["CREATED", "NOTIFIED"] },
        createdAt: { gte: cooldownSince },
        id: { not: runId },
      },
      select: { id: true },
    });
    if (recent) {
      await skipRun({
        runId,
        reason: "COOLDOWN",
        summary: "Cooldown is still active for this rule.",
      });
      return "skipped";
    }

    let taskId: string | null = null;
    if (input.rule.createTask && lead?.organizationId && input.candidate.leadId) {
      const openTasks = await prisma.agentTask.findMany({
        where: {
          workspaceId: input.workspaceId,
          leadId: input.candidate.leadId,
          status: "OPEN",
        },
        select: { id: true, title: true, body: true },
        take: 40,
      });
      const blocked = openTasks.some((task) =>
        existingTaskBlocksAutomation({
          title: task.title,
          body: task.body,
          ruleKey: input.candidate.ruleKey,
          plannedTitle: input.candidate.title,
        }),
      );
      if (blocked) {
        await skipRun({
          runId,
          reason: "EXISTING_TASK",
          summary: "An open CRM or marketing task already covers this follow-up.",
        });
        return "skipped";
      }
      const task = await prisma.agentTask.create({
        data: {
          organizationId: lead.organizationId,
          workspaceId: input.workspaceId,
          leadId: input.candidate.leadId,
          assigneeId,
          type: input.rule.taskType,
          title: input.candidate.title,
          body: `${input.candidate.reason}\n${automationTaskMarker(input.candidate.ruleKey)}`,
          dueAt: new Date(input.now.getTime() + input.rule.dueMinutes * 60_000),
        },
      });
      taskId = task.id;
      await recordLeadActivityOnce({
        leadId: input.candidate.leadId,
        userId: assigneeId,
        type: "automation_task",
        body: `${input.candidate.title} — ${input.candidate.reason}`,
        dedupeKey: idempotencyKey,
        meta: {
          automation: true,
          ruleKey: input.candidate.ruleKey,
          taskId: task.id,
        },
      });
    }

    let notified = false;
    const quiet = inQuietHours({
      now: input.now,
      start: input.control.quietHoursStart,
      end: input.control.quietHoursEnd,
      timeZone: input.control.timeZone,
    });
    const away = member.user.agentProfile?.availabilityPreference === "AWAY";
    if (input.rule.notifyStaff && !quiet && !away) {
      const authorized = input.candidate.leadId
        ? await authorizeStaffRecipientForLead({
            userId: assigneeId,
            leadId: input.candidate.leadId,
            event: "intelligent_automation",
          })
        : true;
      const pushType =
        input.candidate.ruleKey === "daily_priority_summary"
          ? "task_due"
          : "task_due";
      if (
        authorized &&
        isPushTypeEnabled(member.user.pushNotificationPrefs, pushType)
      ) {
        sendPushToUser(assigneeId, {
          type: pushType,
          title: input.candidate.title,
          body: input.candidate.reason,
          href: input.candidate.href,
          leadId: input.candidate.leadId ?? undefined,
        });
        notified = true;
      }
    }

    await prisma.intelligentAutomationRun.update({
      where: { id: runId },
      data: {
        status: taskId ? "CREATED" : notified ? "NOTIFIED" : "SKIPPED",
        skipReason:
          taskId || notified
            ? quiet
              ? "QUIET_HOURS_NOTIFY_HELD"
              : away
                ? "AGENT_AWAY_NOTIFY_HELD"
                : null
            : "NO_ACTION",
        taskId,
        notified,
        agentId: assigneeId,
        summary: input.candidate.reason,
      },
    });
    if (taskId) return "created";
    if (notified) return "notified";
    return "skipped";
  } catch (error) {
    await prisma.intelligentAutomationRun.update({
      where: { id: runId },
      data: {
        status: "FAILED",
        skipReason: "EXCEPTION",
        summary:
          error instanceof Error ? error.message.slice(0, 240) : "Automation failed",
      },
    });
    return "failed";
  }
}

export async function runIntelligentAutomationWorkerTick(): Promise<IntelligentAutomationWorkerResult> {
  const owner = `${hostname()}:${process.pid}:${Date.now()}`;
  const claimed = await claimIntelligentAutomationWorkerLock(owner);
  if (!claimed) {
    return {
      skipped: true,
      reason: "LOCKED",
      workspaces: 0,
      created: 0,
      notified: 0,
      skippedActions: 0,
      failed: 0,
    };
  }

  const result: IntelligentAutomationWorkerResult = {
    skipped: false,
    workspaces: 0,
    created: 0,
    notified: 0,
    skippedActions: 0,
    failed: 0,
  };

  try {
    const global = await readIntelligentAutomationGlobalControl();
    if (global.paused) {
      await stampIntelligentAutomationWorkerRun(owner);
      return { ...result, skipped: true, reason: "GLOBAL_PAUSED" };
    }

    const workspaces = await prisma.intelligentAutomationWorkspaceControl.findMany({
      where: { activated: true, paused: false },
      select: { workspaceId: true, activatedAt: true },
      orderBy: { workspaceId: "asc" },
    });
    if (workspaces.length === 0) {
      await stampIntelligentAutomationWorkerRun(owner, null);
      return result;
    }

    const checkpoint = global.checkpointWorkspaceId;
    const startIndex = checkpoint
      ? Math.max(
          0,
          workspaces.findIndex((row) => row.workspaceId > checkpoint),
        )
      : 0;
    const ordered = [
      ...workspaces.slice(startIndex === -1 ? 0 : startIndex),
      ...workspaces.slice(0, startIndex === -1 ? 0 : startIndex),
    ].slice(0, WORKSPACE_BATCH);

    const now = new Date();
    let lastWorkspaceId: string | null = checkpoint;
    for (const workspace of ordered) {
      lastWorkspaceId = workspace.workspaceId;
      const control = await readIntelligentAutomationWorkspaceControl(
        workspace.workspaceId,
      );
      if (!control.eligible || !control.activated || control.paused) continue;
      if (!control.activatedAt) continue;
      await ensureIntelligentAutomationDefaults(workspace.workspaceId);
      const rules = await prisma.intelligentAutomationRule.findMany({
        where: { workspaceId: workspace.workspaceId, enabled: true },
      });
      result.workspaces += 1;
      for (const rule of rules) {
        try {
          const candidates = await collectCandidates({
            workspaceId: workspace.workspaceId,
            activatedAt: control.activatedAt,
            now,
            timeZone: control.timeZone,
            rule,
          });
          for (const candidate of candidates) {
            const outcome = await processCandidate({
              workspaceId: workspace.workspaceId,
              now,
              control,
              rule,
              candidate,
            });
            switch (outcome) {
              case "created":
                result.created += 1;
                break;
              case "notified":
                result.notified += 1;
                break;
              case "skipped":
                result.skippedActions += 1;
                break;
              case "failed":
                result.failed += 1;
                break;
              default: {
                const _exhaustive: never = outcome;
                throw new Error(`Unhandled outcome ${_exhaustive}`);
              }
            }
          }
        } catch (error) {
          result.failed += 1;
          console.error("[intelligent-automation] rule failed", {
            workspaceId: workspace.workspaceId,
            ruleKey: rule.key,
            error: error instanceof Error ? error.message : "unknown",
          });
        }
      }
    }

    const nextCheckpoint =
      ordered.length < workspaces.length ? lastWorkspaceId : null;
    await stampIntelligentAutomationWorkerRun(owner, nextCheckpoint);
    return result;
  } finally {
    await releaseIntelligentAutomationWorkerLock(owner);
  }
}
