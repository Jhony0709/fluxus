import type { IconDef } from '../pose';

/** A funnel. `on`: a filter is applied, a dot says so; pressed, it drips. */
export const filter: IconDef = {
  name: 'filter',
  parts: [
    { id: 'funnel', d: 'M2.5 3.5 H13.5 L9.5 8.5 V12.5 L6.5 13.5 V8.5 Z' },
    { id: 'dot', d: 'M13 11.5 V11.51', c: [13, 11.5], rest: { o: 0, s: 0 }, on: { on: { o: 1, s: 1 } } },
  ],
  kicks: { press: [{ p: 'funnel', k: 'y', v: 20 }] },
};
