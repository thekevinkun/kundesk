import type { KpiDelta } from "@/types/analytics";

// Rates (handoff, resolution) are noise below this many conversations in a window
export const MIN_COMPARE_SAMPLE = 5;

// Messages are deleted after this many days — keep equal to RETENTION_DAYS in
// app/api/cron/retention/route.ts (a route file cannot export it)
export const MESSAGE_RETENTION_DAYS = 90;

// Message-based numbers can only be compared while BOTH windows still exist in the database
export function canCompareMessageWindows(range: number): boolean {
  return range * 2 <= MESSAGE_RETENTION_DAYS;
}

// Indonesian decimal comma: 8.3 becomes "8,3"
function formatNumber(value: number): string {
  return String(value).replace(".", ",");
}

// Good or bad depends on what the number means: null = neither (e.g. volume)
function toneFor(
  direction: "up" | "down",
  higherIsBetter: boolean | null,
): KpiDelta["tone"] {
  if (higherIsBetter === null) return "neutral";
  return (direction === "up") === higherIsBetter ? "good" : "bad";
}

// Percent change between two positive amounts; nothing to compare against when previous is 0
function percentDelta(
  current: number,
  previous: number,
  higherIsBetter: boolean | null,
): KpiDelta | null {
  if (previous <= 0) return null;

  const change = Math.round(((current - previous) / previous) * 100);
  if (change === 0) return { text: "0%", direction: "flat", tone: "neutral" };

  const direction = change > 0 ? "up" : "down";
  return {
    // Real minus sign, not a hyphen
    text: `${change > 0 ? "+" : "−"}${Math.abs(change)}%`,
    direction,
    tone: toneFor(direction, higherIsBetter),
  };
}

// Conversation count: percent change, neutral color
export function compareCounts(
  current: number,
  previous: number,
): KpiDelta | null {
  return percentDelta(current, previous, null);
}

// Average response time in ms: lower is better; no reading on either side means no comparison
export function compareDurations(
  currentMs: number | null,
  previousMs: number | null,
): KpiDelta | null {
  if (currentMs === null || previousMs === null) return null;
  return percentDelta(currentMs, previousMs, false);
}

// A rate that is already a percentage: change in percentage points
// Both windows need enough conversations, otherwise the change is just noise
export function compareRates(
  currentRate: number,
  previousRate: number,
  currentTotal: number,
  previousTotal: number,
  higherIsBetter: boolean,
): KpiDelta | null {
  if (currentTotal < MIN_COMPARE_SAMPLE || previousTotal < MIN_COMPARE_SAMPLE) {
    return null;
  }

  // One decimal, like the rates themselves
  const diff = Math.round((currentRate - previousRate) * 10) / 10;
  if (diff === 0) return { text: "0 poin", direction: "flat", tone: "neutral" };

  const direction = diff > 0 ? "up" : "down";
  return {
    text: `${diff > 0 ? "+" : "−"}${formatNumber(Math.abs(diff))} poin`,
    direction,
    tone: toneFor(direction, higherIsBetter),
  };
}
