/**
 * Pending — a wait that starts at the finger.
 *
 * What was pressed and now waits for an answer fills slowly from the point it
 * was touched, like a liquid that never quite reaches the edges: it does not
 * pretend to know how long. When the wait ends it fills and goes away; when it
 * failed it drains back to that point. It reads the wait from the DOM
 * (`data-pending`), so it needs no calls. The liquid is one more background
 * image of the element, over its own: no node is added. (SPEC §14.35)
 */

import { prefersReducedMotion, tokens } from './tokens';

export interface PendingOptions {
  /** What waits. Default: '[data-pending]'. */
  selector?: string;
  /** A wait shorter than this shows nothing, ms. Default: 150. */
  delay?: number;
  /** Once shown, it stays at least this long, ms. Default: 400. */
  minVisible?: number;
  /** After this long the element gets `data-fx-slow`, ms. Default: 2500. */
  slowAfter?: number;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface PendingHandle {
  destroy(): void;
}

const SLOW_ATTR = 'data-fx-slow';
const FAILED_ATTR = 'data-fx-failed';
/** How far it gets on its own, and how fast: 0.9 · (1 − e^(−t/τ)). */
const REACH = 0.9;
const TAU = 1200;
/** The soft edge of the liquid, px. */
const EDGE = 12;

interface Wait {
  el: HTMLElement;
  at: number;
  origin: { x: number; y: number } | null;
  shown: boolean;
  /** Its own background images, under the liquid. */
  base: string;
  shownAt: number;
  r: number;
  frame: number;
  timers: number[];
  saved: string;
  opacity: number;
  ending: boolean;
}

export function attachPending(root: HTMLElement, options: PendingOptions = {}): PendingHandle {
  const selector = options.selector ?? '[data-pending]';
  const delay = options.delay ?? 150;
  const minVisible = options.minVisible ?? 400;
  const slowAfter = options.slowAfter ?? 2500;
  const respectRM = options.respectReducedMotion ?? true;
  const waits = new Map<HTMLElement, Wait>();
  let press: { target: Element; x: number; y: number } | null = null;

  const onPointerDown = (e: PointerEvent): void => {
    if (e.target instanceof Element) press = { target: e.target, x: e.clientX, y: e.clientY };
  };
  const onKeyDown = (): void => {
    press = null;
  };

  const far = (el: HTMLElement, o: { x: number; y: number }): number => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    return Math.hypot(Math.max(o.x, w - o.x), Math.max(o.y, h - o.y));
  };

  const paint = (wait: Wait): void => {
    const { el } = wait;
    if (!wait.shown) return;
    const o = wait.origin ?? { x: el.offsetWidth / 2, y: el.offsetHeight / 2 };
    const r = Math.max(0, wait.r);
    const ink = `color-mix(in oklab, var(--fx-pending-fill, color-mix(in oklab, currentColor 14%, transparent)) ${(wait.opacity * 100).toFixed(1)}%, transparent)`;
    const fill = `radial-gradient(circle at ${o.x.toFixed(1)}px ${o.y.toFixed(1)}px, ${ink} ${r.toFixed(1)}px, transparent ${(r + EDGE).toFixed(1)}px)`;
    el.style.backgroundImage = wait.base ? `${fill}, ${wait.base}` : fill;
  };

  const show = (wait: Wait): void => {
    const { el } = wait;
    const base = getComputedStyle(el).backgroundImage;
    wait.saved = el.style.backgroundImage;
    wait.base = base === 'none' ? '' : base;
    wait.shown = true;
    wait.shownAt = performance.now();
    if (!wait.origin) wait.origin = { x: el.offsetWidth / 2, y: el.offsetHeight / 2 };
    const full = far(el, wait.origin);
    if (respectRM && prefersReducedMotion()) {
      wait.r = full + EDGE;
      wait.opacity = 0.6;
      paint(wait);
      return;
    }
    const grow = (): void => {
      if (wait.ending || !wait.shown) return;
      wait.r = REACH * full * (1 - Math.exp(-(performance.now() - wait.shownAt) / TAU));
      paint(wait);
      wait.frame = requestAnimationFrame(grow);
    };
    grow();
  };

  const clear = (wait: Wait): void => {
    cancelAnimationFrame(wait.frame);
    for (const t of wait.timers) clearTimeout(t);
    if (wait.shown) {
      wait.shown = false;
      wait.el.style.backgroundImage = wait.saved;
      if (wait.el.getAttribute('style') === '') wait.el.removeAttribute('style');
    }
    wait.el.removeAttribute(SLOW_ATTR);
    waits.delete(wait.el);
  };

  /** From where it is to `to`, in `ms`, then gone. */
  const settle = (wait: Wait, to: number, ms: number): void => {
    const from = wait.r;
    const start = performance.now();
    const step = (): void => {
      const t = Math.min(1, (performance.now() - start) / ms);
      wait.r = from + (to - from) * (1 - (1 - t) * (1 - t));
      if (to > from) wait.opacity = 1 - Math.max(0, t - 0.5) * 2;
      paint(wait);
      if (t < 1) wait.frame = requestAnimationFrame(step);
      else clear(wait);
    };
    step();
  };

  const begin = (el: HTMLElement): void => {
    if (waits.has(el)) return;
    const box = el.getBoundingClientRect();
    const origin = press && el.contains(press.target) ? { x: press.x - box.left, y: press.y - box.top } : null;
    const wait: Wait = { el, at: performance.now(), origin, shown: false, base: '', shownAt: 0, r: 0, frame: 0, timers: [], saved: '', opacity: 1, ending: false };
    waits.set(el, wait);
    wait.timers.push(
      window.setTimeout(() => !wait.ending && show(wait), delay),
      window.setTimeout(() => !wait.ending && el.setAttribute(SLOW_ATTR, ''), slowAfter),
    );
  };

  const end = (wait: Wait): void => {
    if (wait.ending) return;
    wait.ending = true;
    if (!wait.shown) {
      clear(wait);
      return;
    }
    const failed = wait.el.hasAttribute(FAILED_ATTR);
    const finish = (): void => {
      cancelAnimationFrame(wait.frame);
      if (!wait.el.isConnected) clear(wait);
      else if (failed) settle(wait, 0, tokens.duration.normal);
      else settle(wait, far(wait.el, wait.origin!) + EDGE, tokens.duration.fast * 2);
    };
    const left = minVisible - (performance.now() - wait.shownAt);
    if (left > 0) wait.timers.push(window.setTimeout(finish, left));
    else finish();
  };

  const scan = (): void => {
    const now = new Set<HTMLElement>();
    if (root.matches(selector)) now.add(root);
    for (const el of root.querySelectorAll<HTMLElement>(selector)) now.add(el);
    for (const el of now) begin(el);
    for (const [el, wait] of waits) if (!now.has(el) || !el.isConnected) end(wait);
  };

  const watcher = new MutationObserver(scan);
  watcher.observe(root, { subtree: true, childList: true, attributes: true, ...(options.selector ? {} : { attributeFilter: ['data-pending'] }) });
  root.addEventListener('pointerdown', onPointerDown, true);
  root.addEventListener('keydown', onKeyDown, true);
  scan();

  return {
    destroy() {
      watcher.disconnect();
      root.removeEventListener('pointerdown', onPointerDown, true);
      root.removeEventListener('keydown', onKeyDown, true);
      for (const wait of [...waits.values()]) clear(wait);
    },
  };
}
