import { describe, it, expect } from "vitest";
import {
  buildDayLabels,
  alignToDays,
  countActiveDays,
  hasEnoughTrendData,
  MIN_ACTIVE_DAYS,
} from "./trend-series";

describe("buildDayLabels", () => {
  it("lists the last days oldest first, ending today", () => {
    expect(buildDayLabels(new Date(2026, 11, 8), 3)).toEqual([
      "06/12",
      "07/12",
      "08/12",
    ]);
  });

  it("crosses a month and year boundary correctly", () => {
    expect(buildDayLabels(new Date(2027, 0, 2), 4)).toEqual([
      "30/12",
      "31/12",
      "01/01",
      "02/01",
    ]);
  });

  it("handles a 30-day window", () => {
    const labels = buildDayLabels(new Date(2026, 11, 8), 30);
    expect(labels).toHaveLength(30);
    expect(labels[0]).toBe("09/11");
    expect(labels[29]).toBe("08/12");
  });

  it("returns nothing for a bad window", () => {
    expect(buildDayLabels(new Date(2026, 11, 8), 0)).toEqual([]);
    expect(buildDayLabels(new Date(2026, 11, 8), -3)).toEqual([]);
    expect(buildDayLabels(new Date(2026, 11, 8), 2.5)).toEqual([]);
  });
});

describe("alignToDays", () => {
  const labels = ["06/12", "07/12", "08/12"];

  it("fills missing days with the empty row", () => {
    const rows = [{ date: "07/12", count: 5 }];
    expect(alignToDays(rows, labels, (date) => ({ date, count: 0 }))).toEqual([
      { date: "06/12", count: 0 },
      { date: "07/12", count: 5 },
      { date: "08/12", count: 0 },
    ]);
  });

  it("drops rows outside the window", () => {
    const rows = [
      { date: "01/12", count: 9 },
      { date: "08/12", count: 2 },
    ];
    const result = alignToDays(rows, labels, (date) => ({ date, count: 0 }));
    expect(result.map((r) => r.date)).toEqual(labels);
    expect(result[2]?.count).toBe(2);
  });

  it("keeps real readings and uses null for days without one", () => {
    const rows: { date: string; avgMs: number | null }[] = [
      { date: "07/12", avgMs: 2100 },
    ];
    expect(
      alignToDays(rows, labels, (date) => ({ date, avgMs: null })),
    ).toEqual([
      { date: "06/12", avgMs: null },
      { date: "07/12", avgMs: 2100 },
      { date: "08/12", avgMs: null },
    ]);
  });

  it("returns an empty list when there are no labels", () => {
    expect(
      alignToDays([{ date: "07/12", count: 1 }], [], (d) => ({
        date: d,
        count: 0,
      })),
    ).toEqual([]);
  });
});

describe("countActiveDays and hasEnoughTrendData", () => {
  it("ignores null and zero", () => {
    expect(countActiveDays([null, 0, 3, 5, null])).toBe(2);
  });

  it("needs the minimum number of active days", () => {
    expect(hasEnoughTrendData([1, 2])).toBe(false);
    expect(hasEnoughTrendData(Array(MIN_ACTIVE_DAYS).fill(1))).toBe(true);
  });

  it("is false for an empty series", () => {
    expect(hasEnoughTrendData([])).toBe(false);
  });
});
