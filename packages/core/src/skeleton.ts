/**
 * Skeleton — the layout of a screen before its content.
 *
 * A bone stands where a value will be. The bones of a screen breathe as one
 * wave that crosses it from the top-left corner: each one is in phase with
 * its place, whenever it was put there.
 */

import { prefersReducedMotion, supportsWaapi } from './tokens';

export interface SkeletonOptions {
  /** Time of one pulse, in ms. Default: 1400. */
  period?: number;
  /** How late a bone pulses per px of distance from the corner, in ms. Default: 0.6. */
  sweep?: number;
  /** How much a bone brightens at the crest, as a factor of its own opacity. Default: 1.9. */
  crest?: number;
  /** Honor prefers-reduced-motion: the bones stay still (default: true). */
  respectReducedMotion?: boolean;
}

export interface SkeletonHandle {
  /** Call it after bones were added or removed. */
  refresh(): void;
  /**
   * Note how bright every bone is right now, before some of them are taken
   * out of the document. Call what it returns once they are out: those keep
   * that brightness, so a copy of them shown while they dissolve does not
   * blink. The ones still in the document are not touched.
   */
  freeze(): () => void;
  destroy(): void;
}

const BONE = '[data-fx-bone]';

export function attachSkeleton(root: Element, options: SkeletonOptions = {}): SkeletonHandle {
  const period = options.period ?? 1400;
  const sweep = options.sweep ?? 0.6;
  const crest = options.crest ?? 1.9;
  const calm = (options.respectReducedMotion ?? true) && prefersReducedMotion();
  const waves = new Map<HTMLElement, Animation>();

  const refresh = (): void => {
    for (const [bar, wave] of waves) {
      if (root.contains(bar)) continue;
      wave.cancel();
      waves.delete(bar);
    }
    if (calm || !supportsWaapi(root)) return;
    const bones = [...(root.matches(BONE) ? [root] : []), ...root.querySelectorAll(BONE)];
    for (const bone of bones) {
      // The bar is what pulses; its box is left to whoever lays the bone out.
      const bar = (bone.firstElementChild ?? bone) as HTMLElement;
      if (waves.has(bar)) continue;
      const rect = bone.getBoundingClientRect();
      const base = parseFloat(getComputedStyle(bar).opacity) || 1;
      const wave = bar.animate([{ opacity: base }, { opacity: Math.min(1, base * crest) }, { opacity: base }], {
        duration: period,
        iterations: Infinity,
        easing: 'ease-in-out',
      });
      // Counted from the origin of the timeline, so every bone shares one clock.
      const far = Math.max(0, rect.left + window.scrollX + rect.top + window.scrollY);
      wave.startTime = (far * sweep) % period;
      waves.set(bar, wave);
    }
  };

  refresh();
  return {
    refresh,
    freeze() {
      const seen = [...waves.keys()].map((bar) => [bar, getComputedStyle(bar).opacity] as const);
      return () => {
        for (const [bar, opacity] of seen) {
          if (root.contains(bar)) continue;
          bar.style.opacity = opacity;
          waves.get(bar)?.cancel();
          waves.delete(bar);
        }
      };
    },
    destroy() {
      for (const wave of waves.values()) wave.cancel();
      waves.clear();
    },
  };
}
