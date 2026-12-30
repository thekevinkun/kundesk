// Upstash Redis client + 4 rate limiters
// Serverless-compatible — uses HTTP-based @upstash/redis, not ioredis
// Rate limiters are initialized lazily — only when first called

import { env } from "@/lib/env";
import { redisOrFallback } from "./fail-open";
import { parseStoredHours } from "@/helpers/knowledge-schemas";
import type { ProfileData } from "@/types/knowledge";

// Lazy Redis client — initialized on first use to avoid cold start overhead
let _redis: import("@upstash/redis").Redis | null = null;

// Returns the Redis client — throws if credentials are missing
async function getRedis(): Promise<import("@upstash/redis").Redis> {
  if (_redis) return _redis;

  if (!env.upstashRedisUrl || !env.upstashRedisToken) {
    throw new Error(
      "Upstash Redis credentials required (UPSTASH_REDIS_REST_URL + TOKEN)",
    );
  }

  const { Redis } = await import("@upstash/redis");
  _redis = new Redis({
    url: env.upstashRedisUrl,
    token: env.upstashRedisToken,
  });

  return _redis;
}

// Rate limit result — passed back to route handlers
export interface RateLimitResult {
  success: boolean; // true = allowed, false = blocked
  remaining: number; // requests remaining in window
  reset: number; // Unix timestamp when window resets
}

// 4 rate limiters — each scoped to a specific concern

// chatRateLimit — 20 req/min per IP — protects OpenAI credits
export async function checkChatRateLimit(ip: string): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(20, "1 m"),
    prefix: "kundesk:rl:chat:ip",
  });

  const result = await limiter.limit(ip);
  return {
    success: result.success,
    remaining: result.remaining,
    reset: result.reset,
  };
}

// chatDailyLimit — 50 messages/day per visitor IP per org
// The per-minute limits stop floods; this stops one visitor from using up a shop's monthly quota.
// Generous on purpose: several customers can share one IP (shop Wi-Fi, mobile carriers)
export const CHAT_DAILY_LIMIT = 50;

export async function checkChatDailyLimit(
  ip: string,
  orgId: string,
): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(CHAT_DAILY_LIMIT, "1 d"),
    prefix: "kundesk:rl:chat:day",
  });

  const result = await limiter.limit(`${orgId}:${ip}`);
  return {
    success: result.success,
    remaining: result.remaining,
    reset: result.reset,
  };
}

// orgMessageLimit — 60 req/min per org — prevents single org from monopolizing
export async function checkOrgMessageLimit(
  orgId: string,
): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(60, "1 m"),
    prefix: "kundesk:rl:chat:org",
  });

  const result = await limiter.limit(orgId);
  return {
    success: result.success,
    remaining: result.remaining,
    reset: result.reset,
  };
}

// uploadRateLimit — 10 uploads/hour per org — prevents abuse of S3 + processing
export async function checkUploadRateLimit(
  orgId: string,
): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(10, "1 h"),
    prefix: "kundesk:rl:upload:org",
  });

  const result = await limiter.limit(orgId);
  return {
    success: result.success,
    remaining: result.remaining,
    reset: result.reset,
  };
}

// authRateLimit — 10 req/15min per IP — prevents brute force on auth endpoints
export async function checkAuthRateLimit(ip: string): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(10, "15 m"),
    prefix: "kundesk:rl:auth:ip",
  });

  const result = await limiter.limit(ip);
  return {
    success: result.success,
    remaining: result.remaining,
    reset: result.reset,
  };
}

// widgetRateLimit — 60 req/min per IP+org combination
// Public endpoint — must be permissive enough for real page views
// Keyed by IP+slug together — one user visiting multiple orgs doesn't trigger limit
// Multiple users behind same NAT hitting same widget also won't collide
export async function checkWidgetRateLimit(
  ip: string,
  orgSlug: string,
): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(60, "1 m"),
    prefix: "kundesk:rl:widget",
  });

  // Key combines IP + slug — prevents single IP hammering all orgs
  // but doesn't punish legitimate traffic from shared IPs on one site
  const result = await limiter.limit(`${ip}:${orgSlug}`);
  return {
    success: result.success,
    remaining: result.remaining,
    reset: result.reset,
  };
}

// knowledgeWriteLimit — 200 saves/hour per org
// Every knowledge save calls OpenAI to embed, so this bounds cost and abuse.
// Generous enough to type a whole menu in one sitting (Rumah Paco has ~190 entries)
export async function checkKnowledgeWriteLimit(
  orgId: string,
): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(200, "1 h"),
    prefix: "kundesk:rl:knowledge:org",
  });

  const result = await limiter.limit(orgId);
  return {
    success: result.success,
    remaining: result.remaining,
    reset: result.reset,
  };
}

// knowledgeImportLimit — protects OpenAI credits from catalog import (text → items extraction).
// One count = one extraction call (a batch of up to ~30 lines), so a 190-item catalog costs about 7.
// Two windows: 20/hour stops a script hammering the endpoint; 60/day stops farming free accounts.
// The hourly check runs first so a request blocked by it never uses up the day's allowance.
export async function checkKnowledgeImportLimit(
  orgId: string,
): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const hourly = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(20, "1 h"),
    prefix: "kundesk:rl:knowledge-import:hour:org",
  });

  const hourlyResult = await hourly.limit(orgId);
  if (!hourlyResult.success) {
    return {
      success: false,
      remaining: hourlyResult.remaining,
      reset: hourlyResult.reset,
    };
  }

  const daily = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(60, "1 d"),
    prefix: "kundesk:rl:knowledge-import:day:org",
  });

  const dailyResult = await daily.limit(orgId);
  return {
    success: dailyResult.success,
    // Report whichever window is closer to running out
    remaining: Math.min(hourlyResult.remaining, dailyResult.remaining),
    reset: dailyResult.success ? hourlyResult.reset : dailyResult.reset,
  };
}

// knowledgeImportPhotoLimit — protects OpenAI credits from photo import (image → items extraction).
// Separate from the text limiter on purpose: a photo read costs far more (about 25,000 image tokens
// plus a long answer), so it gets a smaller allowance and never uses up the text one.
// One count = one photo read. Two windows: 10/hour stops a script hammering the endpoint;
// 30/day caps what one org can spend. The hourly check runs first so a request blocked by it
// never uses up the day's allowance. Both numbers are starting guesses.
export async function checkKnowledgeImportPhotoLimit(
  orgId: string,
): Promise<RateLimitResult> {
  const redis = await getRedis();
  const { Ratelimit } = await import("@upstash/ratelimit");

  const hourly = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(10, "1 h"),
    prefix: "kundesk:rl:knowledge-import-photo:hour:org",
  });

  const hourlyResult = await hourly.limit(orgId);
  if (!hourlyResult.success) {
    return {
      success: false,
      remaining: hourlyResult.remaining,
      reset: hourlyResult.reset,
    };
  }

  const daily = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(30, "1 d"),
    prefix: "kundesk:rl:knowledge-import-photo:day:org",
  });

  const dailyResult = await daily.limit(orgId);
  return {
    success: dailyResult.success,
    // Report whichever window is closer to running out
    remaining: Math.min(hourlyResult.remaining, dailyResult.remaining),
    reset: dailyResult.success ? hourlyResult.reset : dailyResult.reset,
  };
}

// Generic cache get/set — used for response caching
export async function cacheGet(key: string): Promise<string | null> {
  const redis = await getRedis();
  return redis.get<string>(key);
}

// Sets a cached value with TTL (in seconds)
// used for caching expensive responses like embeddings or LLM output
export async function cacheSet(
  key: string,
  value: string,
  ttlSeconds: number,
): Promise<void> {
  const redis = await getRedis();
  await redis.set(key, value, { ex: ttlSeconds });
}

// Deletes a cached key immediately — used for cache invalidation on writes
// Called whenever org or chatbot data changes so stale data is never served
export async function cacheDelete(key: string): Promise<void> {
  const redis = await getRedis();
  await redis.del(key);
}

// Cache read that never throws: if Redis fails or hangs it counts as a MISS, so the caller loads
// from Neon. Only the cached getters below use it — strict callers keep using cacheGet.
export async function cacheGetOrMiss(key: string): Promise<string | null> {
  return redisOrFallback("cache-get", () => cacheGet(key), null);
}

// Cache write that never throws: the data was already loaded, so a failed write only costs a
// future cache miss
export async function cacheSetOrSkip(
  key: string,
  value: string,
  ttlSeconds: number,
): Promise<void> {
  await redisOrFallback(
    "cache-set",
    () => cacheSet(key, value, ttlSeconds),
    undefined,
  );
}

// Local dev shares Redis with production but has its own database, and both use the same slugs.
// A separate root stops a local run from handing its org IDs to the live chat page.
const CACHE_ROOT =
  process.env.NODE_ENV === "development"
    ? "kundesk:dev:cache"
    : "kundesk:cache";

// Cache key helpers — centralized so naming is never inconsistent
export const CacheKeys = {
  // Keyed by slug — used in chat route (entry point is always slug)
  orgBySlug: (slug: string) => `${CACHE_ROOT}:org:slug:${slug}`,
  // Keyed by orgId — used for invalidation from billing/chatbot actions
  orgById: (orgId: string) => `${CACHE_ROOT}:org:id:${orgId}`,
  // Keyed by orgId — chatbot config rarely changes
  chatbot: (orgId: string) => `${CACHE_ROOT}:chatbot:${orgId}`,
  // Keyed by orgId — compiled business profile block (cached by the chat route in a later PR)
  profile: (orgId: string) => `${CACHE_ROOT}:profile:${orgId}`,
  // Topic grouping of customer questions — keyed by org and a fingerprint of the question set
  // Stores topic labels and positions only, never customer text
  analyticsTopics: (orgId: string, fingerprint: string) =>
    `${CACHE_ROOT}:analytics:topics:${orgId}:${fingerprint}`,
  // Short "grouping just failed" marker — stops every page render re-trying a service that is down
  analyticsTopicsFailed: (orgId: string) =>
    `${CACHE_ROOT}:analytics:topics-failed:${orgId}`,
} as const;

// Org cache TTL — 5 minutes
// Short because messagesUsed, messagesLimit, subscriptionStatus change frequently
const ORG_TTL = 300;

// Chatbot cache TTL — 10 minutes
// Longer because config changes are intentional and infrequent
const CHATBOT_TTL = 600;

// Org shape stored in cache — only the fields chat route actually needs
export interface CachedOrg {
  id: string;
  slug: string;
  name: string | null;
  plan: string;
  subscriptionStatus: string;
  messagesUsed: number;
  messagesLimit: number;
  ownerEmail: string | null;
  timezone: string;
}

// Chatbot shape stored in cache — full config needed to build system prompt
export interface CachedChatbot {
  id: number;
  orgId: string;
  language: string;
  systemPrompt: string | null;
  accentColor: string;
  quickReplies: string | null;
  isActive: boolean;
}

// Invalidates all org cache keys — both slug and orgId
// Billing mutations only know orgId — this reads slug from existing cache before deleting both
// If orgById cache is already gone, slug key expires naturally within TTL
export async function invalidateOrgCache(orgId: string): Promise<void> {
  const idKey = CacheKeys.orgById(orgId);

  // Read cached org to get the slug — needed to delete the slug key too
  const cached = await cacheGet(idKey);
  if (cached) {
    try {
      const org = JSON.parse(cached) as CachedOrg;
      // Delete both keys atomically — slug key is what chat route reads
      await Promise.all([
        cacheDelete(idKey),
        cacheDelete(CacheKeys.orgBySlug(org.slug)),
      ]);
      return;
    } catch {
      // Corrupted cache — fall through to delete just the id key
    }
  }

  // Slug not available — delete what we can
  await cacheDelete(idKey);
}

// Returns cached org or fetches from Neon and caches it
// Stores under both slug and orgId keys — so invalidation works from either side
export async function getCachedOrg(
  slug: string,
  fetchFn: () => Promise<CachedOrg | null>,
): Promise<CachedOrg | null> {
  const slugKey = CacheKeys.orgBySlug(slug);

  // Try cache first
  const cached = await cacheGetOrMiss(slugKey);
  if (cached) {
    try {
      return JSON.parse(cached) as CachedOrg;
    } catch {
      // Corrupted cache entry — fall through to DB fetch
    }
  }

  // Cache miss — fetch from DB
  const org = await fetchFn();
  if (!org) return null;

  // Store under both keys so invalidation works from orgId side too
  const serialized = JSON.stringify(org);
  await Promise.all([
    cacheSetOrSkip(slugKey, serialized, ORG_TTL),
    cacheSetOrSkip(CacheKeys.orgById(org.id), serialized, ORG_TTL),
  ]);

  return org;
}

// Returns cached chatbot or fetches from Neon and caches it
export async function getCachedChatbot(
  orgId: string,
  fetchFn: () => Promise<CachedChatbot | null>,
): Promise<CachedChatbot | null> {
  const key = CacheKeys.chatbot(orgId);

  const cached = await cacheGetOrMiss(key);
  if (cached) {
    try {
      return JSON.parse(cached) as CachedChatbot;
    } catch {
      // Corrupted cache entry — fall through to DB fetch
    }
  }

  const chatbot = await fetchFn();
  if (!chatbot) return null;

  await cacheSetOrSkip(key, JSON.stringify(chatbot), CHATBOT_TTL);
  return chatbot;
}

// Profile block cache TTL — 10 minutes. saveBusinessProfile clears the key immediately,
// so the TTL is only a safety net
const PROFILE_TTL = 600;

// Returns the cached profile (text block + raw hours) or loads it and caches it
// "No profile" is cached too, so it isn't mistaken for a miss on every request.
// Only the STATIC parts are cached — open/closed is computed per request.
export async function getCachedProfile(
  orgId: string,
  fetchFn: () => Promise<ProfileData>,
): Promise<ProfileData> {
  const key = CacheKeys.profile(orgId);

  const cached: unknown = await cacheGetOrMiss(key);
  if (cached !== null && cached !== undefined) {
    try {
      // The client may hand back an already-parsed object — parse only when it is still a string
      const parsed: unknown =
        typeof cached === "string" ? JSON.parse(cached) : cached;

      if (
        typeof parsed === "object" &&
        parsed !== null &&
        "block" in parsed &&
        "hours" in parsed
      ) {
        const { block, hours } = parsed as { block: unknown; hours: unknown };
        if (
          (block === null || typeof block === "string") &&
          Array.isArray(hours)
        ) {
          const checked = parseStoredHours(hours);
          // Anything the validator drops makes the entry suspect — refetch instead of serving it
          if (checked.dropped === 0) return { block, hours: checked.hours };
        }
      }
    } catch {
      // Corrupted cache entry — fall through to the DB
    }
  }

  const data = await fetchFn();
  await cacheSetOrSkip(key, JSON.stringify(data), PROFILE_TTL);
  return data;
}
