import type { IconDef } from '../pose';

/** A lens; pressed, it gives a little and comes back. */
export const search: IconDef = {
  name: 'search',
  parts: [
    { id: 'lens', d: 'M7 2.5 A4.5 4.5 0 1 1 7 11.5 A4.5 4.5 0 1 1 7 2.5 Z', c: [7, 7] },
    { id: 'handle', d: 'M10.25 10.25 L13.5 13.5' },
  ],
  kicks: { press: [{ p: 'lens', k: 's', v: 1.6 }] },
};
