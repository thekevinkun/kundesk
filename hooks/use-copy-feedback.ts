"use client";

// Copies text and remembers WHICH item was just copied for two seconds,
// so a button can say "Tersalin ✓" and then go back to normal

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export function useCopyFeedback(resetMs = 2000): {
  copiedKey: string | null;
  copy: (key: string, text: string) => Promise<void>;
} {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  // Stop a pending reset when the card unmounts
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const copy = useCallback(
    async (key: string, text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        // A second copy restarts the countdown instead of clearing early
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setCopiedKey(null), resetMs);
      } catch {
        // Clipboard access needs a secure origin and a user gesture
        toast.error("Gagal menyalin. Coba manual.");
      }
    },
    [resetMs],
  );

  return { copiedKey, copy };
}
