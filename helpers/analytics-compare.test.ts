import { describe, it, expect } from "vitest";
import {
  canCompareMessageWindows,
  compareCounts,
  compareDurations,
  compareRates,
} from "./analytics-compare";

describe("compareCounts", () => {
  it("shows a neutral percent change", () => {
    expect(compareCounts(12, 10)).toEqual({
      text: "+20%",
      direction: "up",
      tone: "neutral",
    });
    expect(compareCounts(8, 10)).toEqual({
      text: "−20%",
      direction: "down",
      tone: "neutral",
    });
  });

  it("is flat when nothing changed", () => {
    expect(compareCounts(10, 10)).toEqual({
      text: "0%",
      direction: "flat",
      tone: "neutral",
    });
  });

  it("has nothing to compare against when the previous window was empty", () => {
    expect(compareCounts(5, 0)).toBeNull();
  });
});

describe("compareDurations", () => {
  it("treats a faster response as good", () => {
    expect(compareDurations(2100, 3000)).toEqual({
      text: "−30%",
      direction: "down",
      tone: "good",
    });
  });

  it("treats a slower response as bad", () => {
    expect(compareDurations(3300, 3000)).toEqual({
      text: "+10%",
      direction: "up",
      tone: "bad",
    });
  });

  it("needs a reading on both sides", () => {
    expect(compareDurations(null, 3000)).toBeNull();
    expect(compareDurations(2000, null)).toBeNull();
    expect(compareDurations(2000, 0)).toBeNull();
  });
});

describe("compareRates", () => {
  it("treats a higher handoff rate as bad", () => {
    expect(compareRates(30, 20, 10, 10, false)).toEqual({
      text: "+10 poin",
      direction: "up",
      tone: "bad",
    });
  });

  it("treats a lower handoff rate as good", () => {
    expect(compareRates(20, 30, 10, 10, false)).toEqual({
      text: "−10 poin",
      direction: "down",
      tone: "good",
    });
  });

  it("treats a higher resolution rate as good", () => {
    expect(compareRates(75, 70, 10, 10, true)).toEqual({
      text: "+5 poin",
      direction: "up",
      tone: "good",
    });
  });

  it("uses a decimal comma", () => {
    expect(compareRates(33.3, 25, 10, 10, true)?.text).toBe("+8,3 poin");
  });

  it("is flat when the rate did not move", () => {
    expect(compareRates(25, 25, 10, 10, false)).toEqual({
      text: "0 poin",
      direction: "flat",
      tone: "neutral",
    });
  });

  it("hides the change when either window has too few conversations", () => {
    expect(compareRates(50, 10, 4, 10, false)).toBeNull();
    expect(compareRates(50, 10, 10, 4, false)).toBeNull();
    expect(compareRates(50, 10, 5, 5, false)).not.toBeNull();
  });
});

describe("canCompareMessageWindows", () => {
  it("fits two windows inside the message retention", () => {
    expect(canCompareMessageWindows(7)).toBe(true);
    expect(canCompareMessageWindows(30)).toBe(true);
    expect(canCompareMessageWindows(90)).toBe(false);
  });
});
