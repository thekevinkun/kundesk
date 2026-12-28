// Unit tests for lib/actions/staff.ts — the signed-in person's own availability switch
// Pure control flow: auth and the query helpers are mocked

import { describe, it, expect, vi, beforeEach } from "vitest";

// Hoisted so the vi.mock factories below can reference them (rule 163)
const m = vi.hoisted(() => ({
  requireOrg: vi.fn(),
  ensureStaffProfile: vi.fn(),
  getStaffAvailability: vi.fn(),
  setStaffAvailability: vi.fn(),
  isAnyStaffAvailable: vi.fn(),
  captureException: vi.fn(),
  findChats: vi.fn(),
  releaseChats: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireOrg: m.requireOrg }));
vi.mock("@/lib/db/queries/staff", () => ({
  ensureStaffProfile: m.ensureStaffProfile,
  getStaffAvailability: m.getStaffAvailability,
  setStaffAvailability: m.setStaffAvailability,
  isAnyStaffAvailable: m.isAnyStaffAvailable,
}));
vi.mock("@sentry/nextjs", () => ({ captureException: m.captureException }));
vi.mock("@/lib/conversations/release-on-switch-off", () => ({
  findChatsToRelease: m.findChats,
  releaseChatsOnSwitchOff: m.releaseChats,
}));

import {
  getMyStaffAvailabilityAction,
  setMyStaffAvailabilityAction,
  getOrgStaffAvailabilityAction,
} from "./staff";

describe("staff availability actions", () => {
  beforeEach(() => {
    // Reset also clears leftover once-queues, so every default is set again here
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    m.requireOrg.mockResolvedValue({ orgId: "org_a", userId: "user_1" });
    m.ensureStaffProfile.mockResolvedValue(undefined);
    m.getStaffAvailability.mockResolvedValue(true);
    m.setStaffAvailability.mockResolvedValue(undefined);
    m.isAnyStaffAvailable.mockResolvedValue(true);
    m.releaseChats.mockResolvedValue({ failed: 0 });
  });

  describe("getMyStaffAvailabilityAction", () => {
    it("returns the person's own switch, read with the org and user from the session", async () => {
      m.getStaffAvailability.mockResolvedValue(false);

      const result = await getMyStaffAvailabilityAction();

      expect(result).toEqual({ ok: true, isAvailable: false });
      expect(m.getStaffAvailability).toHaveBeenCalledWith("org_a", "user_1");
    });

    it("creates the person's row first, then reads it", async () => {
      await getMyStaffAvailabilityAction();

      expect(m.ensureStaffProfile).toHaveBeenCalledWith("org_a", "user_1");
      const ensureOrder = m.ensureStaffProfile.mock
        .invocationCallOrder[0] as number;
      const readOrder = m.getStaffAvailability.mock
        .invocationCallOrder[0] as number;
      expect(ensureOrder).toBeLessThan(readOrder);
    });

    it("never writes the switch", async () => {
      await getMyStaffAvailabilityAction();

      expect(m.setStaffAvailability).not.toHaveBeenCalled();
    });

    it("answers a plain error and reports to Sentry when the database fails", async () => {
      const boom = new Error("neon timeout");
      m.getStaffAvailability.mockRejectedValueOnce(boom);

      const result = await getMyStaffAvailabilityAction();

      expect(result).toEqual({
        ok: false,
        error: "Gagal memuat status ketersediaan",
      });
      expect(m.captureException).toHaveBeenCalledWith(boom, {
        tags: { area: "staff-availability" },
      });
    });

    it("touches no data when there is no signed-in organization", async () => {
      m.requireOrg.mockRejectedValueOnce(new Error("Unauthenticated"));

      const result = await getMyStaffAvailabilityAction();

      expect(result.ok).toBe(false);
      expect(m.ensureStaffProfile).not.toHaveBeenCalled();
      expect(m.getStaffAvailability).not.toHaveBeenCalled();
    });
  });

  describe("setMyStaffAvailabilityAction", () => {
    it.each([true, false])(
      "saves %s for the signed-in person only",
      async (value) => {
        const result = await setMyStaffAvailabilityAction(value);

        expect(result).toEqual({ ok: true, isAvailable: value });
        expect(m.setStaffAvailability).toHaveBeenCalledWith(
          "org_a",
          "user_1",
          value,
        );
      },
    );

    it.each([
      ["a string", "false"],
      ["a number", 1],
      ["null", null],
      ["undefined", undefined],
      ["an object", { isAvailable: false }],
    ])(
      "rejects %s before touching auth or the database",
      async (_label, raw) => {
        const result = await setMyStaffAvailabilityAction(raw);

        expect(result).toEqual({ ok: false, error: "Nilai tidak valid" });
        expect(m.requireOrg).not.toHaveBeenCalled();
        expect(m.setStaffAvailability).not.toHaveBeenCalled();
      },
    );

    // A client can never choose whose switch changes: org and user come from the session only
    it("ignores an org id or user id smuggled into the input", async () => {
      const result = await setMyStaffAvailabilityAction({
        orgId: "org_b",
        userId: "user_2",
        isAvailable: false,
      });

      expect(result.ok).toBe(false);
      expect(m.setStaffAvailability).not.toHaveBeenCalled();
    });

    it("answers a plain error and reports to Sentry when the save fails", async () => {
      const boom = new Error("neon timeout");
      m.setStaffAvailability.mockRejectedValueOnce(boom);

      const result = await setMyStaffAvailabilityAction(false);

      expect(result).toEqual({
        ok: false,
        error: "Gagal menyimpan status ketersediaan",
      });
      expect(m.captureException).toHaveBeenCalledWith(boom, {
        tags: { area: "staff-availability" },
      });
    });

    it("saves nothing when there is no signed-in organization", async () => {
      m.requireOrg.mockRejectedValueOnce(new Error("Unauthenticated"));

      const result = await setMyStaffAvailabilityAction(true);

      expect(result.ok).toBe(false);
      expect(m.setStaffAvailability).not.toHaveBeenCalled();
    });
  });
});

describe("getOrgStaffAvailabilityAction", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.requireOrg.mockResolvedValue({ orgId: "org_a", userId: "user_1" });
    m.isAnyStaffAvailable.mockResolvedValue(true);
  });

  it.each([true, false])(
    "returns the org-wide answer %s, asked for the signed-in org only",
    async (value) => {
      m.isAnyStaffAvailable.mockResolvedValue(value);

      const result = await getOrgStaffAvailabilityAction();

      expect(result).toEqual({ ok: true, isAvailable: value });
      expect(m.isAnyStaffAvailable).toHaveBeenCalledWith("org_a");
    },
  );

  it("creates and changes nothing", async () => {
    await getOrgStaffAvailabilityAction();

    expect(m.ensureStaffProfile).not.toHaveBeenCalled();
    expect(m.setStaffAvailability).not.toHaveBeenCalled();
  });

  it("answers a plain error and reports to Sentry when the database fails", async () => {
    const boom = new Error("neon timeout");
    m.isAnyStaffAvailable.mockRejectedValueOnce(boom);

    const result = await getOrgStaffAvailabilityAction();

    expect(result).toEqual({
      ok: false,
      error: "Gagal memuat status ketersediaan tim",
    });
    expect(m.captureException).toHaveBeenCalledWith(boom, {
      tags: { area: "staff-availability" },
    });
  });

  it("asks nothing when there is no signed-in organization", async () => {
    m.requireOrg.mockRejectedValueOnce(new Error("Unauthenticated"));

    const result = await getOrgStaffAvailabilityAction();

    expect(result.ok).toBe(false);
    expect(m.isAnyStaffAvailable).not.toHaveBeenCalled();
  });
});

describe("returning chats on switch-off", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    m.requireOrg.mockResolvedValue({ orgId: "org_a", userId: "user_1" });
    m.releaseChats.mockResolvedValue({ failed: 0 });
  });

  it("returns chats only when switching off", async () => {
    await setMyStaffAvailabilityAction(true);
    expect(m.releaseChats).not.toHaveBeenCalled();

    await setMyStaffAvailabilityAction(false);
    expect(m.releaseChats).toHaveBeenCalledWith("org_a", "user_1");
  });

  it("keeps the switch off and says so when a chat could not be returned", async () => {
    m.releaseChats.mockResolvedValue({ failed: 1 });

    expect(await setMyStaffAvailabilityAction(false)).toEqual({
      ok: true,
      isAvailable: false,
      releaseIncomplete: true,
    });
  });
});
