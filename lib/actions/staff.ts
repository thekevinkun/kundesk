"use server";

import * as Sentry from "@sentry/nextjs";
import { z } from "zod/v4";
import { requireOrg } from "@/lib/auth";
import {
  ensureStaffProfile,
  isAnyStaffAvailable,
  getStaffAvailability,
  setStaffAvailability,
} from "@/lib/db/queries/staff";
import {
  findChatsToRelease,
  releaseChatsOnSwitchOff,
} from "@/lib/conversations/release-on-switch-off";
import type { StaffAvailabilityResult } from "@/types/staff";
import type { ChatCountResult, SetAvailabilityResult } from "@/types/handoff";

// The only thing a client may send: the new value of THEIR OWN switch
// No org id and no user id — both always come from the session
const availabilitySchema = z.boolean();

function report(message: string, err: unknown): void {
  console.error(`[staff] ${message}:`, err);
  Sentry.captureException(err, { tags: { area: "staff-availability" } });
}

// Reads the person's own switch, creating their row on the first call
export async function getMyStaffAvailabilityAction(): Promise<StaffAvailabilityResult> {
  try {
    const { orgId, userId } = await requireOrg();
    await ensureStaffProfile(orgId, userId);
    const isAvailable = await getStaffAvailability(orgId, userId);
    return { ok: true, isAvailable };
  } catch (err) {
    report("Failed to load availability", err);
    return { ok: false, error: "Gagal memuat status ketersediaan" };
  }
}

// How many chats would go back to KUN if this person switched off now
export async function countChatsToReleaseAction(): Promise<ChatCountResult> {
  try {
    const { orgId, userId } = await requireOrg();
    const chats = await findChatsToRelease(orgId, userId);
    return { ok: true, count: chats.length };
  } catch (err) {
    report("Failed to count chats", err);
    return { ok: false, error: "Gagal memeriksa percakapan aktif" };
  }
}

// Changes the person's own switch — nobody can change someone else's, not even an admin
export async function setMyStaffAvailabilityAction(
  raw: unknown,
): Promise<SetAvailabilityResult> {
  // Validate before touching auth or the database
  const parsed = availabilitySchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Nilai tidak valid" };
  }

  let session: { orgId: string; userId: string };
  try {
    session = await requireOrg();
    await setStaffAvailability(session.orgId, session.userId, parsed.data);
  } catch (err) {
    report("Failed to save availability", err);
    return { ok: false, error: "Gagal menyimpan status ketersediaan" };
  }

  if (parsed.data) return { ok: true, isAvailable: true };

  // Saved first, so no new handoff can start while the chats are being returned
  try {
    const { failed } = await releaseChatsOnSwitchOff(
      session.orgId,
      session.userId,
    );
    if (failed === 0) return { ok: true, isAvailable: false };
  } catch (err) {
    report("Failed to return chats", err);
  }
  return { ok: true, isAvailable: false, releaseIncomplete: true };
}

// One boolean, no names: can a handoff reach anyone right now?
export async function getOrgStaffAvailabilityAction(): Promise<StaffAvailabilityResult> {
  try {
    const { orgId } = await requireOrg();
    const isAvailable = await isAnyStaffAvailable(orgId);
    return { ok: true, isAvailable };
  } catch (err) {
    report("Failed to load org availability", err);
    return { ok: false, error: "Gagal memuat status ketersediaan tim" };
  }
}
