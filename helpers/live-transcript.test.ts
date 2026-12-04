import { describe, expect, it } from "vitest";
import {
  LIVE_PREVIEW_MESSAGE_LIMIT,
  NEAR_BOTTOM_PX,
  getNewMessageIds,
  getOpenAction,
  getTakeoverInfo,
  isNearBottom,
} from "@/helpers/live-transcript";

describe("getOpenAction", () => {
  it("is loudest for a customer waiting on staff", () => {
    expect(getOpenAction("pending_handoff", "user")).toEqual({
      label: "Tangani",
      tone: "danger",
    });
  });

  it("asks for a reply when the customer wrote last in a manual chat", () => {
    expect(getOpenAction("human", "user")).toEqual({
      label: "Balas",
      tone: "brand",
    });
  });

  it("just opens a manual chat when staff or KUN spoke last", () => {
    expect(getOpenAction("human", "human_agent").label).toBe("Buka");
    expect(getOpenAction("human", "assistant").label).toBe("Buka");
    expect(getOpenAction("human", null).label).toBe("Buka");
  });

  it("stays quiet while KUN handles the chat", () => {
    expect(getOpenAction("ai", "user")).toEqual({
      label: "Pantau",
      tone: "quiet",
    });
  });
});

describe("getTakeoverInfo", () => {
  const manual = {
    handoffStatus: "human",
    takenOverAt: "2026-11-26T10:00:00.000Z",
    adminName: "Rhayana",
    adminOwnership: "other" as const,
  };

  it("names who took over and when", () => {
    expect(getTakeoverInfo(manual)).toEqual({
      takenOverAt: "2026-11-26T10:00:00.000Z",
      byName: "Rhayana",
    });
  });

  it("shows nothing outside manual mode, even with an old takeover time", () => {
    expect(getTakeoverInfo({ ...manual, handoffStatus: "ai" })).toBeNull();
    expect(
      getTakeoverInfo({ ...manual, handoffStatus: "pending_handoff" }),
    ).toBeNull();
  });

  it("shows nothing without a takeover time", () => {
    expect(getTakeoverInfo({ ...manual, takenOverAt: null })).toBeNull();
  });

  it("shows nothing when nobody owns the desk, since a name would be a guess", () => {
    expect(getTakeoverInfo({ ...manual, adminOwnership: "none" })).toBeNull();
  });

  it("uses the desk name as is for the viewer and for an unknown taker", () => {
    expect(
      getTakeoverInfo({
        ...manual,
        adminName: "Kevin (Anda)",
        adminOwnership: "viewer",
      })?.byName,
    ).toBe("Kevin (Anda)");
    expect(
      getTakeoverInfo({
        ...manual,
        adminName: "Staf",
        adminOwnership: "unknown",
      })?.byName,
    ).toBe("Staf");
  });
});

describe("getNewMessageIds", () => {
  it("treats the first load as having nothing new", () => {
    expect(getNewMessageIds(null, [1, 2, 3])).toEqual([]);
  });

  it("returns only ids that were not there before", () => {
    expect(getNewMessageIds(new Set([1, 2]), [1, 2, 3, 4])).toEqual([3, 4]);
  });

  it("returns nothing when the list is unchanged", () => {
    expect(getNewMessageIds(new Set([1, 2]), [1, 2])).toEqual([]);
  });

  it("ignores messages that scrolled out of the window", () => {
    expect(getNewMessageIds(new Set([1, 2, 3]), [2, 3, 4])).toEqual([4]);
  });
});

describe("isNearBottom", () => {
  it("is true exactly at the bottom", () => {
    expect(
      isNearBottom({ scrollTop: 100, clientHeight: 200, scrollHeight: 300 }),
    ).toBe(true);
  });

  it("is true within the threshold and false just past it", () => {
    expect(
      isNearBottom({
        scrollTop: 300 - 200 - NEAR_BOTTOM_PX,
        clientHeight: 200,
        scrollHeight: 300,
      }),
    ).toBe(true);
    expect(
      isNearBottom({
        scrollTop: 300 - 200 - NEAR_BOTTOM_PX - 1,
        clientHeight: 200,
        scrollHeight: 300,
      }),
    ).toBe(false);
  });

  it("is true when there is nothing to scroll", () => {
    expect(
      isNearBottom({ scrollTop: 0, clientHeight: 300, scrollHeight: 120 }),
    ).toBe(true);
  });

  it("is false when the reader is at the top of a long list", () => {
    expect(
      isNearBottom({ scrollTop: 0, clientHeight: 200, scrollHeight: 900 }),
    ).toBe(false);
  });
});

describe("LIVE_PREVIEW_MESSAGE_LIMIT", () => {
  it("loads more than the old four, so the box has something to scroll", () => {
    expect(LIVE_PREVIEW_MESSAGE_LIMIT).toBeGreaterThan(4);
  });
});
