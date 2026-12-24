/**
 * Vendor-managed MLS agreement selftest.
 * Run: pnpm vendor-mls-agreement:selftest
 * No production mutation, credential print, or deploy.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateLiveConnectionActivation } from "@/lib/platform/data-connections/activation";
import { resolveWorkspaceListingEntitlement } from "@/lib/tenancy/listing-entitlement/resolve";
import {
  idxAgreementAllowsAccess,
  isPlatformVendorCredentialRef,
  vendorAgreementRequired,
} from "@/lib/tenancy/vendor-credentials";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

const TRREB = "org_trreb_vendor";
const WS_AHSAN = "ws_ahsan_vendor";
const WS_HOUZZAT = "ws_houzzat_vendor";

function fakePrisma(input: {
  slug: string;
  membershipVerified: boolean;
  credentialRef: string | null;
  idxStatus?: string | null;
  vowStatus?: string | null;
  capabilities?: string[];
}) {
  return {
    workspace: {
      async findUnique() {
        return { slug: input.slug };
      },
    },
    workspaceRealEstateOrganizationMembership: {
      async findMany() {
        return input.membershipVerified ? [{ organizationId: TRREB }] : [];
      },
    },
    workspaceDataConnection: {
      async findMany() {
        return [
          {
            organizationId: TRREB,
            providerKey: "proptx",
            credentialRef: input.credentialRef,
            capabilities: (input.capabilities ?? ["ACTIVE_LISTINGS"]).map((capability) => ({ capability })),
          },
        ];
      },
    },
    workspaceMlsAgreement: {
      async findMany() {
        return input.idxStatus
          ? [{
              organizationId: TRREB,
              providerKey: "proptx",
              idxStatus: input.idxStatus,
              vowStatus: input.vowStatus ?? "NOT_CONFIRMED",
            }]
          : [];
      },
    },
  };
}

async function main() {
  assert.equal(isPlatformVendorCredentialRef("platform-env:proptx"), true);
  assert.equal(isPlatformVendorCredentialRef("workspace-secret:abc"), false);
  assert.equal(
    vendorAgreementRequired({ workspaceSlug: "ahsan-wali", credentialRef: "platform-env:proptx" }),
    true,
  );
  assert.equal(
    vendorAgreementRequired({ workspaceSlug: "houzzat", credentialRef: "platform-env:proptx" }),
    false,
  );
  assert.equal(idxAgreementAllowsAccess("ACTIVE"), true);
  assert.equal(idxAgreementAllowsAccess("NOT_CONFIRMED"), false);
  assert.equal(idxAgreementAllowsAccess("REVOKED"), false);

  const denied = evaluateLiveConnectionActivation({
    providerImplemented: true,
    credentialPresent: true,
    verified: true,
    errorCode: null,
    capabilityCount: 1,
    membershipStatus: "VERIFIED",
    idxAgreementActive: false,
  });
  assert.equal(denied.ok, false);
  if (!denied.ok) assert.equal(denied.code, "IDX_AGREEMENT_NOT_ACTIVE");

  const unapproved = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId: WS_AHSAN,
    prisma: fakePrisma({
      slug: "ahsan-wali",
      membershipVerified: true,
      credentialRef: "platform-env:proptx",
    }) as never,
  });
  assert.equal(unapproved.authorities.length, 0);

  const revoked = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId: WS_AHSAN,
    prisma: fakePrisma({
      slug: "ahsan-wali",
      membershipVerified: true,
      credentialRef: "platform-env:proptx",
      idxStatus: "REVOKED",
    }) as never,
  });
  assert.equal(revoked.authorities.length, 0);

  const approved = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId: WS_AHSAN,
    prisma: fakePrisma({
      slug: "ahsan-wali",
      membershipVerified: true,
      credentialRef: "platform-env:proptx",
      idxStatus: "ACTIVE",
    }) as never,
  });
  assert.equal(approved.authorities.length, 1);

  const idxOnlySold = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId: WS_AHSAN,
    requiredCapability: "SOLD",
    prisma: fakePrisma({
      slug: "ahsan-wali",
      membershipVerified: true,
      credentialRef: "platform-env:proptx",
      idxStatus: "ACTIVE",
      vowStatus: "NOT_CONFIRMED",
      capabilities: ["ACTIVE_LISTINGS", "SOLD", "HISTORY"],
    }) as never,
  });
  assert.equal(idxOnlySold.authorities.length, 0);

  const vowSold = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId: WS_AHSAN,
    requiredCapability: "SOLD",
    prisma: fakePrisma({
      slug: "ahsan-wali",
      membershipVerified: true,
      credentialRef: "platform-env:proptx",
      idxStatus: "ACTIVE",
      vowStatus: "ACTIVE",
      capabilities: ["ACTIVE_LISTINGS", "SOLD", "HISTORY"],
    }) as never,
  });
  assert.equal(vowSold.authorities.length, 1);

  const houzzat = await resolveWorkspaceListingEntitlement({
    trustedWorkspaceId: WS_HOUZZAT,
    prisma: fakePrisma({
      slug: "houzzat",
      membershipVerified: true,
      credentialRef: "platform-env:proptx",
    }) as never,
  });
  assert.equal(houzzat.authorities.length, 1);

  const manage = read("src/lib/platform/data-connections/manage.ts");
  const resolve = read("src/lib/tenancy/listing-entitlement/resolve.ts");
  const search = read("src/app/api/listings/search/route.ts");
  const cma = read("src/lib/cma/mls-access.ts");
  const engine = read("src/lib/cma/engine.ts");
  const ui = read("src/components/platform/PlatformMlsConnection.tsx");
  assert.ok(search.includes("entitlement.authorities.length > 0"));
  assert.ok(cma.includes("resolveWorkspaceListingEntitlement"));
  assert.ok(engine.includes("access.canReadSold"));
  assert.ok(manage.includes("HOUZZAT_INTEGRATION_PROTECTED"));
  assert.ok(manage.includes("VENDOR_CREDENTIALS_NOT_COPIED"));
  assert.ok(manage.includes("platformVendorCredentialRef"));
  assert.ok(!manage.includes("PROPTX_BEARER_TOKEN"));
  assert.ok(resolve.includes("vendorAgreementRequired"));
  assert.ok(ui.includes("Platform vendor credentials"));
  assert.ok(ui.includes("Verify membership"));
  assert.ok(ui.includes("Save agreement evidence"));
  console.log("vendor-mls-agreement selftest PASS");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
