import { afterEach, describe, expect, it, vi } from "vitest";

// The module reads env and Sentry on import; neither matters for key names
vi.mock("@/lib/env", () => ({ env: {} }));
vi.mock("@sentry/nextjs", () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
}));

// The root is decided at import time, so each case needs a fresh module
async function loadKeys(nodeEnv: string) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", nodeEnv);
  const { CacheKeys } = await import("./index");
  return CacheKeys;
}

describe("CacheKeys environment separation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps the existing keys in production", async () => {
    const keys = await loadKeys("production");
    expect(keys.orgBySlug("warung-paco")).toBe(
      "kundesk:cache:org:slug:warung-paco",
    );
  });

  it("uses a separate root in local development", async () => {
    const keys = await loadKeys("development");
    expect(keys.orgBySlug("warung-paco")).toBe(
      "kundesk:dev:cache:org:slug:warung-paco",
    );
    expect(keys.chatbot("org_1")).toBe("kundesk:dev:cache:chatbot:org_1");
  });
});
