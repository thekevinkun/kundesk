import type {
  HeatmapPeak,
  HeatmapRow,
  HeatmapSummary,
} from "@/types/analytics";

// Monday first — the same order the dashboard's weekly view uses
export const DAY_NAMES = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
] as const;
export const DAY_SHORT = [
  "Sen",
  "Sel",
  "Rab",
  "Kam",
  "Jum",
  "Sab",
  "Min",
] as const;

// 0..23 — handy for rendering one column per hour
export const HOUR_INDEXES: number[] = Array.from(
  { length: 24 },
  (_, hour) => hour,
);

// Two-digit padding: 7 becomes "07"
function pad(value: number): string {
  return String(value).padStart(2, "0");
}

// "19.00" — start of an hour, the way the dashboard writes hours
export function formatHourStart(hour: number): string {
  return `${pad(hour)}.00`;
}

// "19.00–19.59" — the whole hour
export function formatHourRange(hour: number): string {
  return `${pad(hour)}.00–${pad(hour)}.59`;
}

// 7 rows (Monday first) of 24 zeros
export function emptyHeatmap(): number[][] {
  return DAY_NAMES.map(() => Array<number>(24).fill(0));
}

// Lays query rows onto the grid; rows with an impossible weekday, hour or count are ignored
export function buildHeatmap(rows: HeatmapRow[]): number[][] {
  const grid = emptyHeatmap();

  for (const row of rows) {
    const validDay = Number.isInteger(row.dow) && row.dow >= 1 && row.dow <= 7;
    const validHour =
      Number.isInteger(row.hour) && row.hour >= 0 && row.hour <= 23;
    const validCount = Number.isFinite(row.count) && row.count > 0;
    if (!validDay || !validHour || !validCount) continue;

    const dayRow = grid[row.dow - 1];
    if (!dayRow) continue;
    // Adds, so a repeated row can never silently overwrite another
    dayRow[row.hour] = (dayRow[row.hour] ?? 0) + row.count;
  }

  return grid;
}

// Totals for the card; on a tie the earliest cell (Monday first, then earliest hour) is the peak
export function summarizeHeatmap(grid: number[][]): HeatmapSummary {
  const hourly = Array<number>(24).fill(0);
  let total = 0;
  let max = 0;
  let peak: HeatmapPeak | null = null;

  for (let day = 0; day < Math.min(grid.length, DAY_NAMES.length); day++) {
    const dayRow = grid[day];
    if (!dayRow) continue;

    for (let hour = 0; hour < Math.min(dayRow.length, 24); hour++) {
      const count = dayRow[hour] ?? 0;
      if (!(count > 0)) continue;

      hourly[hour] = (hourly[hour] ?? 0) + count;
      total += count;
      if (count > max) {
        max = count;
        peak = { day, hour, count };
      }
    }
  }

  return { total, max, hourly, peak };
}

// Shading level 0..4: 0 only for an empty cell, any real activity is at least 1
export function intensityLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}
