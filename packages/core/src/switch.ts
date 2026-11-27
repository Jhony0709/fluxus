/**
 * Switch — a thumb that travels, with weight.
 *
 * The thumb crosses its track on a spring and stretches while it moves; held
 * down, it widens against the side it rests on, like something soft being
 * pressed, and it can be dragged and thrown. The state is the element's
 * `aria-checked`: change it from anywhere and the thumb follows. `--fx-on`
 * (0 → 1) goes with it for the colours.
 */

import { spring, type SpringHandle } from './spring';
import { prefersReducedMotion, resolveSpring, type SpringConfig, type SpringPreset } from './tokens';

export interface SwitchOptions {
  /** The thumb: an element or a selector inside the track. Default: '[data-fx-thumb]', or the first child. */
  thumb?: HTMLElement | string;
  /** Spring preset or config of the travel. Default: 'snappy'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** How much wider the thumb gets at full speed, as a fraction of itself. Default: 0.35. */
  stretch?: number;
  /** How much wider it gets while held down. Default: 0.2. */
  press?: number;
  /**
   * Called with the state a click asks for. With it the switch is controlled:
   * it moves when you change `aria-checked`. Without it, a click changes it.
   */
  onToggle?: (checked: boolean) => void;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface SwitchHandle {
  readonly checked: boolean;
  set(checked: boolean): void;
  destroy(): void;
}

export function attachSwitch(el: HTMLElement, options: SwitchOptions = {}): SwitchHandle {
  const config = resolveSpring(options.spring, 'snappy');
  const stretch = options.stretch ?? 0.35;
  const pressBy = options.press ?? 0.2;
  const respectRM = options.respectReducedMotion ?? true;
  const found =
    typeof options.thumb === 'string'
      ? el.querySelector<HTMLElement>(options.thumb)
      : (options.thumb ?? el.querySelector<HTMLElement>('[data-fx-thumb]') ?? el.firstElementChild);
  if (!(found instanceof HTMLElement)) throw new Error('attachSwitch: the track needs a thumb inside it');
  const thumb = found;

  const isOn = (): boolean => el.getAttribute('aria-checked') === 'true';
  const disabled = (): boolean =>
    el.getAttribute('aria-disabled') === 'true' || (el as HTMLButtonElement).disabled === true;
  const reduced = (): boolean => respectRM && prefersReducedMotion();

  if (!el.hasAttribute('role')) el.setAttribute('role', 'switch');
  if (!el.hasAttribute('aria-checked')) el.setAttribute('aria-checked', 'false');

  /** Where the thumb is, 0 (off) → 1 (on), and how hard it is held, 0 → 1. */
  let at = isOn() ? 1 : 0;
  let held = 0;
  let travel: SpringHandle | null = null;
  let grip: SpringHandle | null = null;
  /** The thumb in the hand: where the pointer took it, and how fast it was going when let go. */
  let drag: { id: number; x: number; from: number; moved: boolean; lastX: number; lastT: number; speed: number } | null = null;
  let fling = 0;
  let swallow = false;
  let settling = 0;

  /** Width of the thumb at rest and the room it has to move in. */
  const measure = (): { base: number; room: number } => {
    const width = thumb.style.width;
    thumb.style.width = '';
    const base = thumb.offsetWidth;
    thumb.style.width = width;
    const cs = getComputedStyle(el);
    const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return { base, room: Math.max(0, inner - base) };
  };
  let box = measure();

  const draw = (): void => {
    const p = Math.min(1, Math.max(0, at));
    const speed = travel && !travel.done ? Math.abs(travel.velocity) : 0;
    // Faster is longer; a spring at this stiffness peaks near 6 units a second.
    const extra = box.base * (Math.min(1, speed / 6) * stretch + held * pressBy);
    const width = box.base + extra;
    // It grows away from the side it is nearest to, so it never leaves the track.
    const x = p * box.room - extra * p;
    thumb.style.translate = Math.abs(x) < 0.05 ? '' : `${x.toFixed(2)}px 0`;
    thumb.style.width = extra < 0.05 ? '' : `${width.toFixed(2)}px`;
    el.style.setProperty('--fx-on', p.toFixed(3));
  };

  const follow = (): void => {
    cancelAnimationFrame(settling);
    const to = isOn() ? 1 : 0;
    const velocity = fling;
    fling = 0;
    box = measure();
    if (reduced()) {
      travel?.stop();
      travel = null;
      at = to;
      draw();
      return;
    }
    if (travel && !travel.done) {
      travel.retarget(to);
      return;
    }
    if (Math.abs(at - to) < 0.001) {
      draw();
      return;
    }
    travel = spring({
      from: at,
      to,
      velocity,
      ...config,
      restDelta: 0.002,
      restSpeed: 0.01,
      onUpdate: (v) => {
        at = v;
        draw();
      },
      onRest: (v) => {
        at = v;
        draw();
      },
    });
  };

  const hold = (to: 0 | 1): void => {
    if (reduced() || disabled()) return;
    if (grip && !grip.done) {
      grip.retarget(to);
      return;
    }
    if (held === to) return;
    box = measure();
    const write = (v: number): void => {
      held = Math.max(0, v);
      draw();
    };
    grip = spring({ from: held, to, ...config, restDelta: 0.005, restSpeed: 0.02, onUpdate: write, onRest: write });
  };

  const ask = (next: boolean): void => {
    if (options.onToggle) options.onToggle(next);
    else el.setAttribute('aria-checked', String(next));
  };
  const onClick = (): void => {
    if (disabled() || swallow) return;
    ask(!isOn());
  };
  const onDown = (e: PointerEvent): void => {
    if (disabled() || (e.button !== 0 && e.pointerType === 'mouse')) return;
    hold(1);
    drag = { id: e.pointerId, x: e.clientX, from: Math.min(1, Math.max(0, at)), moved: false, lastX: e.clientX, lastT: performance.now(), speed: 0 };
    el.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: PointerEvent): void => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 3) return;
      // It is a drag, not a tap: the thumb is the pointer's now.
      drag.moved = true;
      travel?.stop();
      travel = null;
      box = measure();
    }
    const now = performance.now();
    const room = Math.max(1, box.room);
    const dt = Math.max(1, now - drag.lastT) / 1000;
    drag.speed = drag.speed * 0.5 + ((e.clientX - drag.lastX) / room / dt) * 0.5;
    drag.lastX = e.clientX;
    drag.lastT = now;
    at = Math.min(1, Math.max(0, drag.from + dx / room));
    draw();
  };
  const onUp = (e: PointerEvent): void => {
    hold(0);
    const released = drag;
    drag = null;
    if (!released || e.pointerId !== released.id || !released.moved) return;
    // The click that ends a drag is not a tap.
    swallow = true;
    setTimeout(() => {
      swallow = false;
    }, 0);
    // Thrown: it lands on the side it was heading for. Held still before letting go, it was not thrown.
    const still = performance.now() - released.lastT > 80;
    fling = still ? 0 : Math.max(-20, Math.min(20, released.speed));
    const next = at + fling * 0.12 > 0.5;
    if (next !== isOn()) ask(next);
    // Whatever the answer (a controlled switch may say no), it settles on the state it has.
    settling = requestAnimationFrame(follow);
  };
  const onLeave = (): void => {
    if (!drag) hold(0);
  };

  const watcher = new MutationObserver(follow);
  watcher.observe(el, { attributes: true, attributeFilter: ['aria-checked'] });
  const resizer =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          box = measure();
          if (!travel || travel.done) draw();
        })
      : null;
  resizer?.observe(el);

  const savedTouch = el.style.touchAction;
  el.style.touchAction = 'pan-y';
  el.addEventListener('click', onClick);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('pointerleave', onLeave);
  draw();

  return {
    get checked() {
      return isOn();
    },
    set(checked: boolean) {
      el.setAttribute('aria-checked', String(checked));
    },
    destroy() {
      watcher.disconnect();
      resizer?.disconnect();
      travel?.stop();
      grip?.stop();
      cancelAnimationFrame(settling);
      el.style.touchAction = savedTouch;
      el.removeEventListener('click', onClick);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      el.removeEventListener('pointerleave', onLeave);
      thumb.style.translate = '';
      thumb.style.width = '';
      el.style.removeProperty('--fx-on');
    },
  };
}
