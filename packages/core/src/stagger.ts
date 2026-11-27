/**
 * Staggered entrance & exit — Cascading Fade-Slide.
 *
 * Elements enter in quick sequence (~50–100 ms apart), each combining a
 * subtle upward slide (translateY 12px → 0) with a fade (opacity 0 → 1),
 * guiding the eye and reducing cognitive load. Exits mirror the entrance:
 * a faster cascade (reversed by default) that fades and slides elements
 * away before they are removed — nothing ever pops out of existence.
 */

import { prefersReducedMotion, resolveEasing, supportsWaapi, tokens, type EasingToken } from './tokens';

export interface StaggerOptions {
  /** Delay between items in ms. Default: 70 (recommended 50–100). */
  delayStep?: number;
  /** Delay before the first item, in ms. Default: 0. */
  initialDelay?: number;
  /** Initial vertical offset in px. Default: 12. */
  fromY?: number;
  /** Initial horizontal offset in px. Default: 0. */
  fromX?: number;
  /** Initial scale. Default: 1 (no scaling). */
  fromScale?: number;
  /** Per-item duration in ms. Default: tokens.duration.normal (250). */
  duration?: number;
  /** Easing token or raw CSS easing. Default: 'decelerate'. */
  easing?: EasingToken | string;
  /** Item order: DOM order or reversed. Default: 'appearance'. */
  order?: 'appearance' | 'reverse';
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

/**
 * Animate a group of elements in with a cascading fade-slide.
 * Resolves when the last element settles.
 */
export function staggerIn(
  elements: Iterable<Element>,
  options: StaggerOptions = {},
): Promise<void> {
  const items = Array.from(elements).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  if (options.order === 'reverse') items.reverse();

  const delayStep = options.delayStep ?? 70;
  const initialDelay = options.initialDelay ?? 0;
  const duration = options.duration ?? tokens.duration.normal;
  const easing = resolveEasing(options.easing, 'decelerate');
  const fromY = options.fromY ?? 12;
  const fromX = options.fromX ?? 0;
  const fromScale = options.fromScale ?? 1;
  const respectRM = options.respectReducedMotion ?? true;
  const reduced = respectRM && prefersReducedMotion();

  // No WAAPI (jsdom, old browsers): elements are simply visible, no animation.
  if (items.length > 0 && !supportsWaapi(items[0]!)) {
    return Promise.resolve();
  }

  const animations = items.map((el, i) => {
    if (reduced) {
      // A single quick fade, no movement, no stagger.
      return el.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: tokens.duration.fast,
        easing: 'linear',
        fill: 'backwards',
      });
    }
    return el.animate(
      [
        {
          opacity: 0,
          transform: `translate(${fromX}px, ${fromY}px) scale(${fromScale})`,
        },
        { opacity: 1, transform: 'translate(0, 0) scale(1)' },
      ],
      {
        duration,
        delay: initialDelay + i * delayStep,
        easing,
        // 'backwards' prevents a flash of the final state during the delay.
        fill: 'backwards',
      },
    );
  });

  return Promise.all(animations.map((a) => a.finished.catch(() => undefined))).then(
    () => undefined,
  );
}

export interface StaggerOutOptions {
  /** Delay between items in ms. Exits run faster: default 40. */
  delayStep?: number;
  /** Delay before the first item, in ms. Default: 0. */
  initialDelay?: number;
  /** Final vertical offset in px (positive = downwards). Default: 10. */
  toY?: number;
  /** Final horizontal offset in px. Default: 0. */
  toX?: number;
  /** Final scale. Default: 1. */
  toScale?: number;
  /** Per-item duration in ms. Default: tokens.duration.fast (150). */
  duration?: number;
  /** Easing token or raw CSS easing. Default: 'accelerate'. */
  easing?: EasingToken | string;
  /**
   * Item order. Default: 'reverse' — the last element to arrive is the
   * first to leave, mirroring the entrance cascade.
   */
  order?: 'appearance' | 'reverse';
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

/**
 * Animate a group of elements out with a cascading fade-slide.
 * Elements stay in the DOM at opacity 0 (committed as inline styles) so the
 * caller can remove or replace them afterwards without a flash.
 * Resolves when the last element finishes leaving.
 */
export function staggerOut(
  elements: Iterable<Element>,
  options: StaggerOutOptions = {},
): Promise<void> {
  const items = Array.from(elements).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  if ((options.order ?? 'reverse') === 'reverse') items.reverse();

  const delayStep = options.delayStep ?? 40;
  const initialDelay = options.initialDelay ?? 0;
  const duration = options.duration ?? tokens.duration.fast;
  const easing = resolveEasing(options.easing, 'accelerate');
  const toY = options.toY ?? 10;
  const toX = options.toX ?? 0;
  const toScale = options.toScale ?? 1;
  const respectRM = options.respectReducedMotion ?? true;
  const reduced = respectRM && prefersReducedMotion();

  const commitHidden = (el: HTMLElement): void => {
    // WAAPI fill states don't survive cloning or removal of the animation,
    // so persist the final state as inline styles.
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
  };

  // No WAAPI (jsdom, old browsers): jump to the hidden end state.
  if (items.length > 0 && !supportsWaapi(items[0]!)) {
    items.forEach(commitHidden);
    return Promise.resolve();
  }

  const animations = items.map((el, i) => {
    const anim = reduced
      ? el.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: tokens.duration.fast,
          easing: 'linear',
          fill: 'forwards',
        })
      : el.animate(
          [
            { opacity: 1, transform: 'translate(0, 0) scale(1)' },
            {
              opacity: 0,
              transform: `translate(${toX}px, ${toY}px) scale(${toScale})`,
            },
          ],
          {
            duration,
            delay: reduced ? 0 : initialDelay + i * delayStep,
            easing,
            fill: 'forwards',
          },
        );
    const done = anim.finished.then(
      () => commitHidden(el),
      () => commitHidden(el),
    );
    return done;
  });

  return Promise.all(animations).then(() => undefined);
}
