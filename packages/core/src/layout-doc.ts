/**
 * Layout document — a layout described as data.
 *
 * The interface is assembled at runtime from a small JSON document: a grid
 * and the cells that live in it. Because two documents can be compared, the
 * transition between them is a function of the data: ids give identity,
 * `from` gives provenance, and `createCellLayout` does the rest.
 *
 * These helpers are framework-agnostic: they only translate a document into
 * inline styles and attributes.
 */

export interface LayoutCellDoc {
  /** Stable identity of the cell across layouts. */
  id: string;
  /** Id(s) this cell comes from: one id = division, several = fusion. */
  from?: string | string[];
  /** Grid column line to start at (number or named line). */
  col?: number | string;
  /** Grid row line to start at. */
  row?: number | string;
  /** Columns spanned. Default: 1. */
  span?: number;
  /** Rows spanned. Default: 1. */
  rowSpan?: number;
  /** Named grid area (takes precedence over col/row/span). */
  area?: string;
  /** Name of the content to render in this cell; the app maps it to a view. */
  slot?: string;
  /** Free-form data handed to the renderer. */
  props?: Record<string, unknown>;
}

export interface LayoutDoc {
  /** Number of equal columns, or a raw `grid-template-columns` value. Default: 1. */
  columns?: number | string;
  /** Raw `grid-template-rows` value. */
  rows?: string;
  /** Gap between cells: px when a number, raw CSS otherwise. */
  gap?: number | string;
  /** `grid-template-areas`, one string per row. */
  areas?: string[];
  cells: LayoutCellDoc[];
}

/** Inline styles (camelCase) for the container of a layout document. */
export function layoutContainerStyle(doc: LayoutDoc): Record<string, string> {
  const columns = doc.columns ?? 1;
  const style: Record<string, string> = {
    display: 'grid',
    gridTemplateColumns:
      typeof columns === 'number' ? `repeat(${columns}, minmax(0, 1fr))` : columns,
  };
  if (doc.rows) style.gridTemplateRows = doc.rows;
  if (doc.gap !== undefined) style.gap = typeof doc.gap === 'number' ? `${doc.gap}px` : doc.gap;
  if (doc.areas && doc.areas.length > 0) {
    style.gridTemplateAreas = doc.areas.map((row) => `"${row}"`).join(' ');
  }
  return style;
}

const placement = (start: number | string | undefined, span: number | undefined): string | null => {
  const hasSpan = span !== undefined && span > 1;
  if (start !== undefined) return hasSpan ? `${start} / span ${span}` : `${start}`;
  return hasSpan ? `span ${span}` : null;
};

/** Inline styles (camelCase) placing one cell in the grid. */
export function layoutCellStyle(cell: LayoutCellDoc): Record<string, string> {
  if (cell.area) return { gridArea: cell.area };
  const style: Record<string, string> = {};
  const column = placement(cell.col, cell.span);
  const row = placement(cell.row, cell.rowSpan);
  if (column) style.gridColumn = column;
  if (row) style.gridRow = row;
  return style;
}

/** Identity and provenance attributes for one cell. */
export function layoutCellAttrs(cell: LayoutCellDoc): Record<string, string> {
  const attrs: Record<string, string> = { 'data-fx-cell': cell.id };
  const from = Array.isArray(cell.from) ? cell.from.join(' ') : cell.from;
  if (from) attrs['data-fx-from'] = from;
  return attrs;
}
