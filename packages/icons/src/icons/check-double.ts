import type { IconDef } from '../pose';

/** Two ticks: seen. `single`: only the first, sent; going back to rest writes the second. */
export const checkDouble: IconDef = {
  name: 'check-double',
  parts: [
    { id: 'first', d: 'M1.75 8.5 L4.75 11.5 L10.25 5' },
    { id: 'second', d: 'M7.75 10.75 L8.5 11.5 L14 5', lag: 0.25, on: { single: { draw: 0 } } },
  ],
};
