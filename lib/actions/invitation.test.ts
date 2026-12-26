import { describe, it, expect, vi, beforeEach } from "vitest";
import { checkMembershipAction } from "./invitation";

const mockAuth = vi.hoisted(() => vi.fn());
const mockList = vi.hoisted(() => vi.fn());

vi.mock("@clerk/nextjs/server", () => ({
  auth: mockAuth,
  clerkClient: async () => ({
    organizations: { getOrganizationMembershipList: mockList },
  }),
}));

describe("checkMembershipAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockAuth.mockResolvedValue({ userId: "user_1" });
    mockList.mockResolvedValue({ data: [] });
  });

  it("asks only about the signed-in person", async () => {
    mockList.mockResolvedValue({ data: [{ id: "orgmem_1" }] });

    await expect(checkMembershipAction("org_abc")).resolves.toBe(true);
    expect(mockList).toHaveBeenCalledWith({
      organizationId: "org_abc",
      userId: ["user_1"],
      limit: 1,
    });
  });

  it("answers false when there is no membership", async () => {
    await expect(checkMembershipAction("org_abc")).resolves.toBe(false);
  });

  it("rejects a bad org id before auth", async () => {
    await expect(checkMembershipAction("abc")).resolves.toBe(false);
    expect(mockAuth).not.toHaveBeenCalled();
  });

  it("answers false when nobody is signed in", async () => {
    mockAuth.mockResolvedValue({ userId: null });

    await expect(checkMembershipAction("org_abc")).resolves.toBe(false);
    expect(mockList).not.toHaveBeenCalled();
  });
});
