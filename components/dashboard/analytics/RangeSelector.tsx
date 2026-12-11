"use client";

import { useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ANALYTICS_RANGES,
  type AnalyticsRange,
} from "@/helpers/analytics-range";

interface RangeSelectorProps {
  // The window currently shown
  range: AnalyticsRange;
  // Windows this plan may use — the rest render as locked links to Billing
  allowedRanges: AnalyticsRange[];
}

const RangeSelector = ({ range, allowedRanges }: RangeSelectorProps) => {
  const router = useRouter();
  const pathname = usePathname();
  // Keeps the old page on screen while the server renders the new window
  const [isPending, startTransition] = useTransition();

  const choose = (next: AnalyticsRange) => {
    // Re-clicking the active range does nothing
    if (next === range) return;
    startTransition(() => {
      // The range lives in the URL: it survives a reload and can be linked
      router.push(`${pathname}?range=${next}`, { scroll: false });
    });
  };

  return (
    <div
      role="group"
      aria-label="Rentang waktu"
      aria-busy={isPending}
      className={`inline-flex items-center gap-1 rounded-full border border-(--color-border) bg-(--color-bg-page) p-1 transition-opacity ${
        isPending ? "opacity-60" : ""
      }`}
    >
      {ANALYTICS_RANGES.map((option) => {
        // Ranges above the plan stay visible as an upgrade hint
        if (!allowedRanges.includes(option)) {
          return (
            <Link
              key={option}
              href="/dashboard/billing"
              aria-label={`${option} hari, tersedia di plan yang lebih tinggi`}
              title="Tersedia di plan yang lebih tinggi"
              className="rounded-full px-3 py-1 text-[12px] font-semibold text-(--color-text-400) hover:text-(--color-text-700)"
            >
              <span aria-hidden="true">🔒 </span>
              {option} hari
            </Link>
          );
        }

        const active = option === range;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => choose(option)}
            className={`rounded-full px-3 py-1 text-[12px] font-semibold transition-colors ${
              active
                ? "bg-(--color-brand) text-white"
                : "text-(--color-text-500) hover:text-(--color-text-900)"
            }`}
          >
            {option} hari
          </button>
        );
      })}
      {/* Announces the loading state to screen readers */}
      <span className="sr-only" aria-live="polite">
        {isPending ? "Memuat data" : ""}
      </span>
    </div>
  );
};

export default RangeSelector;
