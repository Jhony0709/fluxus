import type { IconDef } from '../pose';

/** A first-place medal on its ribbon; pressed, it swings. */
export const medal: IconDef = {
  name: 'medal',
  parts: [
    { id: 'ribbon', d: 'M5 2.5 L7 7 M11 2.5 L9 7', c: [8, 2.5] },
    { id: 'disc', d: 'M8 7 A3.25 3.25 0 1 1 8 13.5 A3.25 3.25 0 1 1 8 7 Z', c: [8, 2.5] },
    { id: 'one', d: 'M7.25 9.25 L8 8.75 V11.75', c: [8, 2.5] },
  ],
  kicks: { press: [{ p: '*', k: 'r', v: 160 }] },
};
