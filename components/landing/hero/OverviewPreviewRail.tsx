// The right rail of the dashboard preview: Knowledge KUN, Kuota Pesan and Kesehatan Operasional
// Only the top of it shows before the preview is cut, but the rest keeps the cut honest

import { PREVIEW_KNOWLEDGE } from "@/components/landing/hero/overview-preview-data";

const OverviewPreviewRail = () => (
  <div className="flex flex-col gap-3">
    {/* Knowledge KUN */}
    <div className="card-base overflow-hidden">
      <div className="flex items-start justify-between gap-3 p-4 pb-3">
        <div className="flex items-center gap-3">
          <span
            className="flex size-10 items-center justify-center rounded-[12px] bg-(--color-brand-light) text-lg"
            aria-hidden="true"
          >
            ▤
          </span>
          <div>
            <p className="text-[15px] font-bold text-(--color-text-900)">
              Knowledge KUN
            </p>
            <p className="mt-0.5 text-[11px] text-(--color-text-500)">
              1 dokumen · 29 chunks
            </p>
          </div>
        </div>
      </div>
      <div className="border-t border-(--color-border-sm)">
        {PREVIEW_KNOWLEDGE.map((row) => (
          <div
            key={row.title}
            className="flex gap-3 border-b border-(--color-border-sm) px-5 py-3 last:border-b-0"
          >
            <span
              className={`flex h-7 min-w-9 items-center justify-center rounded-[7px] px-1 text-[9px] font-extrabold ${
                row.isDocument
                  ? "bg-(--color-danger-bg) text-(--color-danger)"
                  : "bg-(--color-brand-light) text-(--color-brand)"
              }`}
            >
              {row.typeLabel}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11.5px] font-semibold text-(--color-text-800)">
                {row.title}
              </span>
              <span className="mt-0.5 block text-[10.5px] text-(--color-text-500)">
                {row.detail}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>

    {/* Kuota Pesan */}
    <div className="card-base p-5">
      <p className="text-[15px] font-bold text-(--color-text-900)">
        Kuota Pesan
      </p>
      <p className="mt-3 text-[22px] font-extrabold tracking-[-0.04em] text-(--color-text-900)">
        241{" "}
        <span className="text-[13px] font-medium text-(--color-text-400)">
          / 1.000
        </span>
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-(--color-bg-page)">
        <div className="h-full w-1/4 rounded-full bg-(--color-brand)" />
      </div>
      <p className="mt-2 text-[10.5px] font-medium text-(--color-text-500)">
        Starter plan · sisa 759 pesan
      </p>
    </div>

    {/* Kesehatan Operasional */}
    <div className="card-base p-5">
      <div className="flex items-center gap-4">
        <div
          className="flex size-16 shrink-0 items-center justify-center rounded-full"
          style={{
            background:
              "conic-gradient(var(--color-brand) 94%, var(--color-bg-page) 0)",
          }}
        >
          <div className="flex size-11 items-center justify-center rounded-full bg-(--color-bg-card) text-[12px] font-extrabold text-(--color-text-900)">
            94%
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-(--color-text-900)">
            Kesehatan Operasional
          </p>
          <p className="mt-1 text-[11.5px] leading-snug text-(--color-text-500)">
            Operasional berjalan normal
          </p>
        </div>
      </div>
    </div>
  </div>
);

export default OverviewPreviewRail;
