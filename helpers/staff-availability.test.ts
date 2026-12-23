// Unit tests for helpers/staff-availability.ts — pure rule, no mocking

import { describe, it, expect } from "vitest";
import {
  getBusinessDayStart,
  isAvailableNow,
  isOrgStaffAvailable,
  resolveStaffAvailability,
} from "./staff-availability";
import type { StaffAvailabilityRow } from "@/types/staff";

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

describe("getBusinessDayStart", () => {
  it.each([
    ["Asia/Jakarta", "2026-12-23T03:00:00.000Z", "2026-12-22T17:00:00.000Z"],
    ["Asia/Makassar", "2026-12-23T03:00:00.000Z", "2026-12-22T16:00:00.000Z"],
    ["Asia/Jayapura", "2026-12-23T03:00:00.000Z", "2026-12-22T15:00:00.000Z"],
  ])("%s starts its day at local midnight", (zone, now, expected) => {
    expect(getBusinessDayStart(new Date(now), zone).toISOString()).toBe(
      expected,
    );
  });

  it("is exactly the start of the day at local midnight, and the previous day a millisecond before", () => {
    // 17:00 UTC is midnight in Jakarta
    expect(
      getBusinessDayStart(
        new Date("2026-12-22T17:00:00.000Z"),
        "Asia/Jakarta",
      ).toISOString(),
    ).toBe("2026-12-22T17:00:00.000Z");
    expect(
      getBusinessDayStart(
        new Date("2026-12-22T16:59:59.999Z"),
        "Asia/Jakarta",
      ).toISOString(),
    ).toBe("2026-12-21T17:00:00.000Z");
  });

  it("lands correctly on a daylight-saving change day", () => {
    // New York, 8 March 2026: clocks jump at 02:00, but local midnight is still on winter time (UTC-5)
    expect(
      getBusinessDayStart(
        new Date("2026-03-08T12:00:00.000Z"),
        "America/New_York",
      ).toISOString(),
    ).toBe("2026-03-08T05:00:00.000Z");
  });

  // CHARACTERIZATION — an unknown zone name falls back to WIB instead of throwing
  it("falls back to Asia/Jakarta for an invalid timezone", () => {
    expect(
      getBusinessDayStart(
        new Date("2026-12-23T03:00:00.000Z"),
        "Not/AZone",
      ).toISOString(),
    ).toBe("2026-12-22T17:00:00.000Z");
  });
});

describe("isAvailableNow", () => {
  // 10.00 WIB on 23 December — the business day began at 17:00 UTC the evening before
  const NOW = new Date("2026-12-23T03:00:00.000Z");

  const row = (
    overrides: Partial<StaffAvailabilityRow> = {},
  ): StaffAvailabilityRow => ({
    isAvailable: false,
    availabilityChangedAt: new Date("2026-12-23T01:00:00.000Z"),
    timeZone: "Asia/Jakarta",
    ...overrides,
  });

  it("a switch that is on is available, however old", () => {
    expect(
      isAvailableNow(
        row({
          isAvailable: true,
          availabilityChangedAt: new Date("2020-01-01T00:00:00.000Z"),
        }),
        NOW,
      ),
    ).toBe(true);
  });

  it("an off set today is still off", () => {
    expect(isAvailableNow(row(), NOW)).toBe(false);
  });

  it("an off set on an earlier business day counts as available again (the daily reset)", () => {
    expect(
      isAvailableNow(
        row({ availabilityChangedAt: new Date("2026-12-22T09:00:00.000Z") }),
        NOW,
      ),
    ).toBe(true);
  });

  it("an off set exactly at the start of the day still counts as today", () => {
    expect(
      isAvailableNow(
        row({ availabilityChangedAt: new Date("2026-12-22T17:00:00.000Z") }),
        NOW,
      ),
    ).toBe(false);
  });

  it("follows the org's own timezone", () => {
    // Changed at 16:30 UTC on 22 Dec: 23.30 on the 22nd in Jakarta, but 00.30 on the 23rd in Makassar
    const changed = new Date("2026-12-22T16:30:00.000Z");

    expect(
      isAvailableNow(
        row({ availabilityChangedAt: changed, timeZone: "Asia/Jakarta" }),
        NOW,
      ),
    ).toBe(true);
    expect(
      isAvailableNow(
        row({ availabilityChangedAt: changed, timeZone: "Asia/Makassar" }),
        NOW,
      ),
    ).toBe(false);
  });
});

describe("isOrgStaffAvailable", () => {
  const NOW = new Date("2026-12-23T03:00:00.000Z");
  const TODAY = new Date("2026-12-23T01:00:00.000Z");
  const YESTERDAY = new Date("2026-12-22T09:00:00.000Z");

  const person = (
    isAvailable: boolean,
    availabilityChangedAt: Date,
  ): StaffAvailabilityRow => ({
    isAvailable,
    availabilityChangedAt,
    timeZone: "Asia/Jakarta",
  });

  it("counts an org with no rows as available", () => {
    expect(isOrgStaffAvailable([], NOW)).toBe(true);
  });

  it("is unavailable when everyone switched off today", () => {
    expect(
      isOrgStaffAvailable([person(false, TODAY), person(false, TODAY)], NOW),
    ).toBe(false);
  });

  it("is available when at least one person is on", () => {
    expect(
      isOrgStaffAvailable([person(false, TODAY), person(true, TODAY)], NOW),
    ).toBe(true);
  });

  it("is available again the next day even if nobody switched back on", () => {
    expect(
      isOrgStaffAvailable(
        [person(false, YESTERDAY), person(false, YESTERDAY)],
        NOW,
      ),
    ).toBe(true);
  });

  it("stays unavailable when the only person who is off today is the only person who exists", () => {
    expect(isOrgStaffAvailable([person(false, TODAY)], NOW)).toBe(false);
  });
});
