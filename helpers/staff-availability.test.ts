// Unit tests for helpers/staff-availability.ts — pure rule, no mocking

import { describe, it, expect } from "vitest";
import { resolveStaffAvailability } from "./staff-availability";

describe("resolveStaffAvailability", () => {
  it("counts an org with no rows as available, so existing orgs behave as before", () => {
    expect(resolveStaffAvailability(0, 0)).toBe(true);
  });

  it("is unavailable when rows exist and every switch is off", () => {
    expect(resolveStaffAvailability(1, 0)).toBe(false);
    expect(resolveStaffAvailability(3, 0)).toBe(false);
  });

  it("is available when at least one person is available", () => {
    expect(resolveStaffAvailability(2, 1)).toBe(true);
  });

  it("is available when everyone is available", () => {
    expect(resolveStaffAvailability(2, 2)).toBe(true);
  });

  // CHARACTERIZATION: a broken count must never block handoffs for every customer
  it("fails open on negative or non-finite numbers", () => {
    expect(resolveStaffAvailability(-1, 0)).toBe(true);
    expect(resolveStaffAvailability(Number.NaN, 0)).toBe(true);
    expect(resolveStaffAvailability(2, Number.NaN)).toBe(true);
    expect(resolveStaffAvailability(Infinity, 0)).toBe(true);
  });
});
