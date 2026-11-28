import type { IconDef } from '../pose';

/** An arrow round a circle, the other way from `refresh`: pressed, a whole turn back. */
export const retry: IconDef = {
  name: 'retry',
  parts: [
    { id: 'arc', d: 'M2.5 8 A5.5 5.5 0 1 0 8 2.5 C6.5 2.5 5.1 3.1 4.1 4.1 L2.5 5.5' },
    { id: 'head', d: 'M2.5 2.5 V5.5 H5.5' },
  ],
  kicks: { press: [{ p: '*', k: 'r', to: -360 }] },
};
