// Pure rules for the "Ringkasan aktivitas" card: weekday names, bar heights, the day readout,
// and the weekly average. Kept out of the component so every edge case is tested.

export const WEEKDAYS_SHORT = [
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
  "Min",
] as const;
export const WEEKDAYS_LONG = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
] as const;

// A day with no messages still gets a small stub, so the row of bars never looks broken
export const MIN_BAR_PERCENT = 8;

// JavaScript counts Sunday as 0; this card (and the weekly query) start the week on Monday
export function mondayIndex(jsDay: number): number {
  return (jsDay + 6) % 7;
}

// Keeps an index inside 0..length-1 — a bad value falls back to the first day
export function clampDayIndex(index: number, length: number): number {
  if (!Number.isInteger(index) || length <= 0) return 0;
  return Math.min(Math.max(index, 0), length - 1);
}

// Bar height in percent of the tallest bar, never below the stub
export function barHeightPercent(count: number, max: number): number {
  if (max <= 0) return MIN_BAR_PERCENT;
  return Math.min(Math.max((count / max) * 100, MIN_BAR_PERCENT), 100);
}

export interface WeekSummary {
  total: number;
  // Days of this week that have started: Monday alone is 1, Sunday is 7
  elapsedDays: number;
  // Total divided by the days that have started, rounded — dividing by 7 on a Monday would understate it
  averagePerDay: number;
  maxCount: number;
}

export function getWeekSummary(
  weekly: readonly number[],
  todayIndex: number,
): WeekSummary {
  const total = weekly.reduce((sum, count) => sum + count, 0);
  const elapsedDays =
    weekly.length === 0 ? 1 : clampDayIndex(todayIndex, weekly.length) + 1;
  return {
    total,
    elapsedDays,
    averagePerDay: Math.round(total / elapsedDays),
    maxCount: Math.max(...weekly, 0),
  };
}

// The sentence the readout line and the bar's accessible name both use
export function describeDay(
  index: number,
  count: number,
  todayIndex: number,
): string {
  const safeIndex = clampDayIndex(index, WEEKDAYS_LONG.length);
  const name = WEEKDAYS_LONG[safeIndex] ?? "";
  const isToday = safeIndex === clampDayIndex(todayIndex, WEEKDAYS_LONG.length);
  const label = isToday ? `Hari ini (${name})` : name;
  return `${label} · ${count.toLocaleString("id-ID")} pesan`;
}
