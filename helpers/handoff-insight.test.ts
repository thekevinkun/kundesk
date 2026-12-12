import { describe, it, expect } from "vitest";
import { ALERT_MIN_SAMPLE, getHandoffInsightCopy } from "./handoff-insight";

describe("getHandoffInsightCopy", () => {
  it("does not judge a small sample, whatever the rate", () => {
    for (const total of [0, 1, 4]) {
      const insight = getHandoffInsightCopy(50, total);
      expect(insight.sentiment).toBe("neutral");
      expect(insight.headline).toBe("Belum cukup percakapan untuk menilai");
    }
  });

  it("states how many conversations the sample has", () => {
    expect(getHandoffInsightCopy(25, 4).detail).toContain("4 percakapan");
    expect(getHandoffInsightCopy(0, 0).detail).toContain("0 percakapan");
  });

  it("judges from five conversations", () => {
    expect(getHandoffInsightCopy(0, 5).sentiment).toBe("good");
  });

  it("is good when nobody asked for an admin", () => {
    const insight = getHandoffInsightCopy(0, 12);
    expect(insight.sentiment).toBe("good");
    expect(insight.headline).toBe("Tidak ada permintaan bantuan admin");
  });

  it("is good under 5 percent", () => {
    expect(getHandoffInsightCopy(3, 40).sentiment).toBe("good");
    expect(getHandoffInsightCopy(4.9, 40).sentiment).toBe("good");
  });

  it("is amber from 5 to under 15 percent", () => {
    expect(getHandoffInsightCopy(5, 40).sentiment).toBe("warn");
    expect(getHandoffInsightCopy(14.9, 40).sentiment).toBe("warn");
  });

  it("is red from 15 percent with enough conversations", () => {
    expect(getHandoffInsightCopy(15, ALERT_MIN_SAMPLE).sentiment).toBe("alert");
    expect(getHandoffInsightCopy(60, 100).sentiment).toBe("alert");
  });

  it("stays amber from 15 percent while the sample is under the alert minimum", () => {
    expect(getHandoffInsightCopy(40, 5).sentiment).toBe("warn");
    expect(getHandoffInsightCopy(40, ALERT_MIN_SAMPLE - 1).sentiment).toBe(
      "warn",
    );
    // Same wording as the red state, only the severity differs
    expect(getHandoffInsightCopy(40, 5).headline).toBe(
      getHandoffInsightCopy(40, 50).headline,
    );
  });

  it("writes the rate with a decimal comma", () => {
    expect(getHandoffInsightCopy(33.3, 12).detail).toContain("33,3%");
    expect(getHandoffInsightCopy(25, 16).detail).toContain("25%");
  });

  it("never claims customers were dissatisfied", () => {
    for (const rate of [0, 3, 10, 40]) {
      for (const total of [0, 5, 20]) {
        const insight = getHandoffInsightCopy(rate, total);
        expect(`${insight.headline} ${insight.detail}`).not.toMatch(/puas/i);
      }
    }
  });
});
