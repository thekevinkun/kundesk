"use client";

// "Percakapan live terbaru" — the newest messages of the conversation on stage
// On desktop the message box fills whatever height the row gives it, so the three dashboard columns end
// together; below that it is capped at 260 px. The box follows the newest message, a bubble glows
// briefly when its message really arrives, and the open button says what the owner will do there.
// It is not a reply client.

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { formatRelativeTime } from "@/helpers/format";
import {
  getOpenAction,
  getTakeoverInfo,
  isNearBottom,
} from "@/helpers/live-transcript";
import { useFreshMessageIds } from "@/hooks/use-fresh-message-ids";
import { useMinuteNow } from "@/hooks/use-minute-now";
import { queueRowFlashVariants } from "@/lib/animations";
import type {
  LiveConversationPreview,
  LiveOpenAction,
} from "@/types/dashboard";
import type { AdminOwnership } from "@/types/live-scene";

interface LiveTranscriptProps {
  preview: LiveConversationPreview | null;
  channelLabel: string | null;
  // Desk name and ownership come from the scene's own rules, so the words match what the scene shows
  adminName: string;
  adminOwnership: AdminOwnership;
  onOpen: () => void;
  reduceMotion: boolean;
  // Pinned from the queue instead of following the newest conversation
  isPinned: boolean;
}

const roleLabel = (
  role: LiveConversationPreview["messages"][number]["role"],
) => (role === "user" ? "Pelanggan" : role === "assistant" ? "KUN" : "Admin");

// A person's own message time stays on the viewer's device (rule 243)
const formatClock = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

// Tokens only, so dark mode and the accent color keep working
const OPEN_BUTTON_CLASS: Record<LiveOpenAction["tone"], string> = {
  danger: "bg-(--color-danger) text-white hover:opacity-90",
  brand: "bg-(--color-brand) text-white hover:bg-(--color-brand-dark)",
  quiet:
    "border border-(--color-border) bg-(--color-bg-card) text-(--color-text-700) hover:border-(--color-brand) hover:text-(--color-brand)",
};

const LiveTranscript = ({
  preview,
  channelLabel,
  adminName,
  adminOwnership,
  onOpen,
  reduceMotion,
  isPinned,
}: LiveTranscriptProps) => {
  const now = useMinuteNow();
  const scrollRef = useRef<HTMLDivElement>(null);
  // Whether the reader is at the bottom — updated by scrolling, read when a message arrives
  const stickRef = useRef(true);
  // The conversation the box was last scrolled for — a new one always starts at the bottom
  const scrolledForRef = useRef<number | null>(null);

  const conversationId = preview?.id ?? null;
  const messages = preview?.messages ?? [];
  const idsKey = messages.map((message) => message.id).join(",");
  const fresh = useFreshMessageIds(conversationId, idsKey);

  // Follow the newest message — instantly on load or conversation change, smoothly after
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const conversationChanged = scrolledForRef.current !== conversationId;
    scrolledForRef.current = conversationId;
    if (conversationChanged) stickRef.current = true;
    // Someone who scrolled up to read is never yanked back down
    if (!stickRef.current) return;
    box.scrollTo({
      top: box.scrollHeight,
      behavior: reduceMotion || conversationChanged ? "auto" : "smooth",
    });
  }, [conversationId, idsKey, reduceMotion]);

  const lastMessage = messages[messages.length - 1] ?? null;
  const action = preview
    ? getOpenAction(preview.handoffStatus, lastMessage?.role ?? null)
    : null;
  const takeover = preview
    ? getTakeoverInfo({
        handoffStatus: preview.handoffStatus,
        takenOverAt: preview.takenOverAt,
        adminName,
        adminOwnership,
      })
    : null;
  const session = preview ? `#${preview.sessionId.slice(0, 8)}` : null;

  return (
    // flex-1 inside the workspace: this block takes the height the row has left
    <div className="flex flex-1 flex-col border-t border-(--color-border-sm) bg-(--color-bg-page)/55 px-5 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-(--color-text-400)">
            {isPinned ? "Percakapan disematkan" : "Percakapan live terbaru"}
          </p>
          <h3 className="mt-1 text-[15px] font-bold text-(--color-text-900)">
            {session ?? "Belum ada percakapan dalam 24 jam terakhir"}
          </h3>
          {preview && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-(--color-text-500)">
              {channelLabel && (
                <span className="rounded-[6px] border border-(--color-border) bg-(--color-bg-card) px-2 py-0.5 font-medium">
                  {channelLabel}
                </span>
              )}
              {isPinned && (
                <span className="rounded-[6px] border border-(--color-brand) bg-(--color-brand-light) px-2 py-0.5 font-medium text-(--color-brand)">
                  Disematkan
                </span>
              )}
              {lastMessage && (
                <span suppressHydrationWarning>
                  {formatRelativeTime(lastMessage.createdAt, now)}
                </span>
              )}
              {takeover && (
                <span suppressHydrationWarning>
                  · Diambil alih oleh {takeover.byName} ·{" "}
                  {formatRelativeTime(takeover.takenOverAt, now)}
                </span>
              )}
            </div>
          )}
        </div>
        {preview && action && (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${action.label} percakapan ${session} di halaman Percakapan`}
            className={`shrink-0 rounded-[8px] px-3 py-2 text-[11px] font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-(--color-brand) ${OPEN_BUTTON_CLASS[action.tone]}`}
          >
            {action.label} →
          </button>
        )}
      </div>

      {/* The box. On desktop it grows to the height the row gives it and what is inside is positioned
          absolutely, so neither a long conversation nor the empty text can make the row taller.
          Below desktop it is a normal block capped at 260 px, as before. */}
      <div className="relative mt-3 xl:min-h-[160px] xl:flex-1">
        {preview ? (
          // A region the keyboard can focus and scroll — the scene already announces every event,
          // so this is deliberately not a live region
          <div
            ref={scrollRef}
            role="region"
            aria-label="Pesan terbaru"
            tabIndex={0}
            onScroll={(event) => {
              const box = event.currentTarget;
              stickRef.current = isNearBottom({
                scrollTop: box.scrollTop,
                clientHeight: box.clientHeight,
                scrollHeight: box.scrollHeight,
              });
            }}
            className="max-h-[260px] overflow-y-auto pr-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-(--color-brand) xl:absolute xl:inset-0 xl:max-h-none
              [&::-webkit-scrollbar]:w-[4px]
              [&::-webkit-scrollbar-thumb]:bg-(--color-border-sm)
              hover:[&::-webkit-scrollbar-thumb]:bg-(--color-border)"
          >
            {/* min-h-full + justify-end: a short conversation sits at the bottom, like a chat window */}
            <div className="flex min-h-full flex-col justify-end gap-2.5">
              {messages.map((message) => {
                const isCustomer = message.role === "user";
                const isKun = message.role === "assistant";
                return (
                  <div
                    key={message.id}
                    className={`flex ${isCustomer ? "justify-start" : "justify-end"}`}
                  >
                    <div
                      className={`relative max-w-[82%] rounded-[12px] px-3 py-2 text-[12px] leading-relaxed ${
                        isCustomer
                          ? "rounded-bl-[4px] border border-(--color-border-sm) bg-(--color-bg-card) text-(--color-text-700)"
                          : isKun
                            ? "rounded-br-[4px] bg-(--color-brand-light) text-(--color-text-700)"
                            : "rounded-br-[4px] bg-(--color-brand) text-white"
                      }`}
                    >
                      {/* Brief glow when this message really arrived — never on first load */}
                      {fresh.has(message.id) && !reduceMotion && (
                        <motion.span
                          aria-hidden="true"
                          variants={queueRowFlashVariants}
                          initial="hidden"
                          animate="flash"
                          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-(--color-brand)/10 ring-2 ring-(--color-brand)"
                        />
                      )}
                      <p
                        className={`relative mb-0.5 text-[9.5px] font-bold ${
                          message.role === "human_agent"
                            ? "text-white/75"
                            : "text-(--color-text-400)"
                        }`}
                      >
                        {roleLabel(message.role)} ·{" "}
                        <span suppressHydrationWarning>
                          {formatClock(message.createdAt)}
                        </span>
                      </p>
                      <p className="relative line-clamp-3 whitespace-pre-wrap">
                        {message.content}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          // Always on screen, never waiting for a conversation: the words sit in the middle of the box
          <div className="flex flex-col items-center justify-center py-6 text-center xl:absolute xl:inset-0 xl:py-0">
            <span aria-hidden="true" className="mb-2 text-2xl">
              💬
            </span>
            <p className="max-w-xs text-[11.5px] leading-relaxed text-(--color-text-500)">
              Saat pelanggan mulai chat, percakapan terbaru yang benar-benar
              aktif akan tampil di sini.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default LiveTranscript;
