import type { ConversationMessage } from "@/types/api";

const OPTIMISTIC_ID_FLOOR = 1_000_000_000_000;
const OPTIMISTIC_MATCH_WINDOW_MS = 5_000;

/** Merge a DB history snapshot with messages already accepted by the open dialog. */
export function mergeConversationHistory(
  snapshot: ConversationMessage[],
  current: ConversationMessage[],
): ConversationMessage[] {
  const merged = [...snapshot];

  for (const message of current) {
    const alreadyPresent = merged.some(
      (candidate) =>
        candidate.id === message.id ||
        (message.id > OPTIMISTIC_ID_FLOOR &&
          candidate.role === message.role &&
          candidate.content === message.content &&
          Math.abs(
            new Date(candidate.createdAt).getTime() -
              new Date(message.createdAt).getTime(),
          ) < OPTIMISTIC_MATCH_WINDOW_MS),
    );

    if (!alreadyPresent) merged.push(message);
  }

  return merged.sort(
    (a, b) =>
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}
