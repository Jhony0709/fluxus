import type { IconDef } from '../pose';

/** A question in a circle; pressed, it tilts its head. */
export const help: IconDef = {
  name: 'help',
  parts: [
    { id: 'ring', d: 'M8 2.5 A5.5 5.5 0 1 1 8 13.5 A5.5 5.5 0 1 1 8 2.5 Z' },
    { id: 'mark', d: 'M6.25 6.25 A1.75 1.75 0 1 1 8.75 7.75 C8.25 8 8 8.5 8 9.25' },
    { id: 'dot', d: 'M8 11.25 V11.26' },
  ],
  kicks: { press: [{ p: '*', k: 'r', v: 200 }] },
};
