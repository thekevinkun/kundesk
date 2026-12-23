// Tenant-scope tests for lib/db/queries/staff.ts
// The mocked drizzle operators turn every filter into plain data, so each query's org (and user)
// scoping can be asserted. This pins the filters; it cannot prove the real SQL (rule 262).

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

type Row = Record<string, unknown>;

// Hoisted so the vi.mock factories below can reference them (rule 163)
const m = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  where: vi.fn(),
  join: vi.fn(),
  insertValues: vi.fn(),
  conflictUpdate: vi.fn(),
  conflictNothing: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    // select().from().innerJoin(orgs, cond).where(filter)[.limit(1)] — awaited with or without limit
    select: () => ({
      from: () => ({
        innerJoin: (table: unknown, condition: unknown) => {
          m.join(table, condition);
          return {
            where: (filter: unknown) => {
              m.where(filter);
              return Object.assign(Promise.resolve(m.rows), {
                limit: () => Promise.resolve(m.rows),
              });
            },
          };
        },
      }),
    }),
    // insert().values().onConflictDoUpdate / onConflictDoNothing
    insert: () => ({
      values: (values: Row) => {
        m.insertValues(values);
        return {
          onConflictDoUpdate: (arg: Row) => {
            m.conflictUpdate(arg);
            return Promise.resolve(undefined);
          },
          onConflictDoNothing: (arg: Row) => {
            m.conflictNothing(arg);
            return Promise.resolve(undefined);
          },
        };
      },
    }),
  },
}));
// Operators become plain data so the exact filters can be asserted
vi.mock("drizzle-orm", () => ({
  and: (...args: unknown[]) => ({ op: "and", args }),
  eq: (a: unknown, b: unknown) => ({ op: "eq", a, b }),
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
    op: "sql",
    strings,
    values,
  }),
}));
// Columns are just their own names — enough to tell filters apart
vi.mock("@/lib/db/schema", () => ({
  orgs: { id: "orgs.id", timezone: "orgs.timezone" },
  staffProfiles: {
    orgId: "staffProfiles.orgId",
    userId: "staffProfiles.userId",
    isAvailable: "staffProfiles.isAvailable",
    availabilityChangedAt: "staffProfiles.availabilityChangedAt",
    updatedAt: "staffProfiles.updatedAt",
  },
}));

import {
  ensureStaffProfile,
  getStaffAvailability,
  isAnyStaffAvailable,
  setStaffAvailability,
} from "./staff";

// 10.00 WIB on 23 December — the business day began at 17:00 UTC the evening before
const NOW = new Date("2026-12-23T03:00:00.000Z");
const TODAY = new Date("2026-12-23T01:00:00.000Z");
const YESTERDAY = new Date("2026-12-22T09:00:00.000Z");

const staffRow = (isAvailable: boolean, availabilityChangedAt: Date): Row => ({
  isAvailable,
  availabilityChangedAt,
  timeZone: "Asia/Jakarta",
});

describe("staff queries — tenant scope", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    // Only fake Date — real timers keep promises flowing
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    m.rows = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("getStaffAvailability", () => {
    it("filters by BOTH the org and the person, and joins the org's own timezone", async () => {
      await getStaffAvailability("org_a", "user_1");

      expect(m.where).toHaveBeenCalledWith({
        op: "and",
        args: [
          { op: "eq", a: "staffProfiles.orgId", b: "org_a" },
          { op: "eq", a: "staffProfiles.userId", b: "user_1" },
        ],
      });
      // The timezone comes from the org the row belongs to, never from another org
      expect(m.join).toHaveBeenCalledWith(expect.anything(), {
        op: "eq",
        a: "orgs.id",
        b: "staffProfiles.orgId",
      });
    });

    it("the same person in two orgs is read with two different filters", async () => {
      await getStaffAvailability("org_a", "user_1");
      await getStaffAvailability("org_b", "user_1");

      const filters = m.where.mock.calls.map((call) => JSON.stringify(call[0]));
      expect(filters[0]).toContain("org_a");
      expect(filters[0]).not.toContain("org_b");
      expect(filters[1]).toContain("org_b");
      expect(filters[1]).not.toContain("org_a");
    });

    it("counts a person with no row as available", async () => {
      m.rows = [];

      expect(await getStaffAvailability("org_a", "user_1")).toBe(true);
    });

    it("applies the daily reset: off today is off, off yesterday is available again", async () => {
      m.rows = [staffRow(false, TODAY)];
      expect(await getStaffAvailability("org_a", "user_1")).toBe(false);

      m.rows = [staffRow(false, YESTERDAY)];
      expect(await getStaffAvailability("org_a", "user_1")).toBe(true);
    });
  });

  describe("isAnyStaffAvailable", () => {
    it("reads ONLY the asked org's rows", async () => {
      await isAnyStaffAvailable("org_a");

      expect(m.where).toHaveBeenCalledWith({
        op: "eq",
        a: "staffProfiles.orgId",
        b: "org_a",
      });
    });

    it("two orgs are asked with two different filters, so one org's switches never decide for another", async () => {
      await isAnyStaffAvailable("org_a");
      await isAnyStaffAvailable("org_b");

      const filters = m.where.mock.calls.map((call) => JSON.stringify(call[0]));
      expect(filters[0]).toContain("org_a");
      expect(filters[0]).not.toContain("org_b");
      expect(filters[1]).toContain("org_b");
      expect(filters[1]).not.toContain("org_a");
    });

    it("counts an org with no rows as available", async () => {
      m.rows = [];

      expect(await isAnyStaffAvailable("org_a")).toBe(true);
    });

    it("is unavailable only when every row is off today", async () => {
      m.rows = [staffRow(false, TODAY), staffRow(false, TODAY)];
      expect(await isAnyStaffAvailable("org_a")).toBe(false);

      m.rows = [staffRow(false, TODAY), staffRow(true, TODAY)];
      expect(await isAnyStaffAvailable("org_a")).toBe(true);

      m.rows = [staffRow(false, YESTERDAY), staffRow(false, YESTERDAY)];
      expect(await isAnyStaffAvailable("org_a")).toBe(true);
    });
  });

  describe("setStaffAvailability", () => {
    it("writes the row of THIS org and person, conflicting on that same pair", async () => {
      await setStaffAvailability("org_a", "user_1", false);

      expect(m.insertValues).toHaveBeenCalledWith({
        orgId: "org_a",
        userId: "user_1",
        isAvailable: false,
      });
      expect(m.conflictUpdate).toHaveBeenCalledWith({
        target: ["staffProfiles.orgId", "staffProfiles.userId"],
        set: {
          isAvailable: false,
          availabilityChangedAt: expect.objectContaining({ op: "sql" }),
          updatedAt: expect.objectContaining({ op: "sql" }),
        },
      });
    });
  });

  describe("ensureStaffProfile", () => {
    it("creates the row of THIS org and person and never overwrites an existing one", async () => {
      await ensureStaffProfile("org_a", "user_1");

      expect(m.insertValues).toHaveBeenCalledWith({
        orgId: "org_a",
        userId: "user_1",
      });
      expect(m.conflictNothing).toHaveBeenCalledWith({
        target: ["staffProfiles.orgId", "staffProfiles.userId"],
      });
      expect(m.conflictUpdate).not.toHaveBeenCalled();
    });
  });
});
