/**
 * Source checks for additive mobile API routes.
 * No database and no network.
 *
 * Run from apps/pro-mobile:
 *   pnpm exec tsx --tsconfig tsconfig.runtime.json test/mobile-api-extensions.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function read(path: string): string {
  return readFileSync(path, "utf8");
}

const root = "../../src";
const reaction = read(
  `${root}/app/api/mobile/v2/leads/[leadId]/conversation/messages/[messageId]/reactions/route.ts`,
);
const voice = read(
  `${root}/app/api/mobile/v2/leads/[leadId]/conversation/voice-notes/route.ts`,
);
const audio = read(
  `${root}/app/api/mobile/v2/leads/[leadId]/conversation/messages/[messageId]/attachments/[attachmentId]/audio/route.ts`,
);
const search = read(
  `${root}/app/api/mobile/v2/leads/[leadId]/conversation/search/route.ts`,
);
const typing = read(
  `${root}/app/api/mobile/v2/leads/[leadId]/conversation/typing/route.ts`,
);
const replies = read(`${root}/app/api/mobile/v2/quick-replies/route.ts`);
const summary = read(`${root}/app/api/mobile/v2/command-centre/summary/route.ts`);
const photo = read(`${root}/app/api/mobile/v2/profile/photo/route.ts`);
const saved = read(`${root}/app/api/mobile/v2/leads/[leadId]/saved-searches/route.ts`);
const watches = read(`${root}/app/api/mobile/v2/leads/[leadId]/property-watches/route.ts`);
const areas = read(`${root}/app/api/mobile/v2/leads/[leadId]/area-monitors/route.ts`);
const notes = read(`${root}/app/api/mobile/v2/leads/[leadId]/listing-notes/route.ts`);
const websiteReaction = read(
  `${root}/app/api/agent/leads/[id]/conversation/messages/[messageId]/reactions/route.ts`,
);

for (const source of [reaction, voice, audio, search, typing, replies]) {
  assert.ok(source.includes("authorizeMobileChatContext"));
  assert.equal(source.includes("requireAgentContextFromRequest"), false);
  assert.equal(source.includes("searchParams.get(\"workspaceId\")"), false);
  assert.equal(source.includes("searchParams.get(\"userId\")"), false);
}

const leadPanel = read(`${root}/lib/mobile/v2/lead-panel.ts`);
assert.ok(leadPanel.includes("authorizeMobileChatContext"));
for (const source of [saved, watches, areas, notes]) {
  assert.ok(source.includes("mobileLeadPanel"));
  assert.equal(source.includes("searchParams.get(\"userId\")"), false);
}

assert.ok(reaction.includes("normalizeChatReactionKey"));
assert.ok(reaction.includes("handleToggleConversationReaction"));
assert.ok(reaction.includes("RATE_LIMITED"));
assert.ok(reaction.includes("access.userId"));

assert.ok(voice.includes("sendAgentLeadVoiceNote"));
assert.ok(voice.includes("RATE_LIMITED"));
assert.ok(audio.includes("loadAgentLeadVoiceAttachmentAudio"));
assert.equal(audio.includes("objectKey"), false);

assert.ok(search.includes("handleConversationSearchRequest"));
assert.ok(typing.includes("setAgentLeadConversationTyping"));
assert.ok(replies.includes("resolveQuickReplyOwner"));
assert.ok(replies.includes("listAgentChatQuickReplies"));

assert.ok(summary.includes("authorizeMobileWorkspaceAccess"));
assert.ok(summary.includes("canAccessTenantCommandCentreRole"));
assert.ok(summary.includes("loadTenantCommandCentreStats"));
assert.equal(summary.includes("authorizeTenantCommandCentre"), false);

assert.ok(photo.includes("authorizeMobileWorkspaceAccess"));
assert.ok(photo.includes("uploadAgentUserProfilePhoto"));
assert.ok(photo.includes("removeAgentUserProfilePhoto"));
assert.ok(photo.includes("userId: access.userId"));
assert.equal(photo.includes("form.get(\"userId\")"), false);

assert.ok(websiteReaction.includes("requireAgentContextFromRequest"));
assert.equal(websiteReaction.includes("authenticateMobileRequest"), false);

const shell = read("src/screens/CommandCentreShell.tsx");
assert.ok(shell.includes("useState(true)"));
assert.ok(shell.includes('if (inAgentMode || activeTab !== "overview") return;'));
assert.ok(shell.includes('"/command-centre/summary"'));

const chats = read("src/screens/ChatsScreen.tsx");
assert.ok(chats.includes("binary: true"));
assert.ok(chats.includes("Search all messages"));
assert.ok(chats.includes('"/quick-replies"'));
assert.ok(chats.includes("conversation/typing"));
assert.equal(chats.includes("HouzzatProVoice"), true);
assert.ok(chats.includes("voiceMultipart"));
assert.equal(chats.includes("new FormData"), false);
const voiceUpload = read("src/lib/voice-upload.ts");
assert.ok(voiceUpload.includes('"uploadId"'));
assert.equal(voiceUpload.includes("filename*="), false);

const client = read("src/api/client.ts");
assert.ok(client.includes("options.binary && res.ok"));
assert.ok(client.includes("accountId}:${scope.role}:${scope.workspaceId"));

const push = read("src/lib/push-href.ts");
assert.ok(push.includes('kind: "chat"'));
assert.ok(push.includes('kind: "chats"'));
assert.ok(push.includes('kind: "tasks"'));

const manifest = read("android/app/src/main/AndroidManifest.xml");
assert.ok(manifest.includes("android.permission.RECORD_AUDIO"));
const application = read("android/app/src/main/java/com/houzzat/pro/MainApplication.kt");
assert.ok(application.includes("VoiceNotePackage()"));
assert.ok(application.includes("ProfilePhotoPackage()"));
const voiceModule = read("android/app/src/main/java/com/houzzat/pro/VoiceNoteModule.kt");
assert.equal(voiceModule.includes("startForegroundService"), false);
assert.equal(voiceModule.includes("WakeLock"), false);

assert.ok(read("src/screens/PropertiesSearchScreen.tsx").includes("Properties"));
assert.ok(read("src/screens/ViewingsPlannerScreen.tsx").length > 0);
