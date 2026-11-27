import type { IconDef } from '../pose';

/** A cross that turns a little with the pointer and shrinks when pressed. */
export const close: IconDef = {
  name: 'close',
  parts: [{ id: 'x', d: 'M4 4 L12 12 M12 4 L4 12' }],
  kicks: {
    hover: [{ p: '*', k: 'r', v: 240 }],
    press: [{ p: '*', k: 's', v: -2.5 }],
  },
};
