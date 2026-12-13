// The queue card of the dashboard preview: the same rows, faces and pills the real queue shows

// Direct file import on purpose: the dashboard barrel would pull the whole dashboard
// (analytics charts and all) into the landing page bundle
import QueueAvatar from "@/components/dashboard/QueueAvatar";
import { PREVIEW_QUEUE } from "@/components/landing/hero/overview-preview-data";
import { getAvatarLook } from "@/helpers/avatar-look";
import type { PreviewQueueStatus } from "@/types/landing-preview";

// Same pills as the real queue
const StatusPill = ({ status }: { status: PreviewQueueStatus }) => {
  if (status === "human") {
    return (
      <span className="badge-base badge-warning px-1.5 py-0.5 text-[10px]">
        Manual
      </span>
    );
  }
  if (status === "pending_handoff") {
    return (
      <span className="badge-base badge-danger px-1.5 py-0.5 text-[10px]">
        Pending
      </span>
    );
  }
  return (
    <span className="badge-base badge-success px-1.5 py-0.5 text-[10px]">
      KUN
    </span>
  );
};

// Counts match the four sample rows below
const CHIPS = [
  { label: "Semua", count: 4, style: "bg-(--color-brand) text-white" },
  {
    label: "Butuh Admin",
    count: 1,
    style: "bg-(--color-danger-bg) text-(--color-danger)",
  },
  {
    label: "KUN",
    count: 2,
    style: "bg-(--color-bg-page) text-(--color-text-500)",
  },
  {
    label: "Manual",
    count: 1,
    style: "bg-(--color-bg-page) text-(--color-text-500)",
  },
] as const;

const OverviewPreviewQueue = () => (
  <div className="card-base flex flex-col overflow-hidden">
    <div className="flex items-center justify-between border-b border-(--color-border-sm) px-4 pb-3 pt-4">
      <div>
        <div className="text-[14px] font-bold text-(--color-text-900)">
          Percakapan Perlu Ditangani
        </div>
        <div className="mt-0.5 text-[11px] text-(--color-text-400)">
          1 menunggu staff · 4 percakapan aktif
        </div>
      </div>
    </div>

    <div className="flex gap-1 border-b border-(--color-border-sm) px-4 py-2.5">
      {CHIPS.map((chip) => (
        <span
          key={chip.label}
          className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${chip.style}`}
        >
          {chip.label}
          <span className="ml-1 tabular-nums opacity-80">{chip.count}</span>
        </span>
      ))}
    </div>

    <ul>
      {PREVIEW_QUEUE.map((row) => {
        const isPending = row.status === "pending_handoff";
        return (
          <li
            key={row.sessionId}
            className="relative border-b border-(--color-border-sm) last:border-0"
          >
            <div
              className={`relative flex gap-3 overflow-hidden px-4 py-3.5 ${
                isPending ? "bg-(--color-danger-bg)/40" : ""
              }`}
            >
              {isPending && (
                <span className="absolute inset-y-0 left-0 w-[3px] bg-(--color-danger)" />
              )}
              <QueueAvatar
                look={getAvatarLook(row.sessionId)}
                urgent={isPending}
              />
              <div className="relative min-w-0 flex-1">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="flex-shrink-0 rounded-[4px] border border-(--color-border) bg-(--color-bg-page) px-1.5 py-0.5 font-mono text-[10.5px] text-(--color-text-400)">
                      #{row.sessionId}
                    </span>
                    {isPending && (
                      <span className="size-1.5 flex-shrink-0 rounded-full bg-(--color-danger)" />
                    )}
                    <span className="truncate text-[10.5px] text-(--color-text-400)">
                      {row.time}
                    </span>
                  </div>
                  <StatusPill status={row.status} />
                </div>
                <div className="line-clamp-2 text-[12px] leading-snug text-(--color-text-700)">
                  &quot;{row.message}&quot;
                </div>
                <div className="mt-1.5 text-[10.5px] text-(--color-text-400)">
                  {row.messageCount} pesan aktif
                </div>
              </div>
              <span className="absolute bottom-2 right-3 text-[10px] font-semibold text-(--color-brand)">
                Buka ↗
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  </div>
);

export default OverviewPreviewQueue;
