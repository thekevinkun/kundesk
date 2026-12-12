import type { QuotaForecast } from "@/types/analytics";

// Time units in milliseconds
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// A pace needs at least this much of the period behind it ...
export const MIN_FORECAST_DAYS = 3;
// ... and at least this many messages, otherwise one busy afternoon becomes a "trend"
export const MIN_FORECAST_USED = 10;

// The monthly reset cron runs at 00:00 UTC but can start up to an hour late on Vercel Hobby,
// and until it runs the counter still holds LAST month's number. For this long after a month
// change no forecast (and no "full") is claimed.
export const RESET_GRACE_HOURS = 3;

// Month names the way the rest of the product writes them
const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

// The quota period: from the last monthly reset to the next one (the 1st, 00:00 UTC —
// the same moment as the cron in vercel.json, whatever the org's timezone)
export function getQuotaPeriod(now: Date): { start: Date; end: Date } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return {
    start: new Date(Date.UTC(year, month, 1)),
    // Month 12 rolls over into January of the next year by itself
    end: new Date(Date.UTC(year, month + 1, 1)),
  };
}

// "21 Des" — a day and month in the given timezone, "" for an invalid date
export function formatForecastDate(date: Date, timeZone: string): string {
  if (!Number.isFinite(date.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "numeric",
    timeZone,
  }).formatToParts(date);

  const day = parts.find((part) => part.type === "day")?.value;
  const monthNumber = Number(
    parts.find((part) => part.type === "month")?.value,
  );
  const monthName = MONTH_NAMES[monthNumber - 1];

  if (!day || !monthName) return "";
  return `${day} ${monthName}`;
}

interface QuotaForecastInput {
  // Customer messages counted so far in this period
  used: number;
  // Messages the plan allows per period
  limit: number;
  // When the counter last went back to zero
  periodStart: Date;
  // When it next goes back to zero
  periodEnd: Date;
  // The current moment (a parameter so tests control it)
  now: Date;
}

// Projects the current pace over the rest of the period
export function forecastQuota(input: QuotaForecastInput): QuotaForecast {
  const { used, limit, periodStart, periodEnd, now } = input;

  // No usable limit — nothing to run out of
  if (!(limit > 0)) return { kind: "no-limit" };

  const start = periodStart.getTime();
  const end = periodEnd.getTime();
  const current = now.getTime();

  // Dates that can describe a real period
  const validDates =
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    Number.isFinite(current) &&
    end > start;

  // Just after a month change the counter may not be reset yet: say nothing
  if (
    validDates &&
    current >= start &&
    current - start < RESET_GRACE_HOURS * HOUR_MS
  ) {
    return { kind: "too-early" };
  }

  // Already used up: true whatever the dates say
  if (used >= limit) return { kind: "full" };

  // Unusable dates (NaN, end before start, a clock before the period began)
  if (!validDates || current < start) return { kind: "unknown" };

  const elapsedDays = (current - start) / DAY_MS;

  // Not enough time or messages behind the numbers to say anything fair
  if (elapsedDays < MIN_FORECAST_DAYS || used < MIN_FORECAST_USED) {
    return { kind: "too-early" };
  }

  const periodDays = (end - start) / DAY_MS;
  // Messages per day so far, unrounded for the math
  const pace = used / elapsedDays;
  // Rounded only for display
  const dailyPace = Math.round(pace * 10) / 10;
  const projected = Math.round(pace * periodDays);

  // The moment the limit is reached if the pace holds
  const runsOutMs = start + (limit / pace) * DAY_MS;

  // Reached on or after the reset means the quota survives this period
  if (runsOutMs >= end) return { kind: "on-track", dailyPace, projected };

  return {
    kind: "will-run-out",
    dailyPace,
    projected,
    runsOutAt: new Date(runsOutMs),
    // Whole days from now, counting a started day as a day
    daysLeft: Math.max(0, Math.ceil((runsOutMs - current) / DAY_MS)),
  };
}
