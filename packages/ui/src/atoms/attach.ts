/**
 * The motion of the atoms, without a framework (SPEC §14.19). Everything that
 * moves is a primitive of @fluxus-ui/core: the press is `attachPress`, the value
 * of a progress bar is a `spring`.
 */
import { prefersReducedMotion, spring, type SpringHandle } from '@fluxus-ui/core/base';

export interface ProgressOptions {
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface ProgressHandle {
  destroy(): void;
}

/**
 * A `.fx-progress`: it reads its value from `aria-valuenow` (between
 * `aria-valuemin` and `aria-valuemax`) and the bar goes there on a spring.
 * A value that changes on the way turns it without a jump.
 */
export function attachProgress(el: HTMLElement, options: ProgressOptions = {}): ProgressHandle {
  const number = (name: string, fallback: number): number => {
    const value = parseFloat(el.getAttribute(name) ?? '');
    return Number.isFinite(value) ? value : fallback;
  };
  const read = (): number => {
    const min = number('aria-valuemin', 0);
    const max = number('aria-valuemax', 100);
    return max > min ? Math.min(1, Math.max(0, (number('aria-valuenow', min) - min) / (max - min))) : 0;
  };
  let shown = read();
  let motion: SpringHandle | null = null;
  const draw = (value: number): void => {
    shown = value;
    el.style.setProperty('--fx-progress', value.toFixed(4));
  };
  draw(shown);

  const update = (): void => {
    const to = read();
    if ((options.respectReducedMotion ?? true) && prefersReducedMotion()) {
      motion?.stop();
      draw(to);
    } else if (motion && !motion.done) motion.retarget(to);
    else if (Math.abs(to - shown) >= 0.0005)
      motion = spring({ from: shown, to, preset: 'smooth', restDelta: 0.0005, restSpeed: 0.001, onUpdate: draw, onRest: draw });
  };
  const watcher = new MutationObserver(update);
  watcher.observe(el, { attributes: true, attributeFilter: ['aria-valuenow', 'aria-valuemin', 'aria-valuemax'] });

  return {
    destroy() {
      watcher.disconnect();
      motion?.stop();
    },
  };
}
