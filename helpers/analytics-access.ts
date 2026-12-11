import { PLAN_LIMITS, type PlanName } from "@/types/billing";
import type { AnalyticsAccess } from "@/types/analytics";

// orgs.plan is plain text in the database — anything unexpected degrades to Free
// instead of crashing a page on an undefined PLAN_LIMITS lookup
export function normalizePlan(raw: string | null | undefined): PlanName {
  return raw === "starter" || raw === "pro" ? raw : "free";
}

// Per-card access for a plan. Today all of it follows PLAN_LIMITS.analytics;
// later PRs can split Starter from Pro here without touching the page
export function getAnalyticsAccess(plan: PlanName): AnalyticsAccess {
  const full = PLAN_LIMITS[plan].analytics;
  return {
    handoffDetail: full,
    topics: full,
    peakHours: full,
    comparison: full,
  };
}
