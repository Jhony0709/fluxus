import type { IconDef } from '../pose';

/** It points down; `on`: up. */
export const chevron: IconDef = {
  name: 'chevron',
  parts: [{ id: 'v', d: 'M4.5 6.25 L8 9.75 L11.5 6.25', on: { on: { r: -180 } } }],
};
