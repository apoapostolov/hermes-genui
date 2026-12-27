// A number that counts up to its figure when something arrives (a kpi tile when its slide does). One clock per
// number, run on animation frames; what it shows at each moment is decided in blocks/story/deck.ts (countAt).
import { useLayoutEffect, useState } from "react";
import { countAt } from "../blocks/story/deck";
import { lessMotion } from "./motion";

/**
 * What a number shows while it counts up to `to`: the count so far, or null when it is not counting (show the figure
 * as it is written). It counts once each time `on` turns true, from 0 to `to` in `lasts` ms; never with less motion
 * asked for, and never without a figure.
 *   (1240, false) → null;  (1240, true) → 0, 310, ... 1240, then null;  (null, true) → null
 */
export function useCountingTo(to: number | null, on: boolean, lasts = 800): number | null {
  const [counted, setCounted] = useState<number | null>(null);
  // A layout effect: the count starts before the first paint, so the figure is never shown and then taken back.
  useLayoutEffect(() => {
    if (!on || to === null || lessMotion()) return;
    setCounted(countAt(to, 0, lasts));
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const elapsed = now - began;
      if (elapsed >= lasts) {
        setCounted(null);
        return;
      }
      setCounted(countAt(to, elapsed, lasts));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      setCounted(null);
    };
  }, [on, to, lasts]);
  return counted;
}
