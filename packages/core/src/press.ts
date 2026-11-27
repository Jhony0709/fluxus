/**
 * Press feedback + ripple — visual haptics for clicks and taps.
 *
 * Pointer down scales the element to ~0.97 on a spring; release springs it
 * back with a natural overshoot. A subtle light halo (ripple) expands from
 * the exact pointer position, confirming the action. Keyboard activation
 * (Enter/Space) ripples from the center.
 */

import { spring, type SpringHandle } from './spring';
import {
  prefersReducedMotion,
  resolveSpring,
  supportsWaapi,
  type SpringConfig,
  type SpringPreset,
} from './tokens';

export interface PressOptions {
  /** Scale while pressed. Default: 0.97. */
  scale?: number;
  /** Spring preset or config for press/release. Default: 'snappy'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** Show the expanding ripple. Default: true. */
  ripple?: boolean;
  /** Ripple color. Default: 'currentColor'. */
  rippleColor?: string;
  /** Peak ripple opacity. Default: 0.25. */
  rippleOpacity?: number;
  /** Ripple expansion duration in ms. Default: 450. */
  rippleDuration?: number;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface PressHandle {
  destroy(): void;
}

export function attachPress(el: HTMLElement, options: PressOptions = {}): PressHandle {
  const pressedScale = options.scale ?? 0.97;
  const config = resolveSpring(options.spring, 'snappy');
  const withRipple = options.ripple ?? true;
  const rippleColor = options.rippleColor ?? 'currentColor';
  const rippleOpacity = options.rippleOpacity ?? 0.25;
  const rippleDuration = options.rippleDuration ?? 450;
  const respectRM = options.respectReducedMotion ?? true;

  let scaleSpring: SpringHandle | null = null;
  let rippleLayer: HTMLElement | null = null;
  let savedPosition: string | null = null;
  let keyboardPressed = false;

  const reduced = (): boolean => respectRM && prefersReducedMotion();

  const setScale = (v: number): void => {
    el.style.transform = v === 1 ? '' : `scale(${v})`;
  };

  const springTo = (target: number): void => {
    if (reduced()) {
      setScale(1); // no scale play under reduced motion
      return;
    }
    if (scaleSpring && !scaleSpring.done) {
      scaleSpring.retarget(target);
    } else {
      scaleSpring = spring({
        from: scaleSpring?.value ?? 1,
        to: target,
        ...config,
        restDelta: 0.0005,
        restSpeed: 0.0005,
        onUpdate: setScale,
        onRest: (v) => setScale(v),
      });
    }
  };

  const ensureRippleLayer = (): HTMLElement => {
    if (rippleLayer && rippleLayer.parentNode === el) return rippleLayer;
    if (getComputedStyle(el).position === 'static') {
      savedPosition = el.style.position;
      el.style.position = 'relative';
    }
    const layer = document.createElement('span');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText =
      'position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none;';
    el.appendChild(layer);
    rippleLayer = layer;
    return layer;
  };

  const spawnRipple = (clientX: number | null, clientY: number | null): void => {
    if (!withRipple || reduced() || !supportsWaapi(el)) return;
    const layer = ensureRippleLayer();
    const rect = el.getBoundingClientRect();
    const x = clientX === null ? rect.width / 2 : clientX - rect.left;
    const y = clientY === null ? rect.height / 2 : clientY - rect.top;
    // Radius that covers the farthest corner from the press point.
    const radius = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));

    const dot = document.createElement('span');
    dot.style.cssText = [
      'position:absolute',
      `left:${x - radius}px`,
      `top:${y - radius}px`,
      `width:${radius * 2}px`,
      `height:${radius * 2}px`,
      'border-radius:50%',
      `background:radial-gradient(circle, ${rippleColor} 0%, transparent 70%)`,
      'pointer-events:none',
      'will-change:transform,opacity',
    ].join(';');
    layer.appendChild(dot);

    const anim = dot.animate(
      [
        { transform: 'scale(0.15)', opacity: rippleOpacity },
        { transform: 'scale(1)', opacity: 0 },
      ],
      { duration: rippleDuration, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    );
    const clear = (): void => dot.remove();
    anim.finished.then(clear, clear);
  };

  const onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    springTo(pressedScale);
    spawnRipple(e.clientX, e.clientY);
  };
  const onRelease = (): void => springTo(1);
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    keyboardPressed = true;
    springTo(pressedScale);
    spawnRipple(null, null); // from the center
  };
  const onKeyUp = (): void => {
    if (!keyboardPressed) return;
    keyboardPressed = false;
    springTo(1);
  };

  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointerup', onRelease);
  el.addEventListener('pointercancel', onRelease);
  el.addEventListener('pointerleave', onRelease);
  el.addEventListener('keydown', onKeyDown);
  el.addEventListener('keyup', onKeyUp);
  el.addEventListener('blur', onKeyUp);

  return {
    destroy() {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointerup', onRelease);
      el.removeEventListener('pointercancel', onRelease);
      el.removeEventListener('pointerleave', onRelease);
      el.removeEventListener('keydown', onKeyDown);
      el.removeEventListener('keyup', onKeyUp);
      el.removeEventListener('blur', onKeyUp);
      scaleSpring?.stop();
      setScale(1);
      rippleLayer?.remove();
      rippleLayer = null;
      if (savedPosition !== null) {
        el.style.position = savedPosition;
        savedPosition = null;
      }
    },
  };
}
