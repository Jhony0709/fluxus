import type { IconDef } from '../pose';

/** It wobbles from its tip, as if about to write. */
export const pencil: IconDef = {
  name: 'pencil',
  parts: [
    { id: 'body', d: 'M10.75 3.25 L12.75 5.25 L5.75 12.25 L3 13 L3.75 10.25 Z', c: [3, 13] },
    { id: 'band', d: 'M9.25 4.75 L11.25 6.75', c: [3, 13] },
  ],
  kicks: { hover: [{ p: '*', k: 'r', v: 150 }] },
};
