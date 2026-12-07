/**
 * Hermetic chat email notices. Does not send mail or touch a database.
 * Run: pnpm exec tsx scripts/chat-message-email-selftest.ts
 */
import assert from "node:assert/strict";
import {
  agentChatViewUrl,
  buildAgentChatNoticeEmail,
  buildCustomerChatNoticeEmail,
  chatMessageEmailCycleKey,
  customerChatReadUrl,
  deliverChatMessageEmail,
  isChatMessageEmailEligible,
  type ChatMessageEmailDeps,
  type ChatMessageEmailInput,
  type ChatMessageEmailLead,
} from "../src/lib/notifications/chat-message-email";
import { joinTenantOrigin } from "../src/lib/tenancy/canonical-public-origin";

const SECRET = "private-sentence-should-stay-out-of-email";

function agentMessage(id: string): ChatMessageEmailInput {
  return {
    leadId: "lead_a",
    trustedWorkspaceId: "ws_a",
    created: true,
    message: {
      id,
      channel: "CHAT",
      kind: "TEXT",
      senderKind: "AGENT",
      senderName: "Ali Syed",
    },
  };
}

function customerMessage(id: string): ChatMessageEmailInput {
  return {
    leadId: "lead_a",
    trustedWorkspaceId: "ws_a",
    created: true,
    message: {
      id,
      channel: "CHAT",
      kind: "TEXT",
      senderKind: "CUSTOMER",
      senderName: "Chantal Lukowski",
    },
  };
}

function leadA(): ChatMessageEmailLead {
  return {
    id: "lead_a",
    workspaceId: "ws_a",
    assignedAgentId: "agent_a",
    customer: {
      id: "user_lead_a",
      email: "lead-a@tenant-a.test",
      name: "Chantal Lukowski",
      disabledAt: null,
    },
  };
}

function harness(options?: {
  origin?: string;
  assigneeWorkspace?: string;
  failSend?: boolean;
}) {
  const origin = options?.origin ?? "https://tenant-a.example";
  const sent: Array<{ toEmail: string; subject: string; html: string; workspaceId: string }> = [];
  const claims = new Set<string>();
  const finished: string[] = [];
  const deps: ChatMessageEmailDeps = {
    loadLead: async (leadId, workspaceId) => {
      if (leadId !== "lead_a" || workspaceId !== "ws_a") return null;
      return leadA();
    },
    loadAssignee: async (workspaceId, userId) => {
      if (workspaceId !== (options?.assigneeWorkspace ?? "ws_a")) return null;
      if (userId !== "agent_a") return null;
      return {
        id: "agent_a",
        email: "agent-a@tenant-a.test",
        disabledAt: null,
      };
    },
    resolveOrigin: async (workspaceId) => {
      assert.equal(workspaceId, "ws_a");
      return origin;
    },
    resolveChrome: async () => ({
      chrome: { brandLabel: "Tenant A Realty", brandWebsiteUrl: origin },
      replyTo: "reply@tenant-a.example",
    }),
    claim: async (input) => {
      const key = `${input.workspaceId}:${input.direction}:${input.messageId}`;
      if (claims.has(key)) return null;
      claims.add(key);
      return `dispatch_${claims.size}`;
    },
    finish: async (id, status) => {
      finished.push(`${id}:${status}`);
    },
    sealHref: async ({ href }) => href,
    send: async (input) => {
      if (options?.failSend) throw new Error("resend down");
      sent.push(input);
      return { email: "sent" };
    },
  };
  return { deps, sent, finished };
}

async function main() {
  assert.equal(isChatMessageEmailEligible(agentMessage("m1")), true);
  assert.equal(
    isChatMessageEmailEligible({
      ...agentMessage("m1"),
      created: false,
    }),
    false,
  );
  assert.equal(
    isChatMessageEmailEligible({
      ...agentMessage("m1"),
      message: { ...agentMessage("m1").message, channel: "SMS" },
    }),
    false,
  );

  const customerMail = buildCustomerChatNoticeEmail({
    agentName: "Ali Syed",
    readUrl: customerChatReadUrl("https://tenant-a.example"),
    chrome: { brandLabel: "Tenant A Realty" },
  });
  assert.equal(customerMail.subject, "New message from Ali Syed");
  assert.match(customerMail.html, /Read Message/);
  assert.match(customerMail.html, /https:\/\/tenant-a\.example\/account\/chat/);
  assert.equal(customerMail.html.includes(SECRET), false);
  assert.match(customerMail.html, /Tenant A Realty/);

  const agentMail = buildAgentChatNoticeEmail({
    leadName: "Chantal Lukowski",
    viewUrl: agentChatViewUrl("https://tenant-a.example", "lead_a"),
  });
  assert.equal(agentMail.subject, "New message from Chantal Lukowski");
  assert.match(agentMail.html, /View Reply/);
  assert.match(
    agentMail.html,
    /https:\/\/tenant-a\.example\/agent\/chats\?lead=lead_a/,
  );
  assert.equal(agentMail.html.includes(SECRET), false);
  assert.equal(
    joinTenantOrigin("https://alerts.tenant-b.example", "/listing/X1"),
    "https://alerts.tenant-b.example/listing/X1",
  );
  assert.notEqual(
    customerChatReadUrl("https://tenant-a.example").startsWith("https://houzzat.com"),
    true,
  );

  const first = harness();
  await deliverChatMessageEmail(agentMessage("m_agent"), first.deps);
  assert.equal(first.sent.length, 1);
  assert.equal(first.sent[0]?.toEmail, "lead-a@tenant-a.test");
  assert.equal(first.sent[0]?.workspaceId, "ws_a");
  assert.match(first.sent[0]?.html ?? "", /tenant-a\.example\/account\/chat/);
  assert.equal((first.sent[0]?.html ?? "").includes(SECRET), false);

  await deliverChatMessageEmail(agentMessage("m_agent"), first.deps);
  assert.equal(first.sent.length, 1, "retry must not send a second email");

  const reply = harness();
  await deliverChatMessageEmail(customerMessage("m_lead"), reply.deps);
  assert.equal(reply.sent.length, 1);
  assert.equal(reply.sent[0]?.toEmail, "agent-a@tenant-a.test");
  assert.equal(reply.sent[0]?.subject, "New message from Chantal Lukowski");
  assert.match(reply.sent[0]?.html ?? "", /View Reply/);

  const isolated = harness({ assigneeWorkspace: "ws_b" });
  await deliverChatMessageEmail(customerMessage("m_cross"), isolated.deps);
  assert.equal(isolated.sent.length, 0, "tenant B agent must not receive tenant A mail");

  const foreign = harness();
  await deliverChatMessageEmail(
    { ...agentMessage("m_foreign"), trustedWorkspaceId: "ws_b" },
    foreign.deps,
  );
  assert.equal(foreign.sent.length, 0);

  const broken = harness({ failSend: true });
  await deliverChatMessageEmail(agentMessage("m_fail"), broken.deps);
  assert.equal(broken.sent.length, 0);
  assert.equal(broken.finished[0], "dispatch_1:FAILED");
  await deliverChatMessageEmail(agentMessage("m_fail"), broken.deps);
  assert.equal(broken.sent.length, 0, "failed claim is not sent again");

  assert.equal(
    chatMessageEmailCycleKey("agent_to_customer", "m_agent"),
    "agent_to_customer:m_agent",
  );

  const signature =
    '<table data-houzzat-agent-signature="1" role="presentation"><tr><td>Ali Syed</td></tr></table>';
  for (const html of [
    buildCustomerChatNoticeEmail({
      agentName: "Ali Syed",
      readUrl: "https://tenant-a.example/account/chat",
      chrome: {
        brandWebsiteUrl: "https://tenant-a.example",
        footerSignatureHtml: signature,
      },
    }).html,
    buildAgentChatNoticeEmail({
      leadName: "Chantal Lukowski",
      viewUrl: "https://tenant-a.example/agent/leads/lead_a",
      chrome: {
        brandWebsiteUrl: "https://tenant-a.example",
        footerSignatureHtml: signature,
      },
    }).html,
  ]) {
    const footerAt = html.indexOf('data-houzzat-email-footer-signature="1"');
    const signatureAt = html.indexOf('data-houzzat-agent-signature="1"');
    assert.equal((html.match(/data-houzzat-agent-signature="1"/g) ?? []).length, 1);
    assert.ok(footerAt >= 0 && signatureAt > footerAt);
    assert.equal(html.slice(0, footerAt).includes("Ali Syed</td>"), false);
    assert.ok(html.slice(signatureAt).includes("tenant-a.example"));
  }

  console.log("chat-message-email-selftest ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
