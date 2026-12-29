import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ incr: vi.fn(), expire: vi.fn() }));

vi.mock("@/lib/env", () => ({
  env: { upstashRedisUrl: "https://redis.test", upstashRedisToken: "token" },
}));
vi.mock("@upstash/redis", () => ({
  Redis: vi.fn(function () {
    return { incr: m.incr, expire: m.expire };
  }),
}));

import { takeMonthlyImport } from "./import-allowance";

const NOW = new Date("2026-12-31T23:00:00Z");

describe("takeMonthlyImport", () => {
  beforeEach(() => vi.clearAllMocks());

  it("counts per org, kind and UTC month, and sets an expiry once", async () => {
    m.incr.mockResolvedValue(1);

    expect(await takeMonthlyImport("org_1", "photo", 10, NOW)).toBe(true);
    expect(m.incr).toHaveBeenCalledWith(
      "kundesk:rl:import-month:photo:2026-12:org_1",
    );
    expect(m.expire).toHaveBeenCalledTimes(1);
  });

  it("allows the last one and blocks the next", async () => {
    m.incr.mockResolvedValueOnce(10).mockResolvedValueOnce(11);

    expect(await takeMonthlyImport("org_1", "photo", 10, NOW)).toBe(true);
    expect(await takeMonthlyImport("org_1", "photo", 10, NOW)).toBe(false);
    expect(m.expire).not.toHaveBeenCalled();
  });
});
