"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useAuth, useOrganization } from "@clerk/nextjs";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  QuotaCard,
  HealthCard,
  PriorityPanel,
  StartChecklist,
  ShareKunCard,
} from "@/components/dashboard";
import { useConversationStore } from "@/stores/conversation-store";
import { staggerContainer, staggerItem } from "@/lib/animations";
import { getLiveOverviewSnapshotAction } from "@/lib/actions/dashboard";
import { canViewHourlyActivity } from "@/helpers/hourly-activity";
import { useOrgStaffAvailability } from "@/hooks/use-staff-availability";
import { deriveStartChecklist } from "@/helpers/start-checklist";
import { deriveDashboardPriorities } from "@/helpers/dashboard-priorities";
import type { ConversationRow as ConversationRowType } from "@/types/api";
import type {
  DashboardChartData,
  LiveOverviewSnapshot,
  LiveConversationPreview,
  RecentKnowledgeItem,
} from "@/types/dashboard";

const RecentConversationsPanel = dynamic(
  () => import("@/components/dashboard/RecentConversationsPanel"),
  { loading: () => <div className="min-h-96 rounded-md skeleton" /> },
);
const LiveConversationWorkspace = dynamic(
  () => import("@/components/dashboard/LiveConversationWorkspace"),
  { loading: () => <div className="min-h-[520px] rounded-md skeleton" /> },
);
const ActivitySnapshotCard = dynamic(
  () => import("@/components/dashboard/ActivitySnapshotCard"),
  { loading: () => <div className="min-h-40 rounded-md skeleton" /> },
);
const KnowledgeKunPanel = dynamic(
  () => import("@/components/dashboard/KnowledgeKunPanel"),
  { loading: () => <div className="min-h-56 rounded-md skeleton" /> },
);

interface DashboardOverviewProps {
  orgId: string;
  initialLiveOverview: LiveOverviewSnapshot;
  orgName: string;
  orgImageUrl: string | null;
  initialRecentConversations: ConversationRowType[];
  initialLiveConversationPreview: LiveConversationPreview | null;
  initialDashboardCharts: DashboardChartData;
  initialKnowledgeItems: RecentKnowledgeItem[];
}

const Metric = ({
  icon,
  label,
  value,
  detail,
  tone,
}: {
  icon: string;
  label: string;
  value: string;
  detail: string;
  tone: string;
}) => (
  <div className="card-base flex min-w-0 flex-1 gap-3 p-4">
    <span
      className={`flex size-10 shrink-0 items-center justify-center rounded-[12px] text-lg ${tone}`}
      aria-hidden="true"
    >
      {icon}
    </span>

    <div className="min-w-0">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-(--color-text-400)">
        {label}
      </p>

      <p className="mt-1 text-[25px] font-extrabold leading-none tracking-[-0.04em] text-(--color-text-900)">
        {value}
      </p>

      <p className="mt-1.5 text-[11px] text-(--color-text-500)">{detail}</p>
    </div>
  </div>
);

const DashboardOverview = ({
  orgId,
  initialLiveOverview,
  orgName,
  orgImageUrl,
  initialRecentConversations,
  initialLiveConversationPreview,
  initialDashboardCharts,
  initialKnowledgeItems,
}: DashboardOverviewProps) => {
  const { organization } = useOrganization();
  const { data: overview } = useQuery({
    queryKey: ["dashboard", orgId, "live-overview"],
    queryFn: getLiveOverviewSnapshotAction,
    initialData: initialLiveOverview,
    initialDataUpdatedAt: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    // Server actions resolve the active org; don't let an org transition populate this key early.
    enabled: organization?.id === orgId,
    // Safety net for a missed Pusher event; TanStack pauses this while hidden.
    refetchInterval: 60_000,
  });
  const used =
    useConversationStore((s) => s.messagesUsed) ??
    overview.organization.messagesUsed;
  const limit =
    useConversationStore((s) => s.messagesLimit) ??
    overview.organization.messagesLimit;
  const bot = overview.bot;
  const initials = orgName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

  // Admin-only items (billing, KUN settings, knowledge health) stay hidden from members —
  // the pages enforce permissions anyway; this only keeps the card relevant for the viewer
  const { orgRole } = useAuth();
  const isAdmin = orgRole === "org:admin";
  // Is anyone on the team switched on? undefined (loading or unreadable) counts as yes
  const staffAvailable = useOrgStaffAvailability();
  const priorities = deriveDashboardPriorities({
    isAdmin,
    pendingHandoffCount: overview.queue.pendingHandoffCount,
    // No chatbot row at all counts as inactive, like the old card did
    botActive: bot?.isActive ?? false,
    quotaUsed: used,
    quotaLimit: limit,
    subscriptionStatus: overview.organization.subscriptionStatus,
    failedDocumentCount: overview.knowledgeHealth.failedDocumentCount,
    staleEntryCount: overview.knowledgeHealth.staleEntryCount,
    staffAvailable,
  });

  // Setup guidance for admins of a not-yet-ready organization — everything it needs is already loaded
  const startChecklist = deriveStartChecklist({
    isAdmin,
    slug: overview.organization.slug,
    botActive: bot?.isActive ?? false,
    profileHasContent: overview.setup.profileHasContent,
    totalChunks: bot?.totalChunks ?? 0,
    totalConversationCount: overview.stats.totalConversationCount,
  });

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <header className="card-base p-5 sm:p-6">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[13px] bg-(--color-brand) text-[13px] font-extrabold text-white">
                {orgImageUrl ? (
                  <Image
                    src={orgImageUrl}
                    alt=""
                    width={44}
                    height={44}
                    className="size-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>
              <h1 className="text-[24px] font-extrabold tracking-[-0.04em] text-(--color-text-900)">
                {orgName}
              </h1>
            </div>
            <p className="mt-1.5 text-[13px] text-(--color-text-500)">
              Pantau percakapan dan kesehatan operasional bisnis secara
              langsung.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11.5px] font-semibold">
            <span className="rounded-full bg-(--color-bg-page) px-3 py-2 text-(--color-text-700)">
              <span className="mr-1.5 text-(--color-brand)">●</span>
              {overview.queue.activeConversationCount} percakapan aktif
            </span>
            <span
              className={`rounded-full px-3 py-2 ${overview.queue.pendingHandoffCount > 0 ? "bg-(--color-danger-bg) text-(--color-danger)" : "bg-(--color-success-bg) text-(--color-success)"}`}
            >
              {overview.queue.pendingHandoffCount > 0
                ? `${overview.queue.pendingHandoffCount} menunggu staff`
                : "Tidak ada handoff tertunda"}
            </span>
          </div>
        </div>
        <motion.section
          className="mt-5 grid grid-cols-2 items-stretch gap-2 xl:grid-cols-4"
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
        >
          <motion.div variants={staggerItem} className="flex">
            <Metric
              icon="💬"
              label="Pesan Hari Ini"
              value={overview.stats.messagesToday.toLocaleString("id-ID")}
              detail="Zona waktu bisnis"
              tone="bg-(--color-brand-light) text-(--color-brand)"
            />
          </motion.div>

          <motion.div variants={staggerItem} className="flex">
            <Metric
              icon="✦"
              label="Auto-Bot"
              value={`${overview.stats.answeredRate}%`}
              detail="Jawaban KUN"
              tone="bg-(--color-success-bg) text-(--color-success)"
            />
          </motion.div>

          <motion.div variants={staggerItem} className="flex">
            <Metric
              icon="⚡"
              label="Avg. Respon"
              value={overview.stats.avgResponseTime ?? "—"}
              detail="Rata-rata KUN"
              tone="bg-(--color-warning-bg) text-(--color-warning)"
            />
          </motion.div>

          <motion.div variants={staggerItem} className="flex">
            <Metric
              icon="👥"
              label="Pengunjung Unik"
              value={overview.stats.uniqueVisitors.toLocaleString("id-ID")}
              detail="Semua sesi"
              tone="bg-(--color-info-bg) text-(--color-info)"
            />
          </motion.div>
        </motion.section>
      </header>

      {startChecklist.visible && (
        <StartChecklist
          steps={startChecklist.steps}
          doneCount={startChecklist.doneCount}
          nextStepId={startChecklist.nextStepId}
        />
      )}

      <div className="grid gap-5 xl:grid-cols-[270px_minmax(0,1fr)_250px] xl:items-stretch">
        <section className="order-3 flex min-w-0 flex-col gap-4 xl:order-1">
          <div className="grid grid-cols-1 xl:min-h-[584px] xl:flex-1">
            <RecentConversationsPanel
              initialConversations={initialRecentConversations}
            />
          </div>
          <ActivitySnapshotCard
            orgId={orgId}
            initialDashboardCharts={initialDashboardCharts}
            canViewHourly={canViewHourlyActivity(
              isAdmin,
              overview.organization.plan,
            )}
          />
        </section>
        <section className="order-1 flex min-w-0 flex-col xl:order-2">
          <LiveConversationWorkspace
            orgId={orgId}
            bot={bot}
            initialPreview={initialLiveConversationPreview}
            quotaUsed={used}
            quotaLimit={limit}
            pendingHandoffCount={overview.queue.pendingHandoffCount}
          />
        </section>
        <aside className="order-4 grid content-start gap-4 sm:grid-cols-2 xl:order-3 xl:flex xl:flex-col">
          <KnowledgeKunPanel
            orgId={orgId}
            initialItems={initialKnowledgeItems}
            documentCount={bot?.documentCount ?? 0}
            totalChunks={bot?.totalChunks ?? 0}
          />
          <QuotaCard
            used={used}
            limit={limit}
            plan={overview.organization.plan}
            isAdmin={isAdmin}
          />
          <HealthCard
            botActive={bot?.isActive ?? false}
            pendingHandoffCount={overview.queue.pendingHandoffCount}
            quotaUsed={used}
            quotaLimit={limit}
            totalConversationCount={overview.stats.totalConversationCount}
            totalHandoffCount={overview.stats.totalHandoffCount}
            isAdmin={isAdmin}
          />
          <PriorityPanel
            items={priorities.items}
            allClear={priorities.allClear}
          />
        </aside>
      </div>

      <ShareKunCard
        slug={overview.organization.slug}
        botActive={bot?.isActive ?? false}
        accentColor={bot?.accentColor ?? "#069494"}
        plan={overview.organization.plan}
        isAdmin={isAdmin}
      />
    </div>
  );
};

export default DashboardOverview;
