"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { useReducedMotion } from "framer-motion";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  LiveTranscript,
  StaffAvailabilitySwitch,
} from "@/components/dashboard";
import {
  AdminAvatar,
  CustomerAvatar,
  KunRobot,
  SceneMomentLayer,
} from "@/components/dashboard/live-scene";
import { getAvatarLook, getStaffLook } from "@/helpers/avatar-look";
import { deriveSceneState } from "@/helpers/live-scene";
import { SCENE_ANCHORS } from "@/helpers/live-scene-moments";
import { liveConversationKey } from "@/helpers/live-pin";
import { useLiveSceneQueue } from "@/hooks/use-live-scene-queue";
import { useOrgStaffAvailability } from "@/hooks/use-staff-availability";
import {
  getConversationPageAction,
  getLiveConversationPreviewAction,
  getPinnedConversationPreviewAction,
} from "@/lib/actions/dashboard";
import { useConversationStore } from "@/stores/conversation-store";
import type {
  LiveConversationPreview,
  LiveOverviewSnapshot,
} from "@/types/dashboard";

interface LiveConversationWorkspaceProps {
  orgId: string;
  bot: LiveOverviewSnapshot["bot"];
  initialPreview: LiveConversationPreview | null;
  // Live quota numbers from the dashboard — drive KUN's quota pose
  quotaUsed: number;
  quotaLimit: number;
  // Pending handoffs across the whole org — the live conversation is only one of them
  pendingHandoffCount: number;
}

const LiveConversationWorkspace = ({
  orgId,
  bot,
  initialPreview,
  quotaUsed,
  quotaLimit,
  pendingHandoffCount,
}: LiveConversationWorkspaceProps) => {
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  // The real event currently playing on stage — comes from Pusher through the store, never invented
  const activeMoment = useLiveSceneQueue();
  // The conversation the owner pinned from the queue — null means "follow the newest"
  const pinnedId = useConversationStore((s) => s.pinnedConversationId);
  const unpinConversation = useConversationStore((s) => s.unpinConversation);
  const { data: preview, isPlaceholderData } = useQuery({
    // The pinned key extends the newest key, so the provider's prefix invalidation refreshes both
    queryKey: liveConversationKey(orgId, pinnedId),
    // Wrapped on purpose: TanStack passes a context object to queryFn, and the pinned action takes an id
    queryFn: () =>
      pinnedId === null
        ? getLiveConversationPreviewAction()
        : getPinnedConversationPreviewAction(pinnedId),
    // The server-rendered seed belongs to the newest conversation only
    initialData: pinnedId === null ? initialPreview : undefined,
    initialDataUpdatedAt: 0,
    // While the pinned conversation loads, keep showing the previous one instead of an empty stage
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });
  // A pinned conversation that no longer exists, or has been quiet for 24 hours, cannot stay on stage
  useEffect(() => {
    if (pinnedId !== null && !isPlaceholderData && preview === null) {
      unpinConversation();
    }
  }, [pinnedId, isPlaceholderData, preview, unpinConversation]);
  // The logged-in user — gives the admin desk a real name
  const { user } = useUser();
  // Is anyone on the team switched on? undefined (loading or unreadable) counts as yes
  const staffAvailable = useOrgStaffAvailability();
  // A once-a-minute clock, so a manual chat that goes quiet turns idle without waiting for an event
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  // One derived scene state — poses and labels come from tested rules, not inline ternaries
  const scene = deriveSceneState({
    preview: preview ?? null,
    botActive: bot?.isActive ?? false,
    quotaUsed,
    quotaLimit,
    viewerUserId: user?.id ?? null,
    viewerName: user?.firstName ?? user?.fullName ?? null,
    takenOverByName: preview?.takenOverByName ?? null,
    staffAvailable,
    lastMessageAt:
      preview?.messages[preview.messages.length - 1]?.createdAt ?? null,
    now,
  });
  const isManual = scene.mode === "manual";
  const isPending = scene.mode === "pending";
  const stateLabel = scene.statusLabel;
  // Handoffs waiting in OTHER conversations — the live one is already on stage
  const othersPending = Math.max(0, pendingHandoffCount - (isPending ? 1 : 0));
  // Stable faces: the customer from the session, the admin from whoever owns the desk
  const customerLook = getAvatarLook(preview?.sessionId);
  const adminSeed =
    scene.adminOwnership === "other" ? preview?.takenOverBy : user?.id;
  const adminLook = getStaffLook(adminSeed);
  // Motion is allowed unless the visitor asked for reduced motion
  const animated = !reduceMotion;
  // KUN pill text and color follow the robot's pose
  const kunLabel =
    scene.kunPose === "off"
      ? "KUN NONAKTIF"
      : scene.kunPose === "tired"
        ? "KUOTA PENUH"
        : "KUN AKTIF";
  const kunPillClass =
    scene.kunPose === "off"
      ? "bg-(--color-text-400)"
      : scene.kunPose === "tired"
        ? "bg-(--color-warning)"
        : "bg-(--color-brand)";
  // Thread ends come from the same anchors the packets travel between
  const { customer, kun, admin } = SCENE_ANCHORS;

  const openConversation = useCallback(async () => {
    if (!preview) return;
    try {
      const page = await getConversationPageAction(preview.id);
      router.push(
        `/dashboard/conversations?page=${page}&highlight=${preview.id}`,
      );
    } catch {
      router.push(`/dashboard/conversations?highlight=${preview.id}`);
    }
  }, [preview, router]);

  return (
    <section
      className="card-base flex flex-1 flex-col overflow-hidden"
      aria-labelledby="live-workspace-title"
      aria-busy={isPlaceholderData}
    >
      <div className="flex items-start justify-between gap-3 border-b border-(--color-border-sm) px-5 py-4">
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-(--color-text-400)">
            Layanan pelanggan real-time
          </p>
          <h2
            id="live-workspace-title"
            className="mt-1 text-[18px] font-bold tracking-[-0.03em] text-(--color-text-900)"
          >
            Ruang Percakapan Live
          </h2>
          {/* Visible way back to "newest": the same action as clicking the pinned row again */}
          {pinnedId !== null && (
            <button
              type="button"
              onClick={unpinConversation}
              aria-label="Berhenti menyematkan dan ikuti percakapan terbaru"
              className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-(--color-brand) bg-(--color-brand-light) px-2.5 py-1 text-[10.5px] font-semibold text-(--color-brand) hover:bg-(--color-brand)/15 focus:outline-none focus:ring-2 focus:ring-(--color-brand)"
            >
              <span aria-hidden="true">📌</span>
              Disematkan · Ikuti terbaru
            </button>
          )}
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${
            isPending
              ? "bg-(--color-danger-bg) text-(--color-danger)"
              : isManual
                ? "bg-(--color-warning-bg) text-(--color-warning)"
                : "bg-(--color-success-bg) text-(--color-success)"
          }`}
        >
          {isPending ? "MENUNGGU ADMIN" : isManual ? "MANUAL" : "KUN AKTIF"}
        </span>
      </div>

      <div className="relative shrink-0 overflow-hidden bg-[linear-gradient(135deg,var(--color-brand-light),var(--color-bg-page)_58%,var(--color-brand-light))] px-4 py-5">
        <div className="pointer-events-none absolute inset-0 opacity-50 [background-image:linear-gradient(30deg,transparent_48%,var(--color-border)_49%,var(--color-border)_51%,transparent_52%),linear-gradient(150deg,transparent_48%,var(--color-border)_49%,var(--color-border)_51%,transparent_52%)] [background-size:44px_26px]" />
        {/* Fixed-ratio stage — characters, threads and labels scale together */}
        <div className="relative mx-auto aspect-[59/33] w-full max-w-[590px]">
          {/* Floor threads join the three tiles; the KUN–admin thread turns amber during a handoff */}
          <svg
            className="pointer-events-none absolute inset-0 size-full"
            aria-hidden="true"
            focusable="false"
          >
            <line
              x1={`${customer.x}%`}
              y1={`${customer.y}%`}
              x2={`${kun.x}%`}
              y2={`${kun.y}%`}
              className="stroke-(--color-brand-mid)"
              strokeWidth={2}
              strokeDasharray="5 6"
              strokeLinecap="round"
            />
            <line
              x1={`${kun.x}%`}
              y1={`${kun.y}%`}
              x2={`${admin.x}%`}
              y2={`${admin.y}%`}
              className={
                isManual || isPending
                  ? "stroke-(--color-warning)"
                  : "stroke-(--color-border)"
              }
              strokeWidth={2}
              strokeDasharray="5 6"
              strokeLinecap="round"
            />
          </svg>

          {/* Customer — left */}
          <div className="absolute left-[18%] top-[14%] z-10 flex w-[23%] -translate-x-1/2 flex-col items-center text-center">
            <CustomerAvatar
              pose={scene.customerPose}
              look={customerLook}
              animated={animated}
            />
            <span className="-mt-1 text-[11px] font-bold text-(--color-text-900)">
              Pelanggan
            </span>
            <span className="max-w-full truncate text-[9.5px] text-(--color-text-500)">
              {scene.channelLabel && scene.sessionLabel
                ? `${scene.channelLabel} ${scene.sessionLabel}`
                : "Belum ada chat aktif"}
            </span>
          </div>

          {/* KUN — center */}
          <div className="absolute left-1/2 top-[2%] z-10 flex w-[30%] -translate-x-1/2 flex-col items-center text-center">
            <KunRobot pose={scene.kunPose} animated={animated} />
            <span
              className={`-mt-1 rounded-full px-3 py-1 text-[10.5px] font-bold text-white shadow-sm ${kunPillClass}`}
            >
              {kunLabel}
            </span>
          </div>

          {/* Admin — right */}
          <div className="absolute left-[82%] top-[14%] z-10 flex w-[23%] -translate-x-1/2 flex-col items-center text-center">
            <AdminAvatar
              pose={scene.adminPose}
              look={adminLook}
              animated={animated}
            />
            <span className="-mt-1 max-w-full truncate text-[11px] font-bold text-(--color-text-900)">
              {scene.adminName}
            </span>
            <span className="text-[9.5px] text-(--color-text-500)">
              {isPending
                ? scene.teamUnavailable
                  ? "Tim tidak tersedia"
                  : "Menunggu respons"
                : isManual
                  ? scene.manualQuiet
                    ? "Percakapan sepi"
                    : "Menangani sesi"
                  : scene.adminAway
                    ? "Tim tidak tersedia"
                    : "Saat takeover"}
            </span>
          </div>

          {/* Packets, rings and pop-ups for the real event on stage */}
          <SceneMomentLayer moment={activeMoment} animated={animated} />

          {/* Other conversations waiting for staff — the stage only shows one */}
          {othersPending > 0 && (
            <Link
              href="/dashboard/conversations"
              className="absolute right-0 top-0 z-30 rounded-full bg-(--color-warning-bg) px-2.5 py-1 text-[10px] font-bold text-(--color-warning) shadow-sm focus:outline-none focus:ring-2 focus:ring-(--color-brand)"
            >
              +{othersPending} handoff lain menunggu
            </Link>
          )}
        </div>

        {/* Status line below the stage — announced politely when it changes */}
        <div className="relative mt-3 flex flex-wrap items-center justify-center gap-2">
          <span
            role="status"
            className="rounded-full border border-(--color-border) bg-(--color-bg-card)/90 px-3 py-1.5 text-[10.5px] font-semibold text-(--color-text-700) shadow-sm backdrop-blur"
          >
            <span
              className={`mr-1.5 inline-block size-1.5 rounded-full ${isPending ? "bg-(--color-danger)" : isManual ? "bg-(--color-warning)" : "bg-(--color-success)"}`}
            />
            {stateLabel}
          </span>
          {/* The signed-in person's own switch — wraps under the status pill on narrow screens */}
          <StaffAvailabilitySwitch />
        </div>
      </div>

      <div
        className={`flex flex-1 flex-col transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}
      >
        <LiveTranscript
          isPinned={pinnedId !== null}
          preview={preview ?? null}
          channelLabel={scene.channelLabel}
          adminName={scene.adminName}
          adminOwnership={scene.adminOwnership}
          onOpen={() => void openConversation()}
          reduceMotion={!animated}
        />
      </div>
    </section>
  );
};

export default LiveConversationWorkspace;
