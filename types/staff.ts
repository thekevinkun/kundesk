// Ids carried by a Clerk organizationMembership webhook event
export interface MembershipIds {
  // Clerk organization id — the tenant
  orgId: string;
  // Clerk user id of the team member
  userId: string;
}

// Result of reading or changing the signed-in person's own availability switch
export type StaffAvailabilityResult =
  | { ok: true; isAvailable: boolean }
  | { ok: false; error: string };
