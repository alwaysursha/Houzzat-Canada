/**
 * Display and edit helpers for a CRM lead that has no consumer User.
 * Missing email is absent, not Invalid. A newly stored phone is unverified.
 */

import type { Prisma } from "@prisma/client";
import {
  emailVerificationTag,
  phoneVerificationTag,
  type ContactVerificationStatus,
  type EmailVerificationTag,
  type PhoneVerificationTag,
} from "@/lib/crm/contact-verification";
import { recordContactVerificationReset } from "@/lib/crm/verification-activity";
import { prisma } from "@/lib/prisma";
import { parsePhoneColumnsForWrite } from "@/lib/sms/e164";

export const leadProspectScalarSelect = {
  prospectName: true,
  prospectEmail: true,
  prospectPhone: true,
  prospectPhoneE164: true,
  prospectHomeAddress: true,
  prospectPhoneVerificationOverride: true,
  prospectPhoneVerificationOverrideAt: true,
  prospectPhoneVerificationOverrideValue: true,
  prospectEmailVerificationOverride: true,
  prospectEmailVerificationOverrideAt: true,
  prospectEmailVerificationOverrideValue: true,
} as const;

export type ProspectLeadRow = {
  id: string;
  createdAt: Date;
  prospectName: string | null;
  prospectEmail: string | null;
  prospectPhone: string | null;
  prospectPhoneE164: string | null;
  prospectHomeAddress: string | null;
  prospectPhoneVerificationOverride: string | null;
  prospectPhoneVerificationOverrideAt: Date | null;
  prospectPhoneVerificationOverrideValue: string | null;
  prospectEmailVerificationOverride: string | null;
  prospectEmailVerificationOverrideAt: Date | null;
  prospectEmailVerificationOverrideValue: string | null;
};

export function prospectHasContact(lead: {
  prospectName?: string | null;
  prospectEmail?: string | null;
  prospectPhone?: string | null;
}): boolean {
  return Boolean(
    lead.prospectName?.trim() ||
      lead.prospectEmail?.trim() ||
      lead.prospectPhone?.trim(),
  );
}

export function prospectPhoneLabel(lead: {
  prospectPhone: string | null;
  prospectPhoneVerificationOverride: string | null;
  prospectPhoneVerificationOverrideAt: Date | null;
  prospectPhoneVerificationOverrideValue: string | null;
}): PhoneVerificationTag | undefined {
  if (!lead.prospectPhone?.trim()) return undefined;
  return phoneVerificationTag({
    phone: lead.prospectPhone,
    phoneOtpVerifiedAt: null,
    phoneVerifiedAt: null,
    override: lead.prospectPhoneVerificationOverride,
    overrideAt: lead.prospectPhoneVerificationOverrideAt,
    overrideValue: lead.prospectPhoneVerificationOverrideValue,
  });
}

export function prospectEmailLabel(lead: {
  prospectEmail: string | null;
  prospectEmailVerificationOverride: string | null;
  prospectEmailVerificationOverrideAt: Date | null;
  prospectEmailVerificationOverrideValue: string | null;
}): EmailVerificationTag | undefined {
  if (!lead.prospectEmail?.trim()) return undefined;
  return emailVerificationTag({
    email: lead.prospectEmail,
    emailVerifiedAt: null,
    emailSystemVerifiedAt: null,
    method: null,
    override: lead.prospectEmailVerificationOverride,
    overrideAt: lead.prospectEmailVerificationOverrideAt,
    overrideValue: lead.prospectEmailVerificationOverrideValue,
  });
}

export function prospectCustomer(lead: ProspectLeadRow) {
  if (!prospectHasContact(lead)) return null;
  const emailLabel = prospectEmailLabel(lead);
  const phoneLabel = prospectPhoneLabel(lead);
  return {
    id: `prospect:${lead.id}`,
    accountLinked: false as const,
    name: lead.prospectName,
    email: lead.prospectEmail,
    phone: lead.prospectPhone,
    phoneE164: lead.prospectPhoneE164,
    homeAddress: lead.prospectHomeAddress,
    createdAt: lead.createdAt.toISOString(),
    emailVerified: false,
    caslConsentAt: null,
    emailAlertsEnabled: false,
    ...(phoneLabel ? { phoneVerification: phoneLabel } : {}),
    ...(emailLabel ? { emailVerification: emailLabel } : {}),
  };
}

type ContactResult =
  | {
      ok: true;
      email: string | null;
      phone: string | null;
      phoneE164: string | null;
      address: string | null;
    }
  | { ok: false; status: number; message: string };

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

export async function updateProspectLeadContact(input: {
  lead: {
    id: string;
    workspaceId: string | null;
    prospectEmail: string | null;
    prospectPhone: string | null;
    prospectPhoneE164: string | null;
    prospectHomeAddress: string | null;
  };
  actorUserId: string;
  email?: string;
  phone?: string | null;
  address?: string | null;
}): Promise<ContactResult> {
  const nextEmail =
    input.email !== undefined ? input.email.trim().toLowerCase() || null : undefined;
  const parsedPhone =
    input.phone !== undefined ? parsePhoneColumnsForWrite(input.phone) : null;
  if (parsedPhone && !parsedPhone.ok) {
    return { ok: false, status: 400, message: parsedPhone.error };
  }
  const nextPhone =
    parsedPhone && "phone" in parsedPhone.columns
      ? parsedPhone.columns.phone ?? null
      : undefined;
  const nextPhoneE164 =
    parsedPhone && "phoneE164" in parsedPhone.columns
      ? parsedPhone.columns.phoneE164 ?? null
      : undefined;
  const remainingEmail = nextEmail !== undefined ? nextEmail : input.lead.prospectEmail;
  const remainingPhone =
    nextPhone !== undefined ? nextPhone : input.lead.prospectPhone;
  if (!remainingEmail?.trim() && !remainingPhone?.trim()) {
    return {
      ok: false,
      status: 400,
      message: "Enter a valid email address or phone number.",
    };
  }

  if (nextEmail && input.lead.workspaceId) {
    const [userTaken, leadTaken] = await Promise.all([
      prisma.user.findFirst({
        where: { email: nextEmail, workspaceId: input.lead.workspaceId },
        select: { id: true },
      }),
      prisma.lead.findFirst({
        where: {
          workspaceId: input.lead.workspaceId,
          prospectEmail: nextEmail,
          NOT: { id: input.lead.id },
        },
        select: { id: true },
      }),
    ]);
    if (userTaken || leadTaken) {
      return {
        ok: false,
        status: 409,
        message: "That email is already in use.",
      };
    }
  }

  if (nextPhoneE164 && input.lead.workspaceId && nextPhoneE164 !== input.lead.prospectPhoneE164) {
    const [userTaken, leadTaken] = await Promise.all([
      prisma.user.findFirst({
        where: {
          workspaceId: input.lead.workspaceId,
          phoneE164: nextPhoneE164,
          leads: { some: { workspaceId: input.lead.workspaceId } },
        },
        select: { id: true },
      }),
      prisma.lead.findFirst({
        where: {
          workspaceId: input.lead.workspaceId,
          prospectPhoneE164: nextPhoneE164,
          NOT: { id: input.lead.id },
        },
        select: { id: true },
      }),
    ]);
    if (userTaken || leadTaken) {
      return {
        ok: false,
        status: 409,
        message: "That phone number is already in use.",
      };
    }
  }

  const emailChanged =
    nextEmail !== undefined && nextEmail !== input.lead.prospectEmail;
  const phoneChanged =
    nextPhone !== undefined && nextPhone !== input.lead.prospectPhone;
  const addressChanged =
    input.address !== undefined && input.address !== input.lead.prospectHomeAddress;

  const data: Prisma.LeadUpdateInput = {};
  if (nextEmail !== undefined) {
    data.prospectEmail = nextEmail;
    if (emailChanged) {
      data.prospectEmailVerificationOverride = null;
      data.prospectEmailVerificationOverrideAt = null;
      data.prospectEmailVerificationOverrideValue = null;
    }
  }
  if (parsedPhone) {
    data.prospectPhone = nextPhone ?? null;
    data.prospectPhoneE164 = nextPhoneE164 ?? null;
    if (phoneChanged) {
      data.prospectPhoneVerificationOverride = null;
      data.prospectPhoneVerificationOverrideAt = null;
      data.prospectPhoneVerificationOverrideValue = null;
    }
  }
  if (input.address !== undefined) {
    data.prospectHomeAddress = input.address;
  }

  let updated: {
    prospectEmail: string | null;
    prospectPhone: string | null;
    prospectPhoneE164: string | null;
    prospectHomeAddress: string | null;
  };
  try {
    updated = await prisma.lead.update({
      where: { id: input.lead.id },
      data,
      select: {
        prospectEmail: true,
        prospectPhone: true,
        prospectPhoneE164: true,
        prospectHomeAddress: true,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return {
        ok: false,
        status: 409,
        message: "That contact is already in use.",
      };
    }
    throw error;
  }

  const changes: string[] = [];
  if (emailChanged) changes.push(nextEmail ? `email → ${nextEmail}` : "email cleared");
  if (phoneChanged) {
    changes.push(nextPhone ? `phone → ${nextPhone}` : "phone cleared");
  }
  if (addressChanged) {
    changes.push(input.address ? `address → ${input.address}` : "address cleared");
  }
  if (changes.length) {
    await prisma.leadActivity.create({
      data: {
        leadId: input.lead.id,
        userId: input.actorUserId,
        type: "contact_update",
        body: changes.join("; "),
        meta: {
          email: updated.prospectEmail,
          phone: updated.prospectPhone,
          homeAddress: updated.prospectHomeAddress,
        },
      },
    });
    if (emailChanged) {
      await recordContactVerificationReset({
        leadId: input.lead.id,
        actorUserId: input.actorUserId,
        channel: "email",
        valueKey: updated.prospectEmail ?? "cleared",
      });
    }
    if (phoneChanged) {
      await recordContactVerificationReset({
        leadId: input.lead.id,
        actorUserId: input.actorUserId,
        channel: "phone",
        valueKey: updated.prospectPhoneE164 ?? updated.prospectPhone ?? "cleared",
      });
    }
  }

  return {
    ok: true,
    email: updated.prospectEmail,
    phone: updated.prospectPhone,
    phoneE164: updated.prospectPhoneE164,
    address: updated.prospectHomeAddress,
  };
}

function overrideFor(action: "verified" | "unverified" | "invalid"): string {
  switch (action) {
    case "verified":
      return "AGENT";
    case "unverified":
      return "AGENT_UNVERIFIED";
    case "invalid":
      return "INVALID";
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
}

export async function applyProspectVerification(input: {
  leadId: string;
  agentId: string;
  channel: "email" | "phone";
  action: "verified" | "unverified" | "invalid";
  reason?: string | null;
}): Promise<{
  unchanged: boolean;
  phoneVerification: ContactVerificationStatus;
  emailVerification: ContactVerificationStatus;
  phoneUpdateRequestedAt: null;
  emailUpdateRequestedAt: null;
  updateRequest: "not_applicable";
}> {
  const lead = await prisma.lead.findUnique({
    where: { id: input.leadId },
    select: {
      id: true,
      customerId: true,
      ...leadProspectScalarSelect,
      createdAt: true,
    },
  });
  if (!lead || lead.customerId || !prospectHasContact(lead)) {
    throw new Error("Lead not found");
  }
  const value =
    input.channel === "phone" ? lead.prospectPhone?.trim() : lead.prospectEmail?.trim();
  if (!value) {
    throw new Error(
      input.channel === "email"
        ? "Add an email address first."
        : "Add a phone number first.",
    );
  }
  const next = overrideFor(input.action);
  const now = new Date();
  const current =
    input.channel === "phone"
      ? lead.prospectPhoneVerificationOverride
      : lead.prospectEmailVerificationOverride;
  const unchanged = current === next;
  if (!unchanged) {
    await prisma.lead.update({
      where: { id: lead.id },
      data:
        input.channel === "phone"
          ? {
              prospectPhoneVerificationOverride: next,
              prospectPhoneVerificationOverrideAt: now,
              prospectPhoneVerificationOverrideValue: value,
            }
          : {
              prospectEmailVerificationOverride: next,
              prospectEmailVerificationOverrideAt: now,
              prospectEmailVerificationOverrideValue: value,
            },
    });
    await prisma.leadActivity.create({
      data: {
        leadId: lead.id,
        userId: input.agentId,
        type: "contact_verification",
        body: `${input.channel} verification → ${next}${
          input.reason?.trim() ? ` (${input.reason.trim()})` : ""
        }`,
      },
    });
  }
  const fresh = unchanged
    ? lead
    : await prisma.lead.findUniqueOrThrow({
        where: { id: lead.id },
        select: { ...leadProspectScalarSelect, id: true, createdAt: true },
      });
  return {
    unchanged,
    phoneVerification: prospectPhoneLabel(fresh) ?? "Unverified",
    emailVerification: prospectEmailLabel(fresh) ?? "Unverified",
    phoneUpdateRequestedAt: null,
    emailUpdateRequestedAt: null,
    updateRequest: "not_applicable",
  };
}
