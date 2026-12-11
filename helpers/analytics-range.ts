import { PLAN_LIMITS, type PlanName } from "@/types/billing";

// Windows the Analytics page offers, in days
export const ANALYTICS_RANGES = [7, 30, 90] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

// Preferred window when the URL says nothing usable
export const DEFAULT_ANALYTICS_RANGE: AnalyticsRange = 30;

// Ranges a plan may use — everything up to the plan's longest window
export function getAllowedRanges(plan: PlanName): AnalyticsRange[] {
  const max = PLAN_LIMITS[plan].analyticsWindowDays;
  return ANALYTICS_RANGES.filter((range) => range <= max);
}

// Turns the ?range= URL value into a window this plan may actually use
// The URL is user input, so the plan always has the last word
export function resolveRange(
  raw: string | string[] | undefined,
  plan: PlanName,
): AnalyticsRange {
  const allowed = getAllowedRanges(plan);
  // Default: the largest allowed range that is not above the preferred one
  const fallback =
    [...allowed].reverse().find((range) => range <= DEFAULT_ANALYTICS_RANGE) ??
    allowed[0] ??
    ANALYTICS_RANGES[0];

  // A repeated ?range=a&range=b arrives as an array — first value wins
  const value = Array.isArray(raw) ? raw[0] : raw;
  // Digits only: "7.5", "-7" and "abc" are rejected before any number parsing
  if (value === undefined || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);

  // A range this plan allows
  const hit = allowed.find((range) => range === parsed);
  if (hit !== undefined) return hit;

  // A real range above the plan (Free asking for 90) clamps to the plan's longest
  if (ANALYTICS_RANGES.some((range) => range === parsed)) {
    return allowed[allowed.length - 1] ?? fallback;
  }

  // Anything else (14, 365) is not an offered range
  return fallback;
}
