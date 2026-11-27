import type { IconDef } from '../pose';

/** A bell that rings with the pointer. `on`: something is new, a dot says so and it rings. */
export const bell: IconDef = {
  name: 'bell',
  parts: [
    { id: 'body', d: 'M3.5 11.5 L4.5 10.5 V7 A3.5 3.5 0 0 1 11.5 7 V10.5 L12.5 11.5 Z', c: [8, 3] },
    { id: 'clapper', d: 'M6.75 13.5 A1.3 1.3 0 0 0 9.25 13.5', c: [8, 3] },
    { id: 'dot', d: 'M12 3.5 V3.51', c: [12, 3.5], rest: { o: 0, s: 0 }, on: { on: { o: 1, s: 1 } } },
  ],
  kicks: {
    hover: [
      { p: 'body', k: 'r', v: 210 },
      { p: 'clapper', k: 'r', v: 330, wait: 40 },
    ],
    on: [
      { p: 'body', k: 'r', v: 300 },
      { p: 'clapper', k: 'r', v: 460, wait: 40 },
    ],
  },
};
