import type { IconDef } from '../pose';

/** An arrow out of a box: it opens elsewhere. Pressed, the arrow goes out a little. */
export const external: IconDef = {
  name: 'external',
  parts: [
    { id: 'box', d: 'M7 3.5 H4.5 A1 1 0 0 0 3.5 4.5 V11.5 A1 1 0 0 0 4.5 12.5 H11.5 A1 1 0 0 0 12.5 11.5 V9' },
    { id: 'arrow', d: 'M9 3.5 H12.5 V7 M12.5 3.5 L7.5 8.5' },
  ],
  kicks: { press: [{ p: 'arrow', k: 'x', v: 20 }, { p: 'arrow', k: 'y', v: -20 }] },
};
