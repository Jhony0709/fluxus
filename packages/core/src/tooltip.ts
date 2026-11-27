/**
 * Tooltip — a short description that is born from what it explains.
 *
 * It opens with the pointer over its trigger (after a delay) or with the
 * keyboard focus on it (at once), grows out of the trigger and goes back into
 * it: it swells out of the trigger's edge and stays tied to it by a liquid
 * neck (`bud.ts`, SPEC §14.27), or, with `revealEffect`, opens out of its box. It is shown in the top layer, beside its trigger, and
 * it follows the ARIA tooltip pattern and WCAG 1.4.13: Escape dismisses it,
 * the pointer can move onto it, and it stays until the pointer or the focus go.
 */

import { budEffect } from './bud';
import type { SpringConfig, SpringPreset } from './tokens';
import { lift, TOP_ATTR, topRule } from './toplayer';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipOptions {
  /** Its side of the trigger; it flips when it does not fit and the other side has more room. Default: 'top'. */
  placement?: TooltipPlacement;
  /** Distance between trigger and tooltip, in px. Default: 10, for the neck to show; 6 with `revealEffect`. */
  gap?: number;
  /** How it opens. Default: `budEffect`. `revealEffect` opens it out of the trigger's box. */
  effect?: TooltipEffect;
  /** Wait before opening under the pointer, in ms; none when another tooltip closed less than this ago. Default: 400. */
  delay?: number;
  /**
   * The tooltip describes its trigger (`aria-describedby`). False when it only
   * repeats the trigger's name: it is then hidden from screen readers. Default: true.
   */
  describes?: boolean;
  /** Spring preset or config of the opening. Default: 'smooth'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** With `revealEffect`: room left around the tooltip for its shadow, in px. Default: 16. */
  shadow?: number;
  onOpenChange?: (open: boolean) => void;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

/** What moves the tooltip; `budEffect` is one. */
export type TooltipEffect = ((
  tip: HTMLElement,
  options: { spring?: SpringPreset | Partial<SpringConfig>; respectReducedMotion?: boolean; shadow?: number; onShut: () => void },
) => {
  open(origin: Element, fresh: boolean): void;
  close(origin: Element): void;
  destroy(): void;
  refresh?(): void;
}) & {
  /** Its distance to the trigger when none is given, px. */
  gap?: number;
};

export interface TooltipHandle {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  destroy(): void;
}

const GRACE_MS = 120;
const EDGE = 8;
const PROPS = ['position', 'left', 'top', 'right', 'bottom', 'margin'] as const;
const OPPOSITE = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
/** When the last tooltip of the page closed: the next one, soon after, opens without waiting. */
let lastShut = -Infinity;
let count = 0;

export function attachTooltip(trigger: HTMLElement, tip: HTMLElement, options: TooltipOptions = {}): TooltipHandle {
  const placement = options.placement ?? 'top';
  const effect = options.effect ?? budEffect;
  const gap = options.gap ?? effect.gap ?? 10;
  const delay = options.delay ?? 400;
  const describes = options.describes ?? true;
  const top = typeof tip.showPopover === 'function';

  const saved = PROPS.map((prop) => tip.style.getPropertyValue(prop));
  const had = { role: tip.getAttribute('role'), hidden: tip.getAttribute('aria-hidden'), popover: tip.getAttribute('popover') };
  if (!tip.id) tip.id = `fx-tip-${++count}`;
  const id = tip.id;
  tip.setAttribute('role', 'tooltip');
  if (describes) {
    const ids = (trigger.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    if (!ids.includes(id)) trigger.setAttribute('aria-describedby', [...ids, id].join(' '));
  } else tip.setAttribute('aria-hidden', 'true');
  tip.hidden = true;
  if (top) {
    topRule();
    tip.setAttribute('popover', 'manual');
    tip.setAttribute(TOP_ATTR, '');
  }

  let isOpen = false;
  let wait = 0;
  let grace = 0;

  const onShut = (): void => {
    follow(false);
    if (top) lift(tip, false);
    tip.hidden = true;
    tip.removeAttribute('data-fx-side');
    PROPS.forEach((prop, i) => tip.style.setProperty(prop, saved[i] ?? ''));
  };
  const motion = effect(tip, { spring: options.spring, respectReducedMotion: options.respectReducedMotion, shadow: options.shadow, onShut });

  /** Beside its trigger, centred on it, on the side where it fits, inside the window. */
  const position = (): void => {
    tip.style.position = top ? 'fixed' : 'absolute';
    tip.style.right = tip.style.bottom = 'auto';
    tip.style.margin = '0';
    tip.style.left = '0px';
    tip.style.top = '0px';
    const t = trigger.getBoundingClientRect();
    const p = tip.getBoundingClientRect();
    const room = { top: t.top, bottom: window.innerHeight - t.bottom, left: t.left, right: window.innerWidth - t.right };
    const along = (side: TooltipPlacement): boolean => side === 'top' || side === 'bottom';
    let side: TooltipPlacement = placement;
    if (room[side] < (along(side) ? p.height : p.width) + gap && room[OPPOSITE[side]] > room[side]) side = OPPOSITE[side];
    const clamp = (v: number, size: number, max: number): number => Math.min(Math.max(v, EDGE), Math.max(EDGE, max - EDGE - size));
    let x: number;
    let y: number;
    if (along(side)) {
      x = clamp(t.left + t.width / 2 - p.width / 2, p.width, window.innerWidth);
      y = side === 'top' ? t.top - gap - p.height : t.bottom + gap;
    } else {
      x = side === 'left' ? t.left - gap - p.width : t.right + gap;
      y = clamp(t.top + t.height / 2 - p.height / 2, p.height, window.innerHeight);
    }
    tip.setAttribute('data-fx-side', side);
    // `p` is where left: 0, top: 0 puts it: the rest is the way from there.
    tip.style.left = `${(x - p.left).toFixed(1)}px`;
    tip.style.top = `${(y - p.top).toFixed(1)}px`;
  };

  // Fixed to the window, it does not travel with what scrolls under it: it is put beside its trigger again.
  let following = false;
  let due = 0;
  const onMoved = (): void => {
    if (due) return;
    due = requestAnimationFrame(() => {
      due = 0;
      if (tip.hidden) return;
      position();
      motion.refresh?.();
    });
  };
  const follow = (on: boolean): void => {
    if (on === following) return;
    following = on;
    if (on) {
      window.addEventListener('scroll', onMoved, true);
      window.addEventListener('resize', onMoved);
    } else {
      window.removeEventListener('scroll', onMoved, true);
      window.removeEventListener('resize', onMoved);
      cancelAnimationFrame(due);
      due = 0;
    }
  };

  const onEscape = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };

  const open = (): void => {
    clearTimeout(wait);
    clearTimeout(grace);
    if (isOpen) return;
    isOpen = true;
    const fresh = tip.hidden;
    if (fresh) {
      tip.hidden = false;
      if (top) lift(tip, true);
      position();
      follow(true);
    }
    document.addEventListener('keydown', onEscape, true);
    motion.open(trigger, fresh);
    options.onOpenChange?.(true);
  };

  const close = (): void => {
    clearTimeout(wait);
    clearTimeout(grace);
    if (!isOpen) return;
    isOpen = false;
    lastShut = performance.now();
    document.removeEventListener('keydown', onEscape, true);
    motion.close(trigger);
    options.onOpenChange?.(false);
  };

  const onEnter = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    clearTimeout(grace);
    if (isOpen) return;
    clearTimeout(wait);
    if (performance.now() - lastShut < delay) open();
    else wait = window.setTimeout(open, delay);
  };
  const onLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    clearTimeout(wait);
    // A moment to reach the tooltip; and a trigger that has the keyboard's focus keeps it.
    grace = window.setTimeout(() => {
      if (!trigger.matches(':focus-visible')) close();
    }, GRACE_MS);
  };
  const onTipEnter = (): void => clearTimeout(grace);
  const onFocus = (): void => {
    if (trigger.matches(':focus-visible')) open();
  };

  trigger.addEventListener('pointerenter', onEnter);
  trigger.addEventListener('pointerleave', onLeave);
  trigger.addEventListener('pointerdown', close);
  trigger.addEventListener('focus', onFocus);
  trigger.addEventListener('blur', close);
  tip.addEventListener('pointerenter', onTipEnter);
  tip.addEventListener('pointerleave', onLeave);

  return {
    get isOpen() {
      return isOpen;
    },
    open,
    close,
    destroy() {
      clearTimeout(wait);
      clearTimeout(grace);
      document.removeEventListener('keydown', onEscape, true);
      trigger.removeEventListener('pointerenter', onEnter);
      trigger.removeEventListener('pointerleave', onLeave);
      trigger.removeEventListener('pointerdown', close);
      trigger.removeEventListener('focus', onFocus);
      trigger.removeEventListener('blur', close);
      tip.removeEventListener('pointerenter', onTipEnter);
      tip.removeEventListener('pointerleave', onLeave);
      follow(false);
      motion.destroy();
      if (top) lift(tip, false);
      const ids = (trigger.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x && x !== id);
      if (ids.length) trigger.setAttribute('aria-describedby', ids.join(' '));
      else trigger.removeAttribute('aria-describedby');
      const restore = (name: string, value: string | null): void => {
        if (value === null) tip.removeAttribute(name);
        else tip.setAttribute(name, value);
      };
      restore('role', had.role);
      restore('aria-hidden', had.hidden);
      restore('popover', had.popover);
      tip.removeAttribute(TOP_ATTR);
      tip.removeAttribute('data-fx-side');
      PROPS.forEach((prop, i) => tip.style.setProperty(prop, saved[i] ?? ''));
      tip.hidden = true;
      isOpen = false;
    },
  };
}
