/**
 * The motion and the keyboard of navigation, without a framework. Everything
 * that moves is a primitive of @fluxus-ui/core (SPEC §14.5): the mark of the
 * current item is `attachIndicator`, the touch is `attachPress`, the panel of
 * a tab is `createMorph`.
 */
import { attachIndicator, attachPress, createMorph, type PressHandle, type PressOptions } from '@fluxus-ui/core/base';

export interface Attached {
  destroy(): void;
}

let count = 0;

export interface NavOptions {
  /** Options of the press of every item; false leaves it out. Default: a light press. */
  press?: PressOptions | false;
}

/**
 * A `.fx-nav`: the mark slides to the item that is current (`aria-current`)
 * and every item answers the touch. Items that arrive later are taken in.
 */
export function attachNav(nav: HTMLElement, options: NavOptions = {}): Attached {
  const marks = Array.from(nav.querySelectorAll<HTMLElement>('.fx-nav__list')).map((list) => {
    // A named part: when the bar changes shape, the layout carries the mark with the item it is on.
    const mark = document.createElement('span');
    mark.setAttribute('data-fx-indicator', '');
    mark.setAttribute('data-fx-part', `fx-nav-mark-${++count}`);
    mark.setAttribute('aria-hidden', 'true');
    list.insertBefore(mark, list.firstChild);
    const handle = attachIndicator(list, { indicator: mark });
    return {
      destroy() {
        handle.destroy();
        mark.remove();
      },
    };
  });
  const presses = new Map<HTMLElement, PressHandle>();
  const sync = (): void => {
    if (options.press === false) return;
    const items = new Set(nav.querySelectorAll<HTMLElement>('.fx-nav-item'));
    for (const [item, press] of presses) {
      if (items.has(item)) continue;
      press.destroy();
      presses.delete(item);
    }
    for (const item of items) {
      if (!presses.has(item)) presses.set(item, attachPress(item, { scale: 0.98, ...options.press }));
    }
  };
  sync();
  const watcher = typeof MutationObserver === 'function' ? new MutationObserver(sync) : null;
  watcher?.observe(nav, { childList: true, subtree: true });
  return {
    destroy() {
      watcher?.disconnect();
      for (const mark of marks) mark.destroy();
      for (const press of presses.values()) press.destroy();
      presses.clear();
    },
  };
}

/** The tab to go to from `index` with a key, or -1 when the key is not one of tabs. */
export const tabForKey = (key: string, index: number, count: number, rtl = false): number => {
  const step = rtl ? -1 : 1;
  if (key === 'ArrowRight') return (index + step + count) % count;
  if (key === 'ArrowLeft') return (index - step + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return -1;
};

export interface TabsOptions {
  /** Called with the id of the panel that is now shown. */
  onChange?: (panel: string) => void;
}

/**
 * A `.fx-tabs` written in HTML: click and arrow keys select, the line slides
 * to the selected tab and the panels change as one container that morphs.
 */
export function attachTabs(root: HTMLElement, options: TabsOptions = {}): Attached & { select(panel: string): Promise<void> } {
  const list = root.querySelector<HTMLElement>('[role="tablist"]');
  const panels = root.querySelector<HTMLElement>('.fx-tabs__panels');
  if (!list || !panels) throw new Error('attachTabs: it needs a [role="tablist"] and a .fx-tabs__panels');
  const tabs = (): HTMLElement[] => Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'));
  const mark = attachIndicator(list, { axis: 'x' });
  const morph = createMorph(panels);

  const select = async (panel: string, focus = false): Promise<void> => {
    const all = tabs();
    const tab = all.find((one) => one.getAttribute('aria-controls') === panel);
    if (!tab || tab.getAttribute('aria-selected') === 'true') return;
    for (const one of all) {
      one.setAttribute('aria-selected', String(one === tab));
      one.tabIndex = one === tab ? 0 : -1;
    }
    if (focus) tab.focus();
    options.onChange?.(panel);
    await morph.to(() => {
      for (const one of Array.from(panels.children)) one.toggleAttribute('hidden', one.id !== panel);
    });
  };
  const onClick = (event: Event): void => {
    const tab = (event.target as Element).closest<HTMLElement>('[role="tab"]');
    const panel = tab?.getAttribute('aria-controls');
    if (tab && panel && list.contains(tab)) void select(panel);
  };
  const onKey = (event: KeyboardEvent): void => {
    const all = tabs();
    const to = tabForKey(event.key, all.indexOf(document.activeElement as HTMLElement), all.length, getComputedStyle(list).direction === 'rtl');
    const panel = all[to]?.getAttribute('aria-controls');
    if (to < 0 || !panel) return;
    event.preventDefault();
    void select(panel, true);
  };
  list.addEventListener('click', onClick);
  list.addEventListener('keydown', onKey);
  return {
    select: (panel) => select(panel),
    destroy() {
      list.removeEventListener('click', onClick);
      list.removeEventListener('keydown', onKey);
      mark.destroy();
      morph.destroy();
    },
  };
}
