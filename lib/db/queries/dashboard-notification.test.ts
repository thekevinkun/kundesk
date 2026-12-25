// createNotification must not resolve while its Pusher event is still being sent:
// on Vercel an unawaited send can be frozen with the function
import { describe, it, expect, vi } from "vitest";
import { createNotification } from "./dashboard";

const m = vi.hoisted(() => ({ trigger: vi.fn() }));

vi.mock("@/lib/db", () => ({
  db: {
    insert: () => ({
      values: () => ({ returning: () => Promise.resolve([{ id: 1 }]) }),
    }),
  },
}));
vi.mock("@/lib/pusher", () => ({ triggerNotificationNew: m.trigger }));

describe("createNotification", () => {
  it("waits for the live notification event to be sent", async () => {
    let release: () => void = () => undefined;
    m.trigger.mockReturnValue(
      new Promise<void>((resolve) => {
        release = () => resolve();
      }),
    );

    let finished = false;
    const call = createNotification("org_a", "type", "title", "body").then(
      () => {
        finished = true;
      },
    );
    await vi.waitFor(() => expect(m.trigger).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(finished).toBe(false);
    release();
    await call;
    expect(finished).toBe(true);
  });
});
