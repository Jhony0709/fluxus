import type { IconDef } from '../pose';

/** A wand and its sparks, which flare one after another. */
export const wand: IconDef = {
  name: 'wand',
  parts: [
    { id: 'stick', d: 'M3 13 L9.25 6.75' },
    { id: 'spark', d: 'M11.5 2.5 V5.5 M10 4 H13', c: [11.5, 4] },
    { id: 'small', d: 'M13 8.25 V9.75 M12.25 9 H13.75', c: [13, 9] },
    { id: 'tiny', d: 'M6 2.75 V4.25 M5.25 3.5 H6.75', c: [6, 3.5] },
  ],
  kicks: {
    hover: [
      { p: 'spark', k: 's', v: 5 },
      { p: 'spark', k: 'r', v: 420 },
      { p: 'small', k: 's', v: 6, wait: 70 },
      { p: 'tiny', k: 's', v: 6, wait: 140 },
    ],
    press: [
      { p: 'stick', k: 'r', v: -160 },
      { p: 'spark', k: 's', v: 8, wait: 60 },
      { p: 'small', k: 's', v: 8, wait: 120 },
      { p: 'tiny', k: 's', v: 8, wait: 180 },
    ],
  },
};
