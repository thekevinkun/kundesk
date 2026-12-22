// Reads the org id and user id out of a Clerk organizationMembership webhook payload
// The route types every event as an organization, but a membership event has a different shape:
// the org sits at data.organization.id and the person at data.public_user_data.user_id
// Returns null when either id is missing, so the caller never deletes with a half-known key

import type { MembershipIds } from "@/types/staff";

// Narrow an unknown value to a plain object before reading keys from it
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

// A usable id is a non-empty string — anything else counts as missing
function readId(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

export function getMembershipIds(data: unknown): MembershipIds | null {
  if (!isRecord(data)) return null;

  const { organization, public_user_data: userData } = data;
  if (!isRecord(organization) || !isRecord(userData)) return null;

  const orgId = readId(organization.id);
  const userId = readId(userData.user_id);

  // Both ids are needed: the delete is scoped by org AND user
  if (orgId === null || userId === null) return null;

  return { orgId, userId };
}
