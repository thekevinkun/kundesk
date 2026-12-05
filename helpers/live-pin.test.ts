import { describe, expect, it } from "vitest";
import {
  liveConversationKey,
  pickCachedPreview,
  shouldPlaySceneEvent,
} from "@/helpers/live-pin";
import type { LiveConversationPreview } from "@/types/dashboard";

describe("shouldPlaySceneEvent", () => {
  it("plays everything while following the newest conversation", () => {
    expect(shouldPlaySceneEvent(7, null)).toBe(true);
    expect(shouldPlaySceneEvent(undefined, null)).toBe(true);
  });

  it("plays only the pinned conversation's events while pinned", () => {
    expect(shouldPlaySceneEvent(7, 7)).toBe(true);
    expect(shouldPlaySceneEvent(8, 7)).toBe(false);
  });

  it("still plays organization-wide events such as quota while pinned", () => {
    expect(shouldPlaySceneEvent(undefined, 7)).toBe(true);
  });
});

describe("liveConversationKey", () => {
  it("uses the plain key for the newest conversation", () => {
    expect(liveConversationKey("org_1", null)).toEqual([
      "dashboard",
      "org_1",
      "live-conversation",
    ]);
  });

  it("extends the same key for a pinned conversation, so a prefix invalidation reaches both", () => {
    const newest = liveConversationKey("org_1", null);
    const pinned = liveConversationKey("org_1", 7);
    expect(pinned).toEqual([...newest, "pinned", 7]);
    expect(pinned.slice(0, newest.length)).toEqual([...newest]);
  });

  it("keeps organizations apart", () => {
    expect(liveConversationKey("org_1", 7)).not.toEqual(
      liveConversationKey("org_2", 7),
    );
  });
});

// Only the fields the helper reads matter; the rest is filled with plain defaults
const preview = (id: number): LiveConversationPreview => ({
  id,
  sessionId: `session-${id}`,
  deliveryChannel: "web_widget",
  handoffStatus: "ai",
  takenOverBy: null,
  takenOverByName: null,
  takenOverAt: null,
  messages: [],
});

describe("pickCachedPreview", () => {
  it("prefers the copy that belongs to the event's conversation", () => {
    expect(pickCachedPreview([preview(1), preview(2)], 2)?.id).toBe(2);
  });

  it("falls back to the first cached copy when none matches", () => {
    expect(pickCachedPreview([preview(1), preview(2)], 9)?.id).toBe(1);
  });

  it("falls back to the first cached copy when the event has no conversation", () => {
    expect(pickCachedPreview([preview(1), preview(2)], undefined)?.id).toBe(1);
  });

  it("skips missing copies", () => {
    expect(pickCachedPreview([undefined, null, preview(3)], 3)?.id).toBe(3);
    expect(pickCachedPreview([undefined, null], 3)).toBeNull();
    expect(pickCachedPreview([], undefined)).toBeNull();
  });
});
