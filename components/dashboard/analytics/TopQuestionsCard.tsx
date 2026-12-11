"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import LockedFeatureOverlay from "./LockedFeatureOverlay";
import { staggerItem } from "@/lib/animations";
import { percentOf } from "@/helpers/analytics-stats";
import type { QuestionCluster, TopicSource } from "@/types/analytics";

interface TopQuestionsCardProps {
  questions: QuestionCluster[];
  // Only "ai" earns the "Grouped by KUN" badge; anything else is a plain most-asked list
  source?: TopicSource;
  // Days the question list covers
  windowDays: number;
  locked?: boolean;
  // The topics could not be loaded at all
  failed?: boolean;
}

// Shown while the topics load behind Suspense — same footprint as the card
export const TopQuestionsCardSkeleton = () => (
  <div
    className="card-base p-6"
    role="status"
    aria-label="Memuat topik pertanyaan"
  >
    <div className="skeleton rounded-[10px] h-[300px] w-full" />
  </div>
);

// Slide-open easing shared by the expand and collapse animations
const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const TopQuestionsCard = ({
  questions,
  source = "ai",
  windowDays,
  locked = false,
  failed = false,
}: TopQuestionsCardProps) => {
  // Track which cluster is expanded to show example questions
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const maxCount = Math.max(1, ...questions.map((q) => q.count));
  // Customer messages the list covers — the base for every row's share
  const total = questions.reduce((sum, q) => sum + q.count, 0);

  return (
    <motion.div variants={staggerItem} className="card-base p-6">
      {/* Card header */}
      <div className="flex items-start justify-between mb-5">
        <div>
          <h2 className="text-[15px] font-bold text-(--color-text-900)">
            Topik Pertanyaan
          </h2>
          <p className="text-[12px] text-(--color-text-400) mt-0.5">
            {source === "ai"
              ? "Dikelompokkan berdasarkan makna oleh KUN"
              : "Pertanyaan yang paling sering ditanyakan"}
          </p>
        </div>

        {/* Badge only when the grouping is real */}
        {source === "ai" && !locked && !failed && (
          <span className="flex items-center gap-1 text-[10.5px] font-semibold text-(--color-brand) bg-(--color-brand-light) border border-(--color-brand-mid) px-2.5 py-1 rounded-full flex-shrink-0">
            ✦ Grouped by KUN
          </span>
        )}
        {locked && (
          <span className="flex items-center gap-1 text-[10.5px] font-semibold text-(--color-brand) bg-(--color-brand-light) border border-(--color-brand-mid) px-2.5 py-1 rounded-full flex-shrink-0">
            ✦ Grouped by KUN
          </span>
        )}
      </div>

      {locked ? (
        // No real data exists on a locked plan — these rows are static placeholders,
        // not real questions from this org.
        <div className="relative">
          <div
            className="space-y-2 blur-sm pointer-events-none select-none"
            aria-hidden="true"
          >
            {[72, 54, 38].map((pct, i) => (
              <div key={i} className="relative rounded-[10px] overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 rounded-[10px]"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: "var(--color-brand-light)",
                  }}
                />
                <div className="relative flex items-center gap-3 px-3 py-2.5">
                  <span className="text-[11px] font-extrabold text-(--color-text-400) w-5 text-center flex-shrink-0">
                    {i + 1}
                  </span>
                  <span className="flex-1 text-[13px] text-(--color-text-700) font-semibold truncate">
                    Contoh topik pertanyaan
                  </span>
                  <span className="text-[11.5px] font-bold text-(--color-brand) bg-(--color-brand-light) px-2 py-0.5 rounded-full">
                    -- x
                  </span>
                </div>
              </div>
            ))}
          </div>
          <LockedFeatureOverlay />
        </div>
      ) : failed ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <span className="text-[32px] mb-3">⚠️</span>
          <p className="text-[13px] text-(--color-text-500) font-medium">
            Topik belum bisa dimuat
          </p>
          <p className="text-[12px] text-(--color-text-400) mt-1">
            Coba muat ulang halaman ini sebentar lagi
          </p>
        </div>
      ) : questions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <span className="text-[32px] mb-3">💬</span>
          <p className="text-[13px] text-(--color-text-500) font-medium">
            Belum ada pertanyaan dalam {windowDays} hari terakhir
          </p>
          <p className="text-[12px] text-(--color-text-400) mt-1">
            Data akan muncul setelah pelanggan mulai bertanya
          </p>
        </div>
      ) : (
        <>
          {/* What the list covers — it is built from the most repeated questions only */}
          <p className="text-[11.5px] text-(--color-text-400) mb-3">
            Mencakup {total.toLocaleString("id-ID")} pesan dari pertanyaan yang
            paling sering ditanyakan · {windowDays} hari terakhir
          </p>

          <ol className="space-y-2">
            {questions.map((item, index) => {
              const fillPct = Math.round((item.count / maxCount) * 100);
              const isExpanded = expandedIndex === index;
              const hasExamples = item.examples.length > 0;

              // Share of the covered messages; a tiny share must not round to a misleading 0%
              const roundedShare = Math.round(percentOf(item.count, total));
              const shareLabel =
                item.count > 0 && roundedShare === 0
                  ? "<1%"
                  : `${roundedShare}%`;

              // Same row look whether or not it can expand
              const rowContent = (
                <>
                  {/* Background fill bar — length shows the count relative to the top topic */}
                  <div
                    className="absolute inset-y-0 left-0 rounded-[10px] transition-[width,background-color] duration-700"
                    style={{
                      width: `${fillPct}%`,
                      backgroundColor: "var(--color-brand-light)",
                    }}
                    aria-hidden="true"
                  />

                  <div className="relative flex items-center gap-3 px-3 py-2.5">
                    {/* Rank */}
                    <span className="text-[11px] font-extrabold text-(--color-text-400) w-5 text-center flex-shrink-0">
                      {index + 1}
                    </span>

                    {/* Topic label */}
                    <span className="flex-1 min-w-0 text-[13px] text-(--color-text-700) font-semibold truncate">
                      {item.topic}
                    </span>

                    {/* Share of covered messages */}
                    <span className="text-[11.5px] font-semibold text-(--color-text-500) w-9 text-right flex-shrink-0">
                      {shareLabel}
                    </span>

                    {/* Count + expand chevron */}
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="text-[11.5px] font-bold text-(--color-brand) bg-(--color-brand-light) px-2 py-0.5 rounded-full">
                        {item.count.toLocaleString("id-ID")}×
                      </span>
                      {hasExamples && (
                        <span
                          className={`text-[14px] text-(--color-text-400) transition-transform duration-200 ${
                            isExpanded ? "rotate-90" : ""
                          }`}
                          aria-hidden="true"
                        >
                          ›
                        </span>
                      )}
                    </div>
                  </div>
                </>
              );

              return (
                <li key={`${item.topic}-${index}`}>
                  {hasExamples ? (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIndex(isExpanded ? null : index)
                      }
                      aria-expanded={isExpanded}
                      aria-controls={`cluster-examples-${index}`}
                      className={`relative block w-full overflow-hidden rounded-[10px] text-left transition-all duration-200 cursor-pointer hover:ring-1 hover:ring-(--color-brand-mid) ${
                        isExpanded ? "ring-1 ring-(--color-brand-mid)" : ""
                      }`}
                    >
                      {rowContent}
                    </button>
                  ) : (
                    <div className="relative block w-full overflow-hidden rounded-[10px]">
                      {rowContent}
                    </div>
                  )}

                  {/* Expanded examples — slide open */}
                  <AnimatePresence initial={false}>
                    {isExpanded && hasExamples && (
                      <motion.div
                        id={`cluster-examples-${index}`}
                        initial={{ height: 0, opacity: 0 }}
                        animate={{
                          height: "auto",
                          opacity: 1,
                          transition: {
                            height: { duration: 0.25, ease: EASE },
                            opacity: { duration: 0.2, delay: 0.05 },
                          },
                        }}
                        exit={{
                          height: 0,
                          opacity: 0,
                          transition: {
                            height: { duration: 0.2, ease: EASE },
                            opacity: { duration: 0.1 },
                          },
                        }}
                        className="overflow-hidden"
                      >
                        {/* Example questions — real messages customers sent */}
                        <div className="mt-1 ml-8 space-y-1 pb-1">
                          {item.examples.map((example, i) => (
                            <div
                              key={i}
                              className="flex items-start gap-2 px-3 py-1.5 rounded-[8px] bg-(--color-bg-page) border border-(--color-border-sm)"
                            >
                              <span
                                className="text-[14px] leading-none text-(--color-text-400) flex-shrink-0"
                                aria-hidden="true"
                              >
                                “
                              </span>
                              <span className="text-[12px] text-(--color-text-500) leading-relaxed">
                                {example}
                              </span>
                            </div>
                          ))}
                          <p className="text-[10.5px] text-(--color-text-400) px-1 pt-0.5">
                            Contoh pertanyaan dari pelanggan
                          </p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </li>
              );
            })}
          </ol>

          {/* Say plainly when the grouping was not available, instead of only hiding the badge */}
          {source === "fallback" && (
            <p className="text-[11.5px] text-(--color-text-400) mt-4">
              Pengelompokan topik sedang tidak tersedia, jadi yang tampil adalah
              pertanyaan yang paling sering ditanyakan.
            </p>
          )}
        </>
      )}
    </motion.div>
  );
};

export default TopQuestionsCard;
