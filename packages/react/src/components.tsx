'use client';
/**
 * @fluxus-ui/react — declarative components for the common cases.
 */

import { createElement, useRef, type ComponentPropsWithoutRef, type ElementType, type ReactNode } from 'react';
import type { CounterOptions, SwapOptions, SwitchOptions } from '@fluxus-ui/core/base';
import {
  useCounter,
  usePress,
  useStagger,
  useSwap,
  useSwitch,
  type UsePressOptions,
  type UseStaggerOptions,
} from './hooks';

/* ------------------------------------------------------------------ */
/* <Stagger>                                                           */
/* ------------------------------------------------------------------ */

export type StaggerProps<T extends ElementType = 'div'> = UseStaggerOptions & {
  /** Element or component to render as the container. Default: 'div'. */
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/**
 * Container whose direct children enter with a cascading fade-slide.
 *
 * ```tsx
 * <Stagger as="section" whenVisible delayStep={80} className="grid">
 *   <Card /> <Card /> <Card />
 * </Stagger>
 * ```
 */
export function Stagger<T extends ElementType = 'div'>(props: StaggerProps<T>) {
  const {
    as,
    children,
    delayStep,
    initialDelay,
    fromY,
    fromX,
    fromScale,
    duration,
    easing,
    order,
    respectReducedMotion,
    whenVisible,
    visibleThreshold,
    auto,
    enabled,
    ...rest
  } = props;
  const { ref } = useStagger<HTMLElement>({
    delayStep,
    initialDelay,
    fromY,
    fromX,
    fromScale,
    duration,
    easing,
    order,
    respectReducedMotion,
    whenVisible,
    visibleThreshold,
    auto,
    enabled,
  });
  return createElement(as ?? 'div', { ...rest, ref }, children);
}

/* ------------------------------------------------------------------ */
/* <Press>                                                             */
/* ------------------------------------------------------------------ */

export type PressProps<T extends ElementType = 'button'> = UsePressOptions & {
  /** Element or component to render. Default: 'button'. */
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/**
 * Element with physical press feedback (spring scale + ripple from the
 * pointer position).
 *
 * ```tsx
 * <Press className="cta" onClick={submit}>Generate</Press>
 * <Press as="a" href="/menu" spring="bouncy">Ver menú</Press>
 * ```
 */
export function Press<T extends ElementType = 'button'>(props: PressProps<T>) {
  const {
    as,
    children,
    scale,
    spring,
    ripple,
    rippleColor,
    rippleOpacity,
    rippleDuration,
    respectReducedMotion,
    enabled,
    ...rest
  } = props;
  const ref = usePress<HTMLElement>({
    scale,
    spring,
    ripple,
    rippleColor,
    rippleOpacity,
    rippleDuration,
    respectReducedMotion,
    enabled,
  });
  return createElement(as ?? 'button', { ...rest, ref }, children);
}

/* ------------------------------------------------------------------ */
/* <Swap>                                                              */
/* ------------------------------------------------------------------ */

export type SwapProps<T extends ElementType = 'span'> = SwapOptions & {
  /** Element or component to render. Default: 'span'. */
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/**
 * A value that hands over to the next one: when its children change, the old
 * ones leave one way and the new ones arrive from the other.
 *
 * ```tsx
 * <Swap direction="up">{status}</Swap>
 * <Swap effect="scale">{playing ? <PauseIcon /> : <PlayIcon />}</Swap>
 * ```
 */
export function Swap<T extends ElementType = 'span'>(props: SwapProps<T>) {
  const { as, children, direction, effect, distance, blur, duration, spring, respectReducedMotion, ...rest } =
    props;
  const ref = useSwap<HTMLElement>({ direction, effect, distance, blur, duration, spring, respectReducedMotion });
  return createElement(
    as ?? 'span',
    { ...rest, ref },
    <span data-fx-current="" style={{ display: 'inline-block' }}>
      {children}
    </span>,
  );
}

/* ------------------------------------------------------------------ */
/* <Counter>                                                           */
/* ------------------------------------------------------------------ */

export type CounterProps<T extends ElementType = 'span'> = Omit<CounterOptions, 'value'> & {
  value: number;
  /** Element or component to render. Default: 'span'. */
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/**
 * A number whose digits roll to their new value.
 *
 * ```tsx
 * <Counter value={views} />
 * <Counter value={price} format={new Intl.NumberFormat('es', { style: 'currency', currency: 'EUR' })} />
 * ```
 */
export function Counter<T extends ElementType = 'span'>(props: CounterProps<T>) {
  const { as, value, format, direction, spring, respectReducedMotion, ...rest } = props;
  const ref = useCounter<HTMLElement>(value, { format, direction, spring, respectReducedMotion });
  // What the server sends, and what is there until the counter takes the element over.
  // It never changes afterwards, so React leaves the children of the element alone.
  const first = useRef<string | null>(null);
  if (first.current === null) {
    first.current = typeof format === 'function' ? format(value) : (format ?? new Intl.NumberFormat()).format(value);
  }
  return createElement(as ?? 'span', {
    ...rest,
    ref,
    suppressHydrationWarning: true,
    dangerouslySetInnerHTML: { __html: escapeHtml(first.current) },
  });
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>]/g, (char) => (char === '&' ? '&amp;' : char === '<' ? '&lt;' : '&gt;'));

/* ------------------------------------------------------------------ */
/* <Switch>                                                            */
/* ------------------------------------------------------------------ */

export type SwitchProps = Omit<SwitchOptions, 'onToggle' | 'thumb'> & {
  checked: boolean;
  onChange?: (checked: boolean) => void;
} & Omit<ComponentPropsWithoutRef<'button'>, 'onChange' | 'children' | 'role'>;

/**
 * A switch whose thumb travels with weight. Style the button as the track
 * and `[data-fx-thumb]` as the thumb; `--fx-on` goes from 0 to 1 with it.
 *
 * ```tsx
 * <Switch checked={on} onChange={setOn} className="switch" aria-label="Publicar" />
 * ```
 */
export function Switch(props: SwitchProps) {
  const { checked, onChange, spring, stretch, press, respectReducedMotion, ...rest } = props;
  const ref = useSwitch<HTMLButtonElement>({
    spring,
    stretch,
    press,
    respectReducedMotion,
    onToggle: (next) => onChange?.(next),
  });
  return createElement(
    'button',
    { type: 'button', ...rest, ref, role: 'switch', 'aria-checked': checked },
    <span data-fx-thumb="" />,
  );
}
