import { version, type ComponentPropsWithoutRef, type CSSProperties, type ElementType, type ReactNode } from 'react';
import { Cells, type CellsProps } from '@fluxus-ui/react/lazy';
import { Cell } from '@fluxus-ui/react/markup';
import { layoutCellAttrs } from '@fluxus-ui/core/base';
import { layoutAttrs, layoutStyle, type LayoutSettings } from '../layout/config';
import { useLayout } from './provider';

// React 19 takes `inert` as a boolean and drops a string; React 18 only passes it on as a string.
const INERT = (Number.parseInt(version, 10) >= 19 ? { inert: true } : { inert: '' }) as Record<string, unknown>;

export interface AppShellProps extends Omit<ComponentPropsWithoutRef<'div'>, 'children'> {
  /** The navigation. Folded away in the `focus` shell. */
  nav?: ReactNode;
  header?: ReactNode;
  /** The detail of an item, shown beside the content when the configuration puts it there. */
  detail?: ReactNode;
  /** The name of the screen being shown, for what it sets for itself. */
  screen?: string;
  /** The text of the link that jumps over the navigation, the first stop of a keyboard; false leaves it out. Default: 'Skip to content'. */
  skip?: string | false;
  /** The DOM id of the content, where that link leads. Default: 'fx-main'. */
  mainId?: string;
  children?: ReactNode;
}

/**
 * The frame of the application. Its zones are cells: a change of the
 * configuration is a layout transition, and what is inside travels with it.
 */
export function AppShell({
  nav,
  header,
  detail,
  screen,
  skip = 'Skip to content',
  mainId = 'fx-main',
  children,
  className,
  style,
  ...rest
}: AppShellProps) {
  const { settings } = useLayout(screen);
  const side = detail != null && detail !== false && settings.detail === 'side';
  return (
    <div className="fx-shell-host">
      {skip !== false && (
        <a className="fx-skip" href={`#${mainId}`}>
          {skip}
        </a>
      )}
      <Cells
        className={className ? `fx-shell ${className}` : 'fx-shell'}
        scheme="standard"
        budding={false}
        style={{ ...layoutStyle(settings), ...style } as CSSProperties}
        {...layoutAttrs(settings)}
        {...rest}
      >
        {nav !== undefined && (
          <Cell id="fx-nav" className="fx-shell__nav" {...(settings.shell === 'focus' ? INERT : {})}>
            {nav}
          </Cell>
        )}
        {header !== undefined && (
          <Cell as="header" id="fx-header" className="fx-shell__header">
            {header}
          </Cell>
        )}
        {/* The landmark of the page: the application does not put another <main> inside. */}
        <main id={mainId} tabIndex={-1} className="fx-shell__main" {...layoutCellAttrs({ id: 'fx-main' })}>
          {children}
        </main>
        {side && (
          <Cell id="fx-detail" className="fx-shell__detail">
            {detail}
          </Cell>
        )}
      </Cells>
    </div>
  );
}

export type GridProps<T extends ElementType = 'div'> = CellsProps<T> & {
  /** Its own style; without it, the one of the shell it is in. */
  type?: LayoutSettings['grid'];
  /** Least width of a column of the `auto` grid, in rem. */
  min?: number;
};

/** A grid whose children are cells: when the layout changes they travel to their new places. */
export function Grid<T extends ElementType = 'div'>(props: GridProps<T>) {
  const { type, min, className, style, ...rest } = props as GridProps<'div'>;
  const set = min === undefined ? style : ({ ...style, '--fx-grid-min': `${min}rem` } as CSSProperties);
  return (
    <Cells
      className={className ? `fx-grid ${className}` : 'fx-grid'}
      scheme="standard"
      budding={false}
      style={set}
      {...(type ? { 'data-fx-grid': type } : {})}
      {...rest}
    />
  );
}
