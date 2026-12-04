// One place that builds the customer-facing link, the QR URL and the embed snippet
// The Widget page and the dashboard "Bagikan KUN" card both use it, so they can never drift apart

import { PLAN_LIMITS, type PlanName } from "@/types/billing";

// Trailing slashes would produce "//chat/..." — strip them once, here
export function normalizeAppUrl(appUrl: string): string {
  return appUrl.trim().replace(/\/+$/, "");
}

// The page a customer opens from the QR code or a shared link
export function buildChatUrl(appUrl: string, slug: string): string {
  return `${normalizeAppUrl(appUrl)}/chat/${encodeURIComponent(slug)}`;
}

// Relative on purpose: the dashboard and the QR route share one origin
export function buildQrUrl(slug: string, format: "png" | "svg"): string {
  return `/api/qr/${encodeURIComponent(slug)}?format=${format}`;
}

// The one tag a business pastes before </body> on their own website
export function buildEmbedSnippet(
  appUrl: string,
  slug: string,
  accentColor: string,
): string {
  const src = `${normalizeAppUrl(appUrl)}/api/widget?org=${encodeURIComponent(slug)}&color=${encodeURIComponent(accentColor)}`;
  return `<script\n  src="${src}"\n  async>\n</script>`;
}

interface ShareStateInput {
  botActive: boolean;
  slug: string;
  plan: PlanName;
}

// What can be shared right now: the public page 404s without an active KUN, so nothing is offered then
export function getShareState(input: ShareStateInput): {
  canShare: boolean;
  canUseEmbed: boolean;
} {
  return {
    canShare: input.botActive && input.slug !== "",
    // The real plan gate, the same one the Widget page enforces
    canUseEmbed: PLAN_LIMITS[input.plan].embedWidget,
  };
}
