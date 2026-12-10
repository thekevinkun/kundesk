// Pure helpers for the Analytics topics card. The model only ASSIGNS questions to topics;
// every count and example below is computed here, never taken from the model.
// Server only: the fingerprint uses node:crypto.

import { createHash } from "node:crypto";
import type {
  IndexGroup,
  QuestionCluster,
  QuestionRow,
} from "@/types/analytics";

// Questions sent to the model — enough to find topics, small enough to stay cheap
export const CLUSTER_INPUT_CAP = 20;
// Named topics shown before the rest is folded into "Lainnya"
export const MAX_TOPICS = 8;
// Real customer questions shown under one topic
export const MAX_EXAMPLES = 3;
// Label for everything the model did not place (or that did not fit)
export const OTHER_TOPIC = "Lainnya";
// Longest topic label we accept from the model
const MAX_LABEL_LENGTH = 40;
// Longest question shown when no grouping is available
const MAX_PLAIN_LENGTH = 60;

// Same questions always come in the same order, whatever their counts —
// so a number in the prompt means the same question every time, and cached numbers stay valid
export function canonicalOrder(rows: QuestionRow[]): QuestionRow[] {
  return [...rows].sort((a, b) =>
    a.question < b.question ? -1 : a.question > b.question ? 1 : 0,
  );
}

// Identifies a SET of questions (counts are deliberately not part of it),
// so the cache key changes only when the questions themselves change
export function fingerprintQuestions(ordered: QuestionRow[]): string {
  const hash = createHash("sha256");
  for (const row of ordered) {
    // Length prefix: ["a\nb"] and ["a", "b"] must not collide
    hash.update(`${row.question.length}:${row.question}|`);
  }
  return hash.digest("hex").slice(0, 24);
}

// Makes a model-written label safe to show: no control characters, one line, capped length
function cleanTopicLabel(text: string): string {
  const printable = Array.from(text)
    .map((char) => {
      const code = char.charCodeAt(0);
      // Control characters (newline, tab, bell...) become spaces
      return code < 32 || code === 127 ? " " : char;
    })
    .join("");
  return printable
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LABEL_LENGTH)
    .trimEnd();
}

// Keeps only well-formed groups; a position can belong to one group only (first wins)
// offset: how much to subtract from each number to get a 0-based position
function cleanGroups(
  raw: unknown,
  size: number,
  offset: number,
): IndexGroup[] | null {
  if (!Array.isArray(raw)) return null;

  const used = new Set<number>();
  const groups: IndexGroup[] = [];

  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const { topic, questions } = item as {
      topic?: unknown;
      questions?: unknown;
    };
    if (typeof topic !== "string" || !Array.isArray(questions)) continue;

    const label = cleanTopicLabel(topic);
    if (label === "") continue;

    const indexes: number[] = [];
    for (const value of questions) {
      if (typeof value !== "number" || !Number.isInteger(value)) continue;
      const index = value - offset;
      if (index < 0 || index >= size || used.has(index)) continue;
      used.add(index);
      indexes.push(index);
    }

    if (indexes.length > 0) groups.push({ topic: label, indexes });
  }

  return groups.length > 0 ? groups : null;
}

// The model numbers questions from 1
export function parseModelGroups(
  raw: unknown,
  size: number,
): IndexGroup[] | null {
  return cleanGroups(raw, size, 1);
}

// The cache stores 0-based positions
export function parseStoredGroups(
  raw: unknown,
  size: number,
): IndexGroup[] | null {
  return cleanGroups(raw, size, 0);
}

// Total customer messages behind some questions
function sumCounts(rows: QuestionRow[]): number {
  return rows.reduce((sum, row) => sum + row.count, 0);
}

// One card row: count is summed here, examples are the most-asked real questions
function toCluster(topic: string, rows: QuestionRow[]): QuestionCluster {
  const byCount = [...rows].sort((a, b) => b.count - a.count);
  return {
    topic,
    count: sumCounts(rows),
    examples: byCount.slice(0, MAX_EXAMPLES).map((row) => row.question),
  };
}

// Turns groups of positions into card rows. Every question lands in exactly one row,
// so the row counts always add up to the questions analyzed
export function buildClusters(
  ordered: QuestionRow[],
  groups: IndexGroup[],
): QuestionCluster[] {
  const used = new Set<number>();
  const buckets: { topic: string; rows: QuestionRow[] }[] = [];

  for (const group of groups) {
    const rows: QuestionRow[] = [];
    for (const index of group.indexes) {
      const row = ordered[index];
      // Unknown or already-placed positions are ignored
      if (!row || used.has(index)) continue;
      used.add(index);
      rows.push(row);
    }
    if (rows.length > 0) buckets.push({ topic: group.topic, rows });
  }

  // Biggest topics first; the ones past the limit fold into "Lainnya"
  buckets.sort((a, b) => sumCounts(b.rows) - sumCounts(a.rows));
  const kept = buckets.slice(0, MAX_TOPICS);
  const otherRows: QuestionRow[] = buckets
    .slice(MAX_TOPICS)
    .flatMap((bucket) => bucket.rows);

  // Anything the model left out is not lost, it is "Lainnya"
  ordered.forEach((row, index) => {
    if (!used.has(index)) otherRows.push(row);
  });

  const clusters = kept.map((bucket) => toCluster(bucket.topic, bucket.rows));
  if (otherRows.length > 0) clusters.push(toCluster(OTHER_TOPIC, otherRows));
  return clusters;
}

// No grouping available (mock mode or a failed call): the most-asked questions as they are
// rows arrive most-asked first; examples stay empty because a row IS the question
export function buildPlainClusters(
  rows: QuestionRow[],
  limit: number = MAX_TOPICS,
): QuestionCluster[] {
  return rows.slice(0, limit).map((row) => ({
    topic:
      row.question.length > MAX_PLAIN_LENGTH
        ? `${row.question.slice(0, MAX_PLAIN_LENGTH - 1).trimEnd()}…`
        : row.question,
    count: row.count,
    examples: [],
  }));
}
