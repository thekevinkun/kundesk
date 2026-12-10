import { describe, it, expect } from "vitest";
import {
  MAX_TOPICS,
  OTHER_TOPIC,
  buildClusters,
  buildPlainClusters,
  canonicalOrder,
  fingerprintQuestions,
  parseModelGroups,
  parseStoredGroups,
} from "./topic-clusters";
import type { QuestionRow } from "@/types/analytics";

const rows: QuestionRow[] = [
  { question: "Jam buka?", count: 5 },
  { question: "Ada menu apa", count: 2 },
  { question: "Buka jam berapa", count: 3 },
];

// Canonical order of the rows above: 0 Ada menu apa (2), 1 Buka jam berapa (3), 2 Jam buka? (5)
const ordered = canonicalOrder(rows);

const totalOf = (list: { count: number }[]) =>
  list.reduce((sum, item) => sum + item.count, 0);

describe("canonicalOrder", () => {
  it("sorts by question text, whatever the counts", () => {
    expect(ordered.map((row) => row.question)).toEqual([
      "Ada menu apa",
      "Buka jam berapa",
      "Jam buka?",
    ]);
  });

  it("does not change the list it was given", () => {
    expect(rows[0]?.question).toBe("Jam buka?");
  });
});

describe("fingerprintQuestions", () => {
  it("is the same for the same set in any input order", () => {
    expect(fingerprintQuestions(canonicalOrder([...rows].reverse()))).toBe(
      fingerprintQuestions(ordered),
    );
  });

  it("ignores counts, so a busier day does not bust the cache", () => {
    const busier = rows.map((row) => ({ ...row, count: row.count + 10 }));
    expect(fingerprintQuestions(canonicalOrder(busier))).toBe(
      fingerprintQuestions(ordered),
    );
  });

  it("changes when the questions change", () => {
    const other = [...rows, { question: "Bisa reservasi", count: 1 }];
    expect(fingerprintQuestions(canonicalOrder(other))).not.toBe(
      fingerprintQuestions(ordered),
    );
  });

  it("does not confuse one question with a newline and two questions", () => {
    const joined = [{ question: "a\nb", count: 1 }];
    const split = [
      { question: "a", count: 1 },
      { question: "b", count: 1 },
    ];
    expect(fingerprintQuestions(joined)).not.toBe(fingerprintQuestions(split));
  });
});

describe("parseModelGroups (1-based)", () => {
  it("converts numbers to positions", () => {
    expect(
      parseModelGroups(
        [
          { topic: "Jam Buka", questions: [2, 3] },
          { topic: "Menu", questions: [1] },
        ],
        3,
      ),
    ).toEqual([
      { topic: "Jam Buka", indexes: [1, 2] },
      { topic: "Menu", indexes: [0] },
    ]);
  });

  it("lets a question belong to one topic only, first wins", () => {
    expect(
      parseModelGroups(
        [
          { topic: "A", questions: [1, 2] },
          { topic: "B", questions: [2, 3] },
        ],
        3,
      ),
    ).toEqual([
      { topic: "A", indexes: [0, 1] },
      { topic: "B", indexes: [2] },
    ]);
  });

  it("drops zero, out-of-range, fractional and non-number entries", () => {
    expect(
      parseModelGroups([{ topic: "A", questions: [0, 1, 4, 1.5, "2"] }], 3),
    ).toEqual([{ topic: "A", indexes: [0] }]);
  });

  it("drops groups that end up empty and returns null when nothing is usable", () => {
    expect(parseModelGroups([{ topic: "A", questions: [9] }], 3)).toBeNull();
    expect(parseModelGroups([], 3)).toBeNull();
    expect(parseModelGroups("nope", 3)).toBeNull();
    expect(parseModelGroups(null, 3)).toBeNull();
  });

  it("ignores items that are not well-formed", () => {
    expect(
      parseModelGroups(
        [
          null,
          5,
          { topic: 1, questions: [1] },
          { topic: "A" },
          { topic: "B", questions: [1] },
        ],
        3,
      ),
    ).toEqual([{ topic: "B", indexes: [0] }]);
  });

  it("cleans labels: one line, no control characters, capped length", () => {
    const result = parseModelGroups(
      [
        { topic: "  Jam   \n Buka  ", questions: [1] },
        { topic: "Jam\u0007Menu", questions: [2] },
        { topic: "x".repeat(60), questions: [3] },
        { topic: "   ", questions: [1] },
      ],
      3,
    );
    expect(result?.map((group) => group.topic)).toEqual([
      "Jam Buka",
      "Jam Menu",
      "x".repeat(40),
    ]);
  });
});

describe("parseStoredGroups (0-based)", () => {
  it("keeps stored positions as they are", () => {
    expect(parseStoredGroups([{ topic: "A", questions: [0, 2] }], 3)).toEqual([
      { topic: "A", indexes: [0, 2] },
    ]);
  });

  it("drops positions outside the question set", () => {
    expect(parseStoredGroups([{ topic: "A", questions: [0, 3] }], 3)).toEqual([
      { topic: "A", indexes: [0] },
    ]);
  });

  it("rejects anything that is not an array", () => {
    expect(parseStoredGroups("[]", 3)).toBeNull();
    expect(parseStoredGroups({ topic: "A" }, 3)).toBeNull();
  });
});

describe("buildClusters", () => {
  it("sums counts in code and picks the most-asked examples", () => {
    expect(
      buildClusters(ordered, [
        { topic: "Jam Buka", indexes: [1, 2] },
        { topic: "Menu", indexes: [0] },
      ]),
    ).toEqual([
      {
        topic: "Jam Buka",
        count: 8,
        examples: ["Jam buka?", "Buka jam berapa"],
      },
      { topic: "Menu", count: 2, examples: ["Ada menu apa"] },
    ]);
  });

  it("puts questions the model left out into Lainnya, last", () => {
    expect(
      buildClusters(ordered, [{ topic: "Jam Buka", indexes: [1, 2] }]),
    ).toEqual([
      {
        topic: "Jam Buka",
        count: 8,
        examples: ["Jam buka?", "Buka jam berapa"],
      },
      { topic: OTHER_TOPIC, count: 2, examples: ["Ada menu apa"] },
    ]);
  });

  it("puts everything in Lainnya when there are no groups", () => {
    const result = buildClusters(ordered, []);
    expect(result).toHaveLength(1);
    expect(result[0]?.topic).toBe(OTHER_TOPIC);
    expect(result[0]?.count).toBe(10);
  });

  it("ignores unknown and repeated positions", () => {
    const result = buildClusters(ordered, [{ topic: "A", indexes: [0, 0, 9] }]);
    expect(result[0]).toEqual({
      topic: "A",
      count: 2,
      examples: ["Ada menu apa"],
    });
    expect(result[1]?.topic).toBe(OTHER_TOPIC);
    expect(result[1]?.count).toBe(8);
  });

  it("shows at most three examples, most-asked first", () => {
    const many: QuestionRow[] = canonicalOrder([
      { question: "q1", count: 1 },
      { question: "q2", count: 4 },
      { question: "q3", count: 2 },
      { question: "q4", count: 3 },
      { question: "q5", count: 5 },
    ]);
    const result = buildClusters(many, [
      { topic: "All", indexes: [0, 1, 2, 3, 4] },
    ]);
    expect(result[0]?.examples).toEqual(["q5", "q2", "q4"]);
  });

  it("folds topics beyond the limit into Lainnya without losing any count", () => {
    const list: QuestionRow[] = canonicalOrder(
      Array.from({ length: 10 }, (_, i) => ({
        question: `Q${String(i).padStart(2, "0")}`,
        count: 10 - i,
      })),
    );
    const groups = list.map((_, i) => ({ topic: `T${i}`, indexes: [i] }));
    const result = buildClusters(list, groups);

    expect(result).toHaveLength(MAX_TOPICS + 1);
    expect(result[MAX_TOPICS]?.topic).toBe(OTHER_TOPIC);
    expect(result[MAX_TOPICS]?.count).toBe(3);
    expect(totalOf(result)).toBe(totalOf(list));
  });

  it("always accounts for every analyzed question", () => {
    const result = buildClusters(ordered, [{ topic: "Menu", indexes: [0] }]);
    expect(totalOf(result)).toBe(totalOf(ordered));
  });
});

describe("buildPlainClusters", () => {
  it("lists the most-asked questions as they are, with no examples", () => {
    expect(buildPlainClusters(rows.slice(0, 2))).toEqual([
      { topic: "Jam buka?", count: 5, examples: [] },
      { topic: "Ada menu apa", count: 2, examples: [] },
    ]);
  });

  it("limits the list", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      question: `Pertanyaan ${i}`,
      count: 12 - i,
    }));
    expect(buildPlainClusters(many)).toHaveLength(MAX_TOPICS);
  });

  it("shortens very long questions with an ellipsis", () => {
    const [cluster] = buildPlainClusters([
      { question: "a".repeat(100), count: 1 },
    ]);
    expect(cluster?.topic).toHaveLength(60);
    expect(cluster?.topic.endsWith("…")).toBe(true);
  });
});
