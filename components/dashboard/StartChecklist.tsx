"use client";

// "Mulai dengan KUN" — shown to admins until KUN is ready: profile filled, knowledge added, one question asked
// Every step is a link to where it is done; finished steps stay visible so progress is clear

import Link from "next/link";
import type { StartChecklistState } from "@/types/dashboard";

type StartChecklistProps = Pick<
  StartChecklistState,
  "steps" | "doneCount" | "nextStepId"
>;

// Shared look of the number / check circle
const CIRCLE =
  "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold";

const StartChecklist = ({
  steps,
  doneCount,
  nextStepId,
}: StartChecklistProps) => {
  const percent = steps.length === 0 ? 0 : (doneCount * 100) / steps.length;

  return (
    <section
      className="card-base block p-5"
      aria-labelledby="start-checklist-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="start-checklist-title"
            className="text-[15px] font-bold text-(--color-text-900)"
          >
            Mulai dengan KUN
          </h2>
          <p className="mt-0.5 text-[11.5px] text-(--color-text-500)">
            {doneCount} dari {steps.length} langkah selesai
          </p>
        </div>
        <div
          className="h-2 w-full max-w-[180px] overflow-hidden rounded-full bg-(--color-bg-page)"
          role="progressbar"
          aria-label="Kemajuan persiapan KUN"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(percent)}
        >
          <div
            className="h-full rounded-full bg-(--color-brand) transition-[width] duration-500 motion-reduce:transition-none"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <ol className="mt-4 grid gap-2 md:grid-cols-3">
        {steps.map((step, index) => {
          const isNext = step.id === nextStepId;

          // A finished step is a quiet confirmation, not a link
          if (step.done) {
            return (
              <li
                key={step.id}
                className="flex gap-3 rounded-[12px] border border-(--color-border-sm) px-3 py-3 opacity-70"
              >
                <span
                  aria-hidden="true"
                  className={`${CIRCLE} bg-(--color-success-bg) text-(--color-success)`}
                >
                  ✓
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-bold text-(--color-text-900)">
                    {step.title}
                  </span>
                  <span className="sr-only">Selesai</span>
                </span>
              </li>
            );
          }

          return (
            <li key={step.id}>
              <Link
                href={step.href}
                // The customer chat page opens beside the dashboard, not over it
                {...(step.opensNewTab
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className={`group flex h-full gap-3 rounded-[12px] border px-3 py-3 transition-colors hover:border-(--color-brand) focus:outline-none focus:ring-2 focus:ring-(--color-brand) ${
                  isNext
                    ? "border-(--color-brand) bg-(--color-brand-light)"
                    : "border-(--color-border)"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`${CIRCLE} ${
                    isNext
                      ? "bg-(--color-brand) text-white"
                      : "bg-(--color-bg-page) text-(--color-text-500)"
                  }`}
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[12.5px] font-bold text-(--color-text-900)">
                    {step.title}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-snug text-(--color-text-500)">
                    {step.detail}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="mt-0.5 text-[12px] font-semibold text-(--color-brand) transition-transform group-hover:translate-x-0.5"
                >
                  {step.opensNewTab ? "↗" : "→"}
                </span>
                {step.opensNewTab && (
                  <span className="sr-only">(buka di tab baru)</span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export default StartChecklist;
