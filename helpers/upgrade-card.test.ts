import { describe, it, expect } from "vitest";
import { shouldShowUpgradeCard } from "./upgrade-card";

describe("shouldShowUpgradeCard", () => {
  it("shows for an admin on Free", () => {
    expect(shouldShowUpgradeCard(true, "free")).toBe(true);
  });

  it("shows for an admin on Starter", () => {
    expect(shouldShowUpgradeCard(true, "starter")).toBe(true);
  });

  it("hides for an admin on Pro", () => {
    expect(shouldShowUpgradeCard(true, "pro")).toBe(false);
  });

  it("hides for a member on every plan", () => {
    expect(shouldShowUpgradeCard(false, "free")).toBe(false);
    expect(shouldShowUpgradeCard(false, "starter")).toBe(false);
    expect(shouldShowUpgradeCard(false, "pro")).toBe(false);
  });
});
