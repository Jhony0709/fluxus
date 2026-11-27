import { useId, useReducer, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { nextSort, reorder, sortRows, type TableSort } from '@fluxus-ui/core/base';

export interface DataTableColumn {
  key: string;
  header: ReactNode;
  sortable?: boolean;
  /** 'end' for figures. Default: 'start'. */
  align?: 'start' | 'end';
}

export interface DataTableRow {
  key: string;
  /** What each column shows, by its key. */
  cells: Record<string, ReactNode>;
  /** What each column sorts by: a number, or a text compared as the locale does. Without one, the row goes last. */
  values?: Record<string, string | number | null | undefined>;
}

export type DataTableSort = TableSort;

export interface DataTableProps {
  columns: readonly DataTableColumn[];
  rows: readonly DataTableRow[];
  /** The first order; the server already paints it. */
  sort?: DataTableSort;
  /** Its name. Only for a screen reader: `<span className="fx-visually-hidden">…</span>`. */
  caption: ReactNode;
  /** Fixed, not the browser's: the server and the browser have to sort alike. Default: 'en'. */
  locale?: string;
  className?: string;
}

/** A table whose columns sort; on a new order each row travels to its place (reorder, SPEC §14.48). */
export function DataTable({ columns, rows, sort: first, caption, locale, className }: DataTableProps) {
  const [sort, pick] = useReducer(nextSort as (sort: TableSort | undefined, key: string) => TableSort | undefined, first);
  const body = useRef<HTMLTableSectionElement>(null);
  const id = useId();
  const sorted = sortRows(rows, sort, locale);
  return (
    // A section named by the caption is a region: wider than its box, it scrolls, and the keyboard can scroll it.
    <section className={className ? `fx-table ${className}` : 'fx-table'} aria-labelledby={id} tabIndex={0}>
      <table>
        <caption id={id}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} data-align={c.align} aria-sort={sort?.key === c.key ? sort.dir : undefined}>
                {c.sortable ? (
                  // The new order is in the DOM before anything is painted: each row leaves from where it was.
                  <button type="button" className="fx-table__sort" onClick={() => reorder(body.current!, () => flushSync(() => pick(c.key)))}>
                    {c.header}
                  </button>
                ) : (
                  c.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body}>
          {sorted.map((r) => (
            <tr key={r.key}>
              {columns.map((c) => (
                <td key={c.key} data-align={c.align}>
                  {r.cells[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
