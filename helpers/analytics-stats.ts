// Share of a total as a percentage with one decimal, e.g. 33.3
// 0 when there is nothing to measure, clamped so bad input can never show 140%
export function percentOf(part: number, total: number): number {
  // Nothing to measure yet
  if (total <= 0) return 0;
  const raw = Math.round((part / total) * 1000) / 10;
  return Math.min(100, Math.max(0, raw));
}

// Response time for display: "2.1s", or null when there is no reading yet
export function formatResponseTime(ms: number | null): string | null {
  if (ms === null) return null;
  return `${(ms / 1000).toFixed(1)}s`;
}
