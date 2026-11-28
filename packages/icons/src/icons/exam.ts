import type { IconDef } from '../pose';

/** A test on a clipboard. `done`: its boxes are ticked. */
export const exam: IconDef = {
  name: 'exam',
  parts: [
    { id: 'board', d: 'M5 3.5 H4 A1 1 0 0 0 3 4.5 V12.5 A1 1 0 0 0 4 13.5 H12 A1 1 0 0 0 13 12.5 V4.5 A1 1 0 0 0 12 3.5 H11' },
    { id: 'clip', d: 'M6 2.5 H10 V4.5 H6 Z' },
    { id: 'lines', d: 'M8.5 7.5 H10.5 M8.5 10.5 H10.5' },
    { id: 'ticks', d: 'M5 7.5 L5.75 8.25 L7 6.75 M5 10.5 L5.75 11.25 L7 9.75', lag: 0.2, rest: { draw: 0 }, on: { done: { draw: 1 } } },
  ],
  kicks: { done: [{ p: 'board', k: 's', v: 1.2 }] },
};
