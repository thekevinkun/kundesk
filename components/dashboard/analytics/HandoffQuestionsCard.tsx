"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import LockedFeatureOverlay from "./LockedFeatureOverlay";
import { staggerItem } from "@/lib/animations";
import type { HandoffQuestionView } from "@/types/analytics";

interface HandoffQuestionsCardProps {
  groups: HandoffQuestionView[];
  // Customers who asked for an admin without a real question first
  direct: number;
  // Conversations where the request message could not be found
  unknown: number;
  // Handed-off conversations looked at
  total: number;
  // Days the card covers
  windowDays: number;
  // The newest-conversations limit was reached, so older ones are not included
  capped?: boolean;
  locked?: boolean;
  // The data could not be loaded at all
  failed?: boolean;
}

// Shown while the card loads behind Suspense — same footprint as the card
export const HandoffQuestionsCardSkeleton = () => (
  <div
    className="card-base p-6"
    role="status"
    aria-label="Memuat pertanyaan sebelum minta admin"
  >
    <div className="skeleton rounded-[10px] h-[220px] w-full" />
  </div>
);

const HandoffQuestionsCard = ({
  groups,
  direct,
  unknown,
  total,
  windowDays,
  capped = false,
  locked = false,
  failed = false,
}: HandoffQuestionsCardProps) => {
  const maxCount = Math.max(1, ...groups.map((group) => group.count));

  return (
    <motion.div variants={staggerItem} className="card-base p-6">
      {/* Card header */}
      <div className="mb-5">
        <h2 className="text-[15px] font-bold text-(--color-text-900)">
          Pertanyaan Sebelum Minta Admin
        </h2>
        <p className="text-[12px] text-(--color-text-400) mt-0.5">
          Pertanyaan terakhir pelanggan sebelum meminta admin · {windowDays}{" "}
          hari terakhir
        </p>
      </div>

      {locked ? (
        // Static placeholder rows — no real customer text exists on a locked plan
        <div className="relative">
          <div
            className="space-y-2 blur-sm pointer-events-none select-none"
            aria-hidden="true"
          >
            {[80, 55, 35].map((pct, i) => (
              <div key={i} className="relative rounded-[10px] overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 rounded-[10px]"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: "var(--color-brand-light)",
                  }}
                />
                <div className="relative flex items-center gap-3 px-3 py-2.5">
                  <span className="flex-1 text-[13px] font-semibold text-(--color-text-700) truncate">
                    Contoh pertanyaan pelanggan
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
            Data belum bisa dimuat
          </p>
          <p className="text-[12px] text-(--color-text-400) mt-1">
            Coba muat ulang halaman ini sebentar lagi
          </p>
        </div>
      ) : total === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <span className="text-[32px] mb-3">🙌</span>
          <p className="text-[13px] text-(--color-text-500) font-medium">
            Tidak ada yang meminta admin dalam {windowDays} hari terakhir
          </p>
          <p className="text-[12px] text-(--color-text-400) mt-1">
            Pertanyaan akan muncul di sini kalau pelanggan mulai meminta admin
          </p>
        </div>
      ) : (
        <>
          {groups.length > 0 ? (
            <ol className="space-y-2">
              {groups.map((group, index) => {
                const fillPct = Math.round((group.count / maxCount) * 100);

                return (
                  <li
                    key={`${group.question}-${index}`}
                    className="relative block w-full overflow-hidden rounded-[10px]"
                  >
                    {/* Background bar — length shows how often relative to the top question */}
                    <div
                      className="absolute inset-y-0 left-0 rounded-[10px] transition-[width] duration-700"
                      style={{
                        width: `${fillPct}%`,
                        backgroundColor: "var(--color-brand-light)",
                      }}
                      aria-hidden="true"
                    />
                    <div className="relative flex items-center gap-3 px-3 py-2.5">
                      <span className="flex-1 min-w-0 text-[13px] font-semibold text-(--color-text-700)">
                        <span className="line-clamp-2 break-words">
                          {group.question}
                        </span>
                      </span>
                      <span className="hidden sm:block text-[11px] text-(--color-text-400) flex-shrink-0">
                        terakhir {group.lastAskedLabel}
                      </span>
                      <span className="text-[11.5px] font-bold text-(--color-brand) bg-(--color-brand-light) px-2 py-0.5 rounded-full flex-shrink-0">
                        {group.count.toLocaleString("id-ID")}×
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-[13px] text-(--color-text-500)">
              Belum ada pertanyaan yang bisa ditampilkan untuk periode ini.
            </p>
          )}

          {/* What the list does not cover, said plainly */}
          <div className="mt-4 space-y-1 text-[11.5px] text-(--color-text-400)">
            {direct > 0 && (
              <p>
                {direct.toLocaleString("id-ID")} pelanggan langsung meminta
                admin tanpa bertanya dulu.
              </p>
            )}
            {unknown > 0 && (
              <p>
                {unknown.toLocaleString("id-ID")} percakapan tidak bisa
                dianalisis karena pesan permintaannya tidak ditemukan.
              </p>
            )}
            {capped && (
              <p>
                Menampilkan {total.toLocaleString("id-ID")} percakapan terbaru
                yang meminta admin.
              </p>
            )}
          </div>

          <Link
            href="/dashboard/conversations"
            className="mt-4 inline-block text-[12px] font-semibold text-(--color-brand) hover:text-(--color-brand-dark)"
          >
            Buka percakapan →
          </Link>
        </>
      )}
    </motion.div>
  );
};

export default HandoffQuestionsCard;
