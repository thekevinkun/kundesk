"use client";

import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import AnalyticsKpiStrip from "@/components/dashboard/analytics/AnalyticsKpiStrip";
import RangeSelector from "@/components/dashboard/analytics/RangeSelector";
import { fadeUp, staggerContainer } from "@/lib/animations";
import { hasEnoughTrendData, MIN_ACTIVE_DAYS } from "@/helpers/trend-series";
import type { AnalyticsRange } from "@/helpers/analytics-range";
import type { QuestionCluster } from "@/lib/ai/cluster";
import type { DeliveryChannel } from "@/types/chat";
import type {
  AnalyticsAccess,
  DailyCountPoint,
  ResponseTimePoint,
  TopicSource,
  KpiDeltas,
} from "@/types/analytics";

// Dynamic imports — Chart.js is heavy, load after shell renders
const HandoffInsightCard = dynamic(
  () => import("@/components/dashboard/analytics/HandoffInsightCard"),
  {
    ssr: false,
    loading: () => (
      <div className="card-base p-6 col-span-2">
        <div className="skeleton rounded-[10px] h-full min-h-[300px]" />
      </div>
    ),
  },
);
const TopQuestionsCard = dynamic(
  () => import("@/components/dashboard/analytics/TopQuestionsCard"),
  {
    ssr: false,
    loading: () => (
      <div className="card-base p-6">
        <div className="skeleton rounded-[10px] h-[300px] w-full" />
      </div>
    ),
  },
);
const ChannelBreakdownCard = dynamic(
  () => import("@/components/dashboard/analytics/ChannelBreakdownCard"),
  {
    ssr: false,
    loading: () => (
      <div className="card-base p-6">
        <div className="skeleton rounded-[10px] h-[300px] w-full" />
      </div>
    ),
  },
);
const PeakHoursCard = dynamic(
  () => import("@/components/dashboard/analytics/PeakHoursCard"),
  {
    ssr: false,
    loading: () => (
      <div className="card-base p-6">
        <div className="skeleton rounded-[10px] h-[300px] w-full" />
      </div>
    ),
  },
);

// Daily bars for message volume — counts per day read honestly as bars
const DailyBarChart = dynamic(
  () => import("@/components/dashboard/charts/DailyBarChart"),
  {
    ssr: false,
    loading: () => <div className="skeleton rounded-[10px] h-[140px] w-full" />,
  },
);

const ResponseTrendChart = dynamic(
  () => import("@/components/dashboard/charts/ResponseTrendChart"),
  {
    ssr: false,
    loading: () => <div className="skeleton rounded-[10px] h-[140px] w-full" />,
  },
);

// ── All data types passed from the Server Component ──
interface AnalyticsPageProps {
  // Window every number on the page covers, and the windows this plan may pick
  range: AnalyticsRange;
  allowedRanges: AnalyticsRange[];
  // KPI strip
  totalConversations: number;
  resolutionRate: number;
  handoffRate: number;
  avgResponseTime: string | null;
  // Change versus the previous window per KPI card; null where no fair comparison exists
  deltas: KpiDeltas;
  // Handoff insight
  aiCount: number;
  handoffCount: number;
  handoffTrend: DailyCountPoint[];
  // Top questions
  topQuestions: QuestionCluster[];
  // Whether the topics were grouped by KUN or are just the most-asked questions
  topicsSource: TopicSource;
  // Channel breakdown
  channelBreakdown: { channel: DeliveryChannel; count: number }[];
  // Peak hours
  peakHours: number[];
  // Message volume trend — one point per day, quiet days are zeros
  dailyTrend: DailyCountPoint[];
  // Response time trend — one point per day, null where KUN did not reply
  responseTrend: ResponseTimePoint[];
  // Which gated cards this plan may see — locked cards get a static preview, never real data
  access: AnalyticsAccess;
}

const AnalyticsPage = ({
  range,
  allowedRanges,
  totalConversations,
  resolutionRate,
  handoffRate,
  avgResponseTime,
  deltas,
  aiCount,
  handoffCount,
  handoffTrend,
  topQuestions,
  topicsSource,
  channelBreakdown,
  peakHours,
  dailyTrend,
  responseTrend,
  access,
}: AnalyticsPageProps) => {
  // Any message in the window? An all-zero series is "no data", not a flat chart
  const hasVolumeData = dailyTrend.some((point) => point.count > 0);
  // A line needs a few days with readings before it says anything
  const hasResponseTrend = hasEnoughTrendData(
    responseTrend.map((point) => point.avgMs),
  );

  return (
    <motion.div variants={fadeUp} initial="hidden" animate="visible">
      {/* Page header + range selector */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-extrabold tracking-[-0.03em] text-(--color-text-900) leading-tight">
            Analytics
          </h1>
          <p className="text-[13px] max-w-sm sm:max-w-full text-(--color-text-500) mt-1">
            Pahami bagaimana pelanggan berinteraksi dengan bisnis kamu melalui
            KUN.
          </p>
        </div>
        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <RangeSelector range={range} allowedRanges={allowedRanges} />
          <p className="text-[11.5px] text-(--color-text-400)">
            Data {range} hari terakhir · waktu bisnis
          </p>
        </div>
      </div>

      <motion.div
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
        className="space-y-5"
      >
        {/* ── Row 1: KPI strip ── */}
        <AnalyticsKpiStrip
          totalConversations={totalConversations}
          resolutionRate={resolutionRate}
          handoffRate={handoffRate}
          avgResponseTime={avgResponseTime}
          deltas={deltas}
          windowDays={range}
        />

        {/* ── Row 2: Handoff insight (wide) + Channel breakdown ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="col-span-1 lg:col-span-2">
            <HandoffInsightCard
              aiCount={aiCount}
              handoffCount={handoffCount}
              handoffRate={handoffRate}
              trend={handoffTrend}
              locked={!access.handoffDetail}
              windowDays={range}
            />
          </div>
          <ChannelBreakdownCard data={channelBreakdown} />
        </div>

        {/* ── Row 3: Top questions + Peak hours ── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <TopQuestionsCard
            questions={topQuestions}
            source={topicsSource}
            locked={!access.topics}
          />
          <PeakHoursCard data={peakHours} locked={!access.peakHours} />
        </div>

        {/* ── Row 4: Message volume trend + Response time trend ── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Message volume */}
          <div className="card-base p-6">
            <div className="mb-4">
              <h2 className="text-[15px] font-bold text-(--color-text-900)">
                Volume Pesan
              </h2>
              <p className="text-[12px] text-(--color-text-400) mt-0.5">
                Total pesan harian — {range} hari terakhir
              </p>
            </div>
            {hasVolumeData ? (
              <DailyBarChart
                data={dailyTrend}
                unit="pesan"
                ariaLabel={`Grafik batang jumlah pesan pelanggan per hari, ${range} hari terakhir`}
              />
            ) : (
              <div className="h-[140px] flex items-center justify-center">
                <p className="text-[12px] text-(--color-text-400)">
                  Belum ada pesan dalam {range} hari terakhir
                </p>
              </div>
            )}
          </div>

          {/* Response time trend */}
          <div className="card-base p-6">
            <div className="mb-4">
              <h2 className="text-[15px] font-bold text-(--color-text-900)">
                Tren Response Time
              </h2>
              <p className="text-[12px] text-(--color-text-400) mt-0.5">
                Rata-rata waktu respons KUN per hari
              </p>
            </div>
            {hasResponseTrend ? (
              <ResponseTrendChart data={responseTrend} />
            ) : (
              <div className="h-[140px] flex items-center justify-center px-4 text-center">
                <p className="text-[12px] text-(--color-text-400)">
                  Belum cukup data untuk tren — butuh balasan KUN di minimal{" "}
                  {MIN_ACTIVE_DAYS} hari berbeda.
                </p>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default AnalyticsPage;
