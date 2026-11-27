import type { IconDef } from '../pose';

export const arrowLeft: IconDef = {
  name: 'arrow-left',
  parts: [{ id: 'a', d: 'M13 8 L3 8 M7 4 L3 8 L7 12' }],
  kicks: { hover: [{ p: '*', k: 'x', v: -28 }] },
};
