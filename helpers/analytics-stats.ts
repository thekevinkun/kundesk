// Share of a total as a percentage with one decimal, e.g. 33.3
// 0 when there is nothing to measure, clamped so bad input can never show 140%
export function percentOf(part: number, total: number): number {
  // Nothing to measure yet
  if (total <= 0) return 0;
  const raw = Math.round((part / total) * 1000) / 10;
  return Math.min(100, Math.max(0, raw));
}
