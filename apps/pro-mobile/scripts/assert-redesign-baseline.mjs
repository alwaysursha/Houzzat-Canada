/**
 * Fails the Android build when the packaged app is not the redesigned native source.
 * Source assertions are required. Bundle strings are a second check, not the only one.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath) {
  const file = path.join(root, relativePath);
  if (!fs.existsSync(file)) {
    throw new Error(`Missing required native file: ${relativePath}`);
  }
  return fs.readFileSync(file, "utf8");
}

function requireText(source, needle, label) {
  if (!source.includes(needle)) {
    throw new Error(`Redesign marker missing (${label}): ${needle}`);
  }
}

function forbidText(source, needle, label) {
  if (source.includes(needle)) {
    throw new Error(`Removed UI returned (${label}): ${needle}`);
  }
}

const launchpad = read("src/screens/LaunchpadScreen.tsx");
requireText(launchpad, "Quick Modules", "Launchpad");
requireText(launchpad, "Appointments", "Launchpad");
requireText(launchpad, "Engagements", "Launchpad");
requireText(launchpad, "Actions", "Launchpad");
requireText(launchpad, "LaunchpadDeskSections", "Launchpad");
forbidText(launchpad, "AgentServicesComingSoonBanner", "Launchpad");

const shell = read("src/screens/AgentShell.tsx");
requireText(shell, "NativeDrawer", "AgentShell");
read("src/components/NativeDrawer.tsx");
read("src/components/LaunchpadDeskSections.tsx");

const leads = read("src/screens/LeadsScreen.tsx");
requireText(leads, "AddLeadSheet", "Leads");
requireText(leads, "VerificationTag", "Leads");
forbidText(leads, "VerificationMark", "Leads");
requireText(leads, "UNSUBSCRIBED", "Leads");
requireText(leads, '"/leads"', "Add Lead API");

const detail = read("src/screens/LeadDetailScreen.tsx");
requireText(detail, "VerificationTag", "Lead profile");
requireText(detail, "contactInline", "Lead profile");
requireText(detail, "PropertyDetailModal", "Listing detail");
forbidText(detail, "contactValueEditable", "Contact editor");
requireText(detail, "localCalendarDayKey", "Activity");
requireText(detail, "Original Source", "Acquisition");
requireText(detail, "UNSUBSCRIBED", "Pipeline");
forbidText(detail, "ContactPencilIcon", "Contact editor");

read("src/lib/conversation-session.ts");
read("src/components/ConversationKeyboardFrame.tsx");
read("src/components/AddLeadSheet.tsx");
read("src/components/ListingMessageSheet.tsx");
read("src/components/ShortlistEmailSheet.tsx");
read("src/lib/push-href.ts");
read("android/app/src/main/java/com/houzzat/pro/FcmModule.kt");
read("android/app/src/main/java/com/houzzat/pro/MainActivity.kt");
read("android/app/src/main/java/com/houzzat/pro/HouzzatProFirebaseMessagingService.kt");

const session = read("src/lib/conversation-session.ts");
requireText(session, "peekConversationSession", "conversation cache");
requireText(session, "clearConversationSessions", "conversation cache");
requireText(session, "beginConversationRequest", "conversation dedupe");

const frame = read("src/components/ConversationKeyboardFrame.tsx");
requireText(frame, "keyboardOverlapLift", "keyboard frame");
requireText(frame, "measureInWindow", "keyboard frame");

const chats = read("src/screens/ChatsScreen.tsx");
requireText(chats, "ConversationKeyboardFrame", "main chats");
requireText(chats, "peekConversationSession", "main chats");
requireText(detail, "ConversationKeyboardFrame", "lead conversations");
requireText(detail, "readContactUpdateRequestState", "contact update resolution");

const routing = read("src/lib/push-href.ts");
requireText(routing, "resolveStaffPushTarget", "chat notification routing");
requireText(routing, "chat-unavailable", "chat notification routing");
const fcm = read("android/app/src/main/java/com/houzzat/pro/FcmModule.kt");
requireText(fcm, "fun captureIntent", "notification intent");
const activity = read("android/app/src/main/java/com/houzzat/pro/MainActivity.kt");
requireText(activity, "FcmModule.captureIntent(intent)", "cold start");
const messaging = read("android/app/src/main/java/com/houzzat/pro/HouzzatProFirebaseMessagingService.kt");
requireText(messaging, "putExtra(\"leadId\", leadId)", "notification payload");

const gradle = read("android/app/build.gradle");
requireText(gradle, 'applicationId "com.houzzat.pro"', "production flavor");
requireText(gradle, 'applicationId "com.houzzat.pro.dev"', "dev flavor");
requireText(gradle, "versionCode 30051", "dev version");
requireText(gradle, 'versionName "3.0.0-dev"', "dev version");
requireText(gradle, "versionCode 20021", "production flavor");
requireText(gradle, 'versionName "2.0.4"', "production flavor");
forbidText(gradle, "versionCode 20020", "production flavor");
forbidText(gradle, "versionCode 20019", "production flavor");
requireText(gradle, 'PUSH_ENABLED", "true"', "production push");
requireText(gradle, 'PUSH_ENABLED", "false"', "dev push");
forbidText(gradle, "versionCode 20018", "production flavor");

const bundlePath = path.join(root, "android/app/src/main/assets/index.android.bundle");
if (!fs.existsSync(bundlePath)) {
  throw new Error("JavaScript bundle is missing. Generate it from this checkout before assembling.");
}
const bundle = fs.readFileSync(bundlePath, "utf8");
requireText(bundle, "Quick Modules", "bundle");
requireText(bundle, "Engagements", "bundle");
requireText(bundle, "LaunchpadDeskSections", "bundle");
requireText(bundle, "Agent Verified", "bundle");
requireText(bundle, "Unsubscribed", "bundle");
requireText(bundle, "Verified Unlocked", "bundle");
requireText(bundle, "Unverified Locked", "bundle");
requireText(bundle, "First property viewed", "bundle");
requireText(bundle, "Qualification Questions Completed", "bundle");
requireText(bundle, "Registration Property", "bundle");
requireText(bundle, "Not Recorded", "bundle");
forbidText(bundle, "AgentServicesComingSoonBanner", "bundle");
forbidText(bundle, "Agent Services", "bundle");

console.log(`redesign baseline ok: ${root}`);
