import type { IconDef } from '../pose';

/** A padlock. `open`: the shackle lifts and lets go on one side; with the pointer it lifts a little and drops. */
export const lock: IconDef = {
  name: 'lock',
  parts: [
    { id: 'body', d: 'M4.5 7.5 H11.5 A1 1 0 0 1 12.5 8.5 V12.5 A1 1 0 0 1 11.5 13.5 H4.5 A1 1 0 0 1 3.5 12.5 V8.5 A1 1 0 0 1 4.5 7.5 Z' },
    { id: 'shackle', d: 'M5.5 7.5 V5.5 A2.5 2.5 0 0 1 10.5 5.5 V7.5', on: { open: { y: -1.25, d: 'M5.5 8.75 V5.5 A2.5 2.5 0 0 1 10.5 5.5 V6.5' } } },
  ],
  kicks: { hover: [{ p: 'shackle', k: 'y', v: -16 }] },
};
