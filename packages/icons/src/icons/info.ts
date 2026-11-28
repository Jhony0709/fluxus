import type { IconDef } from '../pose';

/** An i in a circle; pressed, the dot hops. */
export const info: IconDef = {
  name: 'info',
  parts: [
    { id: 'ring', d: 'M8 2.5 A5.5 5.5 0 1 1 8 13.5 A5.5 5.5 0 1 1 8 2.5 Z' },
    { id: 'bar', d: 'M8 7.5 V11' },
    { id: 'dot', d: 'M8 5 V5.01' },
  ],
  kicks: { press: [{ p: 'dot', k: 'y', v: -30 }, { p: 'bar', k: 'y', v: -10, wait: 40 }] },
};
