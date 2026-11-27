import type { IconDef } from '../pose';

/** A tick in a circle. From `off` the circle is drawn and then the tick is written. */
export const check: IconDef = {
  name: 'check',
  parts: [
    { id: 'ring', d: 'M8 2.5 A5.5 5.5 0 1 1 8 13.5 A5.5 5.5 0 1 1 8 2.5 Z', on: { off: { draw: 0 } } },
    { id: 'tick', d: 'M5.4 8.2 L7.2 10 L10.6 6.2', lag: 0.35, on: { off: { draw: 0 } } },
  ],
  kicks: { rest: [{ p: '*', k: 's', v: 1.2, wait: 160 }] },
};
