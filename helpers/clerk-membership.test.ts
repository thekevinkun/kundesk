// Unit tests for helpers/clerk-membership.ts — pure, no mocking
// The first test uses the shape of a real organizationMembership.created payload (ids are fake)

import { describe, it, expect } from "vitest";
import { getMembershipIds } from "./clerk-membership";

describe("getMembershipIds", () => {
  it("reads both ids from a real membership payload shape", () => {
    const data = {
      id: "orgmem_test",
      object: "organization_membership",
      organization: {
        id: "org_test123",
        name: "Warung Test",
        members_count: 2,
      },
      public_user_data: { user_id: "user_test456", first_name: "Test" },
      role: "org:member",
    };

    expect(getMembershipIds(data)).toEqual({
      orgId: "org_test123",
      userId: "user_test456",
    });
  });

  it("returns null when the organization is missing", () => {
    expect(
      getMembershipIds({ public_user_data: { user_id: "user_test456" } }),
    ).toBeNull();
  });

  it("returns null when the user data is missing", () => {
    expect(
      getMembershipIds({ organization: { id: "org_test123" } }),
    ).toBeNull();
  });

  it("returns null when an id is not a string", () => {
    expect(
      getMembershipIds({
        organization: { id: 123 },
        public_user_data: { user_id: "user_test456" },
      }),
    ).toBeNull();
    expect(
      getMembershipIds({
        organization: { id: "org_test123" },
        public_user_data: { user_id: null },
      }),
    ).toBeNull();
  });

  it("returns null for an empty id", () => {
    expect(
      getMembershipIds({
        organization: { id: "" },
        public_user_data: { user_id: "user_test456" },
      }),
    ).toBeNull();
  });

  // CHARACTERIZATION: an organization-shaped payload (no public_user_data) is never a membership
  it("returns null for an organization event payload", () => {
    expect(
      getMembershipIds({ id: "org_test123", name: "Warung Test", slug: "x" }),
    ).toBeNull();
  });

  it("returns null for non-object input", () => {
    expect(getMembershipIds(null)).toBeNull();
    expect(getMembershipIds(undefined)).toBeNull();
    expect(getMembershipIds("org_test123")).toBeNull();
    expect(getMembershipIds(42)).toBeNull();
  });
});
