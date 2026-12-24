import { describe, expect, it } from "vitest";
import { mergeConversationHistory } from "./conversation-messages";
import type { ConversationMessage } from "@/types/api";

const message = (
  id: number,
  role: ConversationMessage["role"],
  content: string,
  createdAt: string,
): ConversationMessage => ({ id, role, content, createdAt });

describe("mergeConversationHistory", () => {
  it("keeps accepted live and optimistic messages missing from the snapshot in chronological order", () => {
    const result = mergeConversationHistory(
      [message(1, "user", "Question", "2026-12-24T10:00:00.000Z")],
      [
        message(2, "assistant", "Answer", "2026-12-24T10:00:02.000Z"),
        message(1_766_568_004_000, "human_agent", "Staff reply", "2026-12-24T10:00:04.000Z"),
      ],
    );

    expect(result.map(({ content }) => content)).toEqual([
      "Question",
      "Answer",
      "Staff reply",
    ]);
  });

  it("does not duplicate an optimistic reply confirmed by the snapshot", () => {
    const result = mergeConversationHistory(
      [
        message(9, "human_agent", "We can help", "2026-12-24T10:00:01.000Z"),
      ],
      [
        message(
          1_766_568_000_000,
          "human_agent",
          "We can help",
          "2026-12-24T10:00:00.000Z",
        ),
      ],
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(9);
  });
});
