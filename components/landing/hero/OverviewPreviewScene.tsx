"use client";

// The live-conversation card of the dashboard preview: the real scene components in manual mode
// (customer, gold KUN and an admin at the desk). Same stage geometry as the real dashboard.

import {
  AdminAvatar,
  CustomerAvatar,
  KunRobot,
} from "@/components/dashboard/live-scene";
import {
  PREVIEW_ADMIN_LOOK,
  PREVIEW_CUSTOMER_LOOK,
} from "@/components/landing/hero/overview-preview-data";
import { SCENE_ANCHORS } from "@/helpers/live-scene-moments";

interface OverviewPreviewSceneProps {
  // False under prefers-reduced-motion — the poses stay, the idle movement stops
  animated: boolean;
}

const OverviewPreviewScene = ({ animated }: OverviewPreviewSceneProps) => {
  // Thread ends come from the same anchors the real scene uses
  const { customer, kun, admin } = SCENE_ANCHORS;

  return (
    <div className="card-base flex flex-col overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-(--color-border-sm) px-5 py-3">
        <p className="text-[18px] font-bold tracking-[-0.03em] text-(--color-text-900)">
          Ruang Percakapan Live
        </p>
        <span className="shrink-0 rounded-full bg-(--color-warning-bg) px-2.5 py-1 text-[10px] font-bold text-(--color-warning)">
          MANUAL
        </span>
      </div>

      <div className="relative overflow-hidden bg-[linear-gradient(135deg,var(--color-brand-light),var(--color-bg-page)_58%,var(--color-brand-light))] px-4 py-3">
        <div className="pointer-events-none absolute inset-0 opacity-50 [background-image:linear-gradient(30deg,transparent_48%,var(--color-border)_49%,var(--color-border)_51%,transparent_52%),linear-gradient(150deg,transparent_48%,var(--color-border)_49%,var(--color-border)_51%,transparent_52%)] [background-size:44px_26px]" />
        <div className="relative mx-auto aspect-[59/33] w-full max-w-[590px]">
          {/* Floor threads — the KUN–admin one is amber, as in a real manual conversation */}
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
              className="stroke-(--color-warning)"
              strokeWidth={2}
              strokeDasharray="5 6"
              strokeLinecap="round"
            />
          </svg>

          {/* Customer — left */}
          <div className="absolute left-[18%] top-[14%] z-10 flex w-[20%] md:w-[23%] -translate-x-1/2 flex-col items-center text-center">
            <CustomerAvatar
              pose="idle"
              look={PREVIEW_CUSTOMER_LOOK}
              animated={animated}
            />
            <span className="-mt-1 text-[11px] font-bold text-(--color-text-900)">
              Pelanggan
            </span>
            <span className="max-w-full truncate text-[9.5px] text-(--color-text-500)">
              Web #cd433c2b
            </span>
          </div>

          {/* KUN — center */}
          <div className="absolute left-1/2 top-[2%] z-10 flex w-[27%] md:w-[30%] -translate-x-1/2 flex-col items-center text-center">
            <KunRobot pose="active" animated={animated} />
            <span className="mt-1 rounded-full bg-(--color-brand) px-3 py-1 text-[10.5px] font-bold text-white shadow-sm">
              KUN AKTIF
            </span>
          </div>

          {/* Admin — right */}
          <div className="absolute left-[82%] top-[14%] z-10 flex w-[20%] md:w-[23%] -translate-x-1/2 flex-col items-center text-center">
            <AdminAvatar
              pose="working"
              look={PREVIEW_ADMIN_LOOK}
              animated={animated}
            />
            <span className="-mt-1 max-w-full truncate text-[11px] font-bold text-(--color-text-900)">
              Rayya
            </span>
            <span className="text-[9.5px] text-(--color-text-500)">
              Menangani sesi
            </span>
          </div>
        </div>

        <div className="relative mt-3 flex justify-center">
          <span className="rounded-full border border-(--color-border) bg-(--color-bg-card)/90 px-3 py-1.5 text-[10.5px] font-semibold text-(--color-text-700) shadow-sm">
            <span className="mr-1.5 inline-block size-1.5 rounded-full bg-(--color-warning)" />
            Admin menangani percakapan
          </span>
        </div>
      </div>
    </div>
  );
};

export default OverviewPreviewScene;
