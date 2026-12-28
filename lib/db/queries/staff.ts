import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { orgs, staffProfiles } from "@/lib/db/schema";
import {
  isAvailableNow,
  isOrgStaffAvailable,
} from "@/helpers/staff-availability";

// Make sure this person has a row — never touches the switch of an existing row
// Called when someone opens the dashboard, so "no row" means "never opened it"
export async function ensureStaffProfile(
  orgId: string,
  userId: string,
): Promise<void> {
  await db
    .insert(staffProfiles)
    .values({ orgId, userId })
    .onConflictDoNothing({
      target: [staffProfiles.orgId, staffProfiles.userId],
    });
}

// This person's own switch as it counts RIGHT NOW — no row counts as available (the default),
// and an "off" from an earlier business day counts as available again (the daily reset)
// Always scoped by BOTH org and user: nobody can read another person's row by id
export async function getStaffAvailability(
  orgId: string,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({
      isAvailable: staffProfiles.isAvailable,
      availabilityChangedAt: staffProfiles.availabilityChangedAt,
      timeZone: orgs.timezone,
    })
    .from(staffProfiles)
    .innerJoin(orgs, eq(orgs.id, staffProfiles.orgId))
    .where(
      and(eq(staffProfiles.orgId, orgId), eq(staffProfiles.userId, userId)),
    )
    .limit(1);

  if (!row) return true;
  return isAvailableNow(row, new Date());
}

// Flip this person's own switch (creates the row if it does not exist yet)
// Both timestamps use the database clock, so they share one clock with the rest of the app
export async function setStaffAvailability(
  orgId: string,
  userId: string,
  isAvailable: boolean,
): Promise<void> {
  await db
    .insert(staffProfiles)
    .values({ orgId, userId, isAvailable })
    .onConflictDoUpdate({
      target: [staffProfiles.orgId, staffProfiles.userId],
      set: {
        isAvailable,
        availabilityChangedAt: sql`now()`,
        updatedAt: sql`now()`,
      },
    });
}

// Org-level answer: can a handoff reach at least one person right now?
// The rule itself lives in isOrgStaffAvailable (tested); this only fetches the org's rows
// A team has at most 50 members, so reading them all is cheap
export async function isAnyStaffAvailable(orgId: string): Promise<boolean> {
  const rows = await db
    .select({
      isAvailable: staffProfiles.isAvailable,
      availabilityChangedAt: staffProfiles.availabilityChangedAt,
      timeZone: orgs.timezone,
    })
    .from(staffProfiles)
    .innerJoin(orgs, eq(orgs.id, staffProfiles.orgId))
    .where(eq(staffProfiles.orgId, orgId));

  return isOrgStaffAvailable(rows, new Date());
}

// Is anyone OTHER than this person able to take a chat right now?
export async function isAnyOtherStaffAvailable(
  orgId: string,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .select({
      userId: staffProfiles.userId,
      isAvailable: staffProfiles.isAvailable,
      availabilityChangedAt: staffProfiles.availabilityChangedAt,
      timeZone: orgs.timezone,
    })
    .from(staffProfiles)
    .innerJoin(orgs, eq(orgs.id, staffProfiles.orgId))
    .where(eq(staffProfiles.orgId, orgId));

  const now = new Date();
  return rows.some((row) => row.userId !== userId && isAvailableNow(row, now));
}
