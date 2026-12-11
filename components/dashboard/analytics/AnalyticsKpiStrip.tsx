"use client";

import { motion } from "framer-motion";
import { staggerContainer, staggerItem } from "@/lib/animations";
import {
  DELTA_ARROWS,
  DELTA_SPOKEN,
  DELTA_TONE_STYLES,
  KPI_CARDS,
} from "./constants";
import type { KpiDeltas } from "@/types/analytics";

interface AnalyticsKpiStripProps {
  totalConversations: number;
  resolutionRate: number;
  handoffRate: number;
  avgResponseTime: string | null;
  // Days every number on the strip covers
  windowDays: number;
  // Change versus the previous window per card; null = no fair comparison to show
  deltas: KpiDeltas;
}

const AnalyticsKpiStrip = ({
  totalConversations,
  resolutionRate,
  handoffRate,
  avgResponseTime,
  windowDays,
  deltas,
}: AnalyticsKpiStripProps) => {
  // Runtime values — matched to KPI_CARDS keys
  const values: Record<string, string> = {
    totalConversations: totalConversations.toLocaleString("id-ID"),
    resolutionRate: `${resolutionRate}`,
    handoffRate: `${handoffRate}`,
    avgResponseTime: avgResponseTime ?? "—",
  };

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      {KPI_CARDS.map((card) => {
        const delta = deltas[card.key];

        return (
          <motion.div
            key={card.key}
            variants={staggerItem}
            className="card-base p-5 flex items-center gap-4"
          >
            {/* Colored icon background — same 3D-style as dashboard stat cards */}
            <div
              className={`w-12 h-12 rounded-[14px] flex items-center justify-center text-[22px] flex-shrink-0 ${card.iconBg}`}
            >
              {card.icon}
            </div>

            <div className="min-w-0">
              <div className="text-[26px] font-extrabold tracking-[-0.04em] text-(--color-text-900) leading-none mb-1">
                {values[card.key]}
                {/* Suffix only if value is not the fallback dash */}
                {values[card.key] !== "—" && (
                  <span className="text-[16px] font-bold ml-0.5">
                    {card.suffix}
                  </span>
                )}
              </div>
              <div className="text-[12px] text-(--color-text-500) font-medium leading-tight">
                {card.label}
              </div>
              {/* The window every number covers — never leave a metric without its period */}
              <div className="text-[10.5px] text-(--color-text-400) mt-0.5">
                {windowDays} hari terakhir
              </div>

              {/* Change versus the previous window — only when a fair comparison exists */}
              {delta && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold ${DELTA_TONE_STYLES[delta.tone]}`}
                  >
                    <span aria-hidden="true" className="text-[8px]">
                      {DELTA_ARROWS[delta.direction]}
                    </span>
                    {delta.text}
                    <span className="sr-only">
                      {`, ${DELTA_SPOKEN[delta.direction]} dibanding ${windowDays} hari sebelumnya`}
                    </span>
                  </span>
                  <span
                    className="text-[10.5px] text-(--color-text-400)"
                    aria-hidden="true"
                  >
                    vs {windowDays} hari sebelumnya
                  </span>
                </div>
              )}
            </div>
          </motion.div>
        );
      })}
    </motion.div>
  );
};

export default AnalyticsKpiStrip;
