/**
 * The contract every theme fulfils: which semantic tokens exist and what a
 * theme has to guarantee about them. Values live in `tokens/*.tokens.json`.
 */

export type TokenType =
  | 'color'
  | 'dimension'
  | 'number'
  | 'fontFamily'
  | 'fontWeight'
  | 'duration'
  | 'cubicBezier'
  | 'shadow';

export const CONTRACT = {
  'seed.accent.h': 'number',
  'seed.accent.c': 'number',
  'seed.neutral.h': 'number',
  'seed.neutral.c': 'number',
  'surface.page': 'color',
  'surface.base': 'color',
  'surface.raised': 'color',
  'surface.sunken': 'color',
  'surface.hover': 'color',
  'surface.active': 'color',
  'surface.overlay': 'color',
  'surface.inverse': 'color',
  'text.default': 'color',
  'text.muted': 'color',
  'text.disabled': 'color',
  'text.accent': 'color',
  'text.on-accent': 'color',
  'text.inverse': 'color',
  'accent.default': 'color',
  'accent.hover': 'color',
  'accent.subtle': 'color',
  'accent.subtle-hover': 'color',
  'accent.border': 'color',
  'border.default': 'color',
  'border.strong': 'color',
  'border.control': 'color',
  'focus.ring': 'color',
  'focus.width': 'dimension',
  'focus.offset': 'dimension',
  'state.success.solid': 'color',
  'state.success.subtle': 'color',
  'state.success.text': 'color',
  'state.warning.solid': 'color',
  'state.warning.subtle': 'color',
  'state.warning.text': 'color',
  'state.danger.solid': 'color',
  'state.danger.subtle': 'color',
  'state.danger.text': 'color',
  'state.info.solid': 'color',
  'state.info.subtle': 'color',
  'state.info.text': 'color',
  'radius.control': 'dimension',
  'radius.card': 'dimension',
  'radius.pill': 'dimension',
  'pad.control-x': 'dimension',
  'pad.card': 'dimension',
  'gap.inline': 'dimension',
  'gap.stack': 'dimension',
  'gap.grid': 'dimension',
  'control.h.sm': 'dimension',
  'control.h.md': 'dimension',
  'control.h.lg': 'dimension',
  'target.min': 'dimension',
  'font.sans': 'fontFamily',
  'font.mono': 'fontFamily',
  'type.caption.size': 'dimension',
  'type.label.size': 'dimension',
  'type.body.size': 'dimension',
  'type.title.size': 'dimension',
  'type.heading.size': 'dimension',
  'type.display.size': 'dimension',
  'type.body.line': 'number',
  'type.heading.line': 'number',
  'type.label.weight': 'fontWeight',
  'type.heading.weight': 'fontWeight',
  'icon.sm': 'dimension',
  'icon.md': 'dimension',
  'icon.lg': 'dimension',
  'shadow.1': 'shadow',
  'shadow.2': 'shadow',
  'shadow.3': 'shadow',
  'layer.base': 'number',
  'layer.sticky': 'number',
  'layer.overlay': 'number',
  'layer.modal': 'number',
  'layer.toast': 'number',
  'layout.content-max': 'dimension',
  'layout.content-narrow': 'dimension',
  'layout.nav-width': 'dimension',
  'layout.nav-width-compact': 'dimension',
  'layout.grid-min': 'dimension',
  'layout.gutter': 'dimension',
  'button.bg': 'color',
  'button.fg': 'color',
  'button.radius': 'dimension',
  'button.h': 'dimension',
  'card.bg': 'color',
  'card.border': 'color',
  'card.radius': 'dimension',
  'card.pad': 'dimension',
  'input.bg': 'color',
  'input.border': 'color',
} as const satisfies Record<string, TokenType>;

export type TokenName = keyof typeof CONTRACT;

/** Foreground, background and the least contrast between them, checked in light and in dark. */
export const CONTRAST: ReadonlyArray<readonly [TokenName, TokenName, number]> = [
  ['text.default', 'surface.page', 4.5],
  ['text.default', 'surface.base', 4.5],
  ['text.default', 'surface.raised', 4.5],
  ['text.default', 'surface.sunken', 4.5],
  ['text.default', 'surface.hover', 4.5],
  ['text.muted', 'surface.hover', 4.5],
  ['text.default', 'card.bg', 4.5],
  ['text.muted', 'card.bg', 4.5],
  ['text.muted', 'surface.page', 4.5],
  ['text.muted', 'surface.base', 4.5],
  ['text.muted', 'surface.sunken', 4.5],
  ['text.accent', 'surface.base', 4.5],
  ['text.accent', 'accent.subtle', 4.5],
  ['text.on-accent', 'accent.default', 4.5],
  ['text.on-accent', 'accent.hover', 4.5],
  ['text.inverse', 'surface.inverse', 4.5],
  ['button.fg', 'button.bg', 4.5],
  ['state.success.text', 'state.success.subtle', 4.5],
  ['state.warning.text', 'state.warning.subtle', 4.5],
  ['state.danger.text', 'state.danger.subtle', 4.5],
  ['state.info.text', 'state.info.subtle', 4.5],
  ['state.success.text', 'surface.base', 4.5],
  ['state.warning.text', 'surface.base', 4.5],
  ['state.danger.text', 'surface.base', 4.5],
  ['state.info.text', 'surface.base', 4.5],
  // Non-text contrast (WCAG 1.4.11): what tells a control from its surroundings.
  ['border.control', 'surface.base', 3],
  ['border.control', 'surface.page', 3],
  ['input.border', 'input.bg', 3],
  ['focus.ring', 'surface.base', 3],
  ['focus.ring', 'surface.page', 3],
];

/** Surfaces the cell membrane pours (SPEC §8.4): they must be flat and opaque. */
export const MEMBRANE_SURFACES: readonly TokenName[] = ['card.bg', 'surface.base', 'surface.raised'];

/** Floors in CSS pixels. */
export const FLOOR = { touch: 44, body: 14, caption: 12 } as const;

/** Custom properties the motion engine already writes: no token may take them. */
export const RESERVED = ['--fx-on', '--fx-open'] as const;
