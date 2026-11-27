import { useEffect, useRef, type ReactNode } from 'react';
import { attachIndicator } from '@fluxus-ui/core/base';

export interface Step {
  key: string;
  label: ReactNode;
  /** A second line, smaller. */
  meta?: ReactNode;
  /** Default: 'todo'. */
  state?: 'todo' | 'done' | 'error';
  /** At the end of the row: a badge, a figure. */
  aside?: ReactNode;
}

export interface StepsProps {
  items: readonly Step[];
  /** The key of the step under way: `aria-current="step"`. */
  current?: string | null;
  /** Its name, for a screen reader. */
  label?: string;
  className?: string;
}

/** A sequence of steps; one mark slides to the one under way (attachIndicator, SPEC §14.43). */
export function Steps({ items, current, label, className }: StepsProps) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current!;
    // With the engine here, the mark is the indicator; without it, CSS marks [aria-current].
    el.dataset.fxLive = '';
    const handle = attachIndicator(el);
    return () => {
      handle.destroy();
      delete el.dataset.fxLive;
    };
  }, []);
  return (
    <ol ref={list} className={className ? `fx-steps ${className}` : 'fx-steps'} aria-label={label}>
      {items.map((s, i) => (
        <li key={s.key} className="fx-step" data-state={s.state ?? 'todo'} aria-current={s.key === current ? 'step' : undefined}>
          <span className="fx-step__n" aria-hidden="true">
            {i + 1}
          </span>
          <span className="fx-step__text">
            {s.label}
            {s.meta !== undefined && <span className="fx-step__meta">{s.meta}</span>}
          </span>
          {s.aside}
        </li>
      ))}
    </ol>
  );
}
