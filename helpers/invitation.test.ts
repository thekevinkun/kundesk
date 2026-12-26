import { describe, it, expect } from "vitest";
import { getInvitationPath, readOrgId } from "./invitation";

describe("invitation helpers", () => {
  it("builds the accept path for an org", () => {
    expect(getInvitationPath("org_abc123")).toBe(
      "/accept-invitation?org=org_abc123",
    );
  });

  it("reads a valid org id", () => {
    expect(readOrgId("org_abc123")).toBe("org_abc123");
  });

  it.each([undefined, "", "abc", "org_a/../b", ["org_a", "org_b"]])(
    "rejects %s",
    (raw) => {
      expect(readOrgId(raw)).toBeNull();
    },
  );
});
