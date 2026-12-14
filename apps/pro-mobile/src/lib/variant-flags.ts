/**
 * Flavor flags for the shared bundle. This file does not import React Native,
 * so node tests can load callers. index.js copies the native values in once.
 */

import { isApprovedStagingWebOrigin } from "./mobile-api-base";

let devFlavor = false;
let perfLogs = true;
let appName = "HouzzatPRO";
let stagingWebOrigin = "";

export function applyNativeVariant(input: {
  devFlavor: boolean;
  perfLogs: boolean;
  appName: string;
  stagingWebOrigin?: string;
}): void {
  devFlavor = input.devFlavor;
  perfLogs = input.perfLogs;
  appName = input.appName.trim().length > 0 ? input.appName.trim() : "HouzzatPRO";
  stagingWebOrigin = input.stagingWebOrigin?.trim() ?? "";
}

export function isDevFlavor(): boolean {
  return devFlavor;
}

export function isPerfLoggingEnabled(): boolean {
  return perfLogs;
}

export function appDisplayName(): string {
  return appName;
}

export function configuredStagingWebOrigin(): string {
  return stagingWebOrigin;
}

/** Development build whose selected server is the approved staging deployment. */
export function isStagingMode(): boolean {
  return devFlavor && isApprovedStagingWebOrigin(stagingWebOrigin);
}
