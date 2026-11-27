import type { IconDef } from '../pose';

/** A shield with a tick; it beats with the pointer. */
export const shield: IconDef = {
  name: 'shield',
  parts: [
    { id: 'shell', d: 'M8 2.5 L12.5 4.25 L12.5 8 C12.5 10.75 10.5 12.75 8 13.5 C5.5 12.75 3.5 10.75 3.5 8 L3.5 4.25 Z' },
    { id: 'tick', d: 'M6 8 L7.5 9.5 L10 6.5' },
  ],
  kicks: { hover: [{ p: '*', k: 's', v: 1.2 }] },
};
