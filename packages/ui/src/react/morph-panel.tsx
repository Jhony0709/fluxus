import { useState, type ComponentPropsWithoutRef, type ElementType, type ReactNode, type RefObject } from 'react';
import { useMorph } from '@fluxus-ui/react/base';

export type MorphPanelProps<V extends string, T extends ElementType = 'div'> = {
  /** The view it starts with, when it keeps the view itself. */
  initial?: V;
  /** Controlled: the view; change it in `onViewChange`, which runs while the panel is measured. */
  view?: V;
  onViewChange?: (view: V) => void;
  /** What it shows in a view; `go` changes to another. */
  render: (view: V, go: (next: V) => void) => ReactNode;
  /** Default: 'div'. */
  as?: T;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/** A container that changes from one view to another by transforming (`createMorph`, SPEC §14.29). */
export function MorphPanel<V extends string, T extends ElementType = 'div'>(props: MorphPanelProps<V, T>) {
  const { initial, view, onViewChange, render, as, ...rest } = props as MorphPanelProps<V, 'div'>;
  const Tag: ElementType = as ?? 'div';
  const [own, setOwn] = useState<V | undefined>(initial);
  const shown = (view ?? own) as V;
  const { ref, morphTo } = useMorph<HTMLElement>();
  const go = (next: V): void => {
    if (next === shown) return;
    void morphTo(() => {
      if (view === undefined) setOwn(next);
      onViewChange?.(next);
    });
  };
  return (
    <Tag ref={ref as RefObject<HTMLDivElement>} {...rest}>
      {render(shown, go)}
    </Tag>
  );
}
