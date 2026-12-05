"use client";

// The weekly half of "Ringkasan aktivitas" — this week's customer messages, one bar per day
// Hover, focus or tap a bar to read that day's number; today is highlighted by color

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  WEEKDAYS_SHORT,
  barHeightPercent,
  clampDayIndex,
  describeDay,
  getWeekSummary,
} from "@/helpers/activity-card";
import { getDashboardChartData } from "@/lib/actions/dashboard";
import type { DashboardChartData } from "@/types/dashboard";

interface WeeklyActivityViewProps {
  orgId: string;
  initialDashboardCharts: DashboardChartData;
}

// Tokens only, so dark mode and the accent color keep working
const barColor = (isToday: boolean, isActive: boolean): string =>
  isToday
    ? "bg-(--color-brand)"
    : isActive
      ? "bg-(--color-brand)/70"
      : "bg-(--color-brand)/35";

const WeeklyActivityView = ({
  orgId,
  initialDashboardCharts,
}: WeeklyActivityViewProps) => {
  // The bar the pointer, focus or last tap is on; null means "show today"
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const { data: chartData } = useQuery({
    queryKey: ["dashboard", orgId, "charts"],
    queryFn: getDashboardChartData,
    initialData: initialDashboardCharts,
    initialDataUpdatedAt: 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const weekly = chartData.weeklyMessages;
  const todayIndex = clampDayIndex(chartData.todayIndex, weekly.length);
  const summary = getWeekSummary(weekly, todayIndex);
  const monthlyTotal = chartData.monthlyCurrent[chartData.currentMonth] ?? 0;
  const shownIndex = activeIndex ?? todayIndex;

  return (
    <>
      <h3 className="mt-2 text-[15px] font-bold text-(--color-text-900)">
        {summary.total.toLocaleString("id-ID")} pesan minggu ini
      </h3>

      {/* The one line that explains a bar — polite, so keyboard users hear it as they move */}
      <p
        className="mt-2 min-h-4 text-[11px] font-medium text-(--color-text-500)"
        aria-live="polite"
      >
        {describeDay(shownIndex, weekly[shownIndex] ?? 0, todayIndex)}
      </p>

      <div className="mt-2">
        {/* Each column is a full-height button, so a thumb can hit a short bar too */}
        <div
          role="group"
          aria-label="Pesan pelanggan per hari minggu ini"
          className="flex h-14.25 items-end gap-1"
          onMouseLeave={() => setActiveIndex(null)}
        >
          {weekly.map((count, index) => {
            const isToday = index === todayIndex;
            return (
              <button
                key={index}
                type="button"
                aria-label={describeDay(index, count, todayIndex)}
                aria-current={isToday ? "date" : undefined}
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
                onClick={() => setActiveIndex(index)}
                className="flex h-full flex-1 items-end rounded-[4px] focus:outline-none focus-visible:ring-2 focus-visible:ring-(--color-brand)"
              >
                <span
                  aria-hidden="true"
                  className={`block w-full rounded-t-[3px] transition-[height,background-color] duration-300 motion-reduce:transition-none ${barColor(isToday, activeIndex === index)}`}
                  style={{
                    height: `${barHeightPercent(count, summary.maxCount)}%`,
                  }}
                />
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-1 text-center text-[8.5px] font-medium text-(--color-text-400)">
          {WEEKDAYS_SHORT.map((day, index) => (
            <span
              key={day}
              className={`flex-1 ${index === todayIndex ? "font-bold text-(--color-brand)" : ""}`}
            >
              {day}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 border-t border-(--color-border-sm) pt-3">
        <div>
          <p className="text-[10px] text-(--color-text-400)">Rata-rata/hari</p>
          <p className="mt-0.5 text-[16px] font-extrabold tracking-[-0.03em] text-(--color-text-900)">
            {summary.averagePerDay.toLocaleString("id-ID")}
          </p>
          {/* Names what the number divides by, so it is never a mystery */}
          <p className="text-[9px] text-(--color-text-400)">
            dari {summary.elapsedDays} hari berjalan
          </p>
        </div>
        <div className="border-l border-(--color-border-sm) pl-3">
          <p className="text-[10px] text-(--color-text-400)">Bulan ini</p>
          <p className="mt-0.5 text-[16px] font-extrabold tracking-[-0.03em] text-(--color-text-900)">
            {monthlyTotal.toLocaleString("id-ID")}
          </p>
        </div>
      </div>
    </>
  );
};

export default WeeklyActivityView;
