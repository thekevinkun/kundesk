// Ids carried by a Clerk organizationMembership webhook event
export interface MembershipIds {
  // Clerk organization id — the tenant
  orgId: string;
  // Clerk user id of the team member
  userId: string;
}
