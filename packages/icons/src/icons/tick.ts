import type { IconDef } from '../pose';

/** A tick. `off`: not drawn, and it is written when it comes; `mixed`: a dash. */
export const tick: IconDef = {
  name: 'tick',
  parts: [{ id: 'v', d: 'M3.5 8.5 L6.5 11.5 L12.5 4.5', on: { off: { draw: 0 }, mixed: { d: 'M4 8 L8 8 L12 8' } } }],
  kicks: {
    hover: [{ p: '*', k: 's', v: 1.5 }],
    press: [{ p: '*', k: 's', v: 2.5 }],
  },
};
