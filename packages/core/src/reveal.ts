/**
 * Born from a box — the motion shared by whatever opens out of its trigger.
 *
 * A panel is laid out where and as it will end. What is seen of it starts as
 * the box of the element it comes from and opens, on a spring, to the whole
 * panel (and a margin around it, so its shadow comes in with it), while its
 * items come into view one after another. Closing is the same way back.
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

export interface RevealOptions {
  spring?: SpringPreset | Partial<SpringConfig>;
  /** Selector of the items that come in one after another. Default: the panel's children. */
  items?: string;
  /** Delay between items, in ms. Default: 25. */
  staggerItems?: number;
  /** Room left around the panel for its shadow, in px. Default: 32. */
  shadow?: number;
  respectReducedMotion?: boolean;
  /** Called with how open it is, 0 → 1, on every frame. */
  onProgress?: (at: number) => void;
  /** Called when it has closed all the way. */
  onShut?: () => void;
}

export interface Reveal {
  /** Open out of `origin`. `fresh`: nothing of the panel was showing. */
  open(origin: Element, fresh: boolean): void;
  /** Close back into `origin`, wherever it is now. */
  close(origin: Element): void;
  destroy(): void;
}

export function createReveal(panel: HTMLElement, options: RevealOptions = {}): Reveal {
  const config = resolveSpring(options.spring, 'smooth');
  const step = options.staggerItems ?? 25;
  const shadow = options.shadow ?? 32;
  const respectRM = options.respectReducedMotion ?? true;
  const savedClip = panel.style.clipPath;

  /** How open it is: 0 is the origin's box, 1 the whole panel. */
  let at = 0;
  let target: 0 | 1 = 0;
  let opening: SpringHandle | null = null;
  /** The origin's box as an inset of the panel's, and its corner radius; then the panel's own. */
  let from = { top: 0, right: 0, bottom: 0, left: 0, radius: 0 };
  let round = 0;

  const itemsOf = (): HTMLElement[] =>
    Array.from(options.items ? panel.querySelectorAll<HTMLElement>(options.items) : panel.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement,
    );

  const measure = (origin: Element): void => {
    const t = origin.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    from = {
      top: t.top - p.top,
      left: t.left - p.left,
      right: p.right - t.right,
      bottom: p.bottom - t.bottom,
      radius: parseFloat(getComputedStyle(origin).borderTopLeftRadius) || 0,
    };
    round = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0;
  };

  const draw = (): void => {
    const mix = (a: number, b: number): string => (a + (b - a) * at).toFixed(1);
    panel.style.clipPath = `inset(${mix(from.top, -shadow)}px ${mix(from.right, -shadow)}px ${mix(from.bottom, -shadow)}px ${mix(from.left, -shadow)}px round ${Math.max(0, from.radius + (round - from.radius) * at).toFixed(1)}px)`;
    options.onProgress?.(Math.min(1, Math.max(0, at)));
  };

  const rest = (): void => {
    for (const item of itemsOf()) for (const anim of item.getAnimations()) anim.cancel();
    panel.style.clipPath = savedClip;
    options.onProgress?.(target);
    if (target === 0) options.onShut?.();
  };

  const run = (fresh: boolean): void => {
    if ((respectRM && prefersReducedMotion()) || !supportsWaapi(panel)) {
      opening?.stop();
      opening = null;
      at = target;
      if (supportsWaapi(panel) && target === 1) {
        panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: tokens.duration.fast, easing: 'linear' });
      }
      rest();
      return;
    }
    const items = itemsOf();
    // However many there are, the last one is in view before the panel settles.
    const each = Math.min(step, 300 / Math.max(1, items.length - 1));
    items.forEach((item, i) => {
      const showing = fresh ? '0' : getComputedStyle(item).opacity;
      for (const anim of item.getAnimations()) anim.cancel();
      item.animate(
        target === 1
          ? [
              { opacity: showing, transform: fresh ? 'translateY(-4px)' : 'none' },
              { opacity: 1, transform: 'none' },
            ]
          : [{ opacity: showing }, { opacity: 0 }],
        {
          duration: target === 1 ? tokens.duration.normal : tokens.duration.fast,
          delay: target === 1 ? 60 + i * each : 0,
          easing: target === 1 ? tokens.easing.decelerate : tokens.easing.accelerate,
          fill: 'both',
        },
      );
    });
    if (opening && !opening.done) {
      opening.retarget(target);
      return;
    }
    draw();
    opening = spring({
      from: at,
      to: target,
      ...config,
      restDelta: 0.002,
      restSpeed: 0.01,
      onUpdate: (v) => {
        at = v;
        draw();
      },
      onRest: (v) => {
        at = v;
        rest();
      },
    });
  };

  return {
    open(origin, fresh) {
      if (fresh) {
        at = 0;
        measure(origin);
      }
      target = 1;
      run(fresh);
    },
    close(origin) {
      // The origin may have moved since it opened: it goes back to where it is now.
      measure(origin);
      target = 0;
      run(false);
    },
    destroy() {
      opening?.stop();
      for (const item of itemsOf()) for (const anim of item.getAnimations()) anim.cancel();
      panel.style.clipPath = savedClip;
    },
  };
}

/** Opening out of the trigger's box, as the way a tooltip opens: `attachTooltip(trigger, tip, { effect: revealEffect })`. */
export const revealEffect = Object.assign(
  (tip: HTMLElement, options: { spring?: SpringPreset | Partial<SpringConfig>; respectReducedMotion?: boolean; shadow?: number; onShut: () => void }): Reveal =>
    createReveal(tip, { ...options, shadow: options.shadow ?? 16 }),
  { gap: 6 },
);
