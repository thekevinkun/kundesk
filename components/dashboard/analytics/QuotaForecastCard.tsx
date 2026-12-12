"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { staggerItem } from "@/lib/animations";
import { percentOf } from "@/helpers/analytics-stats";
import { MIN_FORECAST_DAYS, MIN_FORECAST_USED } from "@/helpers/quota-forecast";
import { SENTIMENT_COLORS } from "./constants";
import type { QuotaForecastView } from "@/types/analytics";

interface QuotaForecastCardProps {
  quota: QuotaForecastView;
}

const QuotaForecastCard = ({ quota }: QuotaForecastCardProps) => {
  const { forecast, used, limit, resetLabel, runsOutLabel, canUpgrade } = quota;

  // Unusable dates or no limit: nothing honest to say, so the card does not appear
  if (forecast.kind === "unknown" || forecast.kind === "no-limit") return null;

  const usedText = used.toLocaleString("id-ID");
  const limitText = limit.toLocaleString("id-ID");
  const remaining = Math.max(0, limit - used);
  // Whole percent, capped so a counter above the limit cannot overflow the bar
  const barPercent = Math.min(100, Math.floor(percentOf(used, limit)));

  // What the card says, by situation
  let headline: string;
  let detail: string;
  let sentiment: keyof typeof SENTIMENT_COLORS | null;
  let barClass = "bg-(--color-brand)";

  if (forecast.kind === "full") {
    headline = "Kuota bulan ini habis";
    detail = `KUN tidak bisa menjawab pesan baru sampai kuota direset pada ${resetLabel}.`;
    sentiment = "alert";
    barClass = "bg-red-500";
  } else if (forecast.kind === "will-run-out") {
    headline = `Kuota diperkirakan habis sekitar ${runsOutLabel ?? "—"}`;
    detail = `Sekitar ${forecast.daysLeft} hari lagi dengan laju ${forecast.dailyPace.toLocaleString("id-ID")} pesan per hari, sebelum kuota direset pada ${resetLabel}.`;
    sentiment = "warn";
    barClass = "bg-amber-500";
  } else if (forecast.kind === "on-track") {
    headline = "Kuota cukup sampai reset";
    detail = `Dengan laju ${forecast.dailyPace.toLocaleString("id-ID")} pesan per hari, sekitar ${forecast.projected.toLocaleString("id-ID")} dari ${limitText} pesan terpakai saat kuota direset pada ${resetLabel}.`;
    sentiment = "good";
  } else {
    headline = "Belum cukup data untuk prakiraan";
    detail = `Prakiraan muncul setelah bulan ini berjalan ${MIN_FORECAST_DAYS} hari dan ada minimal ${MIN_FORECAST_USED} pesan pelanggan.`;
    sentiment = null;
  }

  const colors = sentiment ? SENTIMENT_COLORS[sentiment] : null;
  // The upgrade nudge only makes sense when the quota is, or is about to be, a problem
  const showUpgrade =
    canUpgrade &&
    (forecast.kind === "full" || forecast.kind === "will-run-out");

  return (
    <motion.div variants={staggerItem} className="card-base p-6">
      <div className="mb-4">
        <h2 className="text-[15px] font-bold text-(--color-text-900)">
          Prakiraan Kuota
        </h2>
        <p className="text-[12px] text-(--color-text-400) mt-0.5">
          Pesan pelanggan bulan ini, dari laju pemakaian sejauh ini
        </p>
      </div>

      {/* Used / limit with a bar — the facts the forecast is built on */}
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-[20px] font-extrabold tracking-[-0.04em] text-(--color-text-900) leading-none">
          {usedText}
          <span className="text-[13px] font-semibold text-(--color-text-400)">
            {" "}
            / {limitText}
          </span>
        </span>
        <span className="text-[11.5px] text-(--color-text-400)">
          sisa {remaining.toLocaleString("id-ID")} pesan
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Pemakaian kuota pesan bulan ini"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        className="h-2 overflow-hidden rounded-full border border-(--color-border-sm) bg-(--color-bg-page)"
      >
        <div
          className={`h-full rounded-full transition-all duration-700 ${barClass}`}
          style={{ width: `${barPercent}%` }}
        />
      </div>

      {/* The forecast itself */}
      {colors ? (
        <div
          className={`mt-4 rounded-[10px] border p-3.5 ${colors.bg} ${colors.border}`}
        >
          <div className="flex items-start gap-2.5">
            <span
              className={`text-[14px] flex-shrink-0 mt-0.5 ${colors.text}`}
              aria-hidden="true"
            >
              {colors.icon}
            </span>
            <div>
              <p className={`text-[13px] font-bold mb-0.5 ${colors.text}`}>
                {headline}
              </p>
              <p
                className={`text-[12px] leading-relaxed ${colors.text} opacity-80`}
              >
                {detail}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-[13px] font-semibold text-(--color-text-700)">
            {headline}
          </p>
          <p className="text-[12px] leading-relaxed text-(--color-text-400) mt-0.5">
            {detail}
          </p>
        </div>
      )}

      {showUpgrade && (
        <Link
          href="/dashboard/billing"
          className="mt-4 inline-block rounded-full bg-(--color-brand) px-4 py-1.5 text-[11.5px] font-bold text-white transition-colors hover:bg-(--color-brand-dark)"
        >
          Upgrade paket
        </Link>
      )}
    </motion.div>
  );
};

export default QuotaForecastCard;
