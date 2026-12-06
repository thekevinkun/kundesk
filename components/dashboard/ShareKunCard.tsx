"use client";

// "Bagikan KUN" — the three ways customers reach KUN, each one tap away: QR code, link, website embed
// Nothing is offered while KUN is inactive, because the public page and the QR route answer 404 then

import Image from "next/image";
import Link from "next/link";
import { useCopyFeedback } from "@/hooks/use-copy-feedback";
import {
  buildChatUrl,
  buildEmbedSnippet,
  buildQrUrl,
  getShareState,
} from "@/helpers/share-links";
import type { PlanName } from "@/types/billing";

interface ShareKunCardProps {
  slug: string;
  botActive: boolean;
  accentColor: string;
  plan: PlanName;
  // Upgrade and team links are admin-only; members can still copy and download
  isAdmin: boolean;
}

// Same origin source the Widget page uses
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://localhost:3000";

// min-w-0: a tile may be narrower than its longest line, so a long link ends in "…" instead of widening the page
const TILE =
  "flex min-w-0 flex-col rounded-[12px] border border-(--color-border) p-4";
const COPY_BUTTON =
  "mt-3 inline-flex h-9 items-center justify-center rounded-[10px] bg-(--color-brand) px-4 text-[12px] font-semibold text-white transition-colors hover:bg-(--color-brand-dark) focus:outline-none focus:ring-2 focus:ring-(--color-brand) focus:ring-offset-2";

const ShareKunCard = ({
  slug,
  botActive,
  accentColor,
  plan,
  isAdmin,
}: ShareKunCardProps) => {
  const { copiedKey, copy } = useCopyFeedback();
  const { canShare, canUseEmbed } = getShareState({ botActive, slug, plan });

  const chatUrl = buildChatUrl(APP_URL, slug);

  return (
    <section className="card-base p-5" aria-labelledby="share-kun-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="share-kun-title"
            className="text-[18px] font-bold tracking-[-0.03em] text-(--color-text-900)"
          >
            Bagikan KUN
          </h2>
          <p className="mt-0.5 text-[11.5px] text-(--color-text-500)">
            Pelanggan membuka KUN lewat link atau QR, tanpa website dan tanpa
            aplikasi.
          </p>
        </div>
        {isAdmin && (
          <Link
            href="/dashboard/team"
            className="text-[11px] font-semibold text-(--color-brand) hover:underline"
          >
            Undang anggota →
          </Link>
        )}
      </div>

      {/* Announces a successful copy to screen readers without moving focus */}
      <span className="sr-only" aria-live="polite">
        {copiedKey ? "Tersalin" : ""}
      </span>

      {!canShare ? (
        <div className="mt-4 rounded-[12px] border border-(--color-border) bg-(--color-bg-page) p-4 text-[12.5px] leading-relaxed text-(--color-text-500)">
          KUN sedang nonaktif, jadi link dan QR belum bisa dibuka pelanggan.{" "}
          {isAdmin ? (
            <Link
              href="/dashboard/chatbot"
              className="font-semibold text-(--color-brand) hover:underline"
            >
              Aktifkan KUN →
            </Link>
          ) : (
            "Minta admin untuk mengaktifkan KUN."
          )}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          {/* QR code */}
          <div className={TILE}>
            <div className="flex items-center gap-3">
              <div className="size-24 shrink-0 overflow-hidden rounded-[10px] border border-(--color-border) bg-white">
                <Image
                  src={buildQrUrl(slug, "svg")}
                  alt="QR code untuk membuka KUN"
                  width={96}
                  height={96}
                  className="size-full object-contain p-1.5"
                  unoptimized
                />
              </div>
              <div className="min-w-0">
                <p className="text-[12.5px] font-bold text-(--color-text-900)">
                  QR Code
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-(--color-text-500)">
                  Cetak untuk konter, menu, atau kemasan.
                </p>
              </div>
            </div>
            {/* A plain anchor: this is a file download from an API route, not a page to prefetch */}
            <a
              href={buildQrUrl(slug, "png")}
              download={`qr-${slug}.png`}
              className={COPY_BUTTON}
            >
              Unduh PNG
            </a>
          </div>

          {/* Link */}
          <div className={TILE}>
            <p className="text-[12.5px] font-bold text-(--color-text-900)">
              Link chat
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-(--color-text-500)">
              Untuk WhatsApp, bio Instagram, atau Google Maps.
            </p>
            <p className="mt-2 truncate rounded-[8px] bg-(--color-bg-page) px-2.5 py-2 font-mono text-[11.5px] text-(--color-brand)">
              {chatUrl}
            </p>
            <button
              type="button"
              onClick={() => void copy("link", chatUrl)}
              className={`${COPY_BUTTON} self-start`}
            >
              {copiedKey === "link" ? "Tersalin ✓" : "Salin link"}
            </button>
          </div>

          {/* Website embed — Starter and Pro only, the same gate as the Widget page */}
          <div className={TILE}>
            <p className="text-[12.5px] font-bold text-(--color-text-900)">
              Embed di website
            </p>
            {canUseEmbed ? (
              <>
                <p className="mt-0.5 text-[11px] leading-snug text-(--color-text-500)">
                  Tempel satu baris kode sebelum tag &lt;/body&gt; di websitemu.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void copy(
                      "embed",
                      buildEmbedSnippet(APP_URL, slug, accentColor),
                    )
                  }
                  className={`${COPY_BUTTON} self-start`}
                >
                  {copiedKey === "embed" ? "Tersalin ✓" : "Salin kode embed"}
                </button>
              </>
            ) : (
              <>
                <p className="mt-0.5 text-[11px] leading-snug text-(--color-text-500)">
                  Chat bubble di website sendiri tersedia di plan Starter dan
                  Pro.
                </p>
                {isAdmin && (
                  <Link
                    href="/dashboard/billing"
                    className="mt-3 text-[12px] font-semibold text-(--color-brand) hover:underline"
                  >
                    Lihat plan →
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

export default ShareKunCard;
