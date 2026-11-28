import type { IconDef } from '../pose';

const TRAY = 'M2.5 10.5 V12.5 A1 1 0 0 0 3.5 13.5 H12.5 A1 1 0 0 0 13.5 12.5 V10.5';

/** An arrow into a tray. `busy`: the tray fills with the progress of the icon. `done`: the arrow gives way to a tick. */
export const download: IconDef = {
  name: 'download',
  parts: [
    { id: 'tray', d: TRAY, on: { busy: { o: 0.35 } } },
    { id: 'fill', d: TRAY, rest: { draw: 0 }, on: { busy: { draw: 'p' }, done: { draw: 0 } } },
    { id: 'stem', d: 'M8 2.5 V9.5', on: { done: { draw: 0 } } },
    { id: 'head', d: 'M5 6.5 L8 9.5 L11 6.5', on: { done: { draw: 0, y: 2 } } },
    { id: 'tick', d: 'M5 6 L7.3 8.3 L11 4', lag: 0.3, rest: { draw: 0 }, on: { done: { draw: 1 } } },
  ],
  kicks: { busy: [{ p: 'head', k: 'y', v: 22 }, { p: 'stem', k: 'y', v: 22 }] },
};
