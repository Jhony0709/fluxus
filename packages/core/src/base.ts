/**
 * @fluxus-ui/core/base — everything but the cell engine.
 *
 * What a page needs from its first paint: springs, tokens, entrances, press
 * and the controls. The engine that moves cells is `@fluxus-ui/core/cells`, and
 * it can come later.
 */

export {
  tokens,
  resolveSpring,
  resolveEasing,
  prefersReducedMotion,
  supportsWaapi,
  MEASURE_EVENT,
  type SpringConfig,
  type SpringPreset,
  type EasingToken,
} from './tokens';

export {
  spring,
  clock,
  type SpringOptions,
  type SpringHandle,
  type ClockOptions,
} from './spring';

export { createMorph, type MorphOptions, type MorphHandle } from './morph';

export { staggerIn, staggerOut, type StaggerOptions, type StaggerOutOptions } from './stagger';

export { attachPress, type PressOptions, type PressHandle } from './press';

export { createSwap, type SwapOptions, type SwapHandle, type SwapDirection } from './swap';

export { createCounter, type CounterOptions, type CounterHandle } from './counter';

export { attachSwitch, type SwitchOptions, type SwitchHandle } from './switch';

export { attachIndicator, type IndicatorOptions, type IndicatorHandle } from './indicator';

export { attachPending, type PendingOptions, type PendingHandle } from './pending';

export { attachMenu, type MenuOptions, type MenuHandle, type MenuPlacement } from './menu';

export { attachCombobox, type ComboboxOptions, type ComboboxHandle } from './combobox';

export { attachSlider, type SliderOptions, type SliderHandle } from './slider';

export { attachDatePicker, type DatePickerOptions, type DatePickerHandle } from './datepicker';

export { reorder } from './reorder';
export { sortRows, nextSort, type TableSort } from './table';

export { attachDialog, type DialogOptions, type DialogHandle } from './dialog';

export { attachTooltip, type TooltipOptions, type TooltipHandle, type TooltipPlacement, type TooltipEffect } from './tooltip';
export { budEffect, createBud, type Bud, type BudOptions } from './bud';
export { revealEffect } from './reveal';

export { attachSkeleton, type SkeletonOptions, type SkeletonHandle } from './skeleton';

export {
  layoutContainerStyle,
  layoutCellStyle,
  layoutCellAttrs,
  type LayoutDoc,
  type LayoutCellDoc,
} from './layout-doc';

export type { CellLayoutOptions, CellLayoutHandle, PlayOptions } from './cells';
