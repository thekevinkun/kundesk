import { describe, it, expect } from "vitest";
import {
  MAX_GROUPS,
  getHandoffContext,
  summarizeHandoffQuestions,
} from "./handoff-context";
import { detectHandoffRequest } from "./security";
import type { HandoffFinding } from "@/types/analytics";

// Stand-in for the production detector: "admin" or "manusia" as a word
const isRequest = (text: string) => /\b(admin|manusia)\b/i.test(text);

// A message sent at minute n of a fixed hour
const msg = (content: string, minute: number) => ({
  content,
  createdAt: new Date(
    `2026-12-01T10:${String(minute).padStart(2, "0")}:00.000Z`,
  ),
});

// A finding for the summary tests
const question = (text: string, minute: number): HandoffFinding => ({
  requestedAt: new Date(
    `2026-12-01T10:${String(minute).padStart(2, "0")}:00.000Z`,
  ),
  context: { kind: "question", question: text },
});

describe("getHandoffContext", () => {
  it("returns the last real question before the request", () => {
    const result = getHandoffContext(
      [
        msg("Halo", 0),
        msg("Berapa harga paket A?", 1),
        msg("Mau bicara dengan admin", 2),
      ],
      isRequest,
    );
    expect(result.context).toEqual({
      kind: "question",
      question: "Berapa harga paket A?",
    });
    expect(result.requestedAt).toEqual(msg("x", 2).createdAt);
  });

  it("skips short messages between the question and the request", () => {
    const result = getHandoffContext(
      [msg("Berapa harga paket A?", 0), msg("ok", 1), msg("admin", 2)],
      isRequest,
    );
    expect(result.context).toEqual({
      kind: "question",
      question: "Berapa harga paket A?",
    });
  });

  it("is direct when the first message is the request", () => {
    expect(
      getHandoffContext([msg("Mau bicara dengan admin", 0)], isRequest).context,
    ).toEqual({
      kind: "direct",
    });
  });

  it("is direct when only greetings come before the request", () => {
    expect(
      getHandoffContext(
        [msg("halo", 0), msg("hi", 1), msg("admin", 2)],
        isRequest,
      ).context,
    ).toEqual({ kind: "direct" });
  });

  it("is unknown when no message matches the detector", () => {
    const result = getHandoffContext(
      [msg("Berapa harga paket A?", 0)],
      isRequest,
    );
    expect(result).toEqual({ requestedAt: null, context: { kind: "unknown" } });
    expect(getHandoffContext([], isRequest).context).toEqual({
      kind: "unknown",
    });
  });

  it("uses the first request only", () => {
    const result = getHandoffContext(
      [
        msg("Berapa harga paket A?", 0),
        msg("admin", 1),
        msg("Apakah ada diskon?", 2),
        msg("admin lagi", 3),
      ],
      isRequest,
    );
    expect(result.context).toEqual({
      kind: "question",
      question: "Berapa harga paket A?",
    });
  });

  it("does not depend on the input order", () => {
    const result = getHandoffContext(
      [msg("admin", 2), msg("Berapa harga paket A?", 1), msg("halo", 0)],
      isRequest,
    );
    expect(result.context).toEqual({
      kind: "question",
      question: "Berapa harga paket A?",
    });
  });

  it("ignores messages too long to be a question", () => {
    expect(
      getHandoffContext([msg("x".repeat(201), 0), msg("admin", 1)], isRequest)
        .context,
    ).toEqual({ kind: "direct" });
  });

  it("tidies line breaks and repeated spaces", () => {
    const result = getHandoffContext(
      [msg("  Berapa   harga\nA? ", 0), msg("admin", 1)],
      isRequest,
    );
    expect(result.context).toEqual({
      kind: "question",
      question: "Berapa harga A?",
    });
  });
});

describe("summarizeHandoffQuestions", () => {
  it("is empty for no findings", () => {
    expect(summarizeHandoffQuestions([])).toEqual({
      groups: [],
      direct: 0,
      unknown: 0,
      total: 0,
    });
  });

  it("groups the same question ignoring case, spacing and trailing punctuation", () => {
    const summary = summarizeHandoffQuestions([
      question("ada diskon?", 1),
      question("Ada  diskon", 5),
      question("ADA DISKON??", 3),
    ]);
    expect(summary.groups).toHaveLength(1);
    expect(summary.groups[0]).toEqual({
      question: "Ada  diskon",
      count: 3,
      lastAskedAt: new Date("2026-12-01T10:05:00.000Z"),
    });
  });

  it("shows the most recent wording, capitalised", () => {
    const summary = summarizeHandoffQuestions([
      question("berapa harga?", 1),
      question("Berapa harga", 2),
    ]);
    expect(summary.groups[0]?.question).toBe("Berapa harga");
  });

  it("counts direct and unknown findings apart from the questions", () => {
    const summary = summarizeHandoffQuestions([
      question("Ada diskon?", 1),
      {
        requestedAt: new Date("2026-12-01T10:02:00.000Z"),
        context: { kind: "direct" },
      },
      {
        requestedAt: new Date("2026-12-01T10:03:00.000Z"),
        context: { kind: "direct" },
      },
      { requestedAt: null, context: { kind: "unknown" } },
    ]);
    expect(summary.direct).toBe(2);
    expect(summary.unknown).toBe(1);
    expect(summary.total).toBe(4);
    expect(summary.groups).toHaveLength(1);
  });

  it("puts the most repeated question first, then the most recent", () => {
    const summary = summarizeHandoffQuestions([
      question("Ada diskon?", 9),
      question("Jam buka?", 1),
      question("Jam buka?", 2),
      question("Bisa antar?", 5),
    ]);
    expect(summary.groups.map((group) => group.question)).toEqual([
      "Jam buka?",
      "Ada diskon?",
      "Bisa antar?",
    ]);
  });

  it("shows at most the card limit of groups", () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      question(`Pertanyaan nomor ${String.fromCharCode(97 + i)}`, i),
    );
    expect(summarizeHandoffQuestions(many).groups).toHaveLength(MAX_GROUPS);
  });
});

// These use the REAL detector the chat route uses, not the stand-in above
describe("getHandoffContext with the production detector", () => {
  it("finds the question before a real handoff phrase", () => {
    const result = getHandoffContext(
      [msg("Berapa harga paket A?", 0), msg("tolong hubungkan ke admin", 1)],
      detectHandoffRequest,
    );
    expect(result.context).toEqual({
      kind: "question",
      question: "Berapa harga paket A?",
    });
  });

  it("is direct when the first message is a handoff phrase", () => {
    expect(
      getHandoffContext(
        [msg("bisa bicara sama admin", 0)],
        detectHandoffRequest,
      ).context,
    ).toEqual({ kind: "direct" });
  });

  // CHARACTERIZATION: a bare "admin" is NOT a handoff request in the chat route, so a
  // conversation whose only trigger was that word is reported as unknown here, never guessed
  it("does not treat a bare 'admin' as the request", () => {
    expect(
      getHandoffContext(
        [msg("Berapa harga?", 0), msg("admin", 1)],
        detectHandoffRequest,
      ).context,
    ).toEqual({ kind: "unknown" });
  });
});
