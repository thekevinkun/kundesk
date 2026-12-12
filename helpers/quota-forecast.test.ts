import { describe, it, expect } from "vitest";
import {
  forecastQuota,
  formatForecastDate,
  getQuotaPeriod,
} from "./quota-forecast";

// A 31-day period: 1 Dec to 1 Jan (UTC)
const start = new Date("2026-12-01T00:00:00.000Z");
const end = new Date("2027-01-01T00:00:00.000Z");

// Ten days into the period
const day10 = new Date("2026-12-11T00:00:00.000Z");

describe("forecastQuota", () => {
  it("says when the quota runs out at the current pace", () => {
    expect(
      forecastQuota({
        used: 50,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: day10,
      }),
    ).toEqual({
      kind: "will-run-out",
      dailyPace: 5,
      projected: 155,
      runsOutAt: new Date("2026-12-21T00:00:00.000Z"),
      daysLeft: 10,
    });
  });

  it("counts a started day as a day left", () => {
    const result = forecastQuota({
      used: 50,
      limit: 100,
      periodStart: start,
      periodEnd: end,
      now: new Date("2026-12-11T12:00:00.000Z"),
    });
    expect(result.kind).toBe("will-run-out");
    if (result.kind === "will-run-out") expect(result.daysLeft).toBe(11);
  });

  it("is on track when the pace stays under the limit", () => {
    expect(
      forecastQuota({
        used: 20,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: day10,
      }),
    ).toEqual({ kind: "on-track", dailyPace: 2, projected: 62 });
  });

  it("is on track when the limit would be reached exactly at the reset", () => {
    expect(
      forecastQuota({
        used: 20,
        limit: 62,
        periodStart: start,
        periodEnd: end,
        now: day10,
      }).kind,
    ).toBe("on-track");
  });

  it("is full when the quota is used up, even early in the period or with bad dates", () => {
    expect(
      forecastQuota({
        used: 100,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: day10,
      }),
    ).toEqual({ kind: "full" });
    expect(
      forecastQuota({
        used: 120,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: new Date("2026-12-02T00:00:00.000Z"),
      }),
    ).toEqual({ kind: "full" });
    expect(
      forecastQuota({
        used: 100,
        limit: 100,
        periodStart: new Date("nope"),
        periodEnd: end,
        now: day10,
      }),
    ).toEqual({ kind: "full" });
  });

  it("claims nothing right after a month change, before the reset cron has run", () => {
    // Last month's counter is still there: 500 of 100 must NOT read as "full"
    expect(
      forecastQuota({
        used: 500,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: new Date("2026-12-01T01:00:00.000Z"),
      }),
    ).toEqual({ kind: "too-early" });
    expect(
      forecastQuota({
        used: 500,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: new Date("2026-12-01T02:59:00.000Z"),
      }),
    ).toEqual({ kind: "too-early" });
  });

  it("trusts the counter again once the grace period is over", () => {
    expect(
      forecastQuota({
        used: 500,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: new Date("2026-12-01T03:00:00.000Z"),
      }),
    ).toEqual({ kind: "full" });
  });

  it("has no forecast without a limit", () => {
    expect(
      forecastQuota({
        used: 5,
        limit: 0,
        periodStart: start,
        periodEnd: end,
        now: day10,
      }),
    ).toEqual({ kind: "no-limit" });
    expect(
      forecastQuota({
        used: 5,
        limit: -1,
        periodStart: start,
        periodEnd: end,
        now: day10,
      }),
    ).toEqual({ kind: "no-limit" });
  });

  it("is too early under three days into the period", () => {
    expect(
      forecastQuota({
        used: 30,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: new Date("2026-12-03T00:00:00.000Z"),
      }),
    ).toEqual({ kind: "too-early" });
  });

  it("is too early under ten messages", () => {
    expect(
      forecastQuota({
        used: 9,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: day10,
      }),
    ).toEqual({ kind: "too-early" });
  });

  it("forecasts from exactly three days and ten messages", () => {
    expect(
      forecastQuota({
        used: 10,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: new Date("2026-12-04T00:00:00.000Z"),
      }).kind,
    ).toBe("will-run-out");
  });

  it("is unknown for unusable dates", () => {
    expect(
      forecastQuota({
        used: 20,
        limit: 100,
        periodStart: end,
        periodEnd: start,
        now: day10,
      }),
    ).toEqual({ kind: "unknown" });
    expect(
      forecastQuota({
        used: 20,
        limit: 100,
        periodStart: start,
        periodEnd: start,
        now: day10,
      }),
    ).toEqual({ kind: "unknown" });
    expect(
      forecastQuota({
        used: 20,
        limit: 100,
        periodStart: start,
        periodEnd: end,
        now: new Date("2026-11-30T00:00:00.000Z"),
      }),
    ).toEqual({ kind: "unknown" });
    expect(
      forecastQuota({
        used: 20,
        limit: 100,
        periodStart: new Date("nope"),
        periodEnd: end,
        now: day10,
      }),
    ).toEqual({ kind: "unknown" });
  });
});

describe("getQuotaPeriod", () => {
  it("is the UTC calendar month", () => {
    expect(getQuotaPeriod(new Date("2026-12-12T09:30:00.000Z"))).toEqual({
      start: new Date("2026-12-01T00:00:00.000Z"),
      end: new Date("2027-01-01T00:00:00.000Z"),
    });
  });

  it("starts a new period exactly at the reset moment", () => {
    expect(getQuotaPeriod(new Date("2027-01-01T00:00:00.000Z"))).toEqual({
      start: new Date("2027-01-01T00:00:00.000Z"),
      end: new Date("2027-02-01T00:00:00.000Z"),
    });
  });

  it("stays in the old period one millisecond before the reset", () => {
    expect(getQuotaPeriod(new Date("2026-12-31T23:59:59.999Z")).end).toEqual(
      new Date("2027-01-01T00:00:00.000Z"),
    );
  });

  it("handles a leap-year February", () => {
    expect(getQuotaPeriod(new Date("2028-02-15T00:00:00.000Z"))).toEqual({
      start: new Date("2028-02-01T00:00:00.000Z"),
      end: new Date("2028-03-01T00:00:00.000Z"),
    });
  });
});

describe("formatForecastDate", () => {
  it("writes a day and an Indonesian month abbreviation", () => {
    expect(
      formatForecastDate(new Date("2026-12-21T00:00:00.000Z"), "UTC"),
    ).toBe("21 Des");
    expect(
      formatForecastDate(new Date("2027-01-01T00:00:00.000Z"), "UTC"),
    ).toBe("1 Jan");
    expect(
      formatForecastDate(new Date("2026-05-09T00:00:00.000Z"), "UTC"),
    ).toBe("9 Mei");
    expect(
      formatForecastDate(new Date("2026-08-17T00:00:00.000Z"), "UTC"),
    ).toBe("17 Agu");
  });

  it("uses the business timezone, not the server's", () => {
    const instant = new Date("2026-12-20T17:00:00.000Z");
    expect(formatForecastDate(instant, "UTC")).toBe("20 Des");
    expect(formatForecastDate(instant, "Asia/Makassar")).toBe("21 Des");
  });

  it("is empty for an invalid date", () => {
    expect(formatForecastDate(new Date("nope"), "UTC")).toBe("");
  });
});
