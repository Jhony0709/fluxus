/**
 * @fluxus-ui/core — Fluent Motion / Dynamic UI primitives.
 *
 * Interfaces should feel alive: nothing pops in, nothing jumps.
 * Everything transforms through physics and continuous trajectories.
 *
 * This entry has it all. `@fluxus-ui/core/base` and `@fluxus-ui/core/cells` are its
 * two halves, for whoever loads the cell engine apart.
 */

export * from './base';

export { createCellLayout, layoutTransaction } from './cells';
