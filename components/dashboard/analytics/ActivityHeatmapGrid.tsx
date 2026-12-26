"use client";

import {
  useId,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import {
  DAY_NAMES,
  DAY_SHORT,
  HOUR_INDEXES,
  formatHourRange,
  intensityLevel,
} from "@/helpers/activity-heatmap";
import { HEATMAP_LEVEL_MIX } from "./constants";
import type { HeatmapCellRef, HeatmapSummary } from "@/types/analytics";

interface ActivityHeatmapGridProps {
  // 7 rows (Monday first) of 24 hours
  grid: number[][];
  summary: HeatmapSummary;
}

// Label column + 24 hour columns; cells never shrink below 10px, the wrapper scrolls instead
const GRID_STYLE: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "28px repeat(24, minmax(10px, 1fr))",
  height: "20px",
  gap: "2px",
};

// Brand color mixed in by level; an empty cell uses the card background class instead
function levelStyle(level: number): CSSProperties {
  const mix = HEATMAP_LEVEL_MIX[level] ?? 0;
  if (mix === 0) return {};
  return {
    backgroundColor: `color-mix(in srgb, var(--color-brand) ${mix}%, transparent)`,
  };
}

const ActivityHeatmapGrid = ({ grid, summary }: ActivityHeatmapGridProps) => {
  const idPrefix = useId();
  // The cell the pointer or keyboard is on; null = nothing (the readout shows the peak)
  const [active, setActive] = useState<HeatmapCellRef | null>(null);

  const peakCell: HeatmapCellRef | null = summary.peak
    ? { day: summary.peak.day, hour: summary.peak.hour }
    : null;
  // Only one cell is a Tab stop; arrow keys move between cells
  const tabStop = active ?? peakCell ?? { day: 0, hour: 0 };

  const cellId = (day: number, hour: number) => `${idPrefix}-${day}-${hour}`;
  const countAt = (day: number, hour: number) => grid[day]?.[hour] ?? 0;

  // What the readout line says: the cell in use, or the busiest cell when idle
  const shown = active ?? peakCell;
  const readout = shown
    ? `${active ? "" : "Paling ramai · "}${DAY_NAMES[shown.day]} · ${formatHourRange(shown.hour)} · ${countAt(shown.day, shown.hour).toLocaleString("id-ID")} pesan`
    : "";

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Keys only act once a cell has focus
    if (!active) return;
    let { day, hour } = active;

    switch (event.key) {
      case "ArrowRight":
        hour = Math.min(23, hour + 1);
        break;
      case "ArrowLeft":
        hour = Math.max(0, hour - 1);
        break;
      case "ArrowDown":
        day = Math.min(6, day + 1);
        break;
      case "ArrowUp":
        day = Math.max(0, day - 1);
        break;
      case "Home":
        hour = 0;
        break;
      case "End":
        hour = 23;
        break;
      default:
        return;
    }

    // Stops the page from scrolling while moving between cells
    event.preventDefault();
    setActive({ day, hour });
    document.getElementById(cellId(day, hour))?.focus();
  };

  // Focus leaving the whole grid clears the readout back to the peak
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setActive(null);
  };

  return (
    <div>
      {/* Readout — what the cell under the pointer or keyboard holds */}
      <p
        className="mb-3 min-h-[18px] text-[12px] font-semibold text-(--color-text-700)"
        aria-live="polite"
      >
        {readout}
      </p>

      {/* Sideways scroll on narrow screens instead of unreadably tiny cells */}
      <div className="overflow-x-auto">
        <div
          role="group"
          aria-label="Peta jumlah pesan pelanggan per hari dan jam"
          className="min-w-[330px] pr-1"
          onKeyDown={handleKeyDown}
          onMouseLeave={() => setActive(null)}
          onBlur={handleBlur}
        >
          {/* Hour ticks: 00 06 12 18 */}
          <div style={GRID_STYLE} aria-hidden="true">
            <span />
            {HOUR_INDEXES.map((hour) => (
              <span
                key={hour}
                className="whitespace-nowrap text-[10px] leading-none text-(--color-text-400)"
              >
                {hour % 6 === 0 ? String(hour).padStart(2, "0") : ""}
              </span>
            ))}
          </div>

          {DAY_SHORT.map((label, day) => (
            <div key={label} style={GRID_STYLE} className="mt-0.5">
              <span className="self-center text-[10.5px] font-medium text-(--color-text-400)">
                {label}
              </span>
              {HOUR_INDEXES.map((hour) => {
                const count = countAt(day, hour);
                const level = intensityLevel(count, summary.max);
                const isActive = active?.day === day && active.hour === hour;

                return (
                  <button
                    key={hour}
                    id={cellId(day, hour)}
                    type="button"
                    tabIndex={
                      tabStop.day === day && tabStop.hour === hour ? 0 : -1
                    }
                    aria-label={`${DAY_NAMES[day]}, ${formatHourRange(hour)}, ${count} pesan`}
                    onMouseEnter={() => setActive({ day, hour })}
                    onFocus={() => setActive({ day, hour })}
                    onClick={() => setActive({ day, hour })}
                    style={levelStyle(level)}
                    className={`h-5 rounded-[3px] border outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-(--color-text-700) ${
                      level === 0
                        ? "border-(--color-border-sm) bg-(--color-bg-page)"
                        : "border-transparent"
                    } ${isActive ? "ring-2 ring-(--color-text-700)" : ""}`}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Legend */}
      <div
        className="mt-3 flex items-center justify-end gap-1.5 text-[10.5px] text-(--color-text-400)"
        aria-hidden="true"
      >
        <span>Sedikit</span>
        {HEATMAP_LEVEL_MIX.map((_, level) => (
          <span
            key={level}
            style={levelStyle(level)}
            className={`h-2.5 w-4 rounded-[3px] border ${
              level === 0
                ? "border-(--color-border-sm) bg-(--color-bg-page)"
                : "border-transparent"
            }`}
          />
        ))}
        <span>Banyak</span>
      </div>
    </div>
  );
};

export default ActivityHeatmapGrid;
