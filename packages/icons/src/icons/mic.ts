import type { IconDef } from '../pose';

const CAPSULE = 'M8 2.5 A2 2 0 0 1 10 4.5 V7.5 A2 2 0 0 1 6 7.5 V4.5 A2 2 0 0 1 8 2.5 Z';

/** A microphone. `on`: it is listening, the capsule fills. */
export const mic: IconDef = {
  name: 'mic',
  parts: [
    { id: 'capsule', d: CAPSULE },
    { id: 'level', d: CAPSULE, fill: true, c: [8, 9.5], rest: { o: 0, s: 0.6 }, on: { on: { o: 1, s: 1 } } },
    { id: 'cradle', d: 'M4 7.5 A4 4 0 0 0 12 7.5', c: [8, 7.5] },
    { id: 'stem', d: 'M8 11.5 V13.5' },
  ],
  kicks: { on: [{ p: 'cradle', k: 's', v: 1.4 }] },
};
