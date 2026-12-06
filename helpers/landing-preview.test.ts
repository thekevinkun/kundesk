import { describe, expect, it } from "vitest";
import {
  COMPACT_BELOW_PX,
  COMPACT_DESIGN_WIDTH,
  WIDE_DESIGN_WIDTH,
  getPreviewLayout,
} from "@/helpers/landing-preview";

describe("getPreviewLayout", () => {
  it("returns nothing for a width that cannot be used", () => {
    expect(getPreviewLayout(0)).toBeNull();
    expect(getPreviewLayout(-5)).toBeNull();
    expect(getPreviewLayout(Number.NaN)).toBeNull();
    expect(getPreviewLayout(Number.POSITIVE_INFINITY)).toBeNull();
  });

  it("draws three columns from the breakpoint upward", () => {
    expect(getPreviewLayout(COMPACT_BELOW_PX)?.variant).toBe("wide");
    expect(getPreviewLayout(510)?.variant).toBe("wide");
  });

  it("draws the compact layout just below the breakpoint", () => {
    expect(getPreviewLayout(COMPACT_BELOW_PX - 1)?.variant).toBe("compact");
    expect(getPreviewLayout(192)?.variant).toBe("compact");
  });

  it("scales the wide layout to fill the container exactly", () => {
    const layout = getPreviewLayout(510);
    expect(layout?.designWidth).toBe(WIDE_DESIGN_WIDTH);
    expect(layout?.scale).toBeCloseTo(0.51);
    expect((layout?.scale ?? 0) * (layout?.designWidth ?? 0)).toBeCloseTo(510);
  });

  it("scales the compact layout to fill the container exactly", () => {
    const layout = getPreviewLayout(192);
    expect(layout?.designWidth).toBe(COMPACT_DESIGN_WIDTH);
    expect(layout?.scale).toBeCloseTo(192 / COMPACT_DESIGN_WIDTH);
  });

  it("keeps the compact layout larger than the wide one at the same breakpoint edge", () => {
    // Without this the robot would shrink when the layout switches
    const justCompact = getPreviewLayout(COMPACT_BELOW_PX - 1);
    const justWide = getPreviewLayout(COMPACT_BELOW_PX);
    expect(justCompact?.scale).toBeGreaterThan(justWide?.scale ?? 0);
  });
});
