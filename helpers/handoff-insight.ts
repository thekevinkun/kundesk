import { MIN_COMPARE_SAMPLE } from "@/helpers/analytics-compare";

// How a piece of advice should look: neutral = "not enough to judge", the rest are verdicts
export type HandoffSentiment = "good" | "warn" | "alert" | "neutral";

export interface HandoffInsight {
  headline: string;
  detail: string;
  sentiment: HandoffSentiment;
}

// A red alert needs at least this many conversations; below it a high rate stays amber
export const ALERT_MIN_SAMPLE = 10;

// Indonesian decimal comma: 33.3 becomes "33,3"
function formatRate(rate: number): string {
  return String(rate).replace(".", ",");
}

// What the owner should read under the handoff donut.
// handoffRate: share of conversations in the window that asked for an admin (0-100)
// totalConversations: how many conversations that share is based on
// It only says what the numbers show: a handoff is a request for an admin, not a measure of
// satisfaction, and a small sample is never judged.
export function getHandoffInsightCopy(
  handoffRate: number,
  totalConversations: number,
): HandoffInsight {
  // Too few conversations: one request can swing the rate by tens of points
  if (totalConversations < MIN_COMPARE_SAMPLE) {
    return {
      headline: "Belum cukup percakapan untuk menilai",
      detail: `Baru ${totalConversations.toLocaleString("id-ID")} percakapan pada periode ini. Penilaian muncul setelah minimal ${MIN_COMPARE_SAMPLE} percakapan.`,
      sentiment: "neutral",
    };
  }

  if (handoffRate === 0) {
    return {
      headline: "Tidak ada permintaan bantuan admin",
      detail:
        "Tidak ada pelanggan yang meminta admin pada periode ini. KUN menangani semua percakapan sendiri.",
      sentiment: "good",
    };
  }

  if (handoffRate < 5) {
    return {
      headline: "Permintaan bantuan admin rendah",
      detail: `${formatRate(handoffRate)}% percakapan meminta admin. Ini wajar: KUN menangani sebagian besar pertanyaan sendiri.`,
      sentiment: "good",
    };
  }

  if (handoffRate < 15) {
    return {
      headline: "Cukup sering diminta admin",
      detail: `${formatRate(handoffRate)}% percakapan meminta admin. Periksa topik pertanyaan di bawah, lalu tambahkan dokumen atau FAQ untuk yang belum terjawab.`,
      sentiment: "warn",
    };
  }

  return {
    headline: "Banyak percakapan meminta admin",
    detail: `${formatRate(handoffRate)}% percakapan meminta admin. KUN kemungkinan belum punya jawaban untuk beberapa pertanyaan: perbarui dokumen dan FAQ.`,
    // The red alert needs a bigger sample than the amber one
    sentiment: totalConversations >= ALERT_MIN_SAMPLE ? "alert" : "warn",
  };
}
