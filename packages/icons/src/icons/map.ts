import type { IconDef } from '../pose';

/** A folded map. `on`: a route is drawn across it. */
export const map: IconDef = {
  name: 'map',
  parts: [
    { id: 'sheet', d: 'M2.5 4 L6 2.5 L10 4 L13.5 2.5 V12 L10 13.5 L6 12 L2.5 13.5 Z' },
    { id: 'folds', d: 'M6 2.5 V12 M10 4 V13.5' },
    { id: 'route', d: 'M4 10.5 C5 9 6.5 9.5 8 8 C9.25 6.75 10.5 7 12 5.5', rest: { draw: 0 }, on: { on: { draw: 1 } } },
  ],
};
