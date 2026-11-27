/**
 * A native range input over a drawn one: the input keeps the keys, the drag
 * and the form; this moves what is drawn. It writes --fx-slider (0 → 1) on the
 * input's parent, on a spring: a click on the track or a key goes there; a
 * drag goes with the finger. (SPEC §14.46)
 */

import { spring, type SpringHandle } from './spring';
import { prefersReducedMotion } from './tokens';

export interface SliderOptions {
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface SliderHandle {
  /** Go to the value the input has now, when something else than the user set it. */
  update(): void;
  destroy(): void;
}

export function attachSlider(input: HTMLInputElement, options: SliderOptions = {}): SliderHandle {
  const box = input.parentElement!;
  const at = (): number => {
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    return max > min ? Math.min(1, Math.max(0, (Number(input.value) - min) / (max - min))) : 0;
  };
  let shown = at();
  let motion: SpringHandle | null = null;
  /** The pointer is down on it, and whether it has moved since. */
  let pressing = false;
  let moved = false;
  const paint = (v: number): void => {
    shown = v;
    box.style.setProperty('--fx-slider', v.toFixed(4));
  };
  paint(shown);
  // With the engine here, what is drawn is the slider; without it, CSS shows the native one.
  box.dataset.fxLive = '';

  const go = (): void => {
    const to = at();
    if ((options.respectReducedMotion ?? true) && prefersReducedMotion()) {
      motion?.stop();
      paint(to);
      return;
    }
    // A press on the track jumps there on the spring; a drag goes with the finger. If the jump is still
    // on its way when the drag starts, the spring keeps the thumb until it is beside the finger.
    if (pressing && moved) {
      if (motion && !motion.done && Math.abs(shown - to) > 0.01) motion.retarget(to);
      else {
        motion?.stop();
        paint(to);
      }
      return;
    }
    if (motion && !motion.done) motion.retarget(to);
    else motion = spring({ from: shown, to, preset: 'snappy', restDelta: 0.0005, onUpdate: paint });
  };
  const onDown = (): void => {
    pressing = true;
    moved = false;
  };
  const onMove = (): void => {
    moved = pressing;
  };
  const onUp = (): void => {
    pressing = false;
  };

  input.addEventListener('input', go);
  input.addEventListener('pointerdown', onDown);
  input.addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);

  return {
    update: go,
    destroy() {
      motion?.stop();
      input.removeEventListener('input', go);
      input.removeEventListener('pointerdown', onDown);
      input.removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
      delete box.dataset.fxLive;
    },
  };
}
