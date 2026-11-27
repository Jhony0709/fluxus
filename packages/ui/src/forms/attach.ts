/**
 * The motion of the form controls, without a framework (SPEC §14.20). The
 * mark of a checkbox is the live `tick` of @fluxus-ui/icons (SPEC §14.37).
 */
import { attachIcon, iconMarkup, tick, type IconHandle } from '@fluxus-ui/icons';

export interface CheckboxOptions {
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface CheckboxHandle {
  /** After `checked` or `indeterminate` changed from a script: those fire no event. */
  update(): void;
  destroy(): void;
}

/**
 * A `.fx-checkbox__input`: the tick in the box after it (`.fx-checkbox__box`)
 * follows `checked` and `indeterminate`. Without one, the box gets it.
 */
export function attachCheckbox(input: HTMLInputElement, options: CheckboxOptions = {}): CheckboxHandle {
  const box = input.nextElementSibling as HTMLElement;
  const shown = (): string | undefined => (input.indeterminate ? 'mixed' : input.checked ? undefined : 'off');
  let svg = box.querySelector<SVGSVGElement>('svg[data-fx-icon="tick"]');
  if (!svg) {
    box.innerHTML = iconMarkup(tick, { state: shown() });
    svg = box.firstElementChild as SVGSVGElement;
  }
  const icon: IconHandle = attachIcon(svg, tick, { respectReducedMotion: options.respectReducedMotion });
  const update = (): void => {
    input.toggleAttribute('data-indeterminate', input.indeterminate);
    const state = shown();
    if (state === undefined) delete svg.dataset.state;
    else svg.dataset.state = state;
  };
  update();
  input.addEventListener('change', update);
  return {
    update,
    destroy() {
      input.removeEventListener('change', update);
      icon.destroy();
    },
  };
}
