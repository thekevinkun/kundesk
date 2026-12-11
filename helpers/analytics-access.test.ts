import { describe, it, expect } from "vitest";
import { getAnalyticsAccess, normalizePlan } from "./analytics-access";

describe("normalizePlan", () => {
  it("keeps the three real plans", () => {
    expect(normalizePlan("free")).toBe("free");
    expect(normalizePlan("starter")).toBe("starter");
    expect(normalizePlan("pro")).toBe("pro");
  });

  it("degrades missing or unexpected values to free", () => {
    expect(normalizePlan(null)).toBe("free");
    expect(normalizePlan(undefined)).toBe("free");
    expect(normalizePlan("enterprise")).toBe("free");
    expect(normalizePlan("")).toBe("free");
  });

  // CHARACTERIZATION: matching is exact, so a corrupted "PRO" degrades to free (the safe side)
  it("is case-sensitive", () => {
    expect(normalizePlan("PRO")).toBe("free");
  });
});

describe("getAnalyticsAccess", () => {
  it("locks every gated card and the comparison on Free", () => {
    expect(getAnalyticsAccess("free")).toEqual({
      handoffDetail: false,
      topics: false,
      peakHours: false,
      comparison: false,
    });
  });

  it("unlocks everything on Starter and Pro", () => {
    const open = {
      handoffDetail: true,
      topics: true,
      peakHours: true,
      comparison: true,
    };
    expect(getAnalyticsAccess("starter")).toEqual(open);
    expect(getAnalyticsAccess("pro")).toEqual(open);
  });
});
