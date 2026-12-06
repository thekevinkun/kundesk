// Pure rule for the landing page's dashboard preview: which layout fits the width it was given,
// and how far the content is scaled down. Kept out of the component so every boundary is tested.
// Three knobs if the crop needs tuning: the two design widths and the narrow breakpoint.

import type { PreviewLayout } from "@/types/landing-preview";

// The three-column preview is built at this width (px) and then scaled down to fit
export const WIDE_DESIGN_WIDTH = 1000;
// The single-column preview (header and robot scene) is built narrower so the robot stays large
export const COMPACT_DESIGN_WIDTH = 560;
// Below this container width three columns would be unreadable blobs
export const COMPACT_BELOW_PX = 380;

// Returns null while there is nothing usable to measure
export function getPreviewLayout(containerWidth: number): PreviewLayout | null {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return null;
  const variant = containerWidth < COMPACT_BELOW_PX ? "compact" : "wide";
  const designWidth =
    variant === "compact" ? COMPACT_DESIGN_WIDTH : WIDE_DESIGN_WIDTH;
  return { variant, designWidth, scale: containerWidth / designWidth };
}
