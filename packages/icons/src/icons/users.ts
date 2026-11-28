import type { IconDef } from '../pose';

/** Two people; pressed, one hops and then the other. */
export const users: IconDef = {
  name: 'users',
  parts: [
    { id: 'head', d: 'M6 3 A2.25 2.25 0 1 1 6 7.5 A2.25 2.25 0 1 1 6 3 Z' },
    { id: 'body', d: 'M1.75 13.5 C2.25 11.25 3.9 9.75 6 9.75 C8.1 9.75 9.75 11.25 10.25 13.5' },
    { id: 'head2', d: 'M10.25 3.15 A2.1 2.1 0 1 1 11 7.3' },
    { id: 'body2', d: 'M11.5 9.8 C12.9 10.2 13.9 11.6 14.25 13.5' },
  ],
  kicks: {
    press: [
      { p: 'head', k: 'y', v: -22 },
      { p: 'body', k: 'y', v: -22 },
      { p: 'head2', k: 'y', v: -22, wait: 70 },
      { p: 'body2', k: 'y', v: -22, wait: 70 },
    ],
  },
};
