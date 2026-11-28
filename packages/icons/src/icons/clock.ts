import type { IconDef } from '../pose';

/** A clock. `busy`: something is on its way, the minute hand goes round once and the hour hand moves on. */
export const clock: IconDef = {
  name: 'clock',
  parts: [
    { id: 'face', d: 'M8 2.5 A5.5 5.5 0 1 1 8 13.5 A5.5 5.5 0 1 1 8 2.5 Z' },
    { id: 'minute', d: 'M8 8 V4.75', c: [8, 8] },
    { id: 'hour', d: 'M8 8 L10.25 9.25', c: [8, 8], on: { busy: { r: 30 } } },
  ],
  kicks: { busy: [{ p: 'minute', k: 'r', to: 360 }] },
};
