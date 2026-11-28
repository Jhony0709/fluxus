import type { IconDef } from '../pose';

const knob = (x: number, y: number): string => `M${x} ${y - 1.25} A1.25 1.25 0 1 1 ${x} ${y + 1.25} A1.25 1.25 0 1 1 ${x} ${y - 1.25} Z`;

/** Three sliders; pressed, their knobs move and come back. */
export const settings: IconDef = {
  name: 'settings',
  parts: [
    { id: 'rails', d: 'M2.5 4.5 H13.5 M2.5 8 H13.5 M2.5 11.5 H13.5' },
    { id: 'k1', d: knob(10, 4.5), fill: true },
    { id: 'k2', d: knob(5.5, 8), fill: true },
    { id: 'k3', d: knob(9, 11.5), fill: true },
  ],
  kicks: {
    press: [
      { p: 'k1', k: 'x', v: -30 },
      { p: 'k2', k: 'x', v: 30, wait: 40 },
      { p: 'k3', k: 'x', v: -30, wait: 80 },
    ],
  },
};
