/**
 * The engine of a live icon: it reads the state from the DOM and takes every
 * part from the pose it is in to the one of that state, with a spring. A push
 * (a hover, a press, a state it enters) is added on top and springs back.
 * At rest it leaves exactly what `iconMarkup` writes. (SPEC §14.36)
 */

import { prefersReducedMotion, spring, type SpringHandle } from '@fluxus-ui/core/base';
import { REST, attrsOf, mix, parse, poseOf, type Full, type IconDef, type IconPart, type Kick } from './pose';

export interface IconOptions {
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface IconHandle {
  /** Push it as a hover, a press or a state would. */
  kick(name: string): void;
  destroy(): void;
}

interface Live {
  part: IconPart;
  el: SVGElement;
  from: Full;
  to: Full;
  /** What the pushes add, and the springs that carry them. */
  off: Record<Kick['k'], number>;
  pushes: Partial<Record<Kick['k'], SpringHandle>>;
}

const NUMS = ['x', 'y', 'r', 's', 'draw', 'o'] as const;
const CONTROL = '[aria-pressed],[aria-expanded],[aria-checked]';
/** What the pointer and the keyboard act on: the icon moves with all of it, not only with its own box. */
const HOST = 'a,button,summary,label,[role="button"],[role="menuitem"],[role="tab"],[role="switch"],[role="checkbox"]';
const WATCHED = ['aria-pressed', 'aria-expanded', 'aria-checked'];

export function attachIcon(svg: SVGSVGElement, def: IconDef, options: IconOptions = {}): IconHandle {
  const reduced = (): boolean => (options.respectReducedMotion ?? true) && prefersReducedMotion();
  const control = svg.closest<HTMLElement>(CONTROL);
  const target: Element = svg.closest(HOST) ?? control ?? svg;

  const stateOf = (): string => svg.dataset.state ?? (control && WATCHED.some((a) => control.getAttribute(a) === 'true') ? 'on' : REST);
  const progressOf = (): number => Math.min(1, Math.max(0, Number(svg.dataset.progress) || 0));

  let state = stateOf();
  /** The states at the two ends of the spring; null is a pose it was caught in. */
  let ends: [string | null, string] = [state, state];
  /** The end it is going to. */
  let aim: 0 | 1 = 1;
  let g = 1;
  let motion: SpringHandle | null = null;
  const timers = new Set<number>();

  const lives: Live[] = [];
  for (const part of def.parts) {
    const el = svg.querySelector<SVGElement>(`[data-p="${part.id}"]`);
    if (!el) continue;
    const pose = poseOf(part, state, progressOf());
    lives.push({ part, el, from: pose, to: pose, off: { x: 0, y: 0, r: 0, s: 0 }, pushes: {} });
  }

  /** Where a part is right now, between its two poses. */
  const now = (live: Live): Full => {
    const lag = live.part.lag ?? 0;
    const t = lag ? Math.max(0, (g - lag) / (1 - lag)) : g;
    const { from, to } = live;
    const pose = { ...to, d: from.d === to.d ? to.d : t >= 1 ? to.d : t <= 0 ? from.d : mix(parse(from.d), parse(to.d), t) };
    for (const k of NUMS) pose[k] = from[k] + (to[k] - from[k]) * t;
    pose.draw = Math.min(1, Math.max(0, pose.draw));
    pose.o = Math.min(1, Math.max(0, pose.o));
    return pose;
  };

  const paint = (): void => {
    for (const live of lives) {
      const pose = now(live);
      const { off } = live;
      const attrs = attrsOf(live.part, { ...pose, x: pose.x + off.x, y: pose.y + off.y, r: pose.r + off.r, s: pose.s + off.s });
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null) live.el.removeAttribute(k);
        else if (live.el.getAttribute(k) !== v) live.el.setAttribute(k, v);
      }
    }
  };

  /** Both poses are the one it is in: nothing left to interpolate. */
  const settle = (): void => {
    for (const live of lives) live.from = live.to = aim ? live.to : live.from;
    ends = [state, state];
    aim = 1;
    g = 1;
    paint();
  };

  const go = (next: string, force = false): void => {
    if (next === state && !force) return;
    const running = motion !== null && !motion.done;
    if (reduced()) {
      motion?.stop();
      motion = null;
      state = next;
      aim = 1;
      for (const live of lives) live.to = poseOf(live.part, next, progressOf());
      settle();
      return;
    }
    if (running && !force && next === ends[1 - aim]) {
      // Back to where it came from: the same spring turns round with the speed it has.
      aim = aim ? 0 : 1;
      state = next;
      motion!.retarget(aim);
    } else {
      // Anywhere else: from the pose it is in.
      for (const live of lives) {
        live.from = now(live);
        live.to = poseOf(live.part, next, progressOf());
      }
      motion?.stop();
      ends = [running || force ? null : state, next];
      state = next;
      aim = 1;
      g = 0;
      motion = spring({
        from: 0,
        to: 1,
        stiffness: 320,
        damping: 26,
        restDelta: 0.002,
        onUpdate: (v) => {
          g = v;
          paint();
        },
        onRest: settle,
      });
    }
    if (!force) kick(next);
  };

  const kick = (name: string): void => {
    if (reduced()) return;
    for (const k of def.kicks?.[name] ?? []) {
      const start = (): void => {
        for (const live of lives) {
          if (k.p !== '*' && k.p !== live.part.id) continue;
          // One push at a time on each property: a second one adds to the speed of the first.
          const old = live.pushes[k.k];
          const carried = old && !old.done ? old.velocity : 0;
          old?.stop();
          const to = k.to ?? 0;
          live.pushes[k.k] = spring({
            from: live.off[k.k],
            to,
            velocity: carried + (k.v ?? 0),
            ...(to ? { stiffness: 120, damping: 20 } : { stiffness: 180, damping: 12 }),
            restDelta: k.k === 's' ? 0.002 : 0.05,
            restSpeed: 0.05,
            onUpdate: (v) => {
              live.off[k.k] = v;
              if (!motion || motion.done) paint();
            },
            onRest: () => {
              // A full turn looks like none: it starts from 0 again.
              live.off[k.k] = 0;
              paint();
            },
          });
        }
      };
      if (k.wait) {
        const timer = window.setTimeout(() => {
          timers.delete(timer);
          start();
        }, k.wait);
        timers.add(timer);
      } else start();
    }
  };

  // The markup may be another state than the one its control is in.
  paint();

  const watcher = new MutationObserver((records) => {
    go(stateOf(), records.some((r) => r.attributeName === 'data-progress'));
  });
  watcher.observe(svg, { attributes: true, attributeFilter: ['data-state', 'data-progress'] });
  if (control) watcher.observe(control, { attributes: true, attributeFilter: WATCHED });

  const onEnter = (e: Event): void => {
    if ((e as PointerEvent).pointerType === 'mouse') kick('hover');
  };
  const onClick = (): void => kick('press');
  target.addEventListener('pointerenter', onEnter);
  target.addEventListener('click', onClick);

  return {
    kick,
    destroy() {
      watcher.disconnect();
      target.removeEventListener('pointerenter', onEnter);
      target.removeEventListener('click', onClick);
      motion?.stop();
      for (const timer of timers) clearTimeout(timer);
      for (const live of lives) {
        for (const push of Object.values(live.pushes)) push.stop();
        live.off = { x: 0, y: 0, r: 0, s: 0 };
      }
      settle();
    },
  };
}
