'use client';
/**
 * @fluxus-ui/react — cell layouts, with the engine in the same bundle.
 */

import type { ElementType } from 'react';
import type { CellLayoutOptions } from '@fluxus-ui/core/base';
import { createCellLayout } from '@fluxus-ui/core/cells';
import {
  renderLayout,
  useCellLayoutOn,
  useCells,
  type CellEngine,
  type CellsProps,
  type FluxusLayoutProps,
  type UseCellLayoutResult,
} from './cells-base';

export { Bone, Cell, Part, Skeleton } from './cells-base';
export type {
  BoneProps,
  CellsProps,
  CellProps,
  PartProps,
  FluxusLayoutProps,
  SkeletonProps,
  UseCellLayoutResult,
} from './cells-base';

const engine: CellEngine = {
  ready: () => createCellLayout,
  load: () => Promise.resolve(createCellLayout),
};

/**
 * Container whose direct children are cells. Any re-render that adds,
 * removes, reorders or resizes them is animated; no imperative call needed.
 *
 * ```tsx
 * <Cells className="grid">
 *   {panels.map((p) => (
 *     <Cell key={p.id} id={p.id} from={p.from} className="card">…</Cell>
 *   ))}
 * </Cells>
 * ```
 *
 * The transition is driven by renders of `<Cells>` itself: a cell that
 * changes size from its own internal state, without its parent rendering, is
 * not tracked.
 *
 * Kept in a layout that outlives navigation, it is a stage for screens: have
 * its parent render on every route change (read the pathname there) and the
 * cells of the next screen morph, divide or return from those of this one.
 */
export function Cells<T extends ElementType = 'div'>(props: CellsProps<T>) {
  return useCells(engine, props);
}

/**
 * Imperative counterpart of `<Cells>` for containers you render yourself.
 *
 * ```tsx
 * const { ref, layoutTo } = useCellLayout<HTMLDivElement>();
 * <div ref={ref}>{cells}</div>
 * onClick={() => layoutTo(() => setCells(next))}
 * ```
 */
export function useCellLayout<T extends HTMLElement = HTMLDivElement>(
  options?: CellLayoutOptions,
): UseCellLayoutResult<T> {
  return useCellLayoutOn<T>(engine, options);
}

/**
 * Renders a layout document as a grid of cells and animates every change of
 * document: the interface is assembled from data and transforms with it.
 *
 * ```tsx
 * <FluxusLayout
 *   layout={{ columns: 2, gap: 16, cells: [{ id: 'a', slot: 'agenda' }, { id: 'b', from: 'a', slot: 'detail' }] }}
 *   render={(cell) => views[cell.slot ?? '']}
 *   cellClassName="card"
 * />
 * ```
 */
export function FluxusLayout(props: FluxusLayoutProps) {
  return renderLayout(Cells, props);
}
