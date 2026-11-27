import type { IconDef } from '../pose';

/** A panel with its side bar folded; `on`: open, and the arrow turns to fold it. */
export const sidebar: IconDef = {
  name: 'sidebar',
  parts: [
    { id: 'frame', d: 'M3.5 2.5 H12.5 A1 1 0 0 1 13.5 3.5 V12.5 A1 1 0 0 1 12.5 13.5 H3.5 A1 1 0 0 1 2.5 12.5 V3.5 A1 1 0 0 1 3.5 2.5 Z' },
    { id: 'bar', d: 'M5 2.5 V13.5', on: { on: { x: 1.5 } } },
    { id: 'arrow', d: 'M8.5 6.25 L10.25 8 L8.5 9.75', lag: 0.15, on: { on: { d: 'M10.75 6.25 L9 8 L10.75 9.75' } } },
  ],
};
