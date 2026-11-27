import type { IconDef } from '../pose';

/** Two sheets; `done`: the one behind goes and a tick is written on the one in front. */
export const copy: IconDef = {
  name: 'copy',
  parts: [
    { id: 'back', d: 'M5.5 5.5 V3.5 A1 1 0 0 1 6.5 2.5 H12.5 A1 1 0 0 1 13.5 3.5 V9.5 A1 1 0 0 1 12.5 10.5 H10.5', on: { done: { draw: 0 } } },
    { id: 'front', d: 'M3.5 5.5 H9.5 A1 1 0 0 1 10.5 6.5 V12.5 A1 1 0 0 1 9.5 13.5 H3.5 A1 1 0 0 1 2.5 12.5 V6.5 A1 1 0 0 1 3.5 5.5 Z' },
    { id: 'tick', d: 'M4.5 9.6 L6 11.1 L8.6 8', lag: 0.3, rest: { draw: 0 }, on: { done: { draw: 1 } } },
  ],
  kicks: { done: [{ p: 'front', k: 's', v: 1.6 }] },
};
