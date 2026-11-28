/**
 * The motion vocabulary of Fluxus on Reanimated: the same names, durations and
 * springs as the web (core/src/tokens.ts). With reduced motion on in the system,
 * a value goes to its end at once. (SPEC §15, §15.12)
 */
import { Easing, ReduceMotion, defineAnimation, makeMutable, withSpring, withTiming, type AnimationCallback } from 'react-native-reanimated';
import { motion } from './generated/tokens';

export type SpringPreset = keyof typeof motion.spring;
export type DurationToken = keyof typeof motion.duration;
export type EasingToken = keyof typeof motion.easing;

/** How many times slower than real every animation of Fluxus runs: 1 is real time. The UI thread reads `slow`. */
const slow = makeMutable(1);
let scale = 1;

/** For a screen that shows the motion, or to look at it closely: 4 makes everything four times slower. */
export const setMotionScale = (k: number): void => {
  scale = Math.max(1, k);
  slow.value = scale;
};

/** A duration in ms, at the speed the motion runs. On the JS thread, and safe while rendering. */
export const ms = (duration: number): number => duration * scale;

export const spring = (to: number, preset: SpringPreset = 'smooth'): number => {
  'worklet';
  const k = slow.value;
  const { stiffness, damping, mass } = motion.spring[preset];
  // The same curve, k times longer: time stretches, the shape stays.
  return withSpring(to, { stiffness: stiffness / (k * k), damping: damping / k, mass, reduceMotion: ReduceMotion.System });
};

export const timing = (to: number, duration: DurationToken = 'normal', easing: EasingToken = 'standard'): number => {
  'worklet';
  const [a, b, c, d] = motion.easing[easing];
  return withTiming(to, { duration: motion.duration[duration] * slow.value, easing: Easing.bezier(a, b, c, d), reduceMotion: ReduceMotion.System });
};

interface FluxSpring {
  onFrame: (animation: FluxSpring, now: number) => boolean;
  onStart: (animation: FluxSpring, value: number, now: number, previous: FluxSpring | undefined) => void;
  toValue: number;
  current: number;
  velocity: number;
  last: number;
  callback?: AnimationCallback;
}

export interface FluxSpringConfig {
  stiffness: number;
  damping: number;
  /** Units per second, added to the speed it already has. */
  velocity?: number;
  restDelta?: number;
  restSpeed?: number;
}

/**
 * The spring of the web (core/src/spring.ts): semi-implicit Euler in steps of 1/120 s. Started over another,
 * it keeps its speed, wherever that points: a value sent back turns round, as `retarget` does on the web.
 */
export function withFluxSpring(toValue: number, config: FluxSpringConfig, callback?: AnimationCallback): number {
  'worklet';
  const k = slow.value;
  return defineAnimation<FluxSpring>(toValue, () => {
    'worklet';
    const restDelta = config.restDelta ?? 0.01;
    const restSpeed = config.restSpeed ?? 0.01;
    const onFrame = (a: FluxSpring, now: number): boolean => {
      let left = Math.min(Math.max(0, now - a.last) / 1000, 4 / 60) / k;
      a.last = now;
      while (left > 0) {
        const dt = Math.min(1 / 120, left);
        left -= dt;
        a.velocity += (-config.stiffness * (a.current - a.toValue) - config.damping * a.velocity) * dt;
        a.current += a.velocity * dt;
      }
      if (Math.abs(a.current - a.toValue) < restDelta && Math.abs(a.velocity) < restSpeed) {
        a.current = a.toValue;
        a.velocity = 0;
        return true;
      }
      return false;
    };
    const onStart = (a: FluxSpring, value: number, now: number, previous: FluxSpring | undefined): void => {
      a.current = value;
      a.last = now;
      a.velocity = (previous?.velocity ?? 0) + (config.velocity ?? 0);
    };
    // Not its target: Reanimated skips an animation whose target is where the value already is, and a push starts there.
    return { onFrame, onStart, toValue, current: Number.NaN, velocity: 0, last: 0, callback } as FluxSpring;
  }) as unknown as number;
}
