import { describe, it, expect } from "vitest";
import {
  buildHeatmap,
  emptyHeatmap,
  formatHourRange,
  formatHourStart,
  intensityLevel,
  summarizeHeatmap,
} from "./activity-heatmap";

describe("emptyHeatmap", () => {
  it("is 7 days of 24 zero hours", () => {
    const grid = emptyHeatmap();
    expect(grid).toHaveLength(7);
    expect(grid.every((row) => row.length === 24)).toBe(true);
    expect(grid.flat().every((count) => count === 0)).toBe(true);
  });
});

describe("buildHeatmap", () => {
  it("puts ISO weekday 1 on Monday and 7 on Sunday", () => {
    const grid = buildHeatmap([
      { dow: 1, hour: 0, count: 3 },
      { dow: 7, hour: 23, count: 2 },
    ]);
    expect(grid[0]?.[0]).toBe(3);
    expect(grid[6]?.[23]).toBe(2);
  });

  it("adds repeated cells instead of overwriting", () => {
    const grid = buildHeatmap([
      { dow: 3, hour: 10, count: 2 },
      { dow: 3, hour: 10, count: 5 },
    ]);
    expect(grid[2]?.[10]).toBe(7);
  });

  it("ignores impossible rows", () => {
    const grid = buildHeatmap([
      { dow: 0, hour: 5, count: 1 },
      { dow: 8, hour: 5, count: 1 },
      { dow: 2, hour: 24, count: 1 },
      { dow: 2, hour: -1, count: 1 },
      { dow: 2, hour: 1.5, count: 1 },
      { dow: 2, hour: 5, count: Number.NaN },
      { dow: 2, hour: 5, count: 0 },
    ]);
    expect(grid.flat().every((count) => count === 0)).toBe(true);
  });
});

describe("summarizeHeatmap", () => {
  it("is empty for an empty grid", () => {
    expect(summarizeHeatmap(emptyHeatmap())).toEqual({
      total: 0,
      max: 0,
      hourly: Array(24).fill(0),
      peak: null,
    });
    expect(summarizeHeatmap([]).total).toBe(0);
  });

  it("totals, finds the busiest cell and sums each hour across weekdays", () => {
    const grid = buildHeatmap([
      { dow: 5, hour: 19, count: 8 },
      { dow: 1, hour: 19, count: 3 },
      { dow: 2, hour: 10, count: 4 },
    ]);
    const summary = summarizeHeatmap(grid);
    expect(summary.total).toBe(15);
    expect(summary.max).toBe(8);
    expect(summary.peak).toEqual({ day: 4, hour: 19, count: 8 });
    expect(summary.hourly[19]).toBe(11);
    expect(summary.hourly[10]).toBe(4);
  });

  it("breaks a tie toward the earliest cell", () => {
    const grid = buildHeatmap([
      { dow: 5, hour: 19, count: 6 },
      { dow: 2, hour: 10, count: 6 },
    ]);
    expect(summarizeHeatmap(grid).peak).toEqual({ day: 1, hour: 10, count: 6 });
  });
});

describe("intensityLevel", () => {
  it("is 0 only when there is nothing", () => {
    expect(intensityLevel(0, 5)).toBe(0);
    expect(intensityLevel(5, 0)).toBe(0);
  });

  it("is at least 1 for any real activity, even a tiny share", () => {
    expect(intensityLevel(1, 1000)).toBe(1);
  });

  it("scales up to 4 at the busiest cell", () => {
    expect(intensityLevel(1, 4)).toBe(1);
    expect(intensityLevel(2, 4)).toBe(2);
    expect(intensityLevel(3, 4)).toBe(3);
    expect(intensityLevel(4, 4)).toBe(4);
  });
});

describe("hour formatting", () => {
  it("writes hours the way the dashboard does", () => {
    expect(formatHourStart(7)).toBe("07.00");
    expect(formatHourStart(19)).toBe("19.00");
    expect(formatHourRange(0)).toBe("00.00–00.59");
    expect(formatHourRange(19)).toBe("19.00–19.59");
  });
});
