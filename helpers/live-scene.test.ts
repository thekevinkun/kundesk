import { describe, expect, it } from "vitest";
import {
  ACTIVE_CONVERSATION_MINUTES,
  deriveSceneState,
  getChannelLabel,
  getQuotaLevel,
  isConversationQuiet,
} from "./live-scene";
import type { SceneInput } from "@/types/live-scene";

// Valid baseline input — each test overrides only what it cares about
const makeInput = (overrides: Partial<SceneInput> = {}): SceneInput => ({
  preview: {
    sessionId: "abcdef123456",
    deliveryChannel: "whatsapp",
    handoffStatus: "ai",
    takenOverBy: null,
  },
  botActive: true,
  quotaUsed: 10,
  quotaLimit: 100,
  viewerUserId: "user_me",
  viewerName: "Kevin",
  ...overrides,
});

// Shorthand for a preview in a given handoff state
const previewWith = (
  handoffStatus: "ai" | "pending_handoff" | "human",
  takenOverBy: string | null = null,
): SceneInput["preview"] => ({
  sessionId: "abcdef123456",
  deliveryChannel: "web_widget",
  handoffStatus,
  takenOverBy,
});

describe("getQuotaLevel", () => {
  it("is ok below 80%", () => {
    expect(getQuotaLevel(79, 100)).toBe("ok");
    expect(getQuotaLevel(799, 1000)).toBe("ok");
  });

  it("is warning from exactly 80% up to the limit", () => {
    expect(getQuotaLevel(80, 100)).toBe("warning");
    expect(getQuotaLevel(99, 100)).toBe("warning");
    expect(getQuotaLevel(800, 1000)).toBe("warning");
  });

  it("is full at and above the limit", () => {
    expect(getQuotaLevel(100, 100)).toBe("full");
    expect(getQuotaLevel(120, 100)).toBe("full");
  });

  it("treats a zero or negative limit as ok", () => {
    expect(getQuotaLevel(0, 0)).toBe("ok");
    expect(getQuotaLevel(5, -1)).toBe("ok");
  });
});

describe("getChannelLabel", () => {
  it("maps the known channels", () => {
    expect(getChannelLabel("whatsapp")).toBe("WhatsApp");
    expect(getChannelLabel("qr_link")).toBe("QR");
    expect(getChannelLabel("web_widget")).toBe("Web");
  });

  it("falls back for an unknown channel", () => {
    expect(getChannelLabel("telegram")).toBe("Chat");
  });
});

describe("deriveSceneState", () => {
  it("shows an empty customer spot when there is no live conversation", () => {
    const scene = deriveSceneState(makeInput({ preview: null }));

    expect(scene.mode).toBe("ai");
    expect(scene.statusLabel).toBe("KUN menangani percakapan");
    expect(scene.customerPose).toBe("absent");
    expect(scene.channelLabel).toBeNull();
    expect(scene.sessionLabel).toBeNull();
    expect(scene.adminPose).toBe("idle");
    expect(scene.adminName).toBe("Kevin");
    expect(scene.adminOwnership).toBe("none");
  });

  it("builds the customer labels from the real session and channel", () => {
    const scene = deriveSceneState(makeInput());

    expect(scene.customerPose).toBe("idle");
    expect(scene.channelLabel).toBe("WhatsApp");
    expect(scene.sessionLabel).toBe("#abcdef12");
  });

  it("turns KUN off when the bot is inactive", () => {
    const scene = deriveSceneState(makeInput({ botActive: false }));

    expect(scene.kunPose).toBe("off");
    expect(scene.statusLabel).toBe("KUN sedang nonaktif");
  });

  it("makes an active KUN tired at a full quota, but keeps an inactive KUN off", () => {
    const full = deriveSceneState(makeInput({ quotaUsed: 100 }));
    const fullAndOff = deriveSceneState(
      makeInput({ quotaUsed: 100, botActive: false }),
    );

    expect(full.quotaLevel).toBe("full");
    expect(full.kunPose).toBe("tired");
    expect(fullAndOff.kunPose).toBe("off");
  });

  it("alerts the admin and raises the customer's hand while a handoff is pending", () => {
    const scene = deriveSceneState(
      makeInput({ preview: previewWith("pending_handoff") }),
    );

    expect(scene.mode).toBe("pending");
    expect(scene.customerPose).toBe("waiting");
    expect(scene.adminPose).toBe("alerted");
    expect(scene.statusLabel).toBe("Menunggu admin mengambil alih");
  });

  it("keeps the pending label even when KUN is inactive", () => {
    const scene = deriveSceneState(
      makeInput({ preview: previewWith("pending_handoff"), botActive: false }),
    );

    expect(scene.statusLabel).toBe("Menunggu admin mengambil alih");
  });

  it("names the viewer when the viewer took over", () => {
    const scene = deriveSceneState(
      makeInput({ preview: previewWith("human", "user_me") }),
    );

    expect(scene.mode).toBe("manual");
    expect(scene.adminPose).toBe("working");
    expect(scene.adminName).toBe("Kevin (Anda)");
    expect(scene.adminOwnership).toBe("viewer");
    expect(scene.statusLabel).toBe("Admin menangani percakapan");
  });

  it("never shows the viewer's name for another staff member's work", () => {
    const scene = deriveSceneState(
      makeInput({ preview: previewWith("human", "user_other") }),
    );

    expect(scene.adminName).toBe("Staf lain");
    expect(scene.adminOwnership).toBe("other");
  });

  it("uses a neutral label when manual mode has no recorded taker", () => {
    const scene = deriveSceneState(
      makeInput({ preview: previewWith("human", null) }),
    );

    expect(scene.adminName).toBe("Staf");
    expect(scene.adminOwnership).toBe("unknown");
  });

  it("ignores a stale takenOverBy once the conversation is back with KUN", () => {
    const scene = deriveSceneState(
      makeInput({ preview: previewWith("ai", "user_other") }),
    );

    expect(scene.adminOwnership).toBe("none");
    expect(scene.adminName).toBe("Kevin");
  });

  it("falls back to 'Admin' when the viewer has no name", () => {
    const idle = deriveSceneState(makeInput({ viewerName: null }));
    const taken = deriveSceneState(
      makeInput({
        viewerName: null,
        preview: previewWith("human", "user_me"),
      }),
    );

    expect(idle.adminName).toBe("Admin");
    expect(taken.adminName).toBe("Admin (Anda)");
  });
});

describe("deriveSceneState — team availability", () => {
  it("shows the desk as away when nobody is switched on and nothing is being handled", () => {
    const scene = deriveSceneState(makeInput({ staffAvailable: false }));

    expect(scene.adminPose).toBe("away");
    expect(scene.adminAway).toBe(true);
  });

  it("keeps the normal idle desk when someone is available", () => {
    const scene = deriveSceneState(makeInput({ staffAvailable: true }));

    expect(scene.adminPose).toBe("idle");
    expect(scene.adminAway).toBe(false);
  });

  it("counts an unknown answer (not loaded yet) as available", () => {
    const scene = deriveSceneState(makeInput());

    expect(scene.adminPose).toBe("idle");
    expect(scene.adminAway).toBe(false);
  });

  it("a waiting customer still alerts the desk even if nobody is switched on", () => {
    const scene = deriveSceneState(
      makeInput({
        preview: previewWith("pending_handoff"),
        staffAvailable: false,
      }),
    );

    expect(scene.adminPose).toBe("alerted");
    expect(scene.adminAway).toBe(false);
  });

  it("a person handling the conversation keeps the working desk", () => {
    const scene = deriveSceneState(
      makeInput({
        preview: previewWith("human", "user_me"),
        staffAvailable: false,
      }),
    );

    expect(scene.adminPose).toBe("working");
    expect(scene.adminAway).toBe(false);
  });

  it("is away with no live conversation at all", () => {
    const scene = deriveSceneState(
      makeInput({ preview: null, staffAvailable: false }),
    );

    expect(scene.adminPose).toBe("away");
  });
});

describe("isConversationQuiet", () => {
  const NOW = new Date("2026-12-23T10:00:00.000Z");
  const minutesAgo = (minutes: number) =>
    new Date(NOW.getTime() - minutes * 60_000).toISOString();

  it("is active up to and including the limit", () => {
    expect(isConversationQuiet(minutesAgo(5), NOW)).toBe(false);
    expect(
      isConversationQuiet(minutesAgo(ACTIVE_CONVERSATION_MINUTES), NOW),
    ).toBe(false);
  });

  it("is quiet after more than the limit", () => {
    expect(
      isConversationQuiet(minutesAgo(ACTIVE_CONVERSATION_MINUTES + 1), NOW),
    ).toBe(true);
    expect(isConversationQuiet(minutesAgo(600), NOW)).toBe(true);
  });

  // CHARACTERIZATION — an unknown or unreadable time never counts as quiet
  it("never calls an unknown or invalid time quiet", () => {
    expect(isConversationQuiet(null, NOW)).toBe(false);
    expect(isConversationQuiet(undefined, NOW)).toBe(false);
    expect(isConversationQuiet("not a date", NOW)).toBe(false);
  });
});

describe("deriveSceneState — quiet manual chats and a pending chat with the team off", () => {
  const NOW = new Date("2026-12-23T10:00:00.000Z");
  const minutesAgo = (minutes: number) =>
    new Date(NOW.getTime() - minutes * 60_000).toISOString();

  it("an active manual chat keeps the working desk", () => {
    const scene = deriveSceneState(
      makeInput({
        preview: previewWith("human", "user_me"),
        lastMessageAt: minutesAgo(5),
        now: NOW,
      }),
    );

    expect(scene.adminPose).toBe("working");
    expect(scene.manualQuiet).toBe(false);
    expect(scene.statusLabel).toBe("Admin menangani percakapan");
  });

  it("a quiet manual chat is no longer worked on: idle desk, quiet label, same owner", () => {
    const scene = deriveSceneState(
      makeInput({
        preview: previewWith("human", "user_me"),
        lastMessageAt: minutesAgo(180),
        now: NOW,
      }),
    );

    expect(scene.mode).toBe("manual");
    expect(scene.adminPose).toBe("idle");
    expect(scene.manualQuiet).toBe(true);
    expect(scene.statusLabel).toBe("Percakapan manual sedang sepi");
    expect(scene.adminOwnership).toBe("viewer");
  });

  it("a quiet manual chat with the team off shows the away desk", () => {
    const scene = deriveSceneState(
      makeInput({
        preview: previewWith("human", "user_me"),
        lastMessageAt: minutesAgo(180),
        now: NOW,
        staffAvailable: false,
      }),
    );

    expect(scene.adminPose).toBe("away");
    expect(scene.adminAway).toBe(true);
    expect(scene.teamUnavailable).toBe(true);
  });

  it("an active manual chat stays working even with the team off", () => {
    const scene = deriveSceneState(
      makeInput({
        preview: previewWith("human", "user_me"),
        lastMessageAt: minutesAgo(5),
        now: NOW,
        staffAvailable: false,
      }),
    );

    expect(scene.adminPose).toBe("working");
    expect(scene.adminAway).toBe(false);
  });

  // CHARACTERIZATION — without a known message time nothing is called quiet
  it("a manual chat with no known message time keeps the working desk", () => {
    const scene = deriveSceneState(
      makeInput({ preview: previewWith("human", "user_me"), now: NOW }),
    );

    expect(scene.adminPose).toBe("working");
    expect(scene.manualQuiet).toBe(false);
  });

  it("a pending chat with the team off keeps the alert and says the team is unavailable", () => {
    const scene = deriveSceneState(
      makeInput({
        preview: previewWith("pending_handoff"),
        staffAvailable: false,
      }),
    );

    expect(scene.adminPose).toBe("alerted");
    expect(scene.teamUnavailable).toBe(true);
    expect(scene.statusLabel).toBe(
      "Menunggu admin — tim sedang tidak tersedia",
    );
  });

  it("a pending chat with the team available keeps the original label", () => {
    const scene = deriveSceneState(
      makeInput({
        preview: previewWith("pending_handoff"),
        staffAvailable: true,
      }),
    );

    expect(scene.teamUnavailable).toBe(false);
    expect(scene.statusLabel).toBe("Menunggu admin mengambil alih");
  });
});
