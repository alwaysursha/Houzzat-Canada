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

const gradle = read("android/app/build.gradle");
requireText(gradle, 'applicationId "com.houzzat.pro.dev"', "dev flavor");
requireText(gradle, "versionCode 30048", "dev version");
requireText(gradle, 'versionName "3.0.0-dev"', "dev version");
requireText(gradle, "versionCode 20018", "production flavor");
requireText(gradle, 'versionName "2.0.2"', "production flavor");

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
