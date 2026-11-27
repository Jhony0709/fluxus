/**
 * Fluxus motion tokens — Fluent 2 inspired.
 * A small, named vocabulary of durations, curves and spring presets
 * reused across the whole library.
 */

export interface SpringConfig {
  stiffness: number;
  damping: number;
  mass: number;
}

export const tokens = {
  duration: {
    /** Micro-interactions: press, hover. */
    fast: 150,
    /** Fades, individual entrances. */
    normal: 250,
    /** Medium container morphs. */
    gentle: 350,
    /** Large layout transformations. */
    slow: 500,
  },
  easing: {
    /** Entrances — the element arrives and brakes. */
    decelerate: 'cubic-bezier(0.2, 0, 0, 1)',
    /** Exits — the element leaves quickly. */
    accelerate: 'cubic-bezier(0.9, 0.1, 1, 0.2)',
    /** Point-to-point movement. */
    standard: 'cubic-bezier(0.8, 0, 0.2, 1)',
  },
  spring: {
    /** Critically damped, no bounce — layout morphs. */
    smooth: { stiffness: 170, damping: 26, mass: 1 } as SpringConfig,
    /** Fast with subtle overshoot — press feedback. */
    snappy: { stiffness: 300, damping: 24, mass: 1 } as SpringConfig,
    /** Visible bounce — emphasis. */
    bouncy: { stiffness: 210, damping: 14, mass: 1 } as SpringConfig,
    /** Elastic settle with one soft overshoot — liquid membranes. */
    liquid: { stiffness: 170, damping: 17, mass: 1 } as SpringConfig,
  },
} as const;

export type SpringPreset = keyof typeof tokens.spring;
export type EasingToken = keyof typeof tokens.easing;

/** Resolve a spring preset name or a custom config into a full SpringConfig. */
export function resolveSpring(
  s: SpringPreset | Partial<SpringConfig> | undefined,
  fallback: SpringPreset = 'smooth',
): SpringConfig {
  if (typeof s === 'string') return tokens.spring[s];
  return { ...tokens.spring[fallback], ...s };
}

/** Resolve an easing token name or a raw CSS easing string. */
export function resolveEasing(e: EasingToken | string | undefined, fallback: EasingToken = 'decelerate'): string {
  if (e === undefined) return tokens.easing[fallback];
  return e in tokens.easing ? tokens.easing[e as EasingToken] : e;
}

/**
 * Dispatched on the container of a layout right before it reads where its
 * cells are now. It does not bubble: listen on the document, in capture.
 * Whatever places itself by measuring gets to its place first.
 */
export const MEASURE_EVENT = 'fluxus:measure';

/** True when the user asked the OS for reduced motion. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * True when the element supports the Web Animations API.
 * jsdom (Jest) and very old browsers don't implement `element.animate` —
 * every WAAPI call in Fluxus is guarded so components degrade to their
 * final state instead of throwing.
 */
export function supportsWaapi(el: Element): boolean {
  return typeof (el as { animate?: unknown }).animate === 'function';
}
