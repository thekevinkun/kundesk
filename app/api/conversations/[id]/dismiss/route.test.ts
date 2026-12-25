// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

const m = vi.hoisted(() => ({ message: vi.fn(), returned: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  requireOrg: async () => ({ orgId: "org_1" }),
}));
vi.mock("@/lib/pusher", () => ({
  triggerConversationMessage: m.message,
  triggerConversationReturn: m.returned,
}));
vi.mock("@/lib/db/queries/dashboard", () => ({
  createNotification: async () => undefined,
}));
vi.mock("drizzle-orm", () => ({ and: vi.fn(), eq: vi.fn() }));
vi.mock("@/lib/db/schema", () => ({ conversations: {}, messages: {} }));
vi.mock("@/lib/db", () => {
  const row = {
    id: 5,
    handoffStatus: "pending_handoff",
    sessionId: "session-1",
    channelToken: "tok_1",
  };
  const tx = {
    update: () => ({
      set: () => ({ where: () => ({ returning: async () => [{ id: 5 }] }) }),
    }),
    insert: () => ({ values: async () => undefined }),
  };
  return {
    db: {
      select: () => ({
        from: () => ({ where: () => ({ limit: async () => [row] }) }),
      }),
      transaction: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx),
    },
  };
});

describe("POST /api/conversations/[id]/dismiss", () => {
  it("finishes sending the canned message before moving on", async () => {
    let release: () => void = () => undefined;
    m.message.mockReturnValue(
      new Promise<void>((resolve) => {
        release = () => resolve();
      }),
    );
    m.returned.mockResolvedValue(undefined);

    const request = POST(new NextRequest("http://localhost"), {
      params: Promise.resolve({ id: "5" }),
    });
    await vi.waitFor(() => expect(m.message).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(m.returned).not.toHaveBeenCalled();
    release();
    expect((await request).status).toBe(200);
    expect(m.returned).toHaveBeenCalled();
  });
});
