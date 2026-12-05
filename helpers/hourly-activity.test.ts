import { describe, expect, it } from "vitest";
import { PLAN_LIMITS } from "@/types/billing";
import {
  canViewHourlyActivity,
  describeHour,
  formatHour,
  formatHourRange,
  getPeakHourIndex,
  getPeriodShares,
  hourIndexFromPosition,
  moveHourIndex,
} from "@/helpers/hourly-activity";

describe("canViewHourlyActivity", () => {
  it("follows the real plan table for admins", () => {
    for (const plan of ["free", "starter", "pro"] as const) {
      expect(canViewHourlyActivity(true, plan)).toBe(
        PLAN_LIMITS[plan].analytics,
      );
    }
  });

  it("never allows a member, on any plan", () => {
    for (const plan of ["free", "starter", "pro"] as const) {
      expect(canViewHourlyActivity(false, plan)).toBe(false);
    }
  });
});

describe("formatHour and formatHourRange", () => {
  it("pads to two digits in the 24-hour Indonesian style", () => {
    expect(formatHour(0)).toBe("00.00");
    expect(formatHour(19)).toBe("19.00");
    expect(formatHourRange(7)).toBe("07.00–07.59");
    expect(formatHourRange(23)).toBe("23.00–23.59");
  });

  it("clamps an impossible hour instead of printing nonsense", () => {
    expect(formatHour(99)).toBe("23.00");
    expect(formatHour(-1)).toBe("00.00");
    expect(formatHour(Number.NaN)).toBe("00.00");
  });
});

describe("getPeakHourIndex", () => {
  it("returns null when nothing was ever sent", () => {
    expect(getPeakHourIndex(Array(24).fill(0))).toBeNull();
    expect(getPeakHourIndex([])).toBeNull();
  });

  it("finds the busiest hour", () => {
    const hours = Array(24).fill(0);
    hours[19] = 42;
    hours[8] = 10;
    expect(getPeakHourIndex(hours)).toBe(19);
  });

  it("lets the earliest hour win a tie", () => {
    const hours = Array(24).fill(0);
    hours[6] = 5;
    hours[18] = 5;
    expect(getPeakHourIndex(hours)).toBe(6);
  });
});

describe("getPeriodShares", () => {
  const periods = [
    { label: "Dini Hari", start: 0, end: 5 },
    { label: "Pagi", start: 6, end: 11 },
    { label: "Siang", start: 12, end: 17 },
    { label: "Malam", start: 18, end: 23 },
  ];

  it("splits the messages by stretch of the day", () => {
    const hours = Array(24).fill(0);
    hours[9] = 30;
    hours[13] = 10;
    hours[20] = 60;
    expect(getPeriodShares(hours, periods)).toEqual([
      { label: "Dini Hari", count: 0, percent: 0 },
      { label: "Pagi", count: 30, percent: 30 },
      { label: "Siang", count: 10, percent: 10 },
      { label: "Malam", count: 60, percent: 60 },
    ]);
  });

  it("rounds each share on its own, like the Analytics chips", () => {
    const hours = Array(24).fill(0);
    hours[1] = 1;
    hours[8] = 1;
    hours[14] = 1;
    const percents = getPeriodShares(hours, periods).map((p) => p.percent);
    expect(percents).toEqual([33, 33, 33, 0]);
  });

  it("is all zeros when there are no messages", () => {
    expect(
      getPeriodShares(Array(24).fill(0), periods).every((p) => p.percent === 0),
    ).toBe(true);
  });
});

describe("hourIndexFromPosition", () => {
  it("splits the strip into equal columns", () => {
    // 240 px wide, 24 hours: 10 px each
    expect(hourIndexFromPosition(0, 240)).toBe(0);
    expect(hourIndexFromPosition(9, 240)).toBe(0);
    expect(hourIndexFromPosition(10, 240)).toBe(1);
    expect(hourIndexFromPosition(125, 240)).toBe(12);
    expect(hourIndexFromPosition(239, 240)).toBe(23);
  });

  it("clamps a pointer outside the strip", () => {
    expect(hourIndexFromPosition(-5, 240)).toBe(0);
    expect(hourIndexFromPosition(240, 240)).toBe(23);
    expect(hourIndexFromPosition(900, 240)).toBe(23);
  });

  it("does not divide by a zero width", () => {
    expect(hourIndexFromPosition(10, 0)).toBe(0);
  });
});

describe("moveHourIndex", () => {
  it("steps one hour with the arrow keys", () => {
    expect(moveHourIndex(5, "ArrowRight")).toBe(6);
    expect(moveHourIndex(5, "ArrowUp")).toBe(6);
    expect(moveHourIndex(5, "ArrowLeft")).toBe(4);
    expect(moveHourIndex(5, "ArrowDown")).toBe(4);
  });

  it("stops at the ends instead of wrapping", () => {
    expect(moveHourIndex(23, "ArrowRight")).toBe(23);
    expect(moveHourIndex(0, "ArrowLeft")).toBe(0);
  });

  it("jumps to the ends with Home and End", () => {
    expect(moveHourIndex(12, "Home")).toBe(0);
    expect(moveHourIndex(12, "End")).toBe(23);
  });

  it("ignores every other key", () => {
    expect(moveHourIndex(5, "Tab")).toBeNull();
    expect(moveHourIndex(5, "a")).toBeNull();
  });
});

describe("describeHour", () => {
  it("names the hour and its count", () => {
    expect(describeHour(7, 12, false)).toBe("07.00–07.59 · 12 pesan");
  });

  it("marks the busiest hour", () => {
    expect(describeHour(19, 42, true)).toBe(
      "Jam tersibuk · 19.00–19.59 · 42 pesan",
    );
  });
});
