import type { IconDef } from '../pose';

/** An eye. `off`: hidden, as a password is, the lid comes down and a stroke crosses it. */
export const eye: IconDef = {
  name: 'eye',
  parts: [
    { id: 'lid', d: 'M1.5 8 C3.5 4.5 5.5 3.5 8 3.5 C10.5 3.5 12.5 4.5 14.5 8 C12.5 11.5 10.5 12.5 8 12.5 C5.5 12.5 3.5 11.5 1.5 8 Z', on: { off: { d: 'M1.5 8 C3.5 9.5 5.5 10 8 10 C10.5 10 12.5 9.5 14.5 8 C12.5 11.5 10.5 12.5 8 12.5 C5.5 12.5 3.5 11.5 1.5 8 Z' } } },
    { id: 'pupil', d: 'M8 6 A2 2 0 1 1 8 10 A2 2 0 1 1 8 6 Z', on: { off: { s: 0.4, o: 0 } } },
    { id: 'slash', d: 'M2.5 2.5 L13.5 13.5', lag: 0.3, rest: { draw: 0 }, on: { off: { draw: 1 } } },
  ],
};
