import type { IconDef } from '../pose';

/** An arrow round a circle: a nudge with the pointer, a whole turn when pressed. */
export const refresh: IconDef = {
  name: 'refresh',
  parts: [
    { id: 'arc', d: 'M13.5 8 A5.5 5.5 0 1 1 8 2.5 C9.5 2.5 10.9 3.1 11.9 4.1 L13.5 5.5' },
    { id: 'head', d: 'M13.5 2.5 V5.5 H10.5' },
  ],
  kicks: {
    hover: [{ p: '*', k: 'r', v: 240 }],
    press: [{ p: '*', k: 'r', to: 360 }],
  },
};
