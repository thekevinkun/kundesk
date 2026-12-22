import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { staffProfiles } from "@/lib/db/schema";
import { resolveStaffAvailability } from "@/helpers/staff-availability";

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

// This person's own switch — no row counts as available (the default)
// Always scoped by BOTH org and user: nobody can read another person's row by id
export async function getStaffAvailability(
  orgId: string,
  userId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ isAvailable: staffProfiles.isAvailable })
    .from(staffProfiles)
    .where(
      and(eq(staffProfiles.orgId, orgId), eq(staffProfiles.userId, userId)),
    )
    .limit(1);

  return row?.isAvailable ?? true;
}

// Flip this person's own switch (creates the row if it does not exist yet)
// updatedAt uses the database clock, like staff_read_at, so timestamps share one clock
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
      set: { isAvailable, updatedAt: sql`now()` },
    });
}

// Org-level answer: can a handoff reach at least one person?
// The rule itself lives in resolveStaffAvailability (tested); this only fetches the two counts
export async function isAnyStaffAvailable(orgId: string): Promise<boolean> {
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      available: sql<number>`(count(*) filter (where ${staffProfiles.isAvailable}))::int`,
    })
    .from(staffProfiles)
    .where(eq(staffProfiles.orgId, orgId));

  return resolveStaffAvailability(row?.total ?? 0, row?.available ?? 0);
}

// Remove one person's row (used when their membership ends) — scoped by org AND user
export async function deleteStaffProfile(
  orgId: string,
  userId: string,
): Promise<void> {
  await db
    .delete(staffProfiles)
    .where(
      and(eq(staffProfiles.orgId, orgId), eq(staffProfiles.userId, userId)),
    );
}
