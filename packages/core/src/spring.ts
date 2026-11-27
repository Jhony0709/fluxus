/**
 * Fluxus spring engine.
 *
 * A single shared requestAnimationFrame loop drives every active spring
 * (semi-implicit Euler with fixed-step substepping for stability).
 * Springs are interruptible: `retarget()` changes the destination while
 * preserving current velocity, so mid-flight changes never jump.
 */

import { resolveSpring, tokens, type SpringConfig, type SpringPreset } from './tokens';

export interface SpringOptions extends Partial<SpringConfig> {
  from: number;
  to: number;
  /** Initial velocity in units/second. */
  velocity?: number;
  /** Preset name; explicit stiffness/damping/mass override it. */
  preset?: SpringPreset;
  /** Rest thresholds. */
  restDelta?: number;
  restSpeed?: number;
  onUpdate?: (value: number) => void;
  onRest?: (value: number) => void;
}

export interface SpringHandle {
  readonly value: number;
  readonly velocity: number;
  readonly done: boolean;
  /** Change the destination mid-flight, preserving velocity. */
  retarget(to: number): void;
  /** Jump instantly to a value (zero velocity), firing onUpdate. */
  jump(value: number): void;
  /** Stop without firing onRest. */
  stop(): void;
}

interface SpringState {
  value: number;
  velocity: number;
  to: number;
  config: SpringConfig;
  restDelta: number;
  restSpeed: number;
  onUpdate?: (v: number) => void;
  onRest?: (v: number) => void;
  done: boolean;
  /** Seconds of a linear ramp to `to`; set for clocks, unset for springs. */
  duration?: number;
}

const STEP = 1 / 120; // fixed physics step: 120 Hz
const MAX_FRAME = 4 / 60; // clamp long frames (tab switch) to avoid explosions

const active = new Set<SpringState>();
let rafId: number | null = null;
let lastTime = 0;

function tick(now: number): void {
  const elapsed = Math.min((now - lastTime) / 1000, MAX_FRAME);
  lastTime = now;

  for (const s of active) {
    if (s.duration !== undefined) {
      // A clock: constant speed, no physics.
      s.velocity = 1 / s.duration;
      s.value = Math.min(s.to, s.value + Math.max(0, elapsed) * s.velocity);
      if (s.value >= s.to) {
        s.velocity = 0;
        s.done = true;
        active.delete(s);
        s.onUpdate?.(s.value);
        s.onRest?.(s.value);
      } else {
        s.onUpdate?.(s.value);
      }
      continue;
    }
    let remaining = elapsed;
    while (remaining > 0) {
      const dt = Math.min(STEP, remaining);
      remaining -= dt;
      const displacement = s.value - s.to;
      const springForce = -s.config.stiffness * displacement;
      const dampingForce = -s.config.damping * s.velocity;
      const accel = (springForce + dampingForce) / s.config.mass;
      s.velocity += accel * dt;
      s.value += s.velocity * dt;
    }

    if (Math.abs(s.value - s.to) < s.restDelta && Math.abs(s.velocity) < s.restSpeed) {
      s.value = s.to;
      s.velocity = 0;
      s.done = true;
      active.delete(s);
      s.onUpdate?.(s.value);
      s.onRest?.(s.value);
    } else {
      s.onUpdate?.(s.value);
    }
  }

  if (active.size > 0) {
    rafId = requestAnimationFrame(tick);
  } else {
    rafId = null;
  }
}

function ensureLoop(): void {
  if (rafId === null) {
    lastTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }
}

/** Create and start a spring animation. */
export function spring(options: SpringOptions): SpringHandle {
  const overrides: Partial<SpringConfig> = {};
  if (options.stiffness !== undefined) overrides.stiffness = options.stiffness;
  if (options.damping !== undefined) overrides.damping = options.damping;
  if (options.mass !== undefined) overrides.mass = options.mass;
  const config = { ...resolveSpring(options.preset, options.preset ?? 'smooth'), ...overrides };

  const state: SpringState = {
    value: options.from,
    velocity: options.velocity ?? 0,
    to: options.to,
    config,
    restDelta: options.restDelta ?? 0.01,
    restSpeed: options.restSpeed ?? 0.01,
    onUpdate: options.onUpdate,
    onRest: options.onRest,
    done: false,
  };

  active.add(state);
  ensureLoop();

  return {
    get value() {
      return state.value;
    },
    get velocity() {
      return state.velocity;
    },
    get done() {
      return state.done;
    },
    retarget(to: number) {
      state.to = to;
      if (state.done) {
        state.done = false;
        active.add(state);
        ensureLoop();
      }
    },
    jump(value: number) {
      state.value = value;
      state.to = value;
      state.velocity = 0;
      state.onUpdate?.(value);
    },
    stop() {
      active.delete(state);
      state.done = true;
    },
  };
}

export interface ClockOptions {
  /** Length of the ramp in milliseconds. */
  duration: number;
  onUpdate?: (progress: number) => void;
  onRest?: () => void;
}

/**
 * A clock on the shared loop: progress runs linearly from 0 to 1 in
 * `duration` ms. For the choreographed part of a motion whose timing must be
 * exact (a build-up before a spring takes over); shape it with any easing in
 * `onUpdate`. `stop()` pauses it and `retarget()` resumes it.
 */
export function clock(options: ClockOptions): SpringHandle {
  const state: SpringState = {
    value: 0,
    velocity: 0,
    to: 1,
    config: tokens.spring.smooth,
    restDelta: 0,
    restSpeed: 0,
    onUpdate: options.onUpdate,
    onRest: options.onRest ? () => options.onRest?.() : undefined,
    done: false,
    duration: Math.max(0.001, options.duration / 1000),
  };

  active.add(state);
  ensureLoop();

  return {
    get value() {
      return state.value;
    },
    get velocity() {
      return state.velocity;
    },
    get done() {
      return state.done;
    },
    retarget() {
      if (state.done && state.value < state.to) {
        state.done = false;
        active.add(state);
        ensureLoop();
      }
    },
    jump(value: number) {
      state.value = Math.min(state.to, Math.max(0, value));
      state.onUpdate?.(state.value);
    },
    stop() {
      active.delete(state);
      state.done = true;
    },
  };
}
