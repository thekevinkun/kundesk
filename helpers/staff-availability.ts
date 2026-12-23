// Pure rules for "can a customer be handed to a person right now?"
// Kept separate from the SQL so the rules are unit tested (there are no SQL-level tests)

import { DEFAULT_TIMEZONE } from "@/helpers/format";
import type { StaffAvailabilityRow } from "@/types/staff";

// total = rows in staff_profiles for the org, available = rows that count as available right now
export function resolveStaffAvailability(
  total: number,
  available: number,
): boolean {
  // Fail open on junk numbers — a broken count must never silently block every handoff
  if (!Number.isFinite(total) || !Number.isFinite(available)) return true;

  // No rows at all = nobody has used the switch yet, so every org behaves as before this feature
  if (total <= 0) return true;

  // Rows exist: the org is unavailable only when EVERY row is switched off
  return available > 0;
}

// A zone name Intl does not know would throw — callers fall back to the default instead
function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

// The wall-clock parts of an instant in a timezone
function getLocalParts(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    // h23 keeps midnight as 0, not 24
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(instant);
  const read = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

// How far the timezone's wall clock is ahead of UTC at an instant, in milliseconds
function getOffsetMs(instant: Date, timeZone: string): number {
  const p = getLocalParts(instant, timeZone);
  const wallAsUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  // The wall clock only has whole seconds, so drop the milliseconds of the instant too
  return wallAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

// The instant (UTC) at which the current business day began in the given timezone
export function getBusinessDayStart(now: Date, timeZone: string): Date {
  const zone = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const p = getLocalParts(now, zone);
  // Local midnight, written as if it were UTC
  const midnightAsUtc = Date.UTC(p.year, p.month - 1, p.day);
  // Two passes, so a zone whose offset changes around midnight (daylight saving) still lands correctly
  const first = midnightAsUtc - getOffsetMs(new Date(midnightAsUtc), zone);
  return new Date(midnightAsUtc - getOffsetMs(new Date(first), zone));
}

// Does this person count as available right now?
export function isAvailableNow(row: StaffAvailabilityRow, now: Date): boolean {
  // A switch that is on is on
  if (row.isAvailable) return true;

  // An "off" lasts until the business day changes, then the person counts as available again
  // (a change made exactly at the start of the day still counts as made today)
  return (
    row.availabilityChangedAt.getTime() <
    getBusinessDayStart(now, row.timeZone).getTime()
  );
}

// Org-level answer from every row of the org
export function isOrgStaffAvailable(
  rows: StaffAvailabilityRow[],
  now: Date,
): boolean {
  const available = rows.filter((row) => isAvailableNow(row, now)).length;
  return resolveStaffAvailability(rows.length, available);
}
