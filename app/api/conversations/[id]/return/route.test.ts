// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";

const m = vi.hoisted(() => ({
  message: vi.fn(),
  returned: vi.fn(),
  notify: vi.fn(),
  after: vi.fn(),
  state: {
    rows: [] as unknown[],
    updated: [] as unknown[],
    sets: [] as unknown[],
    wheres: [] as unknown[],
    inserts: [] as unknown[],
  },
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
  createNotification: m.notify,
}));
// Operators and columns as plain data, so the tenant and status filters can be asserted
vi.mock("drizzle-orm", () => ({
  and: (...parts: unknown[]) => ({ and: parts }),
  eq: (column: unknown, value: unknown) => ({ eq: [column, value] }),
}));
vi.mock("@/lib/db/schema", () => ({
  conversations: {
    id: "id",
    orgId: "orgId",
    handoffStatus: "handoffStatus",
    sessionId: "sessionId",
    channelToken: "channelToken",
  },
  messages: {},
}));
vi.mock("@/lib/db", () => {
  const tx = {
    update: () => ({
      set: (values: unknown) => {
        m.state.sets.push(values);
        return {
          where: (condition: unknown) => {
            m.state.wheres.push(condition);
            return { returning: async () => m.state.updated };
          },
        };
      },
    }),
    insert: () => ({
      values: async (values: unknown) => {
        m.state.inserts.push(values);
      },
    }),
  };
  return {
    db: {
      select: () => ({
        from: () => ({ where: () => ({ limit: async () => m.state.rows }) }),
      }),
      transaction: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx),
    },
  };
});

const row = {
  id: 5,
  handoffStatus: "human",
  sessionId: "session-1",
  channelToken: "tok_1",
};

const call = (id = "5") =>
  POST(new NextRequest("http://localhost"), {
    params: Promise.resolve({ id }),
  });

describe("POST /api/conversations/[id]/return", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.state.rows = [row];
    m.state.updated = [{ id: 5 }];
    m.state.sets = [];
    m.state.wheres = [];
    m.state.inserts = [];
    m.message.mockResolvedValue(undefined);
    m.returned.mockResolvedValue(undefined);
    m.notify.mockResolvedValue(undefined);
  });

  it("hands the chat back to KUN and announces it", async () => {
    const response = await call();

    expect(response.status).toBe(200);
    expect(m.state.sets[0]).toEqual({
      handoffStatus: "ai",
      takenOverAt: null,
      takenOverBy: null,
    });
    expect(m.state.wheres[0]).toEqual({
      and: [
        { eq: ["id", 5] },
        { eq: ["orgId", "org_1"] },
        { eq: ["handoffStatus", "human"] },
      ],
    });
    expect(m.state.inserts[0]).toMatchObject({
      orgId: "org_1",
      conversationId: 5,
      role: "assistant",
    });
    expect(m.message).toHaveBeenCalledWith(
      "org_1",
      "tok_1",
      expect.objectContaining({ role: "assistant", handoffStatus: "ai" }),
    );
    expect(m.returned).toHaveBeenCalledWith(
      "org_1",
      { conversationId: 5 },
      "tok_1",
    );
    expect(m.notify).toHaveBeenCalledWith(
      "org_1",
      "conversation_return",
      "KUN kembali menangani percakapan",
      "session-|KUN melanjutkan percakapan",
      5,
    );
    expect(m.after).not.toHaveBeenCalled();
  });

  it("sends the bubble before the return event", async () => {
    let release: () => void = () => undefined;
    m.message.mockReturnValue(
      new Promise<void>((resolve) => {
        release = () => resolve();
      }),
    );

    const request = call();
    await vi.waitFor(() => expect(m.message).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(m.returned).not.toHaveBeenCalled();
    release();
    expect((await request).status).toBe(200);
    expect(m.returned).toHaveBeenCalled();
  });

  it("answers 409 when the chat is not in human mode", async () => {
    m.state.rows = [{ ...row, handoffStatus: "ai" }];

    const response = await call();

    expect(response.status).toBe(409);
    expect(m.state.inserts).toHaveLength(0);
  });

  it("sends nothing when another request changed the status first", async () => {
    m.state.updated = [];

    const response = await call();

    expect(response.status).toBe(409);
    expect(m.state.inserts).toHaveLength(0);
    expect(m.message).not.toHaveBeenCalled();
    expect(m.returned).not.toHaveBeenCalled();
    expect(m.notify).not.toHaveBeenCalled();
  });

  it("answers 404 for a missing or foreign chat, and 400 for a bad id", async () => {
    m.state.rows = [];
    expect((await call()).status).toBe(404);
    expect((await call("abc")).status).toBe(400);
  });
});
