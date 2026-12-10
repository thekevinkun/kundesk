import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { auth } from "@clerk/nextjs/server";
import { AnalyticsPage, AccessRestricted } from "@/components/dashboard";
import { requireOrg } from "@/lib/auth";
import { db } from "@/lib/db";
import { orgs } from "@/lib/db/schema";
import {
  getTotalConversations,
  getHandoffRate,
  getAiResolutionRate,
  getAnalyticsAvgResponseTime,
  getHandoffTrend,
  getAiVsHandoffSplit,
  getPeakHours,
  getTopQuestions,
  getChannelBreakdown,
  getResponseTimeTrend,
} from "@/lib/db/queries/analytics";
import { getOwnerTimezone } from "@/lib/timezone";
import { clusterTopQuestions } from "@/lib/ai/cluster";
import { getDailyMessageTrend } from "@/lib/db/queries/dashboard";
import { getAnalyticsAccess, normalizePlan } from "@/helpers/analytics-access";
import {
  alignToDays,
  buildDayLabels,
  TREND_WINDOW_DAYS,
} from "@/helpers/trend-series";
import type {
  DailyCountPoint,
  ResponseTimePoint,
  TopicsResult,
} from "@/types/analytics";

export const metadata: Metadata = {
  title: "Analytics",
};

// Force dynamic rendering — dashboard data changes frequently
export const dynamic = "force-dynamic";

export default async function AnalyticsRoute() {
  // requireOrg — throws if no session, caught by dashboard layout error boundary
  const { orgId } = await requireOrg();

  // Analytics is admin-only (Phase 16 decision) — check before running any of
  // the queries below, so a member hitting this URL costs zero DB round-trips
  const { orgRole } = await auth();

  if (orgRole !== "org:admin") {
    return <AccessRestricted featureName="Analytics" />;
  }

  // Plan gate — Free doesn't lose the page entirely, just 3 specific cards
  // (Handoff insight, Top Questions, Peak Hours). Starter/Pro see everything.
  const [orgRow] = await db
    .select({ plan: orgs.plan })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .limit(1);

  // normalizePlan degrades unexpected values to Free; access says which cards this plan may see
  const access = getAnalyticsAccess(normalizePlan(orgRow?.plan));

  // Owner's timezone — used for all time-grouped queries to show local times in charts
  const timezone = await getOwnerTimezone();

  // Skip the topics work entirely when locked — no reason to spend OpenAI cost
  // producing a result the person won't see anyway
  const topicsPromise: Promise<TopicsResult> = access.topics
    ? getTopQuestions(orgId).then((questionRows) =>
        clusterTopQuestions(orgId, questionRows),
      )
    : Promise.resolve({ clusters: [], source: "ai" });

  // All queries in parallel — no query waits for another
  const [
    totalConversations,
    handoffRate,
    resolutionRate,
    avgResponseTime,
    handoffTrend,
    aiVsHandoff,
    peakHours,
    topicsResult,
    channelBreakdown,
    responseTrend,
    dailyTrend,
  ] = await Promise.all([
    getTotalConversations(orgId),
    getHandoffRate(orgId),
    getAiResolutionRate(orgId),
    getAnalyticsAvgResponseTime(orgId),
    // Locked cards never get real data: skip the query itself, not just the display
    access.handoffDetail
      ? getHandoffTrend(orgId, timezone)
      : Promise.resolve<DailyCountPoint[]>([]),
    access.handoffDetail
      ? getAiVsHandoffSplit(orgId)
      : Promise.resolve({ aiCount: 0, handoffCount: 0 }),
    access.peakHours
      ? getPeakHours(orgId, timezone)
      : Promise.resolve<number[]>([]),
    topicsPromise,
    getChannelBreakdown(orgId),
    getResponseTimeTrend(orgId, timezone),
    getDailyMessageTrend(orgId, timezone),
  ]);

  // "Today" on the business calendar — the same shifted-clock trick the dashboard uses,
  // so the date getters read the owner's date, not the server's
  const todayInTz = new Date(
    new Date().toLocaleString("en-US", { timeZone: timezone }),
  );
  // One label per day of the window, oldest first — the SQL only returns days that have rows
  const dayLabels = buildDayLabels(todayInTz, TREND_WINDOW_DAYS);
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
      totalConversations={totalConversations}
      resolutionRate={resolutionRate}
      handoffRate={handoffRate}
      avgResponseTime={avgResponseTime}
      aiCount={aiVsHandoff.aiCount}
      handoffCount={aiVsHandoff.handoffCount}
      handoffTrend={handoffSeries}
      topQuestions={topicsResult.clusters}
      topicsSource={topicsResult.source}
      channelBreakdown={channelBreakdown}
      peakHours={peakHours}
      dailyTrend={dailySeries}
      responseTrend={responseSeries}
      access={access}
    />
  );
}
