/**
 * Disclosure without a framework (SPEC §14.24): a button that shows and hides
 * a region. The body takes its new height on a spring (`createMorph`) and the
 * icon of the button is the live `chevron`, which reads its aria-expanded (SPEC §14.37).
 */
import { createMorph } from '@fluxus-ui/core/base';
import { attachIcon, chevron } from '@fluxus-ui/icons';

export interface DisclosureOptions {
  onToggle?: (open: boolean) => void;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface DisclosureHandle {
  readonly isOpen: boolean;
  set(open: boolean): void;
  destroy(): void;
}

/**
 * A `.fx-disclosure__button` and the `.fx-disclosure__body` whose first child is the region it shows.
 * The icon of the button, if any, holds the `chevron` of @fluxus-ui/icons.
 */
export function attachDisclosure(button: HTMLElement, body: HTMLElement, options: DisclosureOptions = {}): DisclosureHandle {
  const region = body.firstElementChild as HTMLElement;
  const morph = createMorph(body, { staggerChildren: 30, respectReducedMotion: options.respectReducedMotion });
  const svg = button.querySelector<SVGSVGElement>('.fx-disclosure__icon svg[data-fx-icon]');
  const icon = svg && attachIcon(svg, chevron, { respectReducedMotion: options.respectReducedMotion });
  const isOpen = (): boolean => button.getAttribute('aria-expanded') === 'true';
  const set = (open: boolean): void => {
    if (open === isOpen()) return;
    button.setAttribute('aria-expanded', String(open));
    void morph.to(() => {
      region.hidden = !open;
    });
    options.onToggle?.(open);
  };
  const onClick = (): void => set(!isOpen());
  button.addEventListener('click', onClick);
  return {
    get isOpen() {
      return isOpen();
    },
    set,
    destroy() {
      button.removeEventListener('click', onClick);
      morph.destroy();
      icon?.destroy();
    },
  };
}
