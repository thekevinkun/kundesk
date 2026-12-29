// Monthly cap on paid catalog reads. The hourly and daily limiters stop bursts; this one
// bounds what a single org can cost in a month, because imports don't use the message quota.

import { env } from "@/lib/env";

// Longer than any month, so an old counter cleans itself up
const COUNTER_TTL_SECONDS = 40 * 24 * 60 * 60;

export async function takeMonthlyImport(
  orgId: string,
  kind: "photo" | "text",
  max: number,
  now: Date = new Date(),
): Promise<boolean> {
  if (!env.upstashRedisUrl || !env.upstashRedisToken) {
    throw new Error("Upstash Redis credentials required");
  }
  const { Redis } = await import("@upstash/redis");
  const redis = new Redis({
    url: env.upstashRedisUrl,
    token: env.upstashRedisToken,
  });

  // UTC calendar month, the same period as the message quota
  const month = now.toISOString().slice(0, 7);
  const key = `kundesk:rl:import-month:${kind}:${month}:${orgId}`;

  const used = await redis.incr(key);
  if (used === 1) await redis.expire(key, COUNTER_TTL_SECONDS);
  return used <= max;
}
