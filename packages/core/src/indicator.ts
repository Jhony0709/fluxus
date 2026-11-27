/**
 * Indicator — the mark of the active item slides to the next one.
 *
 * In a group of tabs or options, one element marks the active one. When
 * another becomes active the mark does not jump there: its leading edge
 * sets off first and the trailing edge follows, so it stretches on the way
 * and gathers itself on arrival. It reads which item is active from the
 * DOM (`aria-selected`, `aria-current`, `data-active`), so it needs no calls.
 */

import { spring, type SpringHandle } from './spring';
import {
  MEASURE_EVENT,
  prefersReducedMotion,
  resolveSpring,
  supportsWaapi,
  tokens,
  type SpringConfig,
  type SpringPreset,
} from './tokens';

export interface IndicatorOptions {
  /** Selector of the active item. Default: '[aria-selected="true"], [aria-current]:not([aria-current="false"]), [data-active]'. */
  active?: string;
  /** The element that moves. Default: a `<span data-fx-indicator>` created as first child. */
  indicator?: HTMLElement;
  /** The sides the engine places: 'x' leaves top and height to your CSS (an underline), 'y' left and width. Default: 'both'. */
  axis?: 'x' | 'y' | 'both';
  /** Spring of the edge that leads. Default: 'snappy'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** Spring of the edge that follows. Default: a little softer than the lead (stiffness 220, damping 26). */
  trail?: SpringPreset | Partial<SpringConfig>;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface IndicatorHandle {
  /** Look again for the active item (after a change the DOM does not show). */
  update(): void;
  destroy(): void;
}

type Side = 'left' | 'top' | 'right' | 'bottom';
const SIDES: Side[] = ['left', 'top', 'right', 'bottom'];
const ACTIVE = '[aria-selected="true"], [aria-current]:not([aria-current="false"]), [data-active]';

export function attachIndicator(container: HTMLElement, options: IndicatorOptions = {}): IndicatorHandle {
  const lead = resolveSpring(options.spring, 'snappy');
  const trail = resolveSpring(options.trail ?? { stiffness: 220, damping: 26 }, 'smooth');
  const selector = options.active ?? ACTIVE;
  const axis = options.axis ?? 'both';
  const respectRM = options.respectReducedMotion ?? true;

  const own = !options.indicator;
  const mark = options.indicator ?? document.createElement('span');
  if (own) {
    mark.setAttribute('data-fx-indicator', '');
    mark.setAttribute('aria-hidden', 'true');
    container.insertBefore(mark, container.firstChild);
  }
  mark.style.position = 'absolute';
  mark.style.pointerEvents = 'none';
  const savedPosition = container.style.position;
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';

  /** The edges of the mark, in the container's padding box. */
  const edges: Record<Side, number> = { left: 0, top: 0, right: 0, bottom: 0 };
  const springs: Partial<Record<Side, SpringHandle>> = {};
  let shown = false;
  let target: HTMLElement | null = null;
  let watched: HTMLElement | null = null;

  const boxOf = (el: HTMLElement): Record<Side, number> => {
    const c = container.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const left = r.left - c.left - container.clientLeft + container.scrollLeft;
    const top = r.top - c.top - container.clientTop + container.scrollTop;
    return { left, top, right: left + r.width, bottom: top + r.height };
  };

  const draw = (): void => {
    if (axis !== 'y') {
      mark.style.left = `${edges.left.toFixed(2)}px`;
      mark.style.width = `${Math.max(0, edges.right - edges.left).toFixed(2)}px`;
    }
    if (axis !== 'x') {
      mark.style.top = `${edges.top.toFixed(2)}px`;
      mark.style.height = `${Math.max(0, edges.bottom - edges.top).toFixed(2)}px`;
    }
  };

  const jump = (to: Record<Side, number>): void => {
    for (const side of SIDES) {
      springs[side]?.stop();
      delete springs[side];
      edges[side] = to[side];
    }
    draw();
  };

  const fade = (to: 0 | 1): void => {
    shown = to === 1;
    if (!supportsWaapi(mark)) {
      mark.style.opacity = String(to);
      return;
    }
    mark.style.opacity = String(to);
    mark.animate([{ opacity: 1 - to }, { opacity: to }], {
      duration: tokens.duration.fast,
      easing: 'linear',
    });
  };

  const visible = (el: HTMLElement): boolean => el !== mark && el.getClientRects().length > 0;
  // What was just pressed and waits is where the mark goes, before the answer says so (SPEC §14.35).
  const find = (): HTMLElement | undefined =>
    Array.from(container.querySelectorAll<HTMLElement>('[data-pending]')).find(visible) ??
    Array.from(container.querySelectorAll<HTMLElement>(selector)).find(visible);

  const update = (animate = true): void => {
    const active = find();
    if (!active) {
      target = null;
      if (shown) fade(0);
      return;
    }
    const to = boxOf(active);
    const moved = active !== target;
    target = active;
    if (moved) {
      // Its own size changes too (a font that arrives, a count that grows): the mark follows it.
      if (watched) resizer?.unobserve(watched);
      resizer?.observe(active);
      watched = active;
    }
    if (!shown) {
      // It was nowhere: it shows up on the active item, it does not fly in.
      jump(to);
      fade(1);
      return;
    }
    if (!animate || !moved || (respectRM && prefersReducedMotion())) {
      // The same item in another place (a resize): the mark stays on it; one on its way goes there.
      if (!moved && SIDES.some((side) => springs[side] && !springs[side]?.done)) {
        for (const side of SIDES) {
          const running = springs[side];
          if (running && !running.done) running.retarget(to[side]);
          else edges[side] = to[side];
        }
        draw();
        return;
      }
      jump(to);
      return;
    }
    // On each axis the edge that faces the way of travel leads, the other one follows.
    const ahead: Record<Side, boolean> = {
      left: to.left < edges.left,
      right: to.right > edges.right,
      top: to.top < edges.top,
      bottom: to.bottom > edges.bottom,
    };
    for (const side of SIDES) {
      const running = springs[side];
      const velocity = running && !running.done ? running.velocity : 0;
      running?.stop();
      if (Math.abs(to[side] - edges[side]) < 0.05 && velocity === 0) {
        edges[side] = to[side];
        continue;
      }
      springs[side] = spring({
        from: edges[side],
        to: to[side],
        velocity,
        ...(ahead[side] ? lead : trail),
        restDelta: 0.05,
        restSpeed: 0.5,
        onUpdate: (v) => {
          edges[side] = v;
          draw();
        },
        onRest: (v) => {
          edges[side] = v;
          draw();
        },
      });
    }
  };

  const watcher = new MutationObserver((records) => {
    // Its own styles change on every frame: only what happens to the items counts.
    if (records.every((record) => record.target === mark)) return;
    update();
  });
  watcher.observe(container, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'aria-current', 'data-active', 'data-pending', 'class', 'hidden'],
  });
  const resizer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => update(false)) : null;
  resizer?.observe(container);
  // A layout around it is about to read where things are: the mark is on its item by then.
  // Another item is a slide, not a layout, and waits for the observer.
  const onMeasure = (event: Event): void => {
    if (!shown || !(event.target instanceof Node) || !event.target.contains(container)) return;
    if (find() === target) update(false);
  };
  const page = container.ownerDocument;
  page.addEventListener(MEASURE_EVENT, onMeasure, true);

  mark.style.opacity = '0';
  update(false);

  return {
    update: () => update(),
    destroy() {
      watcher.disconnect();
      resizer?.disconnect();
      page.removeEventListener(MEASURE_EVENT, onMeasure, true);
      for (const side of SIDES) springs[side]?.stop();
      if (own) mark.remove();
      else {
        for (const prop of ['position', 'pointer-events', 'left', 'top', 'width', 'height', 'opacity']) {
          mark.style.removeProperty(prop);
        }
      }
      container.style.position = savedPosition;
    },
  };
}
