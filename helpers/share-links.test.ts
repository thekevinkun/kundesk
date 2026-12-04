import { describe, expect, it } from "vitest";
import { PLAN_LIMITS } from "@/types/billing";
import {
  buildChatUrl,
  buildEmbedSnippet,
  buildQrUrl,
  getShareState,
  normalizeAppUrl,
} from "@/helpers/share-links";

describe("normalizeAppUrl", () => {
  it("strips trailing slashes and whitespace", () => {
    expect(normalizeAppUrl("https://kundesk.vercel.app/")).toBe(
      "https://kundesk.vercel.app",
    );
    expect(normalizeAppUrl("  https://kundesk.vercel.app//  ")).toBe(
      "https://kundesk.vercel.app",
    );
  });

  it("leaves a clean URL alone", () => {
    expect(normalizeAppUrl("http://localhost:3000")).toBe(
      "http://localhost:3000",
    );
  });
});

describe("buildChatUrl", () => {
  it("builds the public chat page without a double slash", () => {
    expect(buildChatUrl("https://kundesk.vercel.app/", "warung-paco")).toBe(
      "https://kundesk.vercel.app/chat/warung-paco",
    );
  });
});

describe("buildQrUrl", () => {
  it("points at the QR route in both formats", () => {
    expect(buildQrUrl("warung-paco", "png")).toBe(
      "/api/qr/warung-paco?format=png",
    );
    expect(buildQrUrl("warung-paco", "svg")).toBe(
      "/api/qr/warung-paco?format=svg",
    );
  });
});

describe("buildEmbedSnippet", () => {
  it("builds the script tag with the org and the encoded accent color", () => {
    expect(
      buildEmbedSnippet("https://kundesk.vercel.app", "warung-paco", "#069494"),
    ).toBe(
      '<script\n  src="https://kundesk.vercel.app/api/widget?org=warung-paco&color=%23069494"\n  async>\n</script>',
    );
  });

  it("handles a trailing slash in the app URL", () => {
    expect(
      buildEmbedSnippet(
        "https://kundesk.vercel.app/",
        "warung-paco",
        "#069494",
      ),
    ).toContain('src="https://kundesk.vercel.app/api/widget?');
  });
});

describe("getShareState", () => {
  it("allows sharing only when KUN is active and the org has a slug", () => {
    expect(
      getShareState({ botActive: true, slug: "warung-paco", plan: "free" })
        .canShare,
    ).toBe(true);
    expect(
      getShareState({ botActive: false, slug: "warung-paco", plan: "free" })
        .canShare,
    ).toBe(false);
    expect(
      getShareState({ botActive: true, slug: "", plan: "free" }).canShare,
    ).toBe(false);
  });

  it("takes the embed permission from the real plan table", () => {
    for (const plan of ["free", "starter", "pro"] as const) {
      expect(
        getShareState({ botActive: true, slug: "warung-paco", plan })
          .canUseEmbed,
      ).toBe(PLAN_LIMITS[plan].embedWidget);
    }
  });
});
