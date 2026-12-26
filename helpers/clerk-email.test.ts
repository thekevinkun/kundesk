import { describe, it, expect } from "vitest";
import { parseInvitationEmail } from "./clerk-email";

const payload = {
  slug: "organization_invitation",
  delivered_by_clerk: false,
  to_email_address: "staff@example.com",
  data: {
    action_url: "https://example.com/accept",
    inviter_name: "Kevin",
    org: { name: "Warung A" },
  },
};

describe("parseInvitationEmail", () => {
  it("maps an invitation that Kundesk must send", () => {
    expect(parseInvitationEmail(payload)).toEqual({
      kind: "send",
      email: {
        to: "staff@example.com",
        orgName: "Warung A",
        inviterName: "Kevin",
        inviteUrl: "https://example.com/accept",
      },
    });
  });

  it.each([
    ["Clerk already sends it", { ...payload, delivered_by_clerk: true }],
    ["another template", { ...payload, slug: "verification_code" }],
    ["not an object", null],
  ])("ignores: %s", (_, input) => {
    expect(parseInvitationEmail(input)).toEqual({ kind: "ignore" });
  });

  it("reports an invitation with missing fields", () => {
    expect(parseInvitationEmail({ ...payload, data: {} })).toEqual({
      kind: "unreadable",
    });
  });
});
