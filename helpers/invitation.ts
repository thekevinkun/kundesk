const ORG_ID_PATTERN = /^org_[A-Za-z0-9]+$/;

// The org id comes from the URL, so accept only the exact shape
export function readOrgId(raw: string | string[] | undefined): string | null {
  return typeof raw === "string" && ORG_ID_PATTERN.test(raw) ? raw : null;
}

export function getInvitationPath(orgId: string): string {
  return `/accept-invitation?org=${orgId}`;
}
