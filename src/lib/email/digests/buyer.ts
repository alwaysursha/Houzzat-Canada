import type { Prisma } from "@prisma/client";
import { loadBuyerIntent } from "@/lib/agent/buyer-intent";
import {
  buyerIntentSearchName,
  buyerIntentToSavedQuery,
  hasUsableSearchCriteria,
  savedQueryToSearchHref,
} from "@/lib/agent/intent-to-search";
import { SITE_URL } from "@/lib/constants";
import { joinTenantOrigin, resolveWorkspaceConsumerOrigin } from "@/lib/tenancy/canonical-public-origin";
import { sendAndLogClientEmail } from "@/lib/email/client-send";
import { loadCategoryEmailEnabled } from "@/lib/communications/category-email-gate";
import { impliedConsentAllowsForUser } from "@/lib/communications/implied-consent-delivery";
import {
  buildCustomerPreferenceEmailChrome,
  preferenceFooterFields,
} from "@/lib/communications/preference-email-chrome";
import { sendPushToUserFirstEnabled } from "@/lib/notifications/push";
import {
  findNewListingsForSavedQuery,
  type DigestListingCard,
} from "@/lib/email/digests/search";
import {
  planBuyerDigest,
  savedSearchDigestCursorUpdate,
} from "@/lib/email/digests/buyer-digest-plan";
import { renderSavedSearchDigestEmail } from "@/lib/email/templates";
import { resolveLeadCustomerEmailChrome } from "@/lib/email/tenant-email-brand";
import { loadPublishedSavedSearchDigestOverride } from "@/lib/email/workspace-templates/digest-templates";
import type { EmailTemplateContentFields } from "@/lib/email/workspace-templates/types";
import { formatListPrice } from "@/lib/listings/constants";
import { withPropertyAlertUtm } from "@/lib/email/property-alert-links";
import { listingPath } from "@/lib/listings/listing-path";
import { sealCustomerEmailHref } from "@/lib/auth/email-access";
import { prisma } from "@/lib/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;
const BUYER_DIGEST_LIMIT = 12;
const PACE_MS = 350;

export type DigestRunStats = {
  checked: number;
  sent: number;
  skipped: number;
  failed: number;
};

export type BuyerDigestUser = {
  id: string;
  email: string;
  name: string | null;
  workspaceId: string | null;
  lastBuyerDigestAt: Date | null;
};

export type BuyerDigestPrimary = {
  id: string;
  name: string;
  query: unknown;
  emailAlerts: boolean;
  lastAlertedAt: Date | null;
};

export type BuyerDigestDeps = {
  listUsers: (opts?: { userId?: string }) => Promise<BuyerDigestUser[]>;
  findPrimary: (userId: string) => Promise<BuyerDigestPrimary | null>;
  categoryEnabled: (userId: string) => Promise<boolean>;
  /** False only when this user's implied consent for the digest has expired. */
  impliedConsentAllows: (userId: string) => Promise<boolean>;
  findListings: typeof findNewListingsForSavedQuery;
  preferenceChrome: typeof buildCustomerPreferenceEmailChrome;
  leadChrome: typeof resolveLeadCustomerEmailChrome;
  publishedOverride: typeof loadPublishedSavedSearchDigestOverride;
  send: typeof sendAndLogClientEmail;
  push: typeof sendPushToUserFirstEnabled;
  persistCursor: (userId: string, searchId: string, now: Date) => Promise<void>;
  sleep: (ms: number) => Promise<unknown>;
  consumerOrigin: (workspaceId: string) => Promise<string>;
  /** When omitted, listing and search URLs stay public and unchanged. */
  sealHref?: (input: {
    workspaceId: string;
    userId: string;
    href: string;
  }) => Promise<string | null>;
};

function defaultBuyerDigestDeps(): BuyerDigestDeps {
  return {
    listUsers: async (opts) =>
      prisma.user.findMany({
        where: {
          ...(opts?.userId ? { id: opts.userId } : {}),
          isBuyer: true,
          emailAlertsEnabled: true,
          disabledAt: null,
          email: { not: "" },
        },
        select: {
          id: true,
          email: true,
          name: true,
          workspaceId: true,
          lastBuyerDigestAt: true,
        },
        take: opts?.userId ? 1 : 2000,
        orderBy: { createdAt: "asc" },
      }),
    findPrimary: async (userId) =>
      prisma.savedSearch.findFirst({
        where: { userId, isPrimary: true },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          name: true,
          query: true,
          emailAlerts: true,
          lastAlertedAt: true,
        },
      }),
    categoryEnabled: (userId) => loadCategoryEmailEnabled(userId, "buyer_digest"),
    impliedConsentAllows: impliedConsentAllowsForUser,
    findListings: findNewListingsForSavedQuery,
    preferenceChrome: buildCustomerPreferenceEmailChrome,
    leadChrome: resolveLeadCustomerEmailChrome,
    publishedOverride: loadPublishedSavedSearchDigestOverride,
    send: sendAndLogClientEmail,
    push: sendPushToUserFirstEnabled,
    persistCursor: async (userId, searchId, now) => {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: userId },
          data: { lastBuyerDigestAt: now },
        }),
        prisma.savedSearch.update({
          where: { id: searchId },
          data: savedSearchDigestCursorUpdate(now),
        }),
      ]);
    },
    sleep,
    consumerOrigin: (workspaceId) => resolveWorkspaceConsumerOrigin(workspaceId),
    sealHref: sealCustomerEmailHref,
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toDigestLine(listing: DigestListingCard, origin: string) {
  const beds =
    listing.bedsLabel?.trim() ||
    (Number.isInteger(listing.beds)
      ? String(listing.beds)
      : listing.beds.toFixed(1));
  const baths = Number.isInteger(listing.baths)
    ? String(listing.baths)
    : listing.baths.toFixed(1);
  return {
    mlsNumber: listing.mlsNumber,
    addressLine: listing.addressLine,
    city: listing.city,
    priceLabel: formatListPrice(listing.listPrice),
    metaLabel: `${beds} bed · ${baths} bath`,
    bedsLabel: beds,
    bathsLabel: baths,
    sqftLabel: listing.sqft ? `${listing.sqft.toLocaleString("en-CA")} sqft` : null,
    imageUrl: listing.imageUrl,
    isNew: true,
    listingUrl: withPropertyAlertUtm(
      joinTenantOrigin(origin, listingPath(listing)),
      listing.mlsNumber,
    ),
  };
}

/**
 * Materialize a browse-derived primary only when the customer has none.
 * Never called for an existing primary.
 */
async function createBrowsePrimarySavedSearch(input: {
  userId: string;
  query: Record<string, unknown>;
  name: string;
}) {
  await prisma.savedSearch.updateMany({
    where: { userId: input.userId, isPrimary: true },
    data: { isPrimary: false },
  });

  return prisma.savedSearch.create({
    data: {
      userId: input.userId,
      name: input.name,
      query: input.query as Prisma.InputJsonValue,
      emailAlerts: true,
      isPrimary: true,
    },
  });
}

export async function runBuyerSavedSearchDigests(opts?: {
  userId?: string;
  /** Force since window (testing). */
  since?: Date;
  dryRun?: boolean;
  /** Isolated fixtures for the scheduled pipeline. Production omits this. */
  deps?: Partial<BuyerDigestDeps>;
}): Promise<DigestRunStats> {
  const deps: BuyerDigestDeps = { ...defaultBuyerDigestDeps(), ...opts?.deps };
  if (opts?.deps && !Object.prototype.hasOwnProperty.call(opts.deps, "sealHref")) {
    deps.sealHref = undefined;
  }
  const stats: DigestRunStats = {
    checked: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
  };

  const users = await deps.listUsers(opts);

  for (const user of users) {
    stats.checked += 1;
    try {
      const existingPrimary = await deps.findPrimary(user.id);

      let browseQuery: Record<string, unknown> | null = null;
      let browseName: string | null = null;
      let browseUsable = false;
      if (!existingPrimary) {
        const savedSearches = await prisma.savedSearch.findMany({
          where: { userId: user.id },
          select: { name: true, query: true },
          take: 20,
          orderBy: { updatedAt: "desc" },
        });
        const intent = await loadBuyerIntent({
          customerId: user.id,
          customerName: user.name,
          savedSearches,
        });
        browseUsable =
          intent.source !== "thin" &&
          hasUsableSearchCriteria(intent.criteria);
        if (browseUsable) {
          browseQuery = buyerIntentToSavedQuery(intent.criteria);
          browseName = buyerIntentSearchName(intent.criteria);
        }
      }

      const plan = planBuyerDigest({
        primary: existingPrimary
          ? {
              id: existingPrimary.id,
              query: existingPrimary.query,
              emailAlerts: existingPrimary.emailAlerts,
              lastAlertedAt: existingPrimary.lastAlertedAt,
            }
          : null,
        browseQuery,
        browseName,
        browseUsable,
      });

      if (plan.action === "skip") {
        stats.skipped += 1;
        continue;
      }

      const primary =
        plan.action === "create_from_browse" && !opts?.dryRun
          ? await createBrowsePrimarySavedSearch({
              userId: user.id,
              query: plan.query,
              name: plan.name,
            })
          : existingPrimary;

      if (primary && !primary.emailAlerts) {
        stats.skipped += 1;
        continue;
      }

      if (!(await deps.categoryEnabled(user.id))) {
        stats.skipped += 1;
        continue;
      }

      if (!(await deps.impliedConsentAllows(user.id))) {
        stats.skipped += 1;
        continue;
      }

      const since =
        opts?.since ??
        primary?.lastAlertedAt ??
        user.lastBuyerDigestAt ??
        new Date(Date.now() - DAY_MS);

      const listings = await deps.findListings(plan.query, {
        since,
        limit: BUYER_DIGEST_LIMIT,
      });

      if (!listings.length) {
        stats.skipped += 1;
        console.info("[digest:buyer] skip empty", user.email);
        continue;
      }

      const publicOrigin = user.workspaceId
        ? await deps.consumerOrigin(user.workspaceId)
        : SITE_URL.replace(/\/$/, "");
      const searchHref = savedQueryToSearchHref(plan.query);
      const searchName =
        plan.action === "create_from_browse"
          ? plan.name
          : (primary?.name ?? "Saved search");
      const chrome = user.workspaceId
        ? await deps.preferenceChrome({
            userId: user.id,
            workspaceId: user.workspaceId,
            email: user.email,
          })
        : null;
      const leadMail = user.workspaceId
        ? await deps.leadChrome({
            workspaceId: user.workspaceId,
            customerId: user.id,
          })
        : null;
      // Phase 2C-3 — published SAVED_SEARCH_DIGEST only (drafts ignored).
      // Seller digest templates never load here.
      let publishedSavedSearchDigest: EmailTemplateContentFields | null = null;
      if (user.workspaceId) {
        publishedSavedSearchDigest = await deps.publishedOverride({
          workspaceId: user.workspaceId,
        });
      }
      const seal = deps.sealHref;
      const listingsForEmail = await Promise.all(
        listings.map(async (listing) => {
          const line = toDigestLine(listing, publicOrigin);
          if (!seal || !user.workspaceId) return line;
          const sealed = await seal({
            workspaceId: user.workspaceId,
            userId: user.id,
            href: line.listingUrl,
          });
          return { ...line, listingUrl: sealed ?? line.listingUrl };
        }),
      );
      const rawSearchUrl = withPropertyAlertUtm(
        joinTenantOrigin(publicOrigin, searchHref),
        "saved_search",
      );
      const searchUrl =
        seal && user.workspaceId
          ? ((await seal({
              workspaceId: user.workspaceId,
              userId: user.id,
              href: rawSearchUrl,
            })) ?? rawSearchUrl)
          : rawSearchUrl;
      const rendered = renderSavedSearchDigestEmail({
        name: user.name,
        searchName,
        listings: listingsForEmail,
        searchUrl,
        ...preferenceFooterFields(chrome),
        ...(leadMail?.chrome ?? {}),
        publishedSavedSearchDigestTemplate: publishedSavedSearchDigest,
      });

      if (opts?.dryRun) {
        console.info(
          "[digest:buyer] dry-run",
          user.email,
          listings.length,
          rendered.subject,
        );
        stats.sent += 1;
        continue;
      }

      const result = await deps.send({
        to: user.email,
        rendered,
        stream: "alerts",
        customerId: user.id,
        replyTo: leadMail?.replyTo,
      });

      if (!result.ok) {
        stats.failed += 1;
        console.error("[digest:buyer] send failed", user.email, result.error);
        continue;
      }

      void deps.push(
        user.id,
        ["morning_digest", "saved_search_match"],
        {
          title: "New homes for you",
          body:
            listings.length === 1
              ? "1 new match from your saved search"
              : `${listings.length} new matches from your saved search`,
          href: searchHref,
        },
      );

      const now = new Date();
      if (!primary) {
        stats.failed += 1;
        console.error("[digest:buyer] missing primary after send", user.email);
        continue;
      }
      await deps.persistCursor(user.id, primary.id, now);

      stats.sent += 1;
      console.info(
        "[digest:buyer] sent",
        user.email,
        listings.length,
        result.status === "sent" ? result.providerId : result.status,
      );
      await deps.sleep(PACE_MS);
    } catch (err) {
      stats.failed += 1;
      console.error("[digest:buyer] error", user.email, err);
    }
  }

  return stats;
}
