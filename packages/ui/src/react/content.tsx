import { Children, useId, type ComponentPropsWithoutRef, type ElementType, type ReactNode, type RefObject } from 'react';
import { usePress } from '@fluxus-ui/react/base';
import { Cells, type CellsProps } from '@fluxus-ui/react/lazy';
import type { PressOptions } from '@fluxus-ui/core/base';

const join = (...names: (string | undefined)[]): string => names.filter(Boolean).join(' ');

export type LinkCardProps<T extends ElementType = 'a'> = {
  /** The link of a router. Default: 'a'. To make it a cell: `<Cell as={LinkCard} id="…">`. */
  as?: T;
  /** The one that is open now: `aria-current`. */
  current?: boolean;
  /** Navigating to it: it says so until the next screen comes. */
  pending?: boolean;
  /** The press; false leaves it out. */
  press?: PressOptions | false;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/** A card that is a link: it sinks under the finger (`attachPress`). */
export function LinkCard<T extends ElementType = 'a'>(props: LinkCardProps<T>) {
  const { as, current, pending, press, className, ...rest } = props as LinkCardProps<'a'>;
  const Tag: ElementType = as ?? 'a';
  const ref = usePress<HTMLElement>({ scale: 0.98, ...(press || {}), enabled: press !== false });
  return (
    <Tag
      {...rest}
      ref={ref as RefObject<HTMLAnchorElement>}
      className={join('fx-card', className)}
      data-link=""
      aria-current={current ? 'true' : undefined}
      data-pending={pending ? '' : undefined}
      aria-busy={pending || undefined}
    />
  );
}

export type DataListProps = Omit<CellsProps<'ul'>, 'as'> & {
  /** Its name. Or `aria-labelledby` with the id of its heading. */
  label?: string;
  /** What it shows with no rows: a cell of the list, so the change is a transition. */
  empty?: ReactNode;
  /** `DataRow`s. */
  children?: ReactNode;
};

/** Rows that are cells: they come, go and travel, also to another list (SPEC §14.26). */
export function DataList({ label, empty, children, className, ...rest }: DataListProps) {
  const id = useId();
  const rows = Children.toArray(children);
  return (
    <Cells as="ul" role="list" aria-label={label} className={join('fx-data-list', className)} scheme="standard" budding={false} {...rest}>
      {rows.length > 0
        ? rows
        : empty != null && empty !== false && (
            <li className="fx-data-list__empty" data-fx-cell={`fx-empty${id}`}>
              {empty}
            </li>
          )}
    </Cells>
  );
}
