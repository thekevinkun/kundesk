import { describe, it, expect } from "vitest";
import { formatResponseTime, percentOf } from "./analytics-stats";

describe("percentOf", () => {
  it("rounds to one decimal", () => {
    expect(percentOf(1, 3)).toBe(33.3);
    expect(percentOf(2, 3)).toBe(66.7);
    expect(percentOf(4, 16)).toBe(25);
  });

  it("is 0 when there is no total", () => {
    expect(percentOf(0, 0)).toBe(0);
    expect(percentOf(5, 0)).toBe(0);
  });

  it("never leaves 0 to 100", () => {
    expect(percentOf(5, 3)).toBe(100);
    expect(percentOf(-1, 3)).toBe(0);
  });
});

describe("formatResponseTime", () => {
  it("shows seconds with one decimal", () => {
    expect(formatResponseTime(2140)).toBe("2.1s");
    expect(formatResponseTime(960)).toBe("1.0s");
  });

  it("is null when there is no reading", () => {
    expect(formatResponseTime(null)).toBeNull();
  });
});
