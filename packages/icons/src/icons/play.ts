import type { IconDef } from '../pose';

/** A play triangle whose two halves part into the bars of pause. `on`: playing. */
export const play: IconDef = {
  name: 'play',
  parts: [
    { id: 'left', fill: true, d: 'M5 3.5 L8.75 5.75 L8.75 10.25 L5 12.5 Z', on: { on: { d: 'M4.5 3.5 L6.5 3.5 L6.5 12.5 L4.5 12.5 Z' } } },
    { id: 'right', fill: true, d: 'M8.75 5.75 L12.5 8 L12.5 8 L8.75 10.25 Z', on: { on: { d: 'M9.5 3.5 L11.5 3.5 L11.5 12.5 L9.5 12.5 Z' } } },
  ],
};
