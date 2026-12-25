// Both server clients need a timeout, or a silent Pusher holds the function open
import { describe, it, expect, vi } from "vitest";
import { triggerOrgEvent, triggerPublicConversationEvent } from "./index";

const m = vi.hoisted(() => ({ options: vi.fn() }));

vi.mock("@/lib/env", () => ({
  env: {
    realtimeMode: "pusher",
    pusherAppId: "1",
    pusherKey: "k",
    pusherSecret: "s",
    pusherCluster: "ap1",
  },
}));
vi.mock("pusher", () => ({
  default: function (options: unknown) {
    m.options(options);
    return { trigger: vi.fn() };
  },
}));

describe("server Pusher clients", () => {
  it("set a request timeout", async () => {
    await triggerOrgEvent("org_a", "event", {});
    await triggerPublicConversationEvent("token", "event", {});

    expect(m.options).toHaveBeenCalledTimes(2);
    for (const [options] of m.options.mock.calls) {
      expect(options).toMatchObject({ timeout: 3000 });
    }
  });
});
