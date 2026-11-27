/**
 * A change of look that is seen instead of jumped to: mode, theme, accent and
 * radius only repaint, so their colours cross over in `duration.normal`.
 * Density and anything else that moves boxes is a layout transition, not this.
 */
import { prefersReducedMotion, tokens } from '@fluxus-ui/core/base';

export interface Appearance {
  /** 'system' follows the device. */
  mode?: 'light' | 'dark' | 'system';
  /** A theme of the stylesheet, by name. */
  theme?: string;
  radius?: string;
  /** Hue (0–360) and chroma of the accent; null goes back to the theme's. */
  accent?: { h: number; c?: number } | null;
}

export interface AppearanceOptions {
  /** Cross the colours over. Default: true. */
  animate?: boolean;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

const THEMING = 'data-fx-theming';
const pending = new WeakMap<HTMLElement, { timer: ReturnType<typeof setTimeout>; settle: () => void }>();

const write = (el: HTMLElement, next: Appearance): void => {
  if (next.mode !== undefined) {
    if (next.mode === 'system') el.removeAttribute('data-fx-mode');
    else el.setAttribute('data-fx-mode', next.mode);
  }
  if (next.theme !== undefined) el.setAttribute('data-fx-theme', next.theme);
  if (next.radius !== undefined) el.setAttribute('data-fx-radius', next.radius);
  if (next.accent !== undefined) {
    if (next.accent === null) {
      el.style.removeProperty('--fx-accent-h');
      el.style.removeProperty('--fx-accent-c');
    } else {
      el.style.setProperty('--fx-accent-h', String(next.accent.h));
      if (next.accent.c !== undefined) el.style.setProperty('--fx-accent-c', String(next.accent.c));
    }
  }
};

/**
 * Apply a look to an element (usually the root, or the one that carries
 * `data-fx-theme`). Resolves when the colours have settled.
 */
export function applyAppearance(el: HTMLElement, next: Appearance, options: AppearanceOptions = {}): Promise<void> {
  const still = options.animate === false || ((options.respectReducedMotion ?? true) && prefersReducedMotion());
  const running = pending.get(el);
  if (running) {
    // A change that lands on another one takes over; the first one is settled.
    clearTimeout(running.timer);
    running.settle();
  }
  if (still) {
    pending.delete(el);
    el.removeAttribute(THEMING);
    write(el, next);
    return Promise.resolve();
  }
  el.setAttribute(THEMING, '');
  // The transition has to be in the style the change starts from.
  void getComputedStyle(el).transitionProperty;
  write(el, next);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(el);
      el.removeAttribute(THEMING);
      resolve();
    }, tokens.duration.normal + 50);
    pending.set(el, { timer, settle: resolve });
  });
}
