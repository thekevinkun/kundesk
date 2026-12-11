import { describe, it, expect } from "vitest";
import { getAllowedRanges, resolveRange } from "./analytics-range";

describe("getAllowedRanges", () => {
  it("grows with the plan", () => {
    expect(getAllowedRanges("free")).toEqual([7]);
    expect(getAllowedRanges("starter")).toEqual([7, 30]);
    expect(getAllowedRanges("pro")).toEqual([7, 30, 90]);
  });
});

describe("resolveRange", () => {
  it("defaults to the largest allowed range up to 30", () => {
    expect(resolveRange(undefined, "free")).toBe(7);
    expect(resolveRange(undefined, "starter")).toBe(30);
    expect(resolveRange(undefined, "pro")).toBe(30);
  });

  it("uses a requested range the plan allows", () => {
    expect(resolveRange("7", "starter")).toBe(7);
    expect(resolveRange("90", "pro")).toBe(90);
  });

  it("clamps a real range above the plan to the plan's longest", () => {
    expect(resolveRange("90", "free")).toBe(7);
    expect(resolveRange("30", "free")).toBe(7);
    expect(resolveRange("90", "starter")).toBe(30);
  });

  it("falls back for anything that is not an offered range", () => {
    expect(resolveRange("abc", "pro")).toBe(30);
    expect(resolveRange("", "pro")).toBe(30);
    expect(resolveRange("7.5", "pro")).toBe(30);
    expect(resolveRange("-7", "pro")).toBe(30);
    expect(resolveRange("14", "pro")).toBe(30);
    expect(resolveRange("365", "pro")).toBe(30);
  });

  it("reads the first value of a repeated parameter", () => {
    expect(resolveRange(["7", "90"], "pro")).toBe(7);
    expect(resolveRange([], "pro")).toBe(30);
  });
});
