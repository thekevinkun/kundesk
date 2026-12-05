// Pure rules for pinning a conversation to the live workspace: which scene events reach the stage,
// which cache key holds the shown conversation, and which cached copy tells a reply's real status
// Kept out of components and hooks so every rule is tested

import type { LiveConversationPreview } from "@/types/dashboard";

// Quota and similar events belong to the whole organization, so they carry no conversation id
// While following the newest conversation nothing is filtered (that conversation is, by definition, where events happen)
// While a conversation is pinned, only its own events and the organization-wide ones reach the stage
export function shouldPlaySceneEvent(
  eventConversationId: number | undefined,
  pinnedConversationId: number | null,
): boolean {
  if (pinnedConversationId === null) return true;
  if (eventConversationId === undefined) return true;
  return eventConversationId === pinnedConversationId;
}

// Cache key of the conversation on stage: the newest one, or the pinned one
// The pinned key starts with the newest key, so one prefix invalidation refreshes both
export function liveConversationKey(
  orgId: string,
  pinnedConversationId: number | null,
) {
  const base = ["dashboard", orgId, "live-conversation"] as const;
  return pinnedConversationId === null
    ? base
    : ([...base, "pinned", pinnedConversationId] as const);
}

// Among the cached previews, the one that belongs to this event's conversation
// With no match it falls back to the first cached one, which is what a reply used before pinning existed
export function pickCachedPreview(
  candidates: readonly (LiveConversationPreview | null | undefined)[],
  conversationId: number | undefined,
): LiveConversationPreview | null {
  const present = candidates.filter(
    (candidate): candidate is LiveConversationPreview => candidate != null,
  );
  if (conversationId !== undefined) {
    const match = present.find((candidate) => candidate.id === conversationId);
    if (match) return match;
  }
  return present[0] ?? null;
}
