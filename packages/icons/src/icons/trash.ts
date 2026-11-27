import type { IconDef } from '../pose';

/** A bin whose lid lifts when the pointer comes and jumps when it is pressed. */
export const trash: IconDef = {
  name: 'trash',
  parts: [
    { id: 'lid', d: 'M2.5 4.5 H13.5 M6 4.5 V3.5 A1 1 0 0 1 7 2.5 H9 A1 1 0 0 1 10 3.5 V4.5', c: [13.5, 4.5] },
    { id: 'body', d: 'M4 4.5 L4.6 12.6 A1 1 0 0 0 5.6 13.5 H10.4 A1 1 0 0 0 11.4 12.6 L12 4.5' },
    { id: 'ribs', d: 'M6.75 7.25 V10.75 M9.25 7.25 V10.75' },
  ],
  kicks: {
    hover: [{ p: 'lid', k: 'r', v: 190 }],
    press: [
      { p: 'lid', k: 'r', v: 380 },
      { p: 'lid', k: 'y', v: -14 },
    ],
  },
};
