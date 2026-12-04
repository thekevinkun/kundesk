"use client";

// Which messages of the transcript just arrived — for a short glow on the bubble
// The first load, and a switch to another conversation, never count as "new"

import { useEffect, useRef, useState } from "react";
import { getNewMessageIds } from "@/helpers/live-transcript";

// One stable empty set so state does not change when nothing is fresh
const NO_IDS: ReadonlySet<number> = new Set();

interface SeenMessages {
  conversationId: number | null;
  ids: ReadonlySet<number>;
}

// idsKey is the message ids joined by commas — a string, so the effect only re-runs when the list really changes
export function useFreshMessageIds(
  conversationId: number | null,
  idsKey: string,
  holdMs: number = 1600,
): ReadonlySet<number> {
  const [fresh, setFresh] = useState<ReadonlySet<number>>(NO_IDS);
  const seenRef = useRef<SeenMessages | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const ids = idsKey === "" ? [] : idsKey.split(",").map(Number);
    const previous = seenRef.current;
    seenRef.current = { conversationId, ids: new Set(ids) };

    // Only the same conversation can have "new" messages
    const added =
      previous !== null && previous.conversationId === conversationId
        ? getNewMessageIds(previous.ids, ids)
        : [];
    if (added.length === 0) return;

    // A newer arrival restarts the countdown instead of clearing early
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setFresh(new Set(added));
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setFresh(NO_IDS);
    }, holdMs);
  }, [conversationId, idsKey, holdMs]);

  // Stop a pending reset when the transcript unmounts
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  return fresh;
}
