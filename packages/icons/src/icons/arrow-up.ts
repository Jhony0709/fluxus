import type { IconDef } from '../pose';

export const arrowUp: IconDef = {
  name: 'arrow-up',
  parts: [{ id: 'a', d: 'M8 13 L8 3 M4 7 L8 3 L12 7' }],
  kicks: { hover: [{ p: '*', k: 'y', v: -28 }] },
};
