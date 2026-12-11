/**
 * Aggregate counters. Nothing here stores tokens, names, phone numbers,
 * message text, or record ids. Production builds turn printing off at startup.
 */

import { isPerfLoggingEnabled } from "./variant-flags";

const counters = {
  cacheHit: 0,
  cacheMiss: 0,
  gets: 0,
  staleDrops: 0,
  latencyMs: 0,
  latencyCount: 0,
};

const marks = new Map<string, number>();
const startedAt = Date.now();

export function markPerf(name: string): void {
  if (marks.has(name)) return;
  marks.set(name, Date.now());
}

export function countPerf(
  name: "cacheHit" | "cacheMiss" | "gets" | "staleDrops",
): void {
  counters[name] += 1;
}

export function addPerfLatency(ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return;
  counters.latencyMs += ms;
  counters.latencyCount += 1;
}

export function perfLine(event: string): string {
  const launchpad = marks.get("launchpad-paint");
  const launchpadMs =
    launchpad === undefined ? "pending" : String(launchpad - startedAt);
  const average =
    counters.latencyCount === 0
      ? "pending"
      : String(Math.round(counters.latencyMs / counters.latencyCount));
  return [
    "HOUZZAT_PERF",
    event,
    `jsMs=${Date.now() - startedAt}`,
    `launchpadMs=${launchpadMs}`,
    `hits=${counters.cacheHit}`,
    `misses=${counters.cacheMiss}`,
    `gets=${counters.gets}`,
    `staleDrops=${counters.staleDrops}`,
    `avgMs=${average}`,
  ].join(" ");
}

export function logPerf(event: string): void {
  if (!isPerfLoggingEnabled()) return;
  console.log(perfLine(event));
}

export function notePerf(name: string): void {
  marks.set(name, Date.now());
  logPerf(name);
}
