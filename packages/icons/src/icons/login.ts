import type { IconDef } from '../pose';

/** An arrow into a door; with the pointer it goes in a little. */
export const login: IconDef = {
  name: 'login',
  parts: [
    { id: 'door', d: 'M9.5 2.5 H12.5 A1 1 0 0 1 13.5 3.5 V12.5 A1 1 0 0 1 12.5 13.5 H9.5' },
    { id: 'arrow', d: 'M6.5 5 L9.5 8 L6.5 11 M9.5 8 L2.5 8' },
  ],
  kicks: { hover: [{ p: 'arrow', k: 'x', v: 24 }] },
};
