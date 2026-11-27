/**
 * A bud that stays — a panel that swells out of the edge of its origin and
 * stays tied to it by a liquid neck, thinned but not snapped.
 *
 * The panel is laid out where it ends; its surface is drawn instead by a path:
 * a drop on the origin's edge, the panel's rounded box growing out of it, and
 * the neck between them (the geometry of the cell membrane, `liquid.ts`).
 * Its content comes in as the box nears its size. Closing is the way back into
 * the drop. (SPEC §14.27)
 */

import { lerp, neckOf, neckPath, roundRect, smooth, type Point, type Shape } from './liquid';
import { spring, type SpringHandle } from './spring';
import { prefersReducedMotion, resolveSpring, supportsWaapi, tokens, type SpringConfig, type SpringPreset } from './tokens';

export interface BudOptions {
  spring?: SpringPreset | Partial<SpringConfig>;
  respectReducedMotion?: boolean;
  /** Called when it has closed all the way. */
  onShut?: () => void;
}

export interface Bud {
  /** Swell out of `origin`. `fresh`: nothing of the panel was showing. */
  open(origin: Element, fresh: boolean): void;
  /** Go back into `origin`, wherever it is now. */
  close(origin: Element): void;
  /** Draw again after the panel or its origin moved. */
  refresh(): void;
  destroy(): void;
}

const SVG = 'http://www.w3.org/2000/svg';
/** The drop on the origin's edge, px. */
const DROP = 5;
/** How far out of the origin's edge the drop's centre sits: it touches the edge, it does not stain it, px. */
const LIFT = 2;
/** How pinched the neck stays at rest: below 1, it never snaps. */
const PINCH = 0.6;
const PANEL = ['background', 'box-shadow', 'isolation', 'clip-path'] as const;

export function createBud(panel: HTMLElement, options: BudOptions = {}): Bud {
  const config = resolveSpring(options.spring ?? { stiffness: 260, damping: 25 }, 'smooth');
  const respectRM = options.respectReducedMotion ?? true;
  const saved = PANEL.map((p) => panel.style.getPropertyValue(p));

  let at = 0;
  let target: 0 | 1 = 0;
  let motion: SpringHandle | null = null;
  let origin: Element | null = null;
  let ink = '';
  let svg: SVGSVGElement | null = null;
  let path: SVGPathElement | null = null;

  const content = (): HTMLElement[] => Array.from(panel.children).filter((el): el is HTMLElement => el instanceof HTMLElement);

  const mount = (): void => {
    if (svg) return;
    ink = getComputedStyle(panel).backgroundColor;
    svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('data-fx-bud', '');
    svg.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;z-index:-1';
    path = document.createElementNS(SVG, 'path');
    path.setAttribute('fill', ink);
    svg.append(path);
    panel.prepend(svg);
    panel.style.background = 'transparent';
    panel.style.boxShadow = 'none';
    panel.style.isolation = 'isolate';
  };

  const unmount = (): void => {
    svg?.remove();
    svg = path = null;
    PANEL.forEach((p, i) => (saved[i] ? panel.style.setProperty(p, saved[i]!) : panel.style.removeProperty(p)));
    for (const el of content()) el.style.removeProperty('opacity');
  };

  /** Everything in the panel's own coordinates. */
  const draw = (): void => {
    if (!path || !origin) return;
    const box = panel.getBoundingClientRect();
    const o = origin.getBoundingClientRect();
    const side = panel.getAttribute('data-fx-side') ?? 'top';
    const radius = parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0;
    const end: Shape = { x: 0, y: 0, w: box.width, h: box.height, r: radius };
    // The drop sits on the origin's edge that faces the panel, across from the panel's centre.
    const edgeX = Math.min(Math.max(box.left + box.width / 2, o.left + DROP * 2), o.right - DROP * 2);
    const edgeY = Math.min(Math.max(box.top + box.height / 2, o.top + DROP * 2), o.bottom - DROP * 2);
    const drop: Point =
      side === 'top'
        ? { x: edgeX, y: o.top - LIFT }
        : side === 'bottom'
          ? { x: edgeX, y: o.bottom + LIFT }
          : side === 'left'
            ? { x: o.left - LIFT, y: edgeY }
            : { x: o.right + LIFT, y: edgeY };
    const c = { x: drop.x - box.left, y: drop.y - box.top };
    const p = Math.max(0, at);
    const size = at;
    const shape: Shape = {
      x: lerp(c.x - DROP, end.x, size),
      y: lerp(c.y - DROP, end.y, size),
      w: lerp(DROP * 2, end.w, size),
      h: lerp(DROP * 2, end.h, size),
      r: lerp(DROP, end.r, Math.min(1, size)),
    };
    const swell = smooth(0, 0.15, p);
    const r = DROP * swell;
    const neck = r > 0.3 ? neckOf(shape, c, r, PINCH * smooth(0, 1, p)) : null;
    const disc: Shape = { x: c.x - r, y: c.y - r, w: r * 2, h: r * 2, r };
    const d = swell > 0.01 ? roundRect(shape) + roundRect(disc) + (neck ? neckPath(neck) : '') : '';
    path.setAttribute('d', d);
    // The content is laid out as it ends; the shape uncovers it.
    panel.style.clipPath = d ? `path('${d}')` : 'inset(50%)';
    const shown = Math.min(1, Math.max(0, (p - 0.3) / 0.4)).toFixed(3);
    for (const el of content()) el.style.opacity = shown;
  };

  const rest = (): void => {
    motion = null;
    if (target === 0) {
      unmount();
      options.onShut?.();
    } else draw();
  };

  const reduced = (): boolean => (respectRM && prefersReducedMotion()) || !supportsWaapi(panel);
  const fade = (): void => {
    at = target;
    if (target === 1) draw();
    if (!supportsWaapi(panel)) {
      if (target === 0) rest();
      return;
    }
    const anim = panel.animate(target === 1 ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: tokens.duration.fast, easing: 'linear' });
    if (target === 0) anim.finished.then(() => target === 0 && rest(), () => undefined);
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
    open(from, fresh) {
      origin = from;
      target = 1;
      if (fresh) at = 0;
      mount();
      if (reduced()) {
        motion?.stop();
        motion = null;
        fade();
        return;
      }
      run();
    },
    close(from) {
      origin = from;
      target = 0;
      if (reduced()) {
        motion?.stop();
        motion = null;
        fade();
        return;
      }
      run();
    },
    refresh: draw,
    destroy() {
      motion?.stop();
      motion = null;
      unmount();
    },
  };
}

/** The bud as the way a tooltip opens; it is the default of `attachTooltip`. */
export const budEffect = Object.assign((tip: HTMLElement, options: BudOptions): Bud => createBud(tip, options), { gap: 10 });
