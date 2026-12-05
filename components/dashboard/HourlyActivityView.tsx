"use client";

// The per-hour half of "Ringkasan aktivitas" — when customers write, over the whole history
// One scrubber instead of 24 tiny buttons: drag a finger or mouse across the bars, or use the arrow keys
// It loads only when first opened; the server action refuses anyone who may not see it

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DAY_PERIODS } from "@/components/dashboard/analytics/constants";
import { barHeightPercent } from "@/helpers/activity-card";
import {
  HOURS_PER_DAY,
  describeHour,
  formatHourRange,
  getPeakHourIndex,
  getPeriodShares,
  hourIndexFromPosition,
  moveHourIndex,
} from "@/helpers/hourly-activity";
import { getHourlyActivityAction } from "@/lib/actions/dashboard";

interface HourlyActivityViewProps {
  orgId: string;
}

// Hours labelled under the strip — one per six-bar group
const TICK_LABELS = ["00", "06", "12", "18"] as const;
const SKELETON_BARS = Array.from(
  { length: HOURS_PER_DAY },
  (_, index) => index,
);

// Tokens only, so dark mode and the accent color keep working
const barColor = (isPeak: boolean, isActive: boolean): string =>
  isPeak
    ? "bg-(--color-brand)"
    : isActive
      ? "bg-(--color-brand)/70"
      : "bg-(--color-brand)/35";

const HourlyActivityView = ({ orgId }: HourlyActivityViewProps) => {
  // The hour the pointer or keyboard is on; null means "show the busiest hour"
  const [activeHour, setActiveHour] = useState<number | null>(null);

  // The key sits under the chart bundle's key, so the existing debounced Pusher
  // invalidation refreshes this too while it is on screen
  const {
    data: hours,
    isPending,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["dashboard", orgId, "charts", "hourly"],
    queryFn: async () => {
      const result = await getHourlyActivityAction();
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    // Toggling back and forth does not refetch; a new message does (via invalidation)
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    // A refusal (plan or role) will not change by trying again
    retry: false,
  });

  const total = hours?.reduce((sum, count) => sum + count, 0) ?? 0;
  const peakIndex = hours ? getPeakHourIndex(hours) : null;
  const maxCount = hours ? Math.max(...hours, 0) : 0;
  const shownHour = activeHour ?? peakIndex ?? 0;
  const shownCount = hours?.[shownHour] ?? 0;
  const readout = describeHour(shownHour, shownCount, shownHour === peakIndex);

  // Pointer to hour: the strip is measured at the moment of the event
  const handlePointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setActiveHour(hourIndexFromPosition(event.clientX - rect.left, rect.width));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const next = moveHourIndex(shownHour, event.key);
    // Any other key keeps its normal job (Tab must still leave the strip)
    if (next === null) return;
    event.preventDefault();
    setActiveHour(next);
  };

  return (
    <>
      <h3 className="mt-2 text-[15px] font-bold text-(--color-text-900)">
        {peakIndex !== null
          ? `Paling ramai pukul ${formatHourRange(peakIndex)}`
          : "Jam tersibuk"}
      </h3>
      {/* Names exactly what is counted, so the number is never mistaken for "this week" */}
      <p className="mt-0.5 text-[10.5px] text-(--color-text-400)">
        Semua pesan pelanggan sejak awal · waktu bisnis
      </p>

      {isPending && (
        <div
          className="mt-4 flex h-14.25 items-end gap-px"
          aria-busy="true"
          aria-label="Memuat jam tersibuk"
        >
          {SKELETON_BARS.map((index) => (
            <span
              key={index}
              className="skeleton flex-1 rounded-t-[2px]"
              style={{ height: "40%" }}
            />
          ))}
        </div>
      )}

      {isError && (
        <div className="mt-3 rounded-[10px] border border-(--color-border) bg-(--color-bg-page) p-3 text-[11.5px] text-(--color-text-500)">
          Gagal memuat jam tersibuk.{" "}
          <button
            type="button"
            onClick={() => void refetch()}
            className="font-semibold text-(--color-brand) hover:underline"
          >
            Coba lagi
          </button>
        </div>
      )}

      {hours && total === 0 && (
        <p className="mt-3 rounded-[10px] bg-(--color-bg-page) p-3 text-[11.5px] text-(--color-text-500)">
          Belum ada data aktivitas. Jam tersibuk muncul setelah pelanggan
          mengirim pesan.
        </p>
      )}

      {hours && total > 0 && (
        <>
          <p
            className="mt-2 min-h-4 text-[11px] font-medium text-(--color-text-500)"
            aria-live="polite"
          >
            {readout}
          </p>

          <div className="mt-2">
            {/* One slider for all 24 bars: 10 px columns are too narrow to tap one by one */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="Pesan pelanggan per jam"
              aria-orientation="horizontal"
              aria-valuemin={0}
              aria-valuemax={HOURS_PER_DAY - 1}
              aria-valuenow={shownHour}
              aria-valuetext={readout}
              onPointerDown={handlePointer}
              onPointerMove={handlePointer}
              // A mouse leaving resets the readout; a finger lifting keeps the last hour readable
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse") setActiveHour(null);
              }}
              onKeyDown={handleKeyDown}
              onBlur={() => setActiveHour(null)}
              // Horizontal drags belong to the scrubber; vertical swipes still scroll the page
              className="flex h-13 touch-pan-y items-end gap-px rounded-[4px] focus:outline-none focus-visible:ring-2 focus-visible:ring-(--color-brand)"
            >
              {hours.map((count, hour) => (
                <span
                  key={hour}
                  aria-hidden="true"
                  className={`block flex-1 rounded-t-[2px] transition-[height,background-color] duration-300 motion-reduce:transition-none ${barColor(hour === peakIndex, hour === activeHour)}`}
                  style={{ height: `${barHeightPercent(count, maxCount)}%` }}
                />
              ))}
            </div>
            <div
              className="mt-1.5 grid grid-cols-4 text-[8.5px] font-medium text-(--color-text-400)"
              aria-hidden="true"
            >
              {TICK_LABELS.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
          </div>

          {/* The same four stretches of the day the Analytics card shows, with the same rounding */}
          <div className="mt-3 grid grid-cols-4 gap-2 border-t border-(--color-border-sm) pt-3">
            {getPeriodShares(hours, DAY_PERIODS).map((period) => (
              <div key={period.label} className="text-center">
                <p className="text-[14px] font-extrabold tracking-[-0.03em] text-(--color-text-900)">
                  {period.percent}%
                </p>
                <p className="text-[9px] text-(--color-text-400)">
                  {period.label}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
};

export default HourlyActivityView;
