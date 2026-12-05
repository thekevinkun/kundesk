"use client";

// "Ringkasan aktivitas" — a small card with two views: this week by day, and all-time by hour
// The hour view is for admins on a plan with analytics (the same rule as the Analytics page);
// everyone else sees the weekly view only, with no toggle.

import { useState } from "react";
import Link from "next/link";
import { HourlyActivityView, WeeklyActivityView } from "@/components/dashboard";
import type { DashboardChartData } from "@/types/dashboard";

type ActivityView = "week" | "hour";

const VIEW_OPTIONS: { id: ActivityView; label: string }[] = [
  { id: "week", label: "Per hari" },
  { id: "hour", label: "Per jam" },
];

interface ActivitySnapshotCardProps {
  orgId: string;
  initialDashboardCharts: DashboardChartData;
  // Decided by canViewHourlyActivity — the server action enforces the same rule again
  canViewHourly: boolean;
}

const ActivitySnapshotCard = ({
  orgId,
  initialDashboardCharts,
  canViewHourly,
}: ActivitySnapshotCardProps) => {
  const [view, setView] = useState<ActivityView>("week");
  // The hour view is mounted the first time it is opened, and never before:
  // opening it is what triggers its fetch
  const [hourOpened, setHourOpened] = useState(false);

  // If the permission disappears (a plan change), fall back to the weekly view
  const activeView: ActivityView = canViewHourly ? view : "week";

  const selectView = (next: ActivityView) => {
    setView(next);
    if (next === "hour") setHourOpened(true);
  };

  return (
    <section
      className="card-base overflow-hidden p-4"
      aria-labelledby="activity-snapshot-title"
    >
      <div className="flex items-start justify-between gap-3">
        <p
          id="activity-snapshot-title"
          className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-(--color-text-400)"
        >
          Ringkasan aktivitas
        </p>
        <Link
          href="/dashboard/analytics"
          className="text-[10.5px] font-semibold text-(--color-brand) hover:underline focus:outline-none focus:ring-2 focus:ring-(--color-brand)"
        >
          Analytics →
        </Link>
      </div>

      {canViewHourly && (
        <div
          role="group"
          aria-label="Tampilan aktivitas"
          className="mt-2 inline-flex rounded-full bg-(--color-bg-page) p-0.5"
        >
          {VIEW_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={activeView === option.id}
              onClick={() => selectView(option.id)}
              className={`rounded-full px-3 py-1 text-[10.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-(--color-brand) ${
                activeView === option.id
                  ? "bg-(--color-brand) text-white"
                  : "text-(--color-text-500) hover:text-(--color-text-900)"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}

      {/* Both views stay mounted once opened, so switching never refetches or loses the readout */}
      <div hidden={activeView !== "week"}>
        <WeeklyActivityView
          orgId={orgId}
          initialDashboardCharts={initialDashboardCharts}
        />
      </div>
      {canViewHourly && hourOpened && (
        <div hidden={activeView !== "hour"}>
          <HourlyActivityView orgId={orgId} />
        </div>
      )}
    </section>
  );
};

export default ActivitySnapshotCard;
