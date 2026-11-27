/**
 * Container morph — Layout Morphing / Animated Container Transform.
 *
 * When content changes, the container measures its target size and grows or
 * shrinks organically on a spring, while the old content cross-fades into
 * the new one. FLIP-style: mutate first, measure, then animate from the
 * previous size to the natural one.
 */

import { spring, type SpringHandle } from './spring';
import {
  prefersReducedMotion,
  resolveSpring,
  supportsWaapi,
  tokens,
  type SpringConfig,
  type SpringPreset,
} from './tokens';

export interface MorphOptions {
  /** Spring preset or custom config for the size change. Default: 'smooth'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** Cross-fade old/new content. Default: true. */
  fade?: boolean;
  /** Duration of the old content's fade-out (ms). */
  fadeOutDuration?: number;
  /** Duration of the new content's fade-in (ms). */
  fadeInDuration?: number;
  /** Delay before the new content fades in (ms). */
  fadeInDelay?: number;
  /** Vertical drift of the old content while leaving, in px. Default: -8. */
  exitY?: number;
  /** Initial vertical offset of the new content, in px. Default: 10. */
  enterY?: number;
  /** Stagger between the new direct children entering, in ms. Default: 40. */
  staggerChildren?: number;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface MorphHandle {
  /**
   * Apply a DOM mutation (sync or async) and morph the container to its new
   * natural size. Resolves when the morph settles. Interruptible: calling
   * `to()` again mid-flight retargets smoothly.
   */
  to(mutate: () => void | Promise<void>): Promise<void>;
  /** Cancel in-flight animation and clean inline styles. */
  destroy(): void;
}

interface Size {
  w: number;
  h: number;
}

export function createMorph(el: HTMLElement, options: MorphOptions = {}): MorphHandle {
  const config = resolveSpring(options.spring, 'smooth');
  const fade = options.fade ?? true;
  const fadeOutDuration = options.fadeOutDuration ?? tokens.duration.fast;
  const fadeInDuration = options.fadeInDuration ?? tokens.duration.normal;
  const fadeInDelay = options.fadeInDelay ?? 60;
  const exitY = options.exitY ?? -8;
  const enterY = options.enterY ?? 10;
  const staggerChildren = options.staggerChildren ?? 40;
  const respectRM = options.respectReducedMotion ?? true;

  let progress: SpringHandle | null = null;
  let settlePrevious: (() => void) | null = null;
  let fromSize: Size | null = null;
  let toSize: Size | null = null;
  let overlay: HTMLElement | null = null;
  let savedOverflow: string | null = null;
  let savedPosition: string | null = null;

  const measure = (): Size => {
    const r = el.getBoundingClientRect();
    return { w: r.width, h: r.height };
  };

  const measureNatural = (): Size => {
    const prevW = el.style.width;
    const prevH = el.style.height;
    el.style.width = '';
    el.style.height = '';
    const size = measure();
    el.style.width = prevW;
    el.style.height = prevH;
    return size;
  };

  const applyProgress = (p: number): void => {
    if (!fromSize || !toSize) return;
    el.style.width = `${fromSize.w + (toSize.w - fromSize.w) * p}px`;
    el.style.height = `${fromSize.h + (toSize.h - fromSize.h) * p}px`;
  };

  const cleanup = (): void => {
    el.style.width = '';
    el.style.height = '';
    if (savedOverflow !== null) {
      el.style.overflow = savedOverflow;
      savedOverflow = null;
    }
    if (savedPosition !== null) {
      el.style.position = savedPosition;
      savedPosition = null;
    }
    removeOverlay();
  };

  const removeOverlay = (): void => {
    overlay?.remove();
    overlay = null;
  };

  /** Snapshot current children into an absolutely-positioned overlay that fades out. */
  const snapshotOldContent = (): void => {
    removeOverlay();
    if (!fade || el.childNodes.length === 0) return;
    if (getComputedStyle(el).position === 'static') {
      savedPosition = el.style.position;
      el.style.position = 'relative';
    }
    const snap = document.createElement('div');
    snap.setAttribute('aria-hidden', 'true');
    snap.style.cssText =
      'position:absolute;inset:0;pointer-events:none;overflow:hidden;margin:0;';
    // Clone visible content only (skip a leftover overlay if any).
    for (const child of Array.from(el.childNodes)) {
      snap.appendChild(child.cloneNode(true));
    }
    // Match padding so the clone lines up with the original content.
    const cs = getComputedStyle(el);
    snap.style.padding = cs.padding;
    snap.style.boxSizing = 'border-box';
    overlay = snap;
  };

  const to = async (mutate: () => void | Promise<void>): Promise<void> => {
    const reduced = respectRM && prefersReducedMotion();

    // Where are we starting from? Mid-flight → current animated size.
    const start = measure();

    if (reduced) {
      await mutate();
      cleanup();
      return;
    }

    snapshotOldContent();

    await mutate();

    // New content is in the DOM; measure its natural size.
    const natural = measureNatural();

    fromSize = start;
    toSize = natural;

    // Pin the starting size and clip during the morph.
    if (savedOverflow === null) {
      savedOverflow = el.style.overflow;
      el.style.overflow = 'hidden';
    }
    applyProgress(0);

    // Fade-out overlay of old content + fade-in of new content.
    if (overlay && !supportsWaapi(overlay)) {
      // No WAAPI (jsdom, old browsers): skip the crossfade entirely.
      removeOverlay();
    }
    if (overlay) {
      // Old content leaves with motion, not just a fade: it drifts away
      // while dissolving, so the exit reads as a trajectory.
      el.appendChild(overlay);
      overlay.animate(
        [
          { opacity: 1, transform: 'translateY(0)' },
          { opacity: 0, transform: `translateY(${exitY}px)` },
        ],
        { duration: fadeOutDuration, easing: tokens.easing.accelerate, fill: 'forwards' },
      ).finished.then(removeOverlay, removeOverlay);

      // New content enters as a cascade: each direct child fades in and
      // slides up with a small stagger — mirroring the exit.
      let index = 0;
      for (const child of Array.from(el.children)) {
        if (child === overlay || !(child instanceof HTMLElement)) continue;
        child.animate(
          [
            { opacity: 0, transform: `translateY(${enterY}px)` },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          {
            duration: fadeInDuration,
            delay: fadeInDelay + index * staggerChildren,
            easing: tokens.easing.decelerate,
            fill: 'backwards',
          },
        );
        index += 1;
      }
    }

    // Kill any previous progress spring; start fresh, inheriting velocity.
    const inheritedVelocity = progress && !progress.done ? progress.velocity : 0;
    progress?.stop();
    settlePrevious?.(); // don't leave an interrupted to() hanging
    settlePrevious = null;

    await new Promise<void>((resolve) => {
      settlePrevious = resolve;
      progress = spring({
        from: 0,
        to: 1,
        velocity: inheritedVelocity,
        ...config,
        restDelta: 0.001,
        restSpeed: 0.001,
        onUpdate: applyProgress,
        onRest: () => {
          settlePrevious = null;
          cleanup();
          resolve();
        },
      });
    });
  };

  return {
    to,
    destroy() {
      progress?.stop();
      progress = null;
      cleanup();
    },
  };
}
