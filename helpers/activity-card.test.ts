import { describe, expect, it } from "vitest";
import {
  MIN_BAR_PERCENT,
  barHeightPercent,
  clampDayIndex,
  describeDay,
  getWeekSummary,
  mondayIndex,
} from "@/helpers/activity-card";

describe("mondayIndex", () => {
  it("maps JavaScript days to a Monday-first week", () => {
    expect(mondayIndex(1)).toBe(0); // Monday
    expect(mondayIndex(3)).toBe(2); // Wednesday
    expect(mondayIndex(6)).toBe(5); // Saturday
    expect(mondayIndex(0)).toBe(6); // Sunday
  });
});

describe("clampDayIndex", () => {
  it("keeps valid indexes and clamps the rest", () => {
    expect(clampDayIndex(3, 7)).toBe(3);
    expect(clampDayIndex(-2, 7)).toBe(0);
    expect(clampDayIndex(9, 7)).toBe(6);
  });

  it("falls back to the first day for non-integers or an empty list", () => {
    expect(clampDayIndex(Number.NaN, 7)).toBe(0);
    expect(clampDayIndex(2.5, 7)).toBe(0);
    expect(clampDayIndex(3, 0)).toBe(0);
  });
});

describe("barHeightPercent", () => {
  it("scales against the tallest bar", () => {
    expect(barHeightPercent(10, 10)).toBe(100);
    expect(barHeightPercent(5, 10)).toBe(50);
  });

  it("never drops below the stub, even for zero", () => {
    expect(barHeightPercent(0, 10)).toBe(MIN_BAR_PERCENT);
    expect(barHeightPercent(0, 0)).toBe(MIN_BAR_PERCENT);
    expect(barHeightPercent(5, 0)).toBe(MIN_BAR_PERCENT);
  });

  it("never exceeds 100", () => {
    expect(barHeightPercent(20, 10)).toBe(100);
  });
});

describe("getWeekSummary", () => {
  it("averages over the days that have started, not over seven", () => {
    // Wednesday (index 2): three days have started
    const summary = getWeekSummary([6, 6, 5, 0, 0, 0, 0], 2);
    expect(summary).toEqual({
      total: 17,
      elapsedDays: 3,
      averagePerDay: 6,
      maxCount: 6,
    });
  });

  it("counts Monday as one day and Sunday as seven", () => {
    expect(getWeekSummary([4, 0, 0, 0, 0, 0, 0], 0).elapsedDays).toBe(1);
    expect(getWeekSummary([1, 1, 1, 1, 1, 1, 1], 6).elapsedDays).toBe(7);
  });

  it("rounds the average", () => {
    expect(getWeekSummary([2, 1, 0, 0, 0, 0, 0], 1).averagePerDay).toBe(2);
  });

  it("is all zeros for an empty week", () => {
    expect(getWeekSummary([0, 0, 0, 0, 0, 0, 0], 3)).toEqual({
      total: 0,
      elapsedDays: 4,
      averagePerDay: 0,
      maxCount: 0,
    });
  });

  it("does not break on an empty list or a wild index", () => {
    expect(getWeekSummary([], 3)).toEqual({
      total: 0,
      elapsedDays: 1,
      averagePerDay: 0,
      maxCount: 0,
    });
    expect(getWeekSummary([1, 1, 1, 1, 1, 1, 1], 99).elapsedDays).toBe(7);
  });
});

describe("describeDay", () => {
  it("names today with its weekday", () => {
    expect(describeDay(2, 12, 2)).toBe("Hari ini (Rabu) · 12 pesan");
  });

  it("names other days plainly", () => {
    expect(describeDay(0, 3, 2)).toBe("Senin · 3 pesan");
    expect(describeDay(6, 0, 2)).toBe("Minggu · 0 pesan");
  });

  it("clamps an out-of-range index instead of printing nothing", () => {
    expect(describeDay(99, 1, 0)).toBe("Minggu · 1 pesan");
  });
});
