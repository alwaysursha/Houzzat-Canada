/**
 * Workspace public agent identity for Listing Detail.
 * Run: pnpm listing-public-agent-identity:selftest
 *
 * Hermetic: injected Prisma only. Never reads MLS brokerageName as the agent.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import type { ListingPanelPayload } from "@/lib/listings/build-listing-panel";
import { panelPayloadToDetailViewProps } from "@/lib/listings/map-panel-to-detail-view";
import {
  resolvePublicAgentIdentity,
  type PublicAgentIdentity,
} from "@/lib/tenancy/resolve-public-agent-identity";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

type WorkspaceRow = {
  brokerageAffiliation: string | null;
  primaryAgentId: string | null;
  professionalIdentity: {
    agentRegisteredName: string | null;
    agentDesignation: string | null;
    agentCellPhone: string | null;
    brokerageRegisteredName: string | null;
    brokeragePhone: string | null;
  } | null;
  branding: {
    displayName: string | null;
    contactEmail: string | null;
    agentProfilePhotoUrl: string | null;
    brokerageLogoUrl: string | null;
  } | null;
  primaryAgent: {
    id?: string | null;
    name: string | null;
    email: string | null;
    phone: string | null;
    image?: string | null;
    agentProfile: {
      bio: string | null;
      phone: string | null;
      markets: string[];
      active: boolean;
      designation?: string | null;
      firstName?: string | null;
      lastName?: string | null;
    } | null;
  } | null;
};

function workspace(
  partial: Partial<WorkspaceRow> & { name: string; email: string },
): WorkspaceRow {
  return {
    brokerageAffiliation: partial.brokerageAffiliation ?? null,
    primaryAgentId: "agent-user",
    professionalIdentity: partial.professionalIdentity ?? {
      agentRegisteredName: partial.name,
      agentDesignation: "Sales Representative",
      agentCellPhone: "416-555-0100",
      brokerageRegisteredName: "Workspace Brokerage",
      brokeragePhone: "905-555-0100",
    },
    branding: partial.branding ?? {
      displayName: "Workspace",
      contactEmail: partial.email,
      agentProfilePhotoUrl: "https://cdn.example/a.jpg",
      brokerageLogoUrl: "https://cdn.example/logo.png",
    },
    primaryAgent: partial.primaryAgent ?? {
      id: "agent-user",
      name: partial.name,
      email: partial.email,
      phone: "416-555-0101",
      image: null,
      agentProfile: {
        bio: "Bio",
        phone: "416-555-0102",
        markets: ["Mississauga"],
        active: true,
      },
    },
  };
}

function prismaFor(
  rows: Record<string, WorkspaceRow | null>,
  opts?: {
    /** When true, primary agent has ACTIVE membership (User.image is trusted). */
    activePrimaryMembership?: boolean;
  },
) {
  const calls: string[] = [];
  const client = {
    workspace: {
      findUnique: async (args: { where: { id: string } }) => {
        calls.push(args.where.id);
        return rows[args.where.id] ?? null;
      },
    },
    workspaceMember: {
      findFirst: async (args: {
        where: { workspaceId: string; userId: string; status?: string };
      }) => {
        if (!opts?.activePrimaryMembership) return null;
        const row = rows[args.where.workspaceId];
        if (!row?.primaryAgentId) return null;
        if (args.where.userId !== row.primaryAgentId) return null;
        if (args.where.status && args.where.status !== "ACTIVE") return null;
        return {
          workspaceId: args.where.workspaceId,
          userId: args.where.userId,
          status: "ACTIVE",
        };
      },
    },
  };
  return { client: client as unknown as PrismaClient, calls };
}

function assertPublicOnly(identity: PublicAgentIdentity) {
  const keys = Object.keys(identity).sort();
  assert.deepEqual(keys, [
    "bio",
    "brokerageLogoUrl",
    "brokerageName",
    "brokeragePhone",
    "email",
    "headshotUrl",
    "markets",
    "name",
    "phone",
    "photoUrl",
    "title",
  ]);
}

async function main() {
  const a = workspace({ name: "Agent A", email: "a@workspace-a.test" });
  const b = workspace({
    name: "Agent B",
    email: "b@workspace-b.test",
    professionalIdentity: {
      agentRegisteredName: "Agent B",
      agentDesignation: "Broker",
      agentCellPhone: "647-555-0199",
      brokerageRegisteredName: "Other Brokerage",
      brokeragePhone: "905-555-0199",
    },
    branding: {
      displayName: "Other",
      contactEmail: "b@workspace-b.test",
      agentProfilePhotoUrl: "https://cdn.example/b.jpg",
      brokerageLogoUrl: "https://cdn.example/b-logo.png",
    },
  });

  const isolated = prismaFor({ "ws-a": a, "ws-b": b });
  const identityA = await resolvePublicAgentIdentity("ws-a", isolated.client);
  const identityB = await resolvePublicAgentIdentity("ws-b", isolated.client);
  assert.deepEqual(isolated.calls, ["ws-a", "ws-b"]);
  assert.equal(identityA.name, "Agent A");
  assert.equal(identityA.email, "a@workspace-a.test");
  // No ACTIVE membership token → legacy branding only.
  assert.equal(identityA.photoUrl, "https://cdn.example/a.jpg");
  assert.equal(identityB.name, "Agent B");
  assert.equal(identityB.brokerageName, "Other Brokerage");
  assert.notEqual(identityA.email, identityB.email);
  assert.notEqual(identityA.photoUrl, identityB.photoUrl);
  assertPublicOnly(identityA);

  // A stored website portrait stays after the headshot is cleared.
  const clearedPersonal = prismaFor(
    {
      "ws-cleared": workspace({
        name: "Cleared Agent",
        email: "cleared@workspace.test",
        primaryAgent: {
          id: "agent-user",
          name: "Cleared Agent",
          email: "cleared@workspace.test",
          phone: "416-555-0101",
          image: null,
          agentProfile: {
            bio: "Bio",
            phone: "416-555-0102",
            markets: ["Mississauga"],
            active: true,
          },
        },
      }),
    },
    { activePrimaryMembership: true },
  );
  const clearedIdentity = await resolvePublicAgentIdentity(
    "ws-cleared",
    clearedPersonal.client,
  );
  assert.equal(clearedIdentity.photoUrl, "https://cdn.example/a.jpg");
  assert.equal(clearedIdentity.headshotUrl, null);

  // With no stored portrait, the active primary headshot is public.
  const personalPhoto = "https://cdn.example/personal.jpg";
  const withPersonal = prismaFor(
    {
      "ws-personal": workspace({
        name: "Personal Agent",
        email: "personal@workspace.test",
        branding: {
          displayName: "Workspace",
          contactEmail: "personal@workspace.test",
          agentProfilePhotoUrl: null,
          brokerageLogoUrl: null,
        },
        primaryAgent: {
          id: "agent-user",
          name: "Personal Agent",
          email: "personal@workspace.test",
          phone: "416-555-0101",
          image: personalPhoto,
          agentProfile: {
            bio: "Bio",
            phone: "416-555-0102",
            markets: ["Mississauga"],
            active: true,
          },
        },
      }),
    },
    { activePrimaryMembership: true },
  );
  const personalIdentity = await resolvePublicAgentIdentity(
    "ws-personal",
    withPersonal.client,
  );
  assert.equal(personalIdentity.photoUrl, personalPhoto);
  assert.equal(personalIdentity.headshotUrl, personalPhoto);

  const portraitUrl = "https://cdn.example/workspaces/ws-split/branding/agent-profile/portrait.jpg";
  const headshotUrl = "https://cdn.example/workspaces/ws-split/agents/agent-user/profile/headshot.jpg";
  const split = prismaFor(
    {
      "ws-split": workspace({
        name: "Split Agent",
        email: "split@workspace.test",
        branding: {
          displayName: "Workspace",
          contactEmail: "split@workspace.test",
          agentProfilePhotoUrl: portraitUrl,
          brokerageLogoUrl: null,
        },
        primaryAgent: {
          id: "agent-user",
          name: "Split Agent",
          email: "split@workspace.test",
          phone: "416-555-0101",
          image: headshotUrl,
          agentProfile: {
            bio: "Bio",
            phone: "416-555-0102",
            markets: ["Mississauga"],
            active: true,
          },
        },
      }),
    },
    { activePrimaryMembership: true },
  );
  const splitIdentity = await resolvePublicAgentIdentity("ws-split", split.client);
  assert.equal(splitIdentity.photoUrl, portraitUrl);
  assert.equal(splitIdentity.headshotUrl, headshotUrl);

  const emptyCalls = prismaFor({});
  const missingWorkspace = await resolvePublicAgentIdentity(
    "   ",
    emptyCalls.client,
  );
  assert.equal(emptyCalls.calls.length, 0);
  assert.equal(missingWorkspace.name, null);
  assert.deepEqual(missingWorkspace.markets, []);

  const sparse = prismaFor({
    "ws-sparse": {
      brokerageAffiliation: "   ",
      primaryAgentId: null,
      professionalIdentity: {
        agentRegisteredName: "Named Agent",
        agentDesignation: "  ",
        agentCellPhone: "",
        brokerageRegisteredName: null,
        brokeragePhone: null,
      },
      branding: {
        displayName: "Brand",
        contactEmail: null,
        agentProfilePhotoUrl: null,
        brokerageLogoUrl: null,
      },
      primaryAgent: null,
    },
  });
  const sparseIdentity = await resolvePublicAgentIdentity(
    "ws-sparse",
    sparse.client,
  );
  assert.equal(sparseIdentity.name, "Named Agent");
  const canonical = prismaFor({
    "ws-canonical": workspace({
      name: "Canonical Name",
      email: "canonical@tenant.test",
      professionalIdentity: {
        agentRegisteredName: "Stale Registered",
        agentDesignation: "Stale Title",
        agentCellPhone: "000-000-0000",
        brokerageRegisteredName: "Brokerage Co",
        brokeragePhone: null,
      },
      primaryAgent: {
        id: "agent-user",
        name: "Canonical Name",
        email: "canonical@tenant.test",
        phone: "416-555-0199",
        image: null,
        agentProfile: {
          bio: null,
          phone: "111-111-1111",
          markets: [],
          active: true,
          designation: "Broker",
          firstName: "Old",
          lastName: "Split",
        },
      },
    }),
  });
  const canonicalIdentity = await resolvePublicAgentIdentity(
    "ws-canonical",
    canonical.client,
  );
  assert.equal(canonicalIdentity.name, "Canonical Name");
  assert.equal(canonicalIdentity.title, "Broker");
  assert.equal(canonicalIdentity.phone, "416-555-0199");
  assert.equal(canonicalIdentity.email, "canonical@tenant.test");
  assert.equal(canonicalIdentity.brokerageName, "Brokerage Co");
  assert.equal(sparseIdentity.title, null);
  assert.equal(sparseIdentity.photoUrl, null);
  assert.equal(sparseIdentity.phone, null);
  assert.equal(sparseIdentity.email, null);
  assert.equal(sparseIdentity.brokerageName, null);
  assert.equal(sparseIdentity.bio, null);

  const unknown = await resolvePublicAgentIdentity(
    "ws-missing",
    prismaFor({}).client,
  );
  assert.equal(unknown.name, null);

  const props = panelPayloadToDetailViewProps({
    access: {
      signedIn: true,
      canSeeRestricted: true,
      detailsLocked: false,
      needsEmailVerification: false,
      vowBlocked: false,
      gateDetails: {
        title: "Details",
        body: "Body",
        cta: "sign-in",
        ctaLabel: "Sign in",
      },
      gateSold: {
        title: "Sold",
        body: "Body",
        cta: "sign-in",
        ctaLabel: "Sign in",
      },
    },
    canonicalPath: "/listing/sample/X1",
    photos: [],
    listingHistoryRows: [],
    sessionContact: null,
    publicAgent: identityA,
    listing: {
      id: "listing-1",
      mlsNumber: "X1",
      listingKey: null,
      status: "ACTIVE",
      transactionType: "SALE",
      segment: "RESIDENTIAL",
      propertyType: "DETACHED",
      dataSource: "proptx",
      listPrice: 1,
      soldPrice: null,
      beds: 3,
      baths: 2,
      sqft: null,
      parkingSpaces: 2,
      addressLine: "1 Main St",
      unitNumber: null,
      city: "Mississauga",
      community: null,
      province: "ON",
      postalCode: null,
      description: "",
      brokerageName: "MLS Listing Brokerage",
      taxes: null,
      maintenanceFee: null,
      yearBuilt: null,
      lat: 0,
      lng: 0,
      listedAt: "2026-01-01T00:00:00.000Z",
      soldAt: null,
      updatedAtMls: null,
      facts: null,
      history: [],
      media: [],
      rooms: [],
      openHouses: [],
    },
  } as ListingPanelPayload);
  assert.equal(props.publicAgent?.name, "Agent A");
  assert.equal(props.publicAgent?.brokerageName, "Workspace Brokerage");
  assert.notEqual(props.publicAgent?.name, "MLS Listing Brokerage");
  assert.notEqual(
    props.publicAgent?.brokerageName,
    props.listing.brokerageName,
  );

  const withoutAgent = panelPayloadToDetailViewProps({
    ...({
      access: props && {
        signedIn: false,
        canSeeRestricted: false,
        detailsLocked: false,
        needsEmailVerification: false,
        vowBlocked: false,
        gateDetails: {
          title: "Details",
          body: "Body",
          cta: "sign-in",
          ctaLabel: "Sign in",
        },
        gateSold: {
          title: "Sold",
          body: "Body",
          cta: "sign-in",
          ctaLabel: "Sign in",
        },
      },
      canonicalPath: "/listing/sample/X1",
      photos: [],
      listingHistoryRows: [],
      sessionContact: null,
      listing: {
        id: "listing-1",
        mlsNumber: "X1",
        listingKey: null,
        status: "ACTIVE",
        transactionType: "SALE",
        segment: "RESIDENTIAL",
        propertyType: "DETACHED",
        dataSource: "proptx",
        listPrice: 1,
        soldPrice: null,
        beds: 3,
        baths: 2,
        sqft: null,
        parkingSpaces: 2,
        addressLine: "1 Main St",
        unitNumber: null,
        city: "Mississauga",
        community: null,
        province: "ON",
        postalCode: null,
        description: "",
        brokerageName: "MLS Listing Brokerage",
        taxes: null,
        maintenanceFee: null,
        yearBuilt: null,
        lat: 0,
        lng: 0,
        listedAt: "2026-01-01T00:00:00.000Z",
        soldAt: null,
        updatedAtMls: null,
        facts: null,
        history: [],
        media: [],
        rooms: [],
        openHouses: [],
      },
    } as ListingPanelPayload),
  });
  assert.equal(withoutAgent.publicAgent, null);
  assert.equal(withoutAgent.listing.brokerageName, "MLS Listing Brokerage");

  const page = read("src/app/(marketing)/listing/[...parts]/listing-operational.tsx");
  const panel = read("src/app/api/listings/[mlsNumber]/panel/route.ts");
  const view = read("src/components/listings/ListingDetailView.tsx");
  const mapper = read("src/lib/listings/map-panel-to-detail-view.ts");

  assert.ok(page.includes("resolvePublicAgentIdentity(tenancy.workspaceId)"));
  assert.ok(page.includes("publicAgent={publicAgent}"));
  assert.ok(!page.includes("publicAgent={listing.brokerageName"));
  assert.ok(!page.includes("Ali Syed"));
  assert.ok(panel.includes("resolvePublicAgentIdentity(workspaceId)"));
  assert.ok(panel.includes("entitlement.workspaceId.trim()"));
  assert.ok(!panel.includes('searchParams.get("workspaceId")'));
  assert.ok(!panel.includes("listing.brokerageName"));
  assert.ok(mapper.includes("publicAgent: payload.publicAgent ?? null"));
  assert.ok(view.includes("publicAgent?: PublicAgentIdentity | null"));
  assert.ok(view.includes("<ListingAgentCard"));
  assert.ok(view.includes("agent={publicAgent}"));
  assert.ok(!view.includes("publicAgent.name"));
  assert.equal(view.split("<ViewingRequestPanel").length - 1, 1);
  const agentCard = read("src/components/listings/ListingAgentCard.tsx");
  assert.ok(agentCard.includes("Your assigned Agent"));
  assert.ok(agentCard.includes("photoUrl"));
  assert.ok(agentCard.includes("brokerageLogoUrl"));
  assert.ok(agentCard.includes("brokerageName"));
  assert.ok(agentCard.includes("formatPhoneDisplay"));
  assert.ok(!agentCard.includes("sessionContact"));
  assert.ok(!agentCard.includes("Ali Syed"));
  assert.ok(!agentCard.includes("Contact Agent"));
  assert.ok(!agentCard.includes("mailto:"));

  const concierge = read("src/components/listings/ViewingRequestPanel.tsx");
  assert.ok(concierge.includes("useLeadRequestRestore"));
  assert.equal(concierge.split("useLeadRequestRestore(").length - 1, 1);
  assert.ok(concierge.includes('kind="inquiry"'));
  assert.ok(concierge.includes("kind={restoredViewing}"));
  assert.ok(concierge.includes("virtual_viewing"));
  assert.ok(concierge.includes("Ask about this home"));
  assert.ok(concierge.includes("Request Tour"));
  assert.ok(concierge.includes("RoutePlannerToggleButton"));
  assert.ok(view.includes('className="hidden md:block"'));
  assert.ok(!concierge.includes("Your assigned Agent"));
  assert.ok(!concierge.includes("Ali Syed"));
  assert.ok(!concierge.includes("Royal LePage"));
  assert.ok(!concierge.includes("647-221-4949"));
  assert.ok(!concierge.includes("MobilePublicAgentSection"));
  assert.ok(!concierge.includes("Twilio"));
  // Public agent presentation lives on ListingAgentCard (not concierge).
  assert.ok(agentCard.includes("rounded-full"));
  assert.ok(agentCard.includes("telHref") || agentCard.includes("tel:"));
  assert.ok(agentCard.includes("headshotUrl"));
  assert.ok(agentCard.includes("object-center"));
  assert.equal(agentCard.includes("object-top"), false);
  assert.ok(agentCard.includes("linear-gradient"));
  const contactCard = read(
    "src/components/templates/signature-portal/SignaturePortalContactCard.tsx",
  );
  const contactStyles = read(
    "src/components/templates/signature-portal/SignaturePortalContactCard.module.css",
  );
  assert.ok(agentCard.includes("SignaturePortalContactCard"));
  assert.ok(contactCard.includes("Your assigned agent"));
  assert.equal(contactCard.includes("sr-only"), false);
  assert.ok(contactCard.includes("SignaturePortalContactCard.module.css"));
  assert.ok(contactStyles.includes("object-fit: cover"));
  assert.ok(contactStyles.includes("object-position: 50% 50%"));
  assert.ok(contactStyles.includes("#142b42"));
  assert.ok(contactStyles.includes("#f7f5f2"));
  assert.ok(contactStyles.includes("#d3b46d"));
  assert.ok(contactStyles.includes("min-width: 700px"));
  assert.ok(/\.heading \{[^}]*text-align: center/.test(contactStyles));
  assert.ok(
    /@media \(min-width: 700px\) \{[\s\S]*?\.heading \{[^}]*text-align: left/.test(
      contactStyles,
    ),
  );
  assert.ok(contactStyles.includes("width: 100px"));
  assert.ok(contactStyles.includes("border-radius: 14px"));
  assert.equal(contactStyles.includes("min-width: 380px"), false);
  assert.equal(contactStyles.includes("min-width: 400px"), false);
  assert.equal(contactStyles.includes("linear-gradient"), false);
  assert.equal(contactCard.toLowerCase().includes("bruce"), false);
  assert.equal(contactStyles.toLowerCase().includes("bruce"), false);
  assert.ok(
    view.indexOf("<ListingNotesPanel") < view.indexOf("<ListingAgentCard"),
  );
  assert.ok(
    view.indexOf("<ListingAgentCard") < view.indexOf("<DriveTimePanel"),
  );
  const mobile = read("src/components/listings/ListingMobileActionBar.tsx");
  const booking = read("src/components/listings/ViewingBookingModal.tsx");
  assert.ok(mobile.includes("setBookingOpen(true)"));
  assert.equal(booking.split("useLeadRequestRestore(").length - 1, 1);
  assert.ok(
    page.includes("isListingSheet") && panel.includes("publicAgent"),
    "canonical page and panel route both carry the public identity",
  );

  console.log("listing-public-agent-identity selftest: ok");
}

void main();
