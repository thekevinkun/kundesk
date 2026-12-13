import { Suspense } from "react";
import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { auth } from "@clerk/nextjs/server";
import { AnalyticsPage, AccessRestricted } from "@/components/dashboard";
import TopicsSection from "@/components/dashboard/analytics/TopicsSection";
import HandoffQuestionsSection from "@/components/dashboard/analytics/HandoffQuestionsSection";
import HandoffQuestionsCard, {
  HandoffQuestionsCardSkeleton,
} from "@/components/dashboard/analytics/HandoffQuestionsCard";
import TopQuestionsCard, {
  TopQuestionsCardSkeleton,
} from "@/components/dashboard/analytics/TopQuestionsCard";
import { requireOrg } from "@/lib/auth";
import { db } from "@/lib/db";
import { orgs } from "@/lib/db/schema";
import {
  getConversationCounts,
  getAvgResponseMs,
  getHandoffTrend,
  getActivityHeatmap,
  getChannelBreakdown,
  getResponseTimeTrend,
} from "@/lib/db/queries/analytics";
import { getOwnerTimezone } from "@/lib/timezone";
import { getDailyMessageTrend } from "@/lib/db/queries/dashboard";
import { getAnalyticsAccess, normalizePlan } from "@/helpers/analytics-access";
import { getAllowedRanges, resolveRange } from "@/helpers/analytics-range";
import { formatResponseTime, percentOf } from "@/helpers/analytics-stats";
import {
  canCompareMessageWindows,
  compareCounts,
  compareDurations,
  compareRates,
} from "@/helpers/analytics-compare";
import { buildHeatmap } from "@/helpers/activity-heatmap";
import {
  forecastQuota,
  formatForecastDate,
  getQuotaPeriod,
} from "@/helpers/quota-forecast";
import { alignToDays, buildDayLabels } from "@/helpers/trend-series";
import { PLAN_LIMITS } from "@/types/billing";
import type {
  DailyCountPoint,
  HeatmapRow,
  KpiDeltas,
  QuotaForecastView,
  ResponseTimePoint,
} from "@/types/analytics";

export const metadata: Metadata = {
  title: "Analytics",
};

// Force dynamic rendering — dashboard data changes frequently
export const dynamic = "force-dynamic";

interface AnalyticsRouteProps {
  // Next 16: search params arrive as a Promise
  searchParams: Promise<{ range?: string | string[] }>;
}

export default async function AnalyticsRoute({
  searchParams,
}: AnalyticsRouteProps) {
  // requireOrg — throws if no session, caught by dashboard layout error boundary
  const { orgId } = await requireOrg();

  // Analytics is admin-only (Phase 16 decision) — check before running any of
  // the queries below, so a member hitting this URL costs zero DB round-trips
  const { orgRole } = await auth();

  if (orgRole !== "org:admin") {
    return <AccessRestricted featureName="Analytics" />;
  }

  // Plan plus this month's quota counter, read straight from the database (not the org cache)
  const [orgRow] = await db
    .select({
      plan: orgs.plan,
      messagesUsed: orgs.messagesUsed,
      messagesLimit: orgs.messagesLimit,
    })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .limit(1);

  // normalizePlan degrades unexpected values to Free; access says which cards this plan may see
  const plan = normalizePlan(orgRow?.plan);
  const access = getAnalyticsAccess(plan);

  // The window comes from the URL but the plan has the last word (Free asking for 90 gets 7)
  const { range: rawRange } = await searchParams;
  const range = resolveRange(rawRange, plan);
  const allowedRanges = getAllowedRanges(plan);

  // Owner's timezone — used for all time-grouped queries to show local times in charts
  // Declared BEFORE anything below that needs it
  const timezone = await getOwnerTimezone();

  // Quota forecast: the monthly counter is not tied to the selected range, so it ignores ?range=
  // Period = UTC calendar month, the same moment the monthly reset cron runs
  const now = new Date();
  const quotaPeriod = getQuotaPeriod(now);
  const quotaUsed = orgRow?.messagesUsed ?? 0;
  const quotaLimit =
    orgRow?.messagesLimit ?? PLAN_LIMITS[plan].messagesPerMonth;
  const quotaForecast = forecastQuota({
    used: quotaUsed,
    limit: quotaLimit,
    periodStart: quotaPeriod.start,
    periodEnd: quotaPeriod.end,
    now,
  });
  const quota: QuotaForecastView = {
    forecast: quotaForecast,
    used: quotaUsed,
    limit: quotaLimit,
    // Dates are written in business time, so "1 Jan" matches the owner's calendar
    resetLabel: formatForecastDate(quotaPeriod.end, timezone),
    runsOutLabel:
      quotaForecast.kind === "will-run-out"
        ? formatForecastDate(quotaForecast.runsOutAt, timezone)
        : null,
    // Pro is the top plan — nothing bigger to move to
    canUpgrade: plan !== "pro",
  };

  // The topics card is NOT awaited here: it streams behind Suspense so the model call
  // never holds up the rest of the page. key={range} makes a new range show the skeleton
  // right away instead of keeping the old range's topics on screen
  // A locked plan renders the static preview directly, with no query and no model call
  const topicsSlot = access.topics ? (
    <Suspense key={range} fallback={<TopQuestionsCardSkeleton />}>
      <TopicsSection orgId={orgId} timezone={timezone} range={range} />
    </Suspense>
  ) : (
    <TopQuestionsCard questions={[]} windowDays={range} locked />
  );

  // Same streaming pattern as the topics card, so this never holds up the rest of the page.
  // A locked plan renders the static preview directly, with no query
  const handoffQuestionsSlot = access.handoffDetail ? (
    <Suspense key={range} fallback={<HandoffQuestionsCardSkeleton />}>
      <HandoffQuestionsSection
        orgId={orgId}
        timezone={timezone}
        range={range}
      />
    </Suspense>
  ) : (
    <HandoffQuestionsCard
      groups={[]}
      direct={0}
      unknown={0}
      total={0}
      windowDays={range}
      locked
    />
  );

  // The previous window only exists to be compared, so only plans with comparison pay for it
  // Response time also needs both windows inside the message retention (not true at 90 days)
  const compareConversations = access.comparison;
  const compareResponse = access.comparison && canCompareMessageWindows(range);

  // All queries in parallel — no query waits for another
  // Locked cards never get real data: skip the query itself, not just the display
  const [
    conversationCounts,
    previousCounts,
    avgResponseMs,
    previousAvgResponseMs,
    handoffTrend,
    heatmapRows,
    channelBreakdown,
    responseTrend,
    dailyTrend,
  ] = await Promise.all([
    getConversationCounts(orgId, timezone, range),
    compareConversations
      ? getConversationCounts(orgId, timezone, range, true)
      : Promise.resolve(null),
    getAvgResponseMs(orgId, timezone, range),
    compareResponse
      ? getAvgResponseMs(orgId, timezone, range, true)
      : Promise.resolve(null),
    access.handoffDetail
      ? getHandoffTrend(orgId, timezone, range)
      : Promise.resolve<DailyCountPoint[]>([]),
    access.peakHours
      ? getActivityHeatmap(orgId, timezone, range)
      : Promise.resolve<HeatmapRow[]>([]),
    getChannelBreakdown(orgId, timezone, range),
    getResponseTimeTrend(orgId, timezone, range),
    getDailyMessageTrend(orgId, timezone, range),
  ]);

  // Rows become a 7 x 24 grid (Monday first); locked plans get an all-zero grid
  const heatmap = buildHeatmap(heatmapRows);

  // Every conversation KPI comes from one count query, so they can never disagree
  const { total: totalConversations, handedOff } = conversationCounts;
  const handoffRate = percentOf(handedOff, totalConversations);
  const resolutionRate = percentOf(
    totalConversations - handedOff,
    totalConversations,
  );
  // The handoff rate is a public KPI; the split behind it belongs to the locked card
  const aiCount = access.handoffDetail ? totalConversations - handedOff : 0;
  const handoffCount = access.handoffDetail ? handedOff : 0;

  // Change versus the previous window — null wherever there is no fair comparison
  const previousHandedOff = previousCounts?.handedOff ?? 0;
  const previousTotal = previousCounts?.total ?? 0;
  const deltas: KpiDeltas = {
    totalConversations: previousCounts
      ? compareCounts(totalConversations, previousTotal)
      : null,
    resolutionRate: previousCounts
      ? compareRates(
          resolutionRate,
          percentOf(previousTotal - previousHandedOff, previousTotal),
          totalConversations,
          previousTotal,
          true,
        )
      : null,
    handoffRate: previousCounts
      ? compareRates(
          handoffRate,
          percentOf(previousHandedOff, previousTotal),
          totalConversations,
          previousTotal,
          false,
        )
      : null,
    avgResponseTime: compareDurations(avgResponseMs, previousAvgResponseMs),
  };

  // "Today" on the business calendar — the same shifted-clock trick the dashboard uses,
  // so the date getters read the owner's date, not the server's
  const todayInTz = new Date(
    new Date().toLocaleString("en-US", { timeZone: timezone }),
  );
  // One label per day of the window, oldest first — the SQL only returns days that have rows
  const dayLabels = buildDayLabels(todayInTz, range);
  // Quiet days become real zeros, so a chart can show them instead of skipping over them
  const dailySeries = alignToDays<DailyCountPoint>(
    dailyTrend,
    dayLabels,
    (date) => ({ date, count: 0 }),
  );
  const handoffSeries = alignToDays<DailyCountPoint>(
    handoffTrend,
    dayLabels,
    (date) => ({ date, count: 0 }),
  );
  // A day with no KUN reply has NO response time: null, never 0 (a 0 would be a fake reading)
  const responseSeries = alignToDays<ResponseTimePoint>(
    responseTrend,
    dayLabels,
    (date) => ({ date, avgMs: null }),
  );

  return (
    <AnalyticsPage
      range={range}
      allowedRanges={allowedRanges}
      totalConversations={totalConversations}
      resolutionRate={resolutionRate}
      handoffRate={handoffRate}
      avgResponseTime={formatResponseTime(avgResponseMs)}
      deltas={deltas}
      aiCount={aiCount}
      handoffCount={handoffCount}
      handoffTrend={handoffSeries}
      topicsSlot={topicsSlot}
      handoffQuestionsSlot={handoffQuestionsSlot}
      channelBreakdown={channelBreakdown}
      quota={quota}
      heatmap={heatmap}
      dailyTrend={dailySeries}
      responseTrend={responseSeries}
      access={access}
    />
  );
}
