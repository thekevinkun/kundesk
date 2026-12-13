import type {
  HandoffFinding,
  HandoffQuestionGroup,
  HandoffQuestionSummary,
} from "@/types/analytics";

// A "real question" is at least this long ("ok", "hai", "halo" are not questions) ...
export const MIN_QUESTION_LENGTH = 5;
// ... and at most this long (the same bounds the topics list uses)
export const MAX_QUESTION_LENGTH = 200;
// Groups shown on the card
export const MAX_GROUPS = 8;
// Handed-off conversations the card looks at (newest first), and customer messages read per conversation
export const HANDOFF_SCAN_LIMIT = 50;
export const HANDOFF_SCAN_MESSAGES = 40;

// One customer message of a handed-off conversation
export interface UserMessage {
  content: string;
  createdAt: Date;
}

// Collapses line breaks and repeated spaces so one question reads the same everywhere
function tidy(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// Same question, ignoring case, spacing and trailing punctuation
function questionKey(text: string): string {
  return tidy(text)
    .toLowerCase()
    .replace(/[\s?!.,]+$/g, "");
}

// Capital first letter for display
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// What the customer typed before asking for an admin.
// messages: the customer's messages of ONE conversation (any order)
// isHandoffRequest: the same detector the chat route uses, so the first message it matches
// is the one that actually triggered the handoff
export function getHandoffContext(
  messages: UserMessage[],
  isHandoffRequest: (text: string) => boolean,
): HandoffFinding {
  // Oldest first; the sort is stable, so equal timestamps keep their input order
  const ordered = [...messages].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );

  const requestIndex = ordered.findIndex((message) =>
    isHandoffRequest(message.content),
  );
  const request = ordered[requestIndex];

  // No message matches (the detector changed, or the messages were deleted by retention)
  if (requestIndex === -1 || !request) {
    return { requestedAt: null, context: { kind: "unknown" } };
  }

  // Walk back to the nearest message that is a real question
  for (let index = requestIndex - 1; index >= 0; index--) {
    const earlier = ordered[index];
    if (!earlier) continue;

    const text = tidy(earlier.content);
    if (
      text.length >= MIN_QUESTION_LENGTH &&
      text.length <= MAX_QUESTION_LENGTH
    ) {
      return {
        requestedAt: request.createdAt,
        context: { kind: "question", question: text },
      };
    }
  }

  // Nothing but greetings (or nothing at all) before the request
  return { requestedAt: request.createdAt, context: { kind: "direct" } };
}

// Groups the findings of many conversations: identical questions are counted together
export function summarizeHandoffQuestions(
  findings: HandoffFinding[],
): HandoffQuestionSummary {
  const byKey = new Map<string, HandoffQuestionGroup>();
  let direct = 0;
  let unknown = 0;

  for (const finding of findings) {
    if (finding.context.kind === "unknown") {
      unknown++;
      continue;
    }
    if (finding.context.kind === "direct") {
      direct++;
      continue;
    }

    const key = questionKey(finding.context.question);
    // A question with no usable text cannot be grouped
    if (key === "") continue;

    const askedAt = finding.requestedAt ?? new Date(0);
    const existing = byKey.get(key);

    if (!existing) {
      byKey.set(key, {
        question: capitalize(finding.context.question),
        count: 1,
        lastAskedAt: askedAt,
      });
      continue;
    }

    existing.count++;
    // The wording shown is the most recent one
    if (askedAt.getTime() > existing.lastAskedAt.getTime()) {
      existing.lastAskedAt = askedAt;
      existing.question = capitalize(finding.context.question);
    }
  }

  const groups = [...byKey.values()]
    .sort(
      (a, b) =>
        b.count - a.count ||
        b.lastAskedAt.getTime() - a.lastAskedAt.getTime() ||
        a.question.localeCompare(b.question),
    )
    .slice(0, MAX_GROUPS);

  return { groups, direct, unknown, total: findings.length };
}
