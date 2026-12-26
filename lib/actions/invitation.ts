"use server";

import { auth, clerkClient } from "@clerk/nextjs/server";
import { readOrgId } from "@/helpers/invitation";

// Answers only about the signed-in person's OWN membership
export async function checkMembershipAction(raw: unknown): Promise<boolean> {
  const orgId = readOrgId(typeof raw === "string" ? raw : undefined);
  if (!orgId) return false;

  // A new invitee has no active org yet, so a pending session must still count
  const { userId } = await auth({ treatPendingAsSignedOut: false });
  if (!userId) return false;

  const client = await clerkClient();
  const { data } = await client.organizations.getOrganizationMembershipList({
    organizationId: orgId,
    userId: [userId],
    limit: 1,
  });

  return data.length > 0;
}
