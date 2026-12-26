import { afterEach, describe, expect, it, vi } from "vitest";
import { sendWelcomeEmail } from "./index";

// Real mode with a fake key, so the request body can be inspected
vi.mock("@/lib/env", () => ({
  env: {
    emailMode: "resend",
    resendApiKey: "test-key",
    appUrl: "https://example.test",
  },
}));
vi.mock("@react-email/render", () => ({
  render: vi.fn(async () => "<p>hi</p>"),
}));
vi.mock("@/emails", () => ({ WelcomeEmail: vi.fn() }));

describe("sendEmail addressing", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends from the owned domain to the real recipient", async () => {
    // A leftover variable in any environment must not redirect mail
    vi.stubEnv("RESEND_TO_EMAIL", "someone-else@example.com");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await sendWelcomeEmail("owner@example.com", "Warung Paco", "logo.png");

    const body = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string);
    expect(body.from).toBe("Kundesk <noreply@kunborneo.com>");
    expect(body.to).toEqual(["owner@example.com"]);
  });
});
