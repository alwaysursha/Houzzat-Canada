/**
 * Share text stays free of prices. Engagement writes do not touch the report.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  cmaNativeShare,
  cmaShareText,
  cmaShareUrl,
  cmaWhatsAppHref,
  deliveryReadiness,
} from "../../../src/lib/cma/studio-share.ts";
import {
  cmaEngagementWrite,
} from "../../../src/lib/cma/studio-engagement.ts";

const url = cmaShareUrl("https://example.test/", "tok en");
assert.equal(url, "https://example.test/cma/tok%20en");

const text = cmaShareText("12 Oak St", url);
assert.match(text, /12 Oak St/);
assert.match(text, /https:\/\/example.test\/cma\/tok%20en/);
assert.equal(text.includes("$"), false);
assert.equal(/sold/i.test(text), false);

const whatsapp = cmaWhatsAppHref({
  url,
  address: "12 Oak St",
  phone: "+1 (416) 555-0100",
});
assert.match(whatsapp, /^https:\/\/wa\.me\/14165550100\?text=/);
assert.equal(decodeURIComponent(whatsapp.split("text=")[1] ?? "").includes("$"), false);

const chooser = cmaWhatsAppHref({ url, address: "12 Oak St", phone: "123" });
assert.match(chooser, /^https:\/\/wa\.me\/\?text=/);

const native = cmaNativeShare({ address: "12 Oak St", url });
assert.equal(native.url, url);
assert.equal(native.text.includes("$"), false);

const blocked = deliveryReadiness({ token: null, leadId: null, revoked: false });
assert.equal(blocked.canShare, false);
assert.equal(blocked.canEmail, false);

const shareOnly = deliveryReadiness({ token: "abc", leadId: null, revoked: false });
assert.equal(shareOnly.canShare, false);
assert.equal(shareOnly.canEmail, false);
assert.match(shareOnly.shareBlock ?? "", /Download the PDF/);

const ready = deliveryReadiness({ token: "abc", leadId: "lead", revoked: false });
assert.equal(ready.canEmail, true);

const revoked = deliveryReadiness({ token: "abc", leadId: "lead", revoked: true });
assert.equal(revoked.canShare, false);

const viewed = cmaEngagementWrite({
  action: "CMA_VIEWED",
  reportId: "report-1",
  workspaceId: "ws-1",
});
assert.equal(viewed.entityType, "CmaReport");
assert.equal(viewed.summary.includes("$"), false);
assert.equal(viewed.meta.workspaceId, "ws-1");

const engagementSource = readFileSync(
  new URL("../../../src/lib/cma/studio-engagement.ts", import.meta.url),
  "utf8",
);
assert.equal(engagementSource.includes("cmaReport.update"), false);
assert.equal(engagementSource.includes("cmaReport.create"), false);

const emailSource = readFileSync(
  new URL("../../../src/app/api/agent/cma/studio/[id]/email/route.ts", import.meta.url),
  "utf8",
);
assert.equal(emailSource.includes("invitationOnly: true"), true);
assert.equal(emailSource.includes("generateCmaPdfForReport"), false);
assert.equal(emailSource.includes("attachment: \"omitted\""), true);

console.log("cma-studio-share: ok");
