import { describe, it, expect, vi, beforeEach } from "vitest";
import { handleEmailCreated } from "./invitation-email";

const mockSelect = vi.hoisted(() => vi.fn());
const mockInsert = vi.hoisted(() => vi.fn());
const mockSend = vi.hoisted(() => vi.fn());
const mockException = vi.hoisted(() => vi.fn());

vi.mock("@sentry/nextjs", () => ({
  captureException: mockException,
  captureMessage: vi.fn(),
}));
vi.mock("@/lib/env", () => ({ env: { logoUrl: "https://example.com/l.png" } }));
vi.mock("@/lib/email", () => ({ sendInvitationEmail: mockSend }));
vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: mockSelect }) }),
    }),
    insert: () => ({ values: () => ({ onConflictDoNothing: mockInsert }) }),
  },
}));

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

describe("handleEmailCreated", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockSelect.mockResolvedValue([]);
    mockInsert.mockResolvedValue(undefined);
    mockSend.mockResolvedValue(undefined);
  });

  it("sends, then records the event", async () => {
    const res = await handleEmailCreated("msg_1", payload);

    expect(res.status).toBe(200);
    expect(mockSend).toHaveBeenCalledWith(
      "staff@example.com",
      "Warung A",
      "Kevin",
      "https://example.com/accept",
      null,
      "https://example.com/l.png",
    );
    expect(mockSend.mock.invocationCallOrder[0] as number).toBeLessThan(
      mockInsert.mock.invocationCallOrder[0] as number,
    );
  });

  it("does not send an already processed event again", async () => {
    mockSelect.mockResolvedValue([{ id: 1 }]);
    await handleEmailCreated("msg_1", payload);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("answers 500 and records nothing when the send fails", async () => {
    mockSend.mockRejectedValue(new Error("resend down"));
    const res = await handleEmailCreated("msg_1", payload);
    expect(res.status).toBe(500);
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("answers 200 when only the record fails after sending", async () => {
    mockInsert.mockRejectedValue(new Error("neon timeout"));
    const res = await handleEmailCreated("msg_1", payload);
    expect(res.status).toBe(200);
    expect(mockException).toHaveBeenCalled();
  });
});
