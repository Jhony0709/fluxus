/**
 * The order of a sortable table, with no DOM: the server paints it and the
 * browser keeps it. (SPEC §14.48)
 */

export interface TableSort {
  key: string;
  dir: 'ascending' | 'descending';
}

/**
 * Rows by what they hold for `sort.key`: numbers as numbers, texts as the locale compares them
 * («Á» with «A», «2» before «10»). A row without a value goes last either way; ties keep their order.
 */
export function sortRows<T extends { values?: Record<string, string | number | null | undefined> }>(rows: readonly T[], sort: TableSort | undefined, locale = 'en'): readonly T[] {
  if (!sort) return rows;
  const text = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
  const way = sort.dir === 'ascending' ? 1 : -1;
  const at = (r: T) => r.values?.[sort.key] ?? null;
  return [...rows].sort((a, b) => {
    const x = at(a);
    const y = at(b);
    if (x === null || y === null) return +(x === null) - +(y === null);
    return way * (typeof x === 'number' && typeof y === 'number' ? x - y : text.compare(String(x), String(y)));
  });
}

/** A press on a column: up the first time, then the other way. */
export const nextSort = (sort: TableSort | undefined, key: string): TableSort => ({ key, dir: sort?.key === key && sort.dir === 'ascending' ? 'descending' : 'ascending' });
