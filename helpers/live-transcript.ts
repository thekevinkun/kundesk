// Pure rules for the live transcript under the scene: what the open button says, who took over,
// which messages just arrived, and whether the box should follow the newest message
// Kept out of the component so every rule is tested

import type { AdminOwnership } from "@/types/live-scene";
import type {
  LiveConversationPreview,
  LiveOpenAction,
} from "@/types/dashboard";

// How many of the newest messages the live workspace loads — enough to scroll a little,
// small enough to stay one cheap query
export const LIVE_PREVIEW_MESSAGE_LIMIT = 8;

// How close to the bottom (in px) still counts as "reading the newest message"
export const NEAR_BOTTOM_PX = 48;

type MessageRole = LiveConversationPreview["messages"][number]["role"];

// The button only navigates to Percakapan — its words say what the owner will do there
export function getOpenAction(
  handoffStatus: string,
  lastMessageRole: MessageRole | null,
): LiveOpenAction {
  // A customer waiting for staff: loudest
  if (handoffStatus === "pending_handoff") {
    return { label: "Tangani", tone: "danger" };
  }
  if (handoffStatus === "human") {
    // The customer wrote last, so the next move is a reply
    if (lastMessageRole === "user") return { label: "Balas", tone: "brand" };
    return { label: "Buka", tone: "brand" };
  }
  // KUN is handling it — watching is optional, so the button stays quiet
  return { label: "Pantau", tone: "quiet" };
}

interface TakeoverInput {
  handoffStatus: string;
  takenOverAt: string | null;
  adminName: string;
  adminOwnership: AdminOwnership;
}

// "Diambil alih oleh <nama> · <waktu>" — or nothing when it would be a guess
export function getTakeoverInfo(
  input: TakeoverInput,
): { takenOverAt: string; byName: string } | null {
  // Only a manual chat is being handled by staff; after a return the old takeover time is history
  if (input.handoffStatus !== "human") return null;
  if (!input.takenOverAt) return null;
  // No desk owner means nobody is recorded — a name would be invented
  if (input.adminOwnership === "none") return null;
  return { takenOverAt: input.takenOverAt, byName: input.adminName };
}

// Message ids that were not there last time — the first load has no "last time", so nothing is new
export function getNewMessageIds(
  previous: ReadonlySet<number> | null,
  current: readonly number[],
): number[] {
  if (previous === null) return [];
  return current.filter((id) => !previous.has(id));
}

interface ScrollMetrics {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

// True when the box is at (or within a few pixels of) the bottom, or has nothing to scroll
export function isNearBottom(
  metrics: ScrollMetrics,
  threshold: number = NEAR_BOTTOM_PX,
): boolean {
  return (
    metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight <= threshold
  );
}
