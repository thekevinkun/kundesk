// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { clusterTopQuestions } from "./cluster";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  cacheGetOrMiss: vi.fn(),
  cacheSetOrSkip: vi.fn(),
  captureException: vi.fn(),
  mockEnv: {
    aiMode: "openai" as "mock" | "openai",
    openaiApiKey: "sk-test" as string | undefined,
  },
}));

// A class used with `new` is defined inside the factory (project test convention)
vi.mock("openai", () => ({
  default: function OpenAI() {
    return { chat: { completions: { create: mocks.create } } };
  },
}));
vi.mock("@sentry/nextjs", () => ({ captureException: mocks.captureException }));
vi.mock("@/lib/env", () => ({ env: mocks.mockEnv }));
vi.mock("@/lib/redis", () => ({
  CacheKeys: {
    analyticsTopics: (orgId: string, fingerprint: string) =>
      `t:${orgId}:${fingerprint}`,
    analyticsTopicsFailed: (orgId: string) => `f:${orgId}`,
  },
  cacheGetOrMiss: mocks.cacheGetOrMiss,
  cacheSetOrSkip: mocks.cacheSetOrSkip,
}));

// Most-asked first, like the SQL returns them. Canonical order: 1 Ada menu apa, 2 Buka jam berapa, 3 Jam buka?
const rows = [
  { question: "Jam buka?", count: 5 },
  { question: "Buka jam berapa", count: 3 },
  { question: "Ada menu apa", count: 2 },
];

// What the model returns (1-based numbers) and what we store (0-based positions)
const MODEL_GROUPS = [
  { topic: "Jam Buka", questions: [2, 3] },
  { topic: "Menu", questions: [1] },
];
const STORED = [
  { topic: "Jam Buka", questions: [1, 2] },
  { topic: "Menu", questions: [0] },
];

const modelReply = (content: string) => ({
  choices: [{ message: { content } }],
});
const validReply = () => modelReply(JSON.stringify({ groups: MODEL_GROUPS }));

// Cache stub: answer only the key prefix asked for
function stubCache(topics: unknown, failed: unknown) {
  mocks.cacheGetOrMiss.mockImplementation(async (key: string) =>
    key.startsWith("t:") ? topics : key.startsWith("f:") ? failed : null,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.mockEnv.aiMode = "openai";
  mocks.mockEnv.openaiApiKey = "sk-test";
  stubCache(null, null);
  mocks.cacheSetOrSkip.mockResolvedValue(undefined);
});

describe("clusterTopQuestions", () => {
  it("returns nothing for no questions and touches nothing", async () => {
    const result = await clusterTopQuestions("org_1", []);
    expect(result.clusters).toEqual([]);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.cacheGetOrMiss).not.toHaveBeenCalled();
  });

  it("mock mode lists the questions plainly and never calls the model or the cache", async () => {
    mocks.mockEnv.aiMode = "mock";
    const result = await clusterTopQuestions("org_1", rows);
    expect(result.source).toBe("mock");
    expect(result.clusters.map((cluster) => cluster.count)).toEqual([5, 3, 2]);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.cacheGetOrMiss).not.toHaveBeenCalled();
  });

  it("on a cache miss asks the model once, sums counts in code and caches positions only", async () => {
    mocks.create.mockResolvedValue(validReply());

    const result = await clusterTopQuestions("org_1", rows);

    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(result.source).toBe("ai");
    expect(
      result.clusters.map((cluster) => [cluster.topic, cluster.count]),
    ).toEqual([
      ["Jam Buka", 8],
      ["Menu", 2],
    ]);

    // The prompt numbers questions in canonical order, which is what cached positions refer to
    const sent = mocks.create.mock.calls[0]?.[0] as {
      messages: { content: string }[];
    };
    expect(sent.messages[1]?.content).toContain('1. "Ada menu apa"');

    const [key, payload, ttl] = mocks.cacheSetOrSkip.mock.calls[0] ?? [];
    expect(key).toMatch(/^t:org_1:/);
    expect(JSON.parse(payload as string)).toEqual(STORED);
    expect(payload).not.toContain("Ada menu apa");
    expect(ttl).toBe(24 * 60 * 60);
  });

  it("on a cache hit does not call the model and recomputes counts from fresh rows", async () => {
    stubCache(JSON.stringify(STORED), null);
    const fresher = [
      { question: "Jam buka?", count: 9 },
      { question: "Buka jam berapa", count: 3 },
      { question: "Ada menu apa", count: 2 },
    ];

    const result = await clusterTopQuestions("org_1", fresher);

    expect(mocks.create).not.toHaveBeenCalled();
    expect(result.source).toBe("ai");
    expect(result.clusters[0]).toMatchObject({ topic: "Jam Buka", count: 12 });
  });

  it("accepts a cached value the Redis client already parsed", async () => {
    stubCache(STORED, null);
    const result = await clusterTopQuestions("org_1", rows);
    expect(mocks.create).not.toHaveBeenCalled();
    expect(result.clusters).toHaveLength(2);
  });

  it("treats a corrupted cache entry as a miss", async () => {
    stubCache("not json", null);
    mocks.create.mockResolvedValue(validReply());
    const result = await clusterTopQuestions("org_1", rows);
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(result.source).toBe("ai");
  });

  it("falls back to a plain list, reports to Sentry and sets the failure marker when the model fails", async () => {
    mocks.create.mockRejectedValue(new Error("boom"));

    const result = await clusterTopQuestions("org_1", rows);

    expect(result.source).toBe("fallback");
    expect(result.clusters.map((cluster) => cluster.topic)).toEqual([
      "Jam buka?",
      "Buka jam berapa",
      "Ada menu apa",
    ]);
    expect(mocks.captureException).toHaveBeenCalledTimes(1);
    expect(mocks.cacheSetOrSkip).toHaveBeenCalledWith("f:org_1", "1", 120);
  });

  it("skips the model while the failure marker is set, without another Sentry report", async () => {
    stubCache(null, "1");
    const result = await clusterTopQuestions("org_1", rows);
    expect(result.source).toBe("fallback");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.captureException).not.toHaveBeenCalled();
  });

  it("falls back when the reply is not usable", async () => {
    mocks.create.mockResolvedValue(modelReply("not json"));
    const result = await clusterTopQuestions("org_1", rows);
    expect(result.source).toBe("fallback");
    expect(mocks.captureException).toHaveBeenCalledTimes(1);
  });

  it("falls back when the reply has no usable groups", async () => {
    mocks.create.mockResolvedValue(modelReply(JSON.stringify({ groups: [] })));
    const result = await clusterTopQuestions("org_1", rows);
    expect(result.source).toBe("fallback");
  });

  it("falls back without calling the model when the API key is missing", async () => {
    mocks.mockEnv.openaiApiKey = undefined;
    const result = await clusterTopQuestions("org_1", rows);
    expect(result.source).toBe("fallback");
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
