import type { IconDef } from '../pose';

/** The signal. `off`: no connection, the arcs fade and a stroke crosses them. */
export const wifi: IconDef = {
  name: 'wifi',
  parts: [
    { id: 'big', d: 'M1.75 6.25 A8.8 8.8 0 0 1 14.25 6.25', on: { off: { o: 0.35 } } },
    { id: 'mid', d: 'M3.75 8.5 A6 6 0 0 1 12.25 8.5', on: { off: { o: 0.35 } } },
    { id: 'small', d: 'M5.75 10.75 A3.2 3.2 0 0 1 10.25 10.75', on: { off: { o: 0.35 } } },
    { id: 'dot', d: 'M8 13 V13.01' },
    { id: 'slash', d: 'M2.5 2.5 L13.5 13.5', lag: 0.2, rest: { draw: 0 }, on: { off: { draw: 1 } } },
  ],
};
