// Pure rules for the per-hour view of "Ringkasan aktivitas": who may see it, how hours are named,
// which hour is busiest, and how the scrubber maps a pointer or key to an hour
// Kept out of the component so every edge case is tested

import { PLAN_LIMITS, type PlanName } from "@/types/billing";
import type { HourPeriod, HourPeriodShare } from "@/types/dashboard";

export const HOURS_PER_DAY = 24;

// Same permission the Analytics page enforces: an admin on a plan that includes analytics
// The UI and the server action both call this, so the rule lives in one place
export function canViewHourlyActivity(
  isAdmin: boolean,
  plan: PlanName,
): boolean {
  return isAdmin && PLAN_LIMITS[plan].analytics;
}

// Keeps an hour inside 0..count-1 — anything unusable falls back to midnight
function clampHour(hour: number, count: number = HOURS_PER_DAY): number {
  if (!Number.isInteger(hour) || count <= 0) return 0;
  return Math.min(Math.max(hour, 0), count - 1);
}

const pad = (value: number): string => String(value).padStart(2, "0");

// "19.00" — Indonesian 24-hour style
export function formatHour(hour: number): string {
  return `${pad(clampHour(hour))}.00`;
}

// "19.00–19.59" — the whole hour the bar stands for
export function formatHourRange(hour: number): string {
  const h = pad(clampHour(hour));
  return `${h}.00–${h}.59`;
}

// The busiest hour, or null when nothing was ever sent. The first one wins a tie,
// the same way the Analytics card picks it.
export function getPeakHourIndex(hours: readonly number[]): number | null {
  let best = -1;
  let bestCount = 0;
  hours.forEach((count, index) => {
    if (count > bestCount) {
      best = index;
      bestCount = count;
    }
  });
  return best === -1 ? null : best;
}

// Share of all messages per stretch of the day — rounded like the Analytics chips so the numbers match
export function getPeriodShares(
  hours: readonly number[],
  periods: readonly HourPeriod[],
): HourPeriodShare[] {
  const total = hours.reduce((sum, count) => sum + count, 0);
  return periods.map((period) => {
    const count = hours
      .slice(period.start, period.end + 1)
      .reduce((sum, n) => sum + n, 0);
    return {
      label: period.label,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
    };
  });
}

// Which bar a pointer is over: the strip is split into equal columns, one per hour
export function hourIndexFromPosition(
  offsetX: number,
  width: number,
  count: number = HOURS_PER_DAY,
): number {
  if (width <= 0 || count <= 0) return 0;
  return clampHour(Math.floor((offsetX / width) * count), count);
}

// Arrow keys step one hour, Home and End jump to the ends — null for any other key,
// so the component leaves those keys alone
export function moveHourIndex(
  current: number,
  key: string,
  count: number = HOURS_PER_DAY,
): number | null {
  const from = clampHour(current, count);
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return clampHour(from + 1, count);
    case "ArrowLeft":
    case "ArrowDown":
      return clampHour(from - 1, count);
    case "Home":
      return 0;
    case "End":
      return Math.max(count - 1, 0);
    default:
      return null;
  }
}

// The sentence the readout line and the scrubber's accessible value both use
export function describeHour(
  hour: number,
  count: number,
  isPeak: boolean,
): string {
  return `${isPeak ? "Jam tersibuk · " : ""}${formatHourRange(hour)} · ${count.toLocaleString("id-ID")} pesan`;
}
