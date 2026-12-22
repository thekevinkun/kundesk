"use server";

import * as Sentry from "@sentry/nextjs";
import { z } from "zod/v4";
import { requireOrg } from "@/lib/auth";
import {
  ensureStaffProfile,
  getStaffAvailability,
  setStaffAvailability,
} from "@/lib/db/queries/staff";
import type { StaffAvailabilityResult } from "@/types/staff";

// The only thing a client may send: the new value of THEIR OWN switch
// No org id and no user id — both always come from the session
const availabilitySchema = z.boolean();

// Reads the signed-in person's own switch.
// Also creates their row on the first call, so "has this person ever opened the dashboard"
// is recorded; ensureStaffProfile never changes an existing switch
export async function getMyStaffAvailabilityAction(): Promise<StaffAvailabilityResult> {
  try {
    const { orgId, userId } = await requireOrg();
    await ensureStaffProfile(orgId, userId);
    const isAvailable = await getStaffAvailability(orgId, userId);
    return { ok: true, isAvailable };
  } catch (err) {
    console.error("[staff] Failed to load availability:", err);
    Sentry.captureException(err, { tags: { area: "staff-availability" } });
    return { ok: false, error: "Gagal memuat status ketersediaan" };
  }
}

// Changes the signed-in person's own switch — nobody can change someone else's, not even an admin
export async function setMyStaffAvailabilityAction(
  raw: unknown,
): Promise<StaffAvailabilityResult> {
  // Validate before touching auth or the database
  const parsed = availabilitySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Nilai tidak valid" };
  }

  try {
    const { orgId, userId } = await requireOrg();
    await setStaffAvailability(orgId, userId, parsed.data);
    return { ok: true, isAvailable: parsed.data };
  } catch (err) {
    console.error("[staff] Failed to save availability:", err);
    Sentry.captureException(err, { tags: { area: "staff-availability" } });
    return { ok: false, error: "Gagal menyimpan status ketersediaan" };
  }
}
