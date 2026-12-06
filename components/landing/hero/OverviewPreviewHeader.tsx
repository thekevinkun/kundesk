// The header card of the dashboard preview: business name, two status chips and the four KPI cards
// Trimmed against the real one (no subtitle, tighter padding) so more of the live scene fits below it

import Image from "next/image";
import {
  PREVIEW_METRICS,
  PREVIEW_ORG,
} from "@/components/landing/hero/overview-preview-data";

interface OverviewPreviewHeaderProps {
  // Compact keeps two KPI cards per row, like the real overview on a narrow screen
  compact: boolean;
}

const OverviewPreviewHeader = ({ compact }: OverviewPreviewHeaderProps) => (
  <div className="card-base p-4">
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div className="relative flex size-9 shrink-0 items-center justify-center">
          <Image
            src={PREVIEW_ORG.logo}
            alt={PREVIEW_ORG.name}
            fill
            className="object-contain"
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          />
        </div>
        <p className="text-[20px] font-extrabold tracking-[-0.04em] text-(--color-text-900)">
          {PREVIEW_ORG.name}
        </p>
      </div>
      {!compact && (
        <div className="flex gap-2 text-[11.5px] font-semibold">
          <span className="rounded-full bg-(--color-bg-page) px-3 py-1.5 text-(--color-text-700)">
            <span className="mr-1.5 text-(--color-brand)">●</span>
            {PREVIEW_ORG.activeCount} percakapan aktif
          </span>
          <span className="rounded-full bg-(--color-danger-bg) px-3 py-1.5 text-(--color-danger)">
            {PREVIEW_ORG.pendingCount} menunggu staff
          </span>
        </div>
      )}
    </div>

    <div
      className={`mt-3 grid gap-2 ${compact ? "grid-cols-2" : "grid-cols-4"}`}
    >
      {PREVIEW_METRICS.map((metric) => (
        <div key={metric.label} className="card-base flex min-w-0 gap-3 p-3">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-[12px] text-lg ${metric.tone}`}
          >
            {metric.icon}
          </span>
          <div className="min-w-0">
            <p className={`font-semibold uppercase tracking-[0.06em] text-(--color-text-400)
              ${compact ? "text-[8px]" : "text-[10.5px]"}`}
            >
              {metric.label}
            </p>
            <p className={`mt-1 font-extrabold leading-none tracking-[-0.04em] text-(--color-text-900)
              ${compact ? "text-[16px]" : "text-[25px]"}`}
            >
              {metric.value}
            </p>
            <p className={`mt-1.5 text-(--color-text-500)
              ${compact ? "text-[9px]" : "text-[11px]"}`}
            >
              {metric.detail}
            </p>
          </div>
        </div>
      ))}
    </div>
  </div>
);

export default OverviewPreviewHeader;
