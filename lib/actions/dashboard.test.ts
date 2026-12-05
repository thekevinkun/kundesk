import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireOrg: vi.fn(),
  getOwnerTimezone: vi.fn(),
  getLiveOverviewSnapshot: vi.fn(),
  getLiveConversationPreview: vi.fn(),
  getHumanUnreadConversationIds: vi.fn(),
  getAwaitingReplyConversationIds: vi.fn(),
  markConversationRead: vi.fn(),
  requireOrgAdmin: vi.fn(),
  getOrgData: vi.fn(),
  getPeakHours: vi.fn(),
  getPinnedConversationPreview: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireOrg: mocks.requireOrg,
  requireOrgAdmin: mocks.requireOrgAdmin,
}));
vi.mock("@/lib/timezone", () => ({ getOwnerTimezone: mocks.getOwnerTimezone }));
vi.mock("@/lib/db/queries/dashboard", () => ({
  getLiveOverviewSnapshot: mocks.getLiveOverviewSnapshot,
  getLiveConversationPreview: mocks.getLiveConversationPreview,
  getHumanUnreadConversationIds: mocks.getHumanUnreadConversationIds,
  getAwaitingReplyConversationIds: mocks.getAwaitingReplyConversationIds,
  markConversationRead: mocks.markConversationRead,
  getOrgData: mocks.getOrgData,
  getPinnedConversationPreview: mocks.getPinnedConversationPreview,
}));
// The hourly numbers come from the Analytics query file — mocked so no real database loads
vi.mock("@/lib/db/queries/analytics", () => ({
  getPeakHours: mocks.getPeakHours,
}));

import {
  getAwaitingReplyConversationIdsAction,
  getHourlyActivityAction,
  getHumanUnreadConversationIdsAction,
  getLiveConversationPreviewAction,
  getLiveOverviewSnapshotAction,
  getPinnedConversationPreviewAction,
  markConversationReadAction,
} from "./dashboard";

describe("getLiveOverviewSnapshotAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses only the authenticated org and its timezone", async () => {
    const snapshot = { stats: {}, queue: {}, bot: null, organization: {} };
    mocks.requireOrg.mockResolvedValue({ userId: "user_1", orgId: "org_safe" });
    mocks.getOwnerTimezone.mockResolvedValue("Asia/Makassar");
    mocks.getLiveOverviewSnapshot.mockResolvedValue(snapshot);

    await expect(getLiveOverviewSnapshotAction()).resolves.toBe(snapshot);
    expect(mocks.getLiveOverviewSnapshot).toHaveBeenCalledWith(
      "org_safe",
      "Asia/Makassar",
    );
  });

  it("does not query data when the caller has no active organization", async () => {
    mocks.requireOrg.mockRejectedValue(new Error("No active organization"));

    await expect(getLiveOverviewSnapshotAction()).rejects.toThrow(
      "No active organization",
    );
    expect(mocks.getLiveOverviewSnapshot).not.toHaveBeenCalled();
  });
});

describe("getLiveConversationPreviewAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses only the authenticated org", async () => {
    const preview = { id: 1, sessionId: "session_1", messages: [] };
    mocks.requireOrg.mockResolvedValue({ userId: "user_1", orgId: "org_safe" });
    mocks.getLiveConversationPreview.mockResolvedValue(preview);

    await expect(getLiveConversationPreviewAction()).resolves.toBe(preview);
    expect(mocks.getLiveConversationPreview).toHaveBeenCalledWith("org_safe");
  });

  it("does not query data when the caller has no active organization", async () => {
    mocks.requireOrg.mockRejectedValue(new Error("No active organization"));

    await expect(getLiveConversationPreviewAction()).rejects.toThrow(
      "No active organization",
    );
    expect(mocks.getLiveConversationPreview).not.toHaveBeenCalled();
  });
});

describe("markConversationReadAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps earlier rejections, so every default is set again here
    mocks.requireOrg.mockResolvedValue({ userId: "user_1", orgId: "org_safe" });
    mocks.markConversationRead.mockResolvedValue(undefined);
  });

  it("marks the conversation read for the org of the session", async () => {
    await expect(markConversationReadAction(42)).resolves.toEqual({
      success: true,
      data: undefined,
    });
    expect(mocks.markConversationRead).toHaveBeenCalledWith(42, "org_safe");
  });

  it.each([
    ["zero", 0],
    ["a negative number", -1],
    ["a decimal", 1.5],
    ["a numeric string", "5"],
    ["null", null],
    ["undefined", undefined],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
  ])("rejects %s before auth or the database", async (_label, input) => {
    await expect(markConversationReadAction(input)).resolves.toEqual({
      success: false,
      error: "Invalid conversation",
    });
    expect(mocks.requireOrg).not.toHaveBeenCalled();
    expect(mocks.markConversationRead).not.toHaveBeenCalled();
  });

  it("never reaches the write when the caller has no active organization", async () => {
    mocks.requireOrg.mockRejectedValue(new Error("No active organization"));

    await expect(markConversationReadAction(42)).rejects.toThrow(
      "No active organization",
    );
    expect(mocks.markConversationRead).not.toHaveBeenCalled();
  });

  it("lets a database failure surface instead of reporting success", async () => {
    mocks.markConversationRead.mockRejectedValue(new Error("neon timeout"));

    await expect(markConversationReadAction(42)).rejects.toThrow(
      "neon timeout",
    );
  });
});

describe("conversation attention list actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireOrg.mockResolvedValue({ userId: "user_1", orgId: "org_safe" });
    mocks.getAwaitingReplyConversationIds.mockResolvedValue([3, 4]);
    mocks.getHumanUnreadConversationIds.mockResolvedValue([1, 2]);
  });

  it("returns the awaiting ids of the session's org only", async () => {
    await expect(getAwaitingReplyConversationIdsAction()).resolves.toEqual([
      3, 4,
    ]);
    expect(mocks.getAwaitingReplyConversationIds).toHaveBeenCalledWith(
      "org_safe",
    );
  });

  it("returns the unread ids of the session's org only", async () => {
    await expect(getHumanUnreadConversationIdsAction()).resolves.toEqual([
      1, 2,
    ]);
    expect(mocks.getHumanUnreadConversationIds).toHaveBeenCalledWith(
      "org_safe",
    );
  });

  it("does not query anything when the caller has no active organization", async () => {
    mocks.requireOrg.mockRejectedValue(new Error("No active organization"));

    await expect(getAwaitingReplyConversationIdsAction()).rejects.toThrow(
      "No active organization",
    );
    await expect(getHumanUnreadConversationIdsAction()).rejects.toThrow(
      "No active organization",
    );
    expect(mocks.getAwaitingReplyConversationIds).not.toHaveBeenCalled();
    expect(mocks.getHumanUnreadConversationIds).not.toHaveBeenCalled();
  });
});

describe("getHourlyActivityAction", () => {
  const hours = Array(24).fill(0);

  beforeEach(() => {
    vi.clearAllMocks();
    // Defaults are set again every time, so one test's rejection never leaks into the next
    mocks.requireOrgAdmin.mockResolvedValue({
      userId: "user_1",
      orgId: "org_safe",
    });
    mocks.getOrgData.mockResolvedValue({ plan: "starter" });
    mocks.getOwnerTimezone.mockResolvedValue("Asia/Makassar");
    mocks.getPeakHours.mockResolvedValue(hours);
  });

  it("returns the hourly numbers of the session's org for an admin on a plan with analytics", async () => {
    await expect(getHourlyActivityAction()).resolves.toEqual({
      success: true,
      data: hours,
    });
    expect(mocks.getPeakHours).toHaveBeenCalledWith(
      "org_safe",
      "Asia/Makassar",
    );
  });

  it("works on Pro too", async () => {
    mocks.getOrgData.mockResolvedValue({ plan: "pro" });
    await expect(getHourlyActivityAction()).resolves.toMatchObject({
      success: true,
    });
  });

  it("refuses a Free org on the server, without reading any data", async () => {
    mocks.getOrgData.mockResolvedValue({ plan: "free" });

    const result = await getHourlyActivityAction();

    expect(result.success).toBe(false);
    expect(mocks.getPeakHours).not.toHaveBeenCalled();
    expect(mocks.getOwnerTimezone).not.toHaveBeenCalled();
  });

  it("treats a missing org row as Free", async () => {
    mocks.getOrgData.mockResolvedValue(null);

    const result = await getHourlyActivityAction();

    expect(result.success).toBe(false);
    expect(mocks.getPeakHours).not.toHaveBeenCalled();
  });

  it("refuses a non-admin before touching the plan or the data", async () => {
    mocks.requireOrgAdmin.mockRejectedValue(new Error("Hanya admin"));

    await expect(getHourlyActivityAction()).rejects.toThrow("Hanya admin");
    expect(mocks.getOrgData).not.toHaveBeenCalled();
    expect(mocks.getPeakHours).not.toHaveBeenCalled();
  });

  it("refuses a caller with no active organization", async () => {
    mocks.requireOrgAdmin.mockRejectedValue(
      new Error("No active organization"),
    );

    await expect(getHourlyActivityAction()).rejects.toThrow(
      "No active organization",
    );
    expect(mocks.getPeakHours).not.toHaveBeenCalled();
  });

  it("lets a database failure surface instead of returning fake numbers", async () => {
    mocks.getPeakHours.mockRejectedValue(new Error("neon timeout"));

    await expect(getHourlyActivityAction()).rejects.toThrow("neon timeout");
  });
});

describe("getPinnedConversationPreviewAction", () => {
  const preview = { id: 7, sessionId: "session_7", messages: [] };

  beforeEach(() => {
    vi.clearAllMocks();
    // Defaults are set again every time, so one test's rejection never leaks into the next
    mocks.requireOrg.mockResolvedValue({ userId: "user_1", orgId: "org_safe" });
    mocks.getPinnedConversationPreview.mockResolvedValue(preview);
  });

  it("loads the pinned conversation of the session's org only", async () => {
    await expect(getPinnedConversationPreviewAction(7)).resolves.toBe(preview);
    expect(mocks.getPinnedConversationPreview).toHaveBeenCalledWith(
      "org_safe",
      7,
    );
  });

  it.each([
    ["zero", 0],
    ["a negative number", -1],
    ["a decimal", 1.5],
    ["a numeric string", "7"],
    ["null", null],
    ["undefined", undefined],
    ["NaN", Number.NaN],
    ["an object", { id: 7 }],
  ])(
    "returns null for %s without auth or database work",
    async (_label, input) => {
      await expect(
        getPinnedConversationPreviewAction(input),
      ).resolves.toBeNull();
      expect(mocks.requireOrg).not.toHaveBeenCalled();
      expect(mocks.getPinnedConversationPreview).not.toHaveBeenCalled();
    },
  );

  it("returns null when the conversation is not found or has gone quiet", async () => {
    mocks.getPinnedConversationPreview.mockResolvedValue(null);

    await expect(getPinnedConversationPreviewAction(7)).resolves.toBeNull();
  });

  it("never queries when the caller has no active organization", async () => {
    mocks.requireOrg.mockRejectedValue(new Error("No active organization"));

    await expect(getPinnedConversationPreviewAction(7)).rejects.toThrow(
      "No active organization",
    );
    expect(mocks.getPinnedConversationPreview).not.toHaveBeenCalled();
  });

  it("lets a database failure surface instead of showing nothing silently", async () => {
    mocks.getPinnedConversationPreview.mockRejectedValue(
      new Error("neon timeout"),
    );

    await expect(getPinnedConversationPreviewAction(7)).rejects.toThrow(
      "neon timeout",
    );
  });
});
