// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  findChatsToRelease,
  releaseChatsOnSwitchOff,
  releaseChatsOfRemovedMember,
} from "./release-on-switch-off";
const m = vi.hoisted(() => ({
  others: vi.fn(),
  release: vi.fn(),
  where: vi.fn(),
  rows: [] as unknown[],
}));

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/db/queries/staff", () => ({
  isAnyOtherStaffAvailable: m.others,
}));
vi.mock("@/lib/conversations/release-to-ai", () => ({
  releaseConversationToAi: m.release,
}));
vi.mock("drizzle-orm", () => ({
  and: (...parts: unknown[]) => ({ and: parts }),
  or: (...parts: unknown[]) => ({ or: parts }),
  eq: (column: unknown, value: unknown) => ({ eq: [column, value] }),
  isNull: (column: unknown) => ({ isNull: column }),
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
    sql: strings.join("?"),
    values,
  }),
}));
vi.mock("@/lib/db/schema", () => ({
  conversations: {
    orgId: "orgId",
    handoffStatus: "handoffStatus",
    takenOverBy: "takenOverBy",
  },
}));
vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: async (filter: unknown) => {
          m.where(filter);
          return m.rows;
        },
      }),
    }),
  },
}));

const manual = { id: 1, handoffStatus: "human", takenOverBy: "user_1" };
const pending = { id: 2, handoffStatus: "pending_handoff", takenOverBy: null };

describe("release on switch-off", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.rows = [manual, pending];
    m.release.mockResolvedValue(true);
  });

  it("lists only the person's own chats while someone else is available", async () => {
    m.others.mockResolvedValue(true);

    await findChatsToRelease("org_a", "user_1");

    expect(m.where).toHaveBeenCalledWith({
      and: [
        { eq: ["orgId", "org_a"] },
        {
          and: [
            { eq: ["handoffStatus", "human"] },
            { eq: ["takenOverBy", "user_1"] },
          ],
        },
        { sql: expect.stringContaining("24 hours"), values: ["org_a"] },
      ],
    });
  });

  it("adds pending and ownerless chats for the last available person", async () => {
    m.others.mockResolvedValue(false);

    await findChatsToRelease("org_a", "user_1");

    const filter = JSON.stringify(m.where.mock.calls[0]?.[0]);
    expect(filter).toContain("pending_handoff");
    expect(filter).toContain("isNull");
  });

  it("releases each chat from the state it was listed in", async () => {
    await releaseChatsOnSwitchOff("org_a", "user_1");

    expect(m.release.mock.calls[0]?.[0]).toMatchObject({
      from: "human",
      owner: "user_1",
      reason: "admin_unavailable",
    });
    expect(m.release.mock.calls[1]?.[0]).toMatchObject({
      from: "pending_handoff",
    });
    expect(m.release.mock.calls[1]?.[0]).not.toHaveProperty("owner");
  });

  it("returns only a removed member's own chats", async () => {
    m.rows = [manual];

    await releaseChatsOfRemovedMember("org_a", "user_1");

    expect(m.others).not.toHaveBeenCalled();
    expect(JSON.stringify(m.where.mock.calls[0]?.[0])).not.toContain(
      "pending_handoff",
    );
    expect(m.release).toHaveBeenCalledTimes(1);
  });

  it("carries on after one chat fails", async () => {
    m.release.mockRejectedValueOnce(new Error("neon"));

    expect(await releaseChatsOnSwitchOff("org_a", "user_1")).toEqual({
      failed: 1,
    });
    expect(m.release).toHaveBeenCalledTimes(2);
  });
});
