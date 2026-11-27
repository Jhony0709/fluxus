/**
 * A text field that filters a list as it is typed in, and where one of its
 * options is chosen. The focus stays in the field; the active option is told
 * with aria-activedescendant. The list opens in the top layer, beside the
 * field and as wide as it; CSS moves it in and out. (SPEC §14.45)
 */

import { lift, place as placeBeside, TOP_ATTR, topRule } from './toplayer';

export interface ComboboxOptions {
  /** When an option is chosen, with its value. */
  onChoose?: (value: string) => void;
}

export interface ComboboxHandle {
  open(): void;
  close(): void;
  destroy(): void;
}

const OPTION = '[role="option"]';
// Case and accents do not count: «piramide» finds «Pirámide».
const fold = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function attachCombobox(input: HTMLInputElement, list: HTMLElement, options: ComboboxOptions = {}): ComboboxHandle {
  const all = (): HTMLElement[] => Array.from(list.querySelectorAll<HTMLElement>(OPTION));
  const labelOf = (o: HTMLElement): string => o.dataset.label ?? o.textContent ?? '';
  const chosen = (): HTMLElement | undefined => all().find((o) => o.getAttribute('aria-selected') === 'true');
  const usable = (): HTMLElement[] => all().filter((o) => !o.hidden && o.getAttribute('aria-disabled') !== 'true');
  let active: HTMLElement | undefined;

  topRule();
  list.setAttribute('popover', 'manual');
  // The server hides it; from here on, the popover does.
  list.hidden = false;
  list.setAttribute(TOP_ATTR, '');
  input.setAttribute('aria-expanded', 'false');
  // The list is named as its field is: by the field's label.
  const label = input.labels?.[0];
  if (label && !list.hasAttribute('aria-labelledby')) {
    label.id ||= `${input.id || list.id}-label`;
    list.setAttribute('aria-labelledby', label.id);
  }

  const place = (): void => {
    list.style.minWidth = `${input.getBoundingClientRect().width}px`;
    placeBeside(input, list);
  };
  const onMoved = (): void => {
    if (list.matches(':popover-open')) place();
  };

  const activate = (o: HTMLElement | undefined): void => {
    active?.removeAttribute('data-active');
    active = o;
    if (o) {
      o.setAttribute('data-active', '');
      input.setAttribute('aria-activedescendant', o.id);
      o.scrollIntoView({ block: 'nearest' });
    } else input.removeAttribute('aria-activedescendant');
  };

  const filter = (): void => {
    const q = fold(input.value);
    const c = chosen();
    // The text of the chosen one finds everything: the list opens whole.
    const whole = !q || (c !== undefined && q === fold(labelOf(c)));
    for (const o of all()) o.hidden = !whole && !fold(o.textContent ?? '').includes(q);
    const empty = list.querySelector<HTMLElement>('[data-fx-empty]');
    if (empty) empty.hidden = all().some((o) => !o.hidden);
    if (active && (active.hidden || !list.contains(active))) activate(undefined);
  };

  const open = (): void => {
    if (input.disabled || list.matches(':popover-open')) return;
    filter();
    lift(list, true);
    place();
    input.setAttribute('aria-expanded', 'true');
    const c = chosen();
    activate(c && !c.hidden ? c : usable()[0]);
    addEventListener('scroll', onMoved, true);
    addEventListener('resize', onMoved);
  };
  const close = (): void => {
    lift(list, false);
    input.setAttribute('aria-expanded', 'false');
    activate(undefined);
    removeEventListener('scroll', onMoved, true);
    removeEventListener('resize', onMoved);
  };
  /** What is written goes back to the chosen one: never a text that is not an option. */
  const restore = (): void => {
    const c = chosen();
    input.value = c ? labelOf(c) : '';
  };

  const choose = (o: HTMLElement): void => {
    for (const other of all()) other.setAttribute('aria-selected', String(other === o));
    input.value = labelOf(o);
    close();
    options.onChoose?.(o.dataset.value ?? '');
  };

  const step = (by: 1 | -1): void => {
    const items = usable();
    const at = active ? items.indexOf(active) : -1;
    activate(items[Math.min(items.length - 1, Math.max(0, at + by))]);
  };

  const onKey = (e: KeyboardEvent): void => {
    const shown = list.matches(':popover-open');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!shown) open();
      else step(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Enter' && shown && active) {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape') {
      if (shown) {
        e.preventDefault();
        close();
      } else restore();
    } else if (e.key === 'Tab' && shown) close();
  };
  const onInput = (): void => {
    open();
    filter();
    activate(usable()[0]);
    place();
  };
  const onBlur = (): void => {
    close();
    restore();
  };
  // Pressing an option must not take the focus from the field.
  const onDown = (e: PointerEvent): void => e.preventDefault();
  const onClick = (e: MouseEvent): void => {
    const o = (e.target as Element).closest<HTMLElement>(OPTION);
    if (o && o.getAttribute('aria-disabled') !== 'true') choose(o);
  };
  const onOver = (e: PointerEvent): void => {
    const o = (e.target as Element).closest<HTMLElement>(OPTION);
    if (o && !o.hidden && o.getAttribute('aria-disabled') !== 'true') activate(o);
  };
  const onFieldClick = (): void => open();

  input.addEventListener('keydown', onKey);
  input.addEventListener('input', onInput);
  input.addEventListener('blur', onBlur);
  input.addEventListener('click', onFieldClick);
  list.addEventListener('pointerdown', onDown);
  list.addEventListener('click', onClick);
  list.addEventListener('pointerover', onOver);

  return {
    open,
    close,
    destroy() {
      close();
      input.removeEventListener('keydown', onKey);
      input.removeEventListener('input', onInput);
      input.removeEventListener('blur', onBlur);
      input.removeEventListener('click', onFieldClick);
      list.removeEventListener('pointerdown', onDown);
      list.removeEventListener('click', onClick);
      list.removeEventListener('pointerover', onOver);
    },
  };
}
