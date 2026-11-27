/**
 * Value relay — one value hands over to the next.
 *
 * A label, a status or an icon that changes does not blink: the old value
 * leaves one way while the new one arrives from the other, and the element
 * takes the size of the new value on a spring. A value that changes again
 * in mid-relay leaves from wherever it had got to.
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

export type SwapDirection = 'up' | 'down' | 'left' | 'right';

export interface SwapOptions {
  /** The way the old value leaves; the new one comes in from the other side. Default: 'up'. */
  direction?: SwapDirection;
  /** 'slide' travels; 'scale' shrinks and grows in place (icons). Default: 'slide'. */
  effect?: 'slide' | 'scale';
  /** How far a value travels, in px. Default: 60% of its height (up/down) or 12 (left/right). */
  distance?: number;
  /** Blur of a value at the far end of its way, in px. Default: 4. */
  blur?: number;
  /** Duration of the arrival, in ms; the departure takes 0.7 of it. Default: tokens.duration.normal (250). */
  duration?: number;
  /** Spring preset or config for the change of size. Default: 'smooth'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface SwapHandle {
  /**
   * Put a new value in and relay to it. A string is set as text, a node
   * replaces the content, a function is called to change it.
   */
  to(content: string | Node | (() => void), direction?: SwapDirection): Promise<void>;
  /**
   * For whoever owns the DOM (a framework): call it after the content
   * changed. It does nothing when the content is the one it last saw.
   */
  refresh(direction?: SwapDirection): Promise<void>;
  destroy(): void;
}

const CURRENT_ATTR = 'data-fx-current';
const LEAVING_ATTR = 'data-fx-leaving';

export function createSwap(el: HTMLElement, options: SwapOptions = {}): SwapHandle {
  const config = resolveSpring(options.spring, 'smooth');
  const effect = options.effect ?? 'slide';
  const blur = options.blur ?? 4;
  const duration = options.duration ?? tokens.duration.normal;
  const respectRM = options.respectReducedMotion ?? true;

  // The value lives in a box of its own, so it can move without its element moving.
  let current = Array.from(el.children).find(
    (child): child is HTMLElement => child instanceof HTMLElement && child.hasAttribute(CURRENT_ATTR),
  );
  let wrapped = false;
  if (!current) {
    current = document.createElement('span');
    current.setAttribute(CURRENT_ATTR, '');
    current.style.display = 'inline-block';
    current.append(...Array.from(el.childNodes));
    el.append(current);
    wrapped = true;
  }
  const value = current;

  const saved = { position: el.style.position, display: el.style.display };
  const cs = getComputedStyle(el);
  if (cs.position === 'static') el.style.position = 'relative';
  if (cs.display === 'inline') el.style.display = 'inline-block';

  const sizeOf = (): { w: number; h: number } => {
    const r = el.getBoundingClientRect();
    return { w: r.width, h: r.height };
  };
  /** What `width` and `height` leave out of the box, when they size its content only. */
  const frame = (): { w: number; h: number } => {
    const box = getComputedStyle(el);
    if (box.boxSizing === 'border-box') return { w: 0, h: 0 };
    const sum = (...props: string[]): number =>
      props.reduce((total, prop) => total + (parseFloat(box.getPropertyValue(prop)) || 0), 0);
    return {
      w: sum('padding-left', 'padding-right', 'border-left-width', 'border-right-width'),
      h: sum('padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width'),
    };
  };
  if (getComputedStyle(value).display === 'inline') value.style.display = 'inline-block';
  let last = value.cloneNode(true) as HTMLElement;
  let size = sizeOf();
  /** How wide the value was: its copy keeps that width, and with it its line breaks. */
  let span = value.getBoundingClientRect().width;
  let width: SpringHandle | null = null;
  let height: SpringHandle | null = null;
  const leaving = new Set<HTMLElement>();

  const savedClip = el.style.clipPath;
  const settle = (): void => {
    if (width && !width.done) return;
    if (height && !height.done) return;
    el.style.width = '';
    el.style.height = '';
    el.style.clipPath = savedClip;
    value.style.width = '';
  };

  const resize = (from: { w: number; h: number }, to: { w: number; h: number }): void => {
    const run = (
      handle: SpringHandle | null,
      a: number,
      b: number,
      write: (v: number) => void,
    ): SpringHandle | null => {
      if (handle && !handle.done) {
        handle.retarget(b);
        return handle;
      }
      if (Math.abs(a - b) < 0.5) return null;
      write(a);
      return spring({ from: a, to: b, ...config, restDelta: 0.2, restSpeed: 0.5, onUpdate: write, onRest: settle });
    };
    const out = frame();
    if (Math.abs(from.w - to.w) >= 0.5 || (width !== null && !width.done)) {
      // The value is laid out as wide as it will end, so its lines do not change on
      // the way; the element, still narrower or wider, uncovers it from the sides.
      value.style.width = `${Math.ceil(span * 10) / 10}px`;
      el.style.clipPath = 'inset(-9999px 0px)';
    }
    width = run(width, from.w, to.w, (v) => {
      el.style.width = `${Math.max(0, v - out.w).toFixed(1)}px`;
    });
    height = run(height, from.h, to.h, (v) => {
      el.style.height = `${Math.max(0, v - out.h).toFixed(1)}px`;
    });
  };

  /** Where a value is at the far end of its way: `sign` 1 for the one that leaves, -1 for the one that arrives. */
  const far = (direction: SwapDirection, box: { w: number; h: number }, sign: number): Keyframe => {
    const filter = blur > 0 ? `blur(${blur}px)` : 'none';
    if (effect === 'scale') return { opacity: 0, transform: 'scale(0.6)', filter };
    const along = direction === 'up' || direction === 'down';
    const d = options.distance ?? (along ? Math.max(6, box.h * 0.6) : 12);
    const way = (direction === 'up' || direction === 'left' ? -1 : 1) * sign * d;
    return { opacity: 0, transform: along ? `translateY(${way}px)` : `translateX(${way}px)`, filter };
  };

  const refresh = (direction: SwapDirection = options.direction ?? 'up'): Promise<void> => {
    if (last.isEqualNode(value)) return Promise.resolve();
    const old = last;
    const oldSpan = span;
    last = value.cloneNode(true) as HTMLElement;
    const flying = (width !== null && !width.done) || (height !== null && !height.done);
    const from = flying ? sizeOf() : size;
    // The size the new value asks for, without the one the element is being held at.
    const held = { w: el.style.width, h: el.style.height };
    el.style.width = '';
    el.style.height = '';
    const to = sizeOf();
    span = value.getBoundingClientRect().width;
    el.style.width = held.w;
    el.style.height = held.h;
    size = to;

    if (!supportsWaapi(el)) {
      el.style.width = '';
      el.style.height = '';
      return Promise.resolve();
    }
    const reduced = respectRM && prefersReducedMotion();

    // The old value, where the new one is now, on its way out.
    const now = getComputedStyle(value);
    const start: Keyframe = { opacity: now.opacity, transform: now.transform, filter: now.filter };
    for (const anim of value.getAnimations()) anim.cancel();
    old.removeAttribute(CURRENT_ATTR);
    old.setAttribute(LEAVING_ATTR, '');
    old.setAttribute('aria-hidden', 'true');
    old.style.position = 'absolute';
    old.style.left = `${value.offsetLeft}px`;
    old.style.top = `${value.offsetTop}px`;
    old.style.width = `${Math.ceil(oldSpan * 10) / 10}px`;
    old.style.pointerEvents = 'none';
    el.append(old);
    leaving.add(old);
    const gone = (): void => {
      leaving.delete(old);
      old.remove();
    };
    old
      .animate(reduced ? [start, { opacity: 0 }] : [start, far(direction, from, 1)], {
        duration: reduced ? tokens.duration.fast : Math.round(duration * 0.7),
        easing: tokens.easing.accelerate,
        fill: 'forwards',
      })
      .finished.then(gone, gone);

    if (reduced) {
      width?.stop();
      height?.stop();
      settle();
    } else {
      resize(from, to);
    }
    return value
      .animate(reduced ? [{ opacity: 0 }, { opacity: 1 }] : [far(direction, to, -1), { opacity: 1, transform: 'none', filter: 'blur(0px)' }], {
        duration: reduced ? tokens.duration.fast : duration,
        delay: reduced ? 0 : Math.round(duration * 0.2),
        easing: tokens.easing.decelerate,
        fill: 'backwards',
      })
      .finished.then(
        () => undefined,
        () => undefined,
      );
  };

  return {
    to(content, direction) {
      if (typeof content === 'function') content();
      else if (typeof content === 'string') value.textContent = content;
      else value.replaceChildren(content);
      return refresh(direction);
    },
    refresh,
    destroy() {
      width?.stop();
      height?.stop();
      for (const anim of value.getAnimations()) anim.cancel();
      for (const old of leaving) old.remove();
      leaving.clear();
      settle();
      el.style.position = saved.position;
      el.style.display = saved.display;
      if (wrapped) {
        el.append(...Array.from(value.childNodes));
        value.remove();
      }
    },
  };
}
