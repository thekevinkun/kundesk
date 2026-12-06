"use client";

// The new dashboard overview, as a picture: built at a fixed width with the real classes and tokens,
// then scaled down to fit the little window in the hero. The bottom is cut by the window, like before.
// Purely decorative — it has no links or buttons, and screen readers skip it.

import { motion, useReducedMotion } from "framer-motion";
import {
  OverviewPreviewHeader,
  OverviewPreviewQueue,
  OverviewPreviewRail,
  OverviewPreviewScene,
} from "@/components/landing/hero";
import { getPreviewLayout } from "@/helpers/landing-preview";
import { useElementWidth } from "@/hooks/use-element-width";

const OverviewPreview = () => {
  const reduceMotion = useReducedMotion();
  const { ref, width } = useElementWidth<HTMLDivElement>();
  // Nothing is drawn until the window has been measured, so the first paint never shows a wrong size
  const layout = width === null ? null : getPreviewLayout(width);
  const isCompact = layout?.variant === "compact";

  return (
    <div
      ref={ref}
      className="relative h-full overflow-hidden"
      aria-hidden="true"
    >
      {layout && (
        <motion.div
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduceMotion ? 0 : 0.4 }}
        >
          {/* The scaled content keeps its design size in layout; the window cuts what does not fit */}
          <div
            className="pointer-events-none absolute left-0 top-0 select-none"
            style={{
              width: layout.designWidth,
              transform: `scale(${layout.scale})`,
              transformOrigin: "top left",
            }}
          >
            <OverviewPreviewHeader compact={isCompact} />
            <div className="mt-3">
              {isCompact ? (
                <OverviewPreviewScene animated={!reduceMotion} />
              ) : (
                <div className="grid grid-cols-[270px_minmax(0,1fr)_250px] items-start gap-3">
                  <OverviewPreviewQueue />
                  <OverviewPreviewScene animated={!reduceMotion} />
                  <OverviewPreviewRail />
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default OverviewPreview;
