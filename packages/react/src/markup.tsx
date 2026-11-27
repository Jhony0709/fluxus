/**
 * @fluxus-ui/react/markup — the elements that only carry identity.
 *
 * `<Cell>`, `<Part>` and `<Bone>` render an element with its attributes and
 * nothing else, so they need no client code: a server component can render
 * them and leave the motion to the `<Cells>` that holds them.
 */

import type { ComponentPropsWithoutRef, CSSProperties, ElementType, ReactNode } from 'react';
import { layoutCellAttrs } from '@fluxus-ui/core/base';

/* ------------------------------------------------------------------ */
/* <Cell>                                                              */
/* ------------------------------------------------------------------ */

export type CellProps<T extends ElementType = 'div'> = {
  /** Stable identity of the cell (not the DOM id). */
  id: string;
  /** Cell(s) this one comes from: one id = division, several = fusion. */
  from?: string | string[];
  /** What it shows: when it changes on the same node, the content is relayed instead of swapped. */
  version?: string | number;
  /** Element or component to render. Default: 'div'. */
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children' | 'id'>;

/** One cell of a `<Cells>` container; must be its direct child. */
export function Cell<T extends ElementType = 'div'>(props: CellProps<T>) {
  const { as, id, from, version, children, ...rest } = props;
  const Tag: ElementType = as ?? 'div';
  return (
    <Tag {...rest} {...layoutCellAttrs({ id, from })} data-fx-version={version}>
      {children}
    </Tag>
  );
}

/* ------------------------------------------------------------------ */
/* <Part>                                                              */
/* ------------------------------------------------------------------ */

export type PartProps<T extends ElementType = 'span'> = {
  /** Name of the element within its cell (not the DOM id). */
  id: string;
  /** Element or component to render. Default: 'span'. */
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children' | 'id'>;

/**
 * An element inside a cell that keeps its identity: when the content of the
 * cell changes, even to another screen, it travels and changes size from
 * where it was instead of dissolving. It can sit at any depth.
 *
 * ```tsx
 * <Cell id={ep.id}>
 *   <Part id="title" as="h3">{ep.title}</Part>
 * </Cell>
 * ```
 */
export function Part<T extends ElementType = 'span'>(props: PartProps<T>) {
  const { as, id, children, ...rest } = props;
  const Tag: ElementType = as ?? 'span';
  return (
    <Tag {...rest} data-fx-part={id}>
      {children}
    </Tag>
  );
}

/* ------------------------------------------------------------------ */
/* <Bone>                                                              */
/* ------------------------------------------------------------------ */

export interface BoneProps {
  /** Width of the bone: px or any CSS length. Default: '100%'. */
  width?: number | string;
  /** Lines of text it stands for; the last one is shorter. Default: 1. */
  lines?: number;
  /** Sit in a line of text instead of taking one. Default: false. */
  inline?: boolean;
  /** Thickness of the bar, as a CSS length. Default: '0.7em'. */
  thickness?: string;
  className?: string;
  style?: CSSProperties;
}

const BAR: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: '50%',
  width: '100%',
  translate: '0 -50%',
  borderRadius: '0.3em',
  background: 'currentColor',
  opacity: 0.16,
};

/**
 * Stands where a value will be: a bar as tall as a line of the text around
 * it, so the layout of the skeleton is the layout of the content.
 *
 * ```tsx
 * <Part id="title" as="h3">{episode ? episode.title : <Bone width="60%" />}</Part>
 * <p>{episode ? episode.text : <Bone lines={2} />}</p>
 * ```
 */
export function Bone(props: BoneProps) {
  const { width = '100%', lines = 1, inline = false, thickness = '0.7em', className, style } = props;
  const count = Math.max(1, Math.round(lines));
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          data-fx-bone=""
          aria-hidden="true"
          className={className}
          style={{
            display: inline ? 'inline-block' : 'block',
            position: 'relative',
            // The last of several lines stops short, as text does.
            width: count > 1 && i === count - 1 ? '62%' : width,
            maxWidth: '100%',
            ...style,
          }}
        >
          <span style={{ ...BAR, height: thickness }} />
          {/* A character with no width: the bone is as tall as a line of this text. */}
          {'\u200b'}
        </span>
      ))}
    </>
  );
}
