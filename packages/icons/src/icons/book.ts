import type { IconDef } from '../pose';

/** An open book. `on`: being read, the lines are written on its pages. */
export const book: IconDef = {
  name: 'book',
  parts: [
    { id: 'left', d: 'M8 4.5 C6.5 3.5 4.5 3 2.5 3 V12 C4.5 12 6.5 12.5 8 13.5' },
    { id: 'right', d: 'M8 4.5 C9.5 3.5 11.5 3 13.5 3 V12 C11.5 12 9.5 12.5 8 13.5' },
    { id: 'spine', d: 'M8 4.5 V13.5' },
    { id: 'lines', d: 'M4.25 6 H6.25 M4.25 8.5 H6.25 M9.75 6 H11.75 M9.75 8.5 H11.75', rest: { draw: 0 }, on: { on: { draw: 1 } } },
  ],
};
