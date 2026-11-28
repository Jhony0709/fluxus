import type { IconDef } from '../pose';

/** A speech bubble. `typing`: three dots appear inside it; pressed, it gives a little. */
export const chat: IconDef = {
  name: 'chat',
  parts: [
    { id: 'bubble', d: 'M4 3 H12 A1.5 1.5 0 0 1 13.5 4.5 V9.5 A1.5 1.5 0 0 1 12 11 H7 L4 13.5 V11 A1.5 1.5 0 0 1 2.5 9.5 V4.5 A1.5 1.5 0 0 1 4 3 Z' },
    { id: 'dots', d: 'M5.5 7 V7.01 M8 7 V7.01 M10.5 7 V7.01', rest: { o: 0 }, on: { typing: { o: 1 } } },
  ],
  kicks: { press: [{ p: 'bubble', k: 's', v: 1.4 }] },
};
