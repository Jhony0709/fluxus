import type { IconDef } from '../pose';

/** An exclamation in a circle. From `off` it is drawn, and it shakes once. */
export const error: IconDef = {
  name: 'error',
  parts: [
    { id: 'ring', d: 'M8 2.5 A5.5 5.5 0 1 1 8 13.5 A5.5 5.5 0 1 1 8 2.5 Z', on: { off: { draw: 0 } } },
    { id: 'bar', d: 'M8 5 V8.5', lag: 0.3, on: { off: { draw: 0 } } },
    { id: 'dot', d: 'M8 11 V11.01', lag: 0.4, on: { off: { o: 0 } } },
  ],
  kicks: { rest: [{ p: '*', k: 'x', v: 36, wait: 120 }] },
};
