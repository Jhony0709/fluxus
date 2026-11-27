'use client';
import { useEffect, useMemo, useRef, type ComponentPropsWithoutRef } from 'react';
import { attachIcon } from './attach';
import { partsMarkup, type IconDef } from './pose';

export interface IconProps extends Omit<ComponentPropsWithoutRef<'svg'>, 'children'> {
  icon: IconDef;
  /** Its state; without it, the control around it says (aria-pressed, aria-expanded, aria-checked). */
  state?: string;
  /** 0–1, for the parts that follow it. */
  progress?: number;
  /** Its name for a screen reader; without it the icon is decoration. */
  label?: string;
}

/** A live icon (SPEC §14.36). React paints it once, standing still; the engine moves it from then on. */
export function Icon({ icon, state, progress, label, className, ...rest }: IconProps) {
  const ref = useRef<SVGSVGElement>(null);
  const first = useRef({ state, progress }).current;
  const parts = useMemo(() => ({ __html: partsMarkup(icon, first.state, first.progress) }), [icon]);
  useEffect(() => attachIcon(ref.current!, icon).destroy, [icon]);
  return (
    <svg
      ref={ref}
      className={className ? `fx-i ${className}` : 'fx-i'}
      data-fx-icon={icon.name}
      data-state={state}
      data-progress={progress}
      viewBox="0 0 16 16"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      {...rest}
      dangerouslySetInnerHTML={parts}
    />
  );
}
