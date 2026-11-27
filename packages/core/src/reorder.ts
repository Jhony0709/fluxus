/**
 * Children that change order travel from where they were to where they are
 * (FLIP). Only the order: what comes or goes, or changes size, is not
 * animated. (SPEC §14.48)
 */

import { prefersReducedMotion, tokens } from './tokens';

/** Run `change`, which reorders the children of `container` in the DOM, and move each from where it was drawn. */
export function reorder(container: HTMLElement, change: () => void): void {
  const tops = (): Map<Element, number> => new Map([...container.children].map((c) => [c, c.getBoundingClientRect().top]));
  // Where each is drawn now, even halfway through a move before.
  const was = tops();
  change();
  for (const c of container.children) for (const a of c.getAnimations()) a.cancel();
  if (prefersReducedMotion()) return;
  for (const [c, top] of tops()) {
    const dy = (was.get(c) ?? top) - top;
    if (dy) c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: tokens.duration.gentle, easing: tokens.easing.standard });
  }
}
