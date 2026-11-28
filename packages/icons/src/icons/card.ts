import type { IconDef } from '../pose';

/** A bank card; pressed, it slides as when it is swiped. */
export const card: IconDef = {
  name: 'card',
  parts: [
    { id: 'body', d: 'M3.5 3.5 H12.5 A1.5 1.5 0 0 1 14 5 V11 A1.5 1.5 0 0 1 12.5 12.5 H3.5 A1.5 1.5 0 0 1 2 11 V5 A1.5 1.5 0 0 1 3.5 3.5 Z' },
    { id: 'stripe', d: 'M2 6.5 H14' },
    { id: 'chip', d: 'M4.5 9.75 H6.5' },
  ],
  kicks: { press: [{ p: '*', k: 'x', v: 30 }] },
};
