'use client';
/**
 * @fluxus/react — React bindings for Fluxus.
 *
 * Hooks for fine-grained control, components for the common cases.
 * Everything is client-side ('use client'); the core re-exports let you
 * use tokens and low-level primitives without a second import.
 *
 * This entry has it all. `@fluxus/react/base` is the same without cell
 * layouts, and `@fluxus/react/lazy` has them with a deferred engine.
 */

export * from './base';

export {
  Cells,
  Cell,
  Part,
  FluxusLayout,
  Skeleton,
  useCellLayout,
  type CellsProps,
  type CellProps,
  type PartProps,
  type FluxusLayoutProps,
  type SkeletonProps,
  type UseCellLayoutResult,
} from './cells';

export { createCellLayout } from '@fluxus/core/cells';
