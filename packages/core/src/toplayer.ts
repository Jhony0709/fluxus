/**
 * The top layer of the browser (Popover API), shared by whatever opens over the page: the menu and the tooltip.
 */

/** On a panel that is shown in the top layer. */
export const TOP_ATTR = 'data-fx-top';
let ruled = false;

/**
 * A browser gives every popover a border, a padding, colours and a scroll of
 * its own. The panel keeps the look it had: this rule has no specificity and
 * sits in the layer of least priority, so any rule of the application wins.
 */
export const topRule = (): void => {
  if (ruled) return;
  ruled = true;
  const rule = document.createElement('style');
  rule.textContent = `@layer fx.reset{:where([${TOP_ATTR}]){inset:auto;margin:0;border:0;padding:0;overflow:visible;color:inherit;background:none}}`;
  // First in the document: a layer takes its place in the order when it is first seen.
  document.head.insertBefore(rule, document.head.firstChild);
};

/** In and out of the top layer; a panel that is not in the document has no layer to be in. */
export const lift = (panel: HTMLElement, up: boolean): void => {
  if (panel.matches(':popover-open') === up) return;
  try {
    if (up) panel.showPopover();
    else panel.hidePopover();
  } catch {
    /* Not connected. */
  }
};

/**
 * Beside its trigger, fixed to the window: below it, or above when it does not fit below and there is more
 * room above, and never out on the right. `data-side` says which, for whatever grows from that side.
 */
export const place = (trigger: Element, panel: HTMLElement, gap = 4): void => {
  const t = trigger.getBoundingClientRect();
  panel.style.position = 'fixed';
  panel.style.left = `${Math.max(0, Math.min(t.left, innerWidth - panel.offsetWidth))}px`;
  const below = innerHeight - t.bottom;
  const up = below < panel.offsetHeight + gap && t.top > below;
  panel.style.top = `${up ? t.top - gap - panel.offsetHeight : t.bottom + gap}px`;
  panel.dataset.side = up ? 'top' : 'bottom';
};
