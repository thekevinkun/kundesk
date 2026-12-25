// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

const m = vi.hoisted(() => ({
  message: vi.fn(),
  returned: vi.fn(),
  after: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: m.after,
}));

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
  it("keeps the canned message alive without holding up the rest", async () => {
    let release: () => void = () => undefined;
    m.message.mockReturnValue(
      new Promise<void>((resolve) => {
        release = () => resolve();
      }),
    );
    m.returned.mockResolvedValue(undefined);

    const response = await POST(new NextRequest("http://localhost"), {
      params: Promise.resolve({ id: "5" }),
    });

    expect(response.status).toBe(200);
    expect(m.returned).toHaveBeenCalled();

    let sent = false;
    const kept = (m.after.mock.calls[0]?.[0] as Promise<unknown>).then(() => {
      sent = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(sent).toBe(false);
    release();
    await kept;
    expect(sent).toBe(true);
  });
});
