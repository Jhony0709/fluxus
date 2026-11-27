/**
 * Grow out of a surface — the element that was pressed becomes the panel.
 *
 * Container transform: the panel goes from the box of its origin to its own
 * with real geometry on a spring, and its surface (background, border, radius,
 * padding) mixes from the origin's to its own. The origin hides while the
 * panel is open, so what comes out of it is it. A copy of the origin fades in
 * its place at the start, and the panel's content, laid out as wide as it will
 * end, is uncovered as the panel grows. Closing is the way back, to wherever
 * the origin is then. (SPEC §14.25)
 */

import { spring, type SpringHandle } from './spring';
import { prefersReducedMotion, resolveSpring, supportsWaapi, tokens, type SpringConfig, type SpringPreset } from './tokens';

export interface GrowOptions {
  spring?: SpringPreset | Partial<SpringConfig>;
  respectReducedMotion?: boolean;
  /** Called with how open it is, 0 → 1, on every frame. */
  onProgress?: (at: number) => void;
  /** Called when it has closed all the way, in the frame the origin shows again. */
  onShut?: () => void;
}

export interface Grow {
  /** Grow out of `origin`. `fresh`: nothing of the panel was showing. */
  open(origin: HTMLElement, fresh: boolean): void;
  /** Go back into `origin`, wherever it is now. */
  close(origin: HTMLElement): void;
  destroy(): void;
}

interface Surface {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
  bg: string;
  edge: string;
  border: number;
  pad: number[];
}

const PANEL = ['position', 'inset', 'margin', 'left', 'top', 'width', 'height', 'min-width', 'min-height', 'max-width', 'max-height', 'box-sizing', 'overflow', 'border-radius', 'background', 'border-color', 'border-width', 'border-style', 'padding'];
const CHILD = ['width', 'min-width', 'max-width', 'box-sizing', 'opacity'];

const surfaceOf = (el: HTMLElement): Surface => {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  return {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    radius: parseFloat(cs.borderTopLeftRadius) || 0,
    bg: cs.backgroundColor,
    edge: cs.borderTopColor,
    border: parseFloat(cs.borderTopWidth) || 0,
    pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map((v) => parseFloat(v) || 0),
  };
};

const keep = (el: HTMLElement, props: string[]): string[] => props.map((p) => el.style.getPropertyValue(p));
const restore = (el: HTMLElement, props: string[], values: string[]): void =>
  props.forEach((p, i) => (values[i] ? el.style.setProperty(p, values[i]!) : el.style.removeProperty(p)));
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

export function createGrow(panel: HTMLElement, options: GrowOptions = {}): Grow {
  const config = resolveSpring(options.spring, 'smooth');
  const respectRM = options.respectReducedMotion ?? true;
  const saved = keep(panel, PANEL);

  let at = 0;
  let target: 0 | 1 = 0;
  let motion: SpringHandle | null = null;
  let from: Surface | null = null;
  let to: Surface | null = null;
  let ghost: HTMLElement | null = null;
  let pinned: Array<[HTMLElement, string[]]> = [];
  let hidden: { el: HTMLElement; visibility: string } | null = null;

  const hide = (origin: HTMLElement): void => {
    if (hidden?.el === origin) return;
    show();
    hidden = { el: origin, visibility: origin.style.visibility };
    origin.style.visibility = 'hidden';
  };
  const show = (): void => {
    if (!hidden) return;
    hidden.el.style.visibility = hidden.visibility;
    hidden = null;
  };

  /** Lay the panel out as it ends, pin its content to that width and put a copy of the origin in it. */
  const prepare = (origin: HTMLElement): void => {
    if (to) return;
    to = surfaceOf(panel);
    const inner = to.width - to.pad[1]! - to.pad[3]! - 2 * to.border;
    for (const child of Array.from(panel.children)) {
      if (!(child instanceof HTMLElement)) continue;
      pinned.push([child, keep(child, CHILD)]);
      child.style.boxSizing = 'border-box';
      child.style.width = `${inner.toFixed(1)}px`;
      child.style.minWidth = child.style.maxWidth = 'none';
    }
    ghost = origin.cloneNode(true) as HTMLElement;
    for (const el of [ghost, ...Array.from(ghost.querySelectorAll('[id]'))]) el.removeAttribute('id');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.style.cssText += `;position:absolute;margin:0;box-sizing:border-box;visibility:visible;pointer-events:none;transition:none;transform:none;translate:none;scale:none`;
    panel.append(ghost);
    panel.style.position = 'fixed';
    panel.style.inset = 'auto';
    panel.style.margin = '0';
    panel.style.boxSizing = 'border-box';
    panel.style.minWidth = panel.style.minHeight = '0';
    panel.style.maxWidth = panel.style.maxHeight = 'none';
    panel.style.overflow = 'clip';
    panel.style.borderStyle = 'solid';
  };

  const draw = (): void => {
    if (!from || !to) return;
    const p = at;
    const m = (a: number, b: number): string => `${(a + (b - a) * p).toFixed(1)}px`;
    const s = panel.style;
    s.left = m(from.left, to.left);
    s.top = m(from.top, to.top);
    s.width = m(from.width, to.width);
    s.height = m(from.height, to.height);
    s.borderRadius = m(from.radius, to.radius);
    s.borderWidth = m(from.border, to.border);
    s.padding = from.pad.map((v, i) => m(v, to!.pad[i]!)).join(' ');
    const share = `${(clamp(p) * 100).toFixed(1)}%`;
    s.background = `color-mix(in srgb, ${from.bg}, ${to.bg} ${share})`;
    s.borderColor = `color-mix(in srgb, ${from.edge}, ${to.edge} ${share})`;
    if (ghost) {
      ghost.style.left = ghost.style.top = `${(-from.border).toFixed(1)}px`;
      ghost.style.width = `${from.width}px`;
      ghost.style.height = `${from.height}px`;
      ghost.style.opacity = clamp(1 - p / 0.3).toFixed(3);
    }
    const shown = clamp((p - 0.35) / 0.45).toFixed(3);
    for (const [child] of pinned) child.style.opacity = shown;
    options.onProgress?.(clamp(p));
  };

  const clean = (): void => {
    ghost?.remove();
    ghost = null;
    for (const [child, values] of pinned) restore(child, CHILD, values);
    pinned = [];
    restore(panel, PANEL, saved);
    from = to = null;
  };

  const rest = (): void => {
    motion = null;
    if (target === 0) {
      // The origin shows in the frame the panel goes: never both, never neither.
      show();
      clean();
      options.onProgress?.(0);
      options.onShut?.();
    } else {
      clean();
      options.onProgress?.(1);
    }
  };

  const reduced = (): boolean => (respectRM && prefersReducedMotion()) || !supportsWaapi(panel);
  const fade = (): void => {
    at = target;
    options.onProgress?.(target);
    if (!supportsWaapi(panel)) {
      if (target === 0) options.onShut?.();
      return;
    }
    const anim = panel.animate(target === 1 ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: tokens.duration.fast, easing: 'linear' });
    if (target === 0) anim.finished.then(() => !target && options.onShut?.(), () => undefined);
  };

  const run = (): void => {
    if (motion && !motion.done) {
      motion.retarget(target);
      return;
    }
    draw();
    motion = spring({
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
      target = 1;
      if (reduced()) {
        motion?.stop();
        show();
        clean();
        fade();
        return;
      }
      if (fresh) {
        at = 0;
        from = surfaceOf(origin);
        prepare(origin);
      }
      hide(origin);
      run();
    },
    close(origin) {
      target = 0;
      if (reduced()) {
        motion?.stop();
        show();
        clean();
        fade();
        return;
      }
      // Back to wherever the origin is now.
      const now = surfaceOf(origin);
      if (!to) prepare(origin);
      from = now;
      hide(origin);
      run();
    },
    destroy() {
      motion?.stop();
      motion = null;
      show();
      clean();
    },
  };
}
