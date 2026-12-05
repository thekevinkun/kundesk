"use client";

// True when the dashboard shows its three-column layout (Tailwind's xl, 1280px)
// useSyncExternalStore keeps server and first client render identical (false), then follows the window

import { useSyncExternalStore } from "react";

const QUERY = "(min-width: 1280px)";

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useIsDesktopLayout(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
