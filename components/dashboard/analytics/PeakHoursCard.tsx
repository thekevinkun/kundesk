"use client";

import { motion } from "framer-motion";
import LockedFeatureOverlay from "./LockedFeatureOverlay";
import ActivityHeatmapGrid from "./ActivityHeatmapGrid";
import { staggerItem } from "@/lib/animations";
import { percentOf } from "@/helpers/analytics-stats";
import {
  DAY_SHORT,
  HOUR_INDEXES,
  formatHourStart,
  summarizeHeatmap,
} from "@/helpers/activity-heatmap";
import { DAY_PERIODS, HEATMAP_LEVEL_MIX } from "./constants";

interface PeakHoursCardProps {
  // 7 rows (Monday first) of 24 hours. Rows of zeros or nothing at all on locked plans:
  // the server sends no real data there
  data: number[][];
  // Days the grid covers
  windowDays: number;
  locked?: boolean;
}

// Decorative intensity for the locked preview: a believable week (busy evenings, quiet nights).
// It is NOT data — no real hour data exists on a locked plan
function previewLevel(day: number, hour: number): number {
  if (hour < 7 || hour > 22) return 0;
  const weekend = day >= 5;
  if (hour >= 18 && hour <= 21) return weekend ? 4 : 3;
  if (hour >= 11 && hour <= 13) return 2;
  return 1;
}

const PeakHoursCard = ({
  data,
  windowDays,
  locked = false,
}: PeakHoursCardProps) => {
  const summary = summarizeHeatmap(data);

  // Share of messages in each part of the day (Dini Hari, Pagi, Siang, Malam)
  const periods = DAY_PERIODS.map((period) => {
    const count = summary.hourly
      .slice(period.start, period.end + 1)
      .reduce((sum, n) => sum + n, 0);
    return {
      label: period.label,
      pct: Math.round(percentOf(count, summary.total)),
    };
  });

  return (
    <motion.div variants={staggerItem} className="card-base p-6 flex flex-col">
      {/* Header */}
      <div className="flex items-start justify-between mb-5 gap-3">
        <div>
          <h2 className="text-[15px] font-bold text-(--color-text-900)">
            Jam Tersibuk
          </h2>
          <p className="text-[12px] text-(--color-text-400) mt-0.5">
            Kapan pelanggan paling aktif mengirim pesan · {windowDays} hari
            terakhir
          </p>
        </div>

        {/* Peak callout — only with real data, so never on a locked plan */}
        {!locked && summary.peak && (
          <div className="text-right flex-shrink-0">
            <div className="text-[20px] font-extrabold tracking-[-0.04em] text-(--color-text-900) leading-none">
              {DAY_SHORT[summary.peak.day]} {formatHourStart(summary.peak.hour)}
            </div>
            <div className="text-[11px] text-(--color-text-400) mt-0.5">
              {summary.peak.count.toLocaleString("id-ID")} pesan
            </div>
          </div>
        )}
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col">
        {locked ? (
          // Static preview — decorative cells, blurred, under the lock overlay
          <div
            className="blur-sm pointer-events-none select-none min-h-[220px]"
            aria-hidden="true"
          >
            {DAY_SHORT.map((label, day) => (
              <div
                key={label}
                className="mt-0.5 grid gap-[2px]"
                style={{
                  gridTemplateColumns: "28px repeat(24, minmax(0, 1fr))",
                }}
              >
                <span className="text-[10.5px] text-(--color-text-400)">
                  {label}
                </span>
                {HOUR_INDEXES.map((hour) => {
                  const mix = HEATMAP_LEVEL_MIX[previewLevel(day, hour)] ?? 0;
                  return (
                    <span
                      key={hour}
                      className="h-5 rounded-[3px] border border-(--color-border-sm) bg-(--color-bg-page)"
                      style={
                        mix === 0
                          ? undefined
                          : {
                              backgroundColor: `color-mix(in srgb, var(--color-brand) ${mix}%, transparent)`,
                            }
                      }
                    />
                  );
                })}
              </div>
            ))}
          </div>
        ) : summary.total === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <span className="text-[32px] mb-3">🕐</span>
            <p className="text-[13px] text-(--color-text-500) font-medium">
              Belum ada aktivitas dalam {windowDays} hari terakhir
            </p>
          </div>
        ) : (
          <div className="flex flex-col flex-1 min-h-0">
            <ActivityHeatmapGrid grid={data} summary={summary} />

            {/* Period breakdown — 4 summary chips below the grid, pinned to the bottom */}
            <div className="grid grid-cols-4 gap-2 md:mt-auto! mt-7!">
              {periods.map((period) => (
                <div
                  key={period.label}
                  className="rounded-[8px] bg-(--color-bg-page) border border-(--color-border) px-3 py-2 text-center"
                >
                  <div className="text-[13px] font-bold text-(--color-text-900)">
                    {period.pct}%
                  </div>
                  <div className="text-[10.5px] text-(--color-text-400) font-medium mt-0.5">
                    {period.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {locked && <LockedFeatureOverlay />}
      </div>
    </motion.div>
  );
};

export default PeakHoursCard;
