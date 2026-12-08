// Pure helpers that make a daily chart series honest:
// every day of the window gets a point, days with no data stay visible

// Fewer active days than this is a dot cloud, not a trend — charts show "belum cukup data"
export const MIN_ACTIVE_DAYS = 3;

// Days the Analytics trend charts show — keep equal to the INTERVAL '29 days' inside the
// trend queries until PR C replaces both with one window parameter
export const TREND_WINDOW_DAYS = 30;

// Two-digit padding for DD/MM labels
function pad(value: number): string {
  // "7" becomes "07"
  return String(value).padStart(2, "0");
}

// "DD/MM" labels for the last `days` calendar days, oldest first, ending on `today`
// `today` must already be shifted into the business timezone (same trick the dashboard uses),
// so its local getters read the business calendar date
export function buildDayLabels(today: Date, days: number): string[] {
  // A bad window yields no labels instead of a crash
  if (!Number.isInteger(days) || days < 1) return [];

  const labels: string[] = [];
  // Walk from the oldest day to today
  for (let offset = days - 1; offset >= 0; offset--) {
    // Building from year/month/day keeps month and year rollovers correct
    const day = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - offset,
    );
    // Same label format the SQL TO_CHAR(..., 'DD/MM') produces
    labels.push(`${pad(day.getDate())}/${pad(day.getMonth() + 1)}`);
  }
  return labels;
}

// Lays query rows onto the full list of day labels
// Rows outside the window are dropped; missing days come from emptyRow
export function alignToDays<T extends { date: string }>(
  rows: T[],
  labels: string[],
  emptyRow: (date: string) => T,
): T[] {
  // Index rows by label for O(1) lookup
  const byDate = new Map(rows.map((row) => [row.date, row]));
  // One output point per label, in label order
  return labels.map((label) => byDate.get(label) ?? emptyRow(label));
}

// Counts days that carry a real, positive reading
export function countActiveDays(values: (number | null)[]): number {
  // null (no reading) and 0 (nothing happened) are both inactive
  return values.filter((value) => value !== null && value > 0).length;
}

// True when a series has enough active days to draw as a trend
export function hasEnoughTrendData(values: (number | null)[]): boolean {
  return countActiveDays(values) >= MIN_ACTIVE_DAYS;
}
