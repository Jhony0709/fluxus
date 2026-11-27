import type { IconDef } from '../pose';

/** A sway with the pointer; pressed, a quarter turn, which leaves a plus as it was. */
export const plus: IconDef = {
  name: 'plus',
  parts: [{ id: 'cross', d: 'M8 3 L8 13 M3 8 L13 8' }],
  kicks: {
    hover: [{ p: '*', k: 'r', v: 200 }],
    press: [{ p: '*', k: 'r', to: 90 }],
  },
};
