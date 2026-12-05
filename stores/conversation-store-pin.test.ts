import { beforeEach, describe, expect, it } from "vitest";
import { useConversationStore } from "@/stores/conversation-store";

const state = () => useConversationStore.getState();

beforeEach(() => {
  // Start every test from "following the newest conversation" with no event on stage
  useConversationStore.setState({
    pinnedConversationId: null,
    liveWorkspaceEvent: null,
  });
});

describe("pinned conversation", () => {
  it("starts by following the newest conversation", () => {
    expect(state().pinnedConversationId).toBeNull();
  });

  it("pins a conversation and lets go of it again", () => {
    state().pinConversation(7);
    expect(state().pinnedConversationId).toBe(7);

    state().unpinConversation();
    expect(state().pinnedConversationId).toBeNull();
  });

  it("replaces the pin when another conversation is pinned", () => {
    state().pinConversation(7);
    state().pinConversation(9);
    expect(state().pinnedConversationId).toBe(9);
  });

  it.each([0, -3, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "ignores the unusable id %s",
    (id) => {
      state().pinConversation(5);
      state().pinConversation(id);
      expect(state().pinnedConversationId).toBe(5);
    },
  );
});

describe("live workspace events and conversation ids", () => {
  it("keeps the old shape for an event without a conversation", () => {
    state().setLiveWorkspaceEvent("quota-warning");
    const event = state().liveWorkspaceEvent;

    expect(event).not.toBeNull();
    expect(event).not.toHaveProperty("conversationId");
    expect(event?.type).toBe("quota-warning");
  });

  it("carries the conversation id when one is given", () => {
    state().setLiveWorkspaceEvent("customer-message-ai", 42);
    expect(state().liveWorkspaceEvent).toMatchObject({
      type: "customer-message-ai",
      conversationId: 42,
    });
  });

  it("gives every event a new, larger id", () => {
    state().setLiveWorkspaceEvent("kun-reply", 1);
    const first = state().liveWorkspaceEvent?.id ?? 0;
    state().setLiveWorkspaceEvent("kun-reply", 1);
    const second = state().liveWorkspaceEvent?.id ?? 0;

    expect(second).toBeGreaterThan(first);
  });
});
