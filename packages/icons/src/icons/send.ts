import type { IconDef } from '../pose';

/** A paper plane; pressed, it flies out and comes back. */
export const send: IconDef = {
  name: 'send',
  parts: [
    { id: 'wing', d: 'M13.5 2.5 L2.5 7 L7 9 L9 13.5 Z' },
    { id: 'fold', d: 'M13.5 2.5 L7 9' },
  ],
  kicks: { press: [{ p: '*', k: 'x', v: 70 }, { p: '*', k: 'y', v: -70 }] },
};
