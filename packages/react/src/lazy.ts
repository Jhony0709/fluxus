'use client';
/**
 * @fluxus-ui/react/lazy — cell layouts whose engine arrives after the first paint.
 *
 * Same components as the main entry. The page is laid out and usable without
 * the engine; it is fetched when the first `<Cells>` mounts, or earlier with
 * `preloadCells()`.
 */

import type { ElementType } from 'react';
import type { CellLayoutOptions } from '@fluxus-ui/core/base';
import {
  renderLayout,
  useCellLayoutOn,
  useCells,
  type CellEngine,
  type CellsProps,
  type CreateCellLayout,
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

let loaded: CreateCellLayout | null = null;
let loading: Promise<CreateCellLayout> | null = null;

const engine: CellEngine = {
  ready: () => loaded,
  load: () =>
    (loading ??= import('@fluxus-ui/core/cells').then(
      (mod) => (loaded = mod.createCellLayout),
      (error: unknown) => {
        // A failed fetch is tried again by the next container.
        loading = null;
        throw error;
      },
    )),
};

/** Fetch the engine now: on hover of a link, on idle, before a screen that needs it. */
export function preloadCells(): Promise<void> {
  return engine.load().then(
    () => undefined,
    () => undefined,
  );
}

/** `<Cells>` with a deferred engine. A change that lands before it arrives is not animated. */
export function Cells<T extends ElementType = 'div'>(props: CellsProps<T>) {
  return useCells(engine, props);
}

/** `useCellLayout` with a deferred engine: `layoutTo` waits for it, so the update is always animated. */
export function useCellLayout<T extends HTMLElement = HTMLDivElement>(
  options?: CellLayoutOptions,
): UseCellLayoutResult<T> {
  return useCellLayoutOn<T>(engine, options);
}

/** `<FluxusLayout>` with a deferred engine. */
export function FluxusLayout(props: FluxusLayoutProps) {
  return renderLayout(Cells, props);
}
