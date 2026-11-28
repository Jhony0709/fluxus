import type { IconDef } from '../pose';

/** A handset; pressed, it rings. */
export const phone: IconDef = {
  name: 'phone',
  parts: [
    { id: 'handset', d: 'M5 2.5 H6.5 L7.5 5.5 L6 6.75 C6.75 8.25 7.75 9.25 9.25 10 L10.5 8.5 L13.5 9.5 V11 A2.5 2.5 0 0 1 11 13.5 C6.25 13 3 9.75 2.5 5 A2.5 2.5 0 0 1 5 2.5 Z' },
  ],
  kicks: { press: [{ p: '*', k: 'r', v: 420 }] },
};
