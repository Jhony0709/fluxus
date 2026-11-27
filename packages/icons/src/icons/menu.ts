import type { IconDef } from '../pose';

/** Three lines that cross into a close mark. `on`: open. */
export const menu: IconDef = {
  name: 'menu',
  parts: [
    { id: 'top', d: 'M3 4.5 L13 4.5', on: { on: { d: 'M4 4 L12 12' } } },
    { id: 'mid', d: 'M3 8 L13 8', on: { on: { s: 0.2, o: 0 } } },
    { id: 'low', d: 'M3 11.5 L13 11.5', on: { on: { d: 'M4 12 L12 4' } } },
  ],
};
