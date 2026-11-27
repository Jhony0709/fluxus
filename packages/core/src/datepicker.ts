/**
 * A calendar that opens from a button, in the top layer, built when it is
 * opened. Dates are YYYY-MM-DD and counted in UTC: a change of clock does not
 * move a day. Days or whole weeks; the month changes as a relay, the old one
 * leaving one way and the new one coming from the other. (SPEC §14.47)
 */

import { prefersReducedMotion, tokens } from './tokens';
import { lift, place, TOP_ATTR, topRule } from './toplayer';

export interface DatePickerOptions {
  /** The chosen date, YYYY-MM-DD. */
  value?: string | null;
  /** 'day' (default), or 'week': a whole week, given as its first day. */
  mode?: 'day' | 'week';
  min?: string;
  max?: string;
  /** Default: the lang of the page. */
  locale?: string;
  /** The first day of the week, 0 (Sunday) to 6. Default: 1. */
  weekStart?: number;
  /** Dates that have something: a line under them; in a week, under the whole week. */
  marks?: readonly string[];
  /** The names of the buttons of the month before and after, and what a marked day adds to its name. */
  labels?: { previous?: string; next?: string; marked?: string };
  onChoose?: (value: string) => void;
}

export interface DatePickerHandle {
  open(): void;
  close(): void;
  /** The value changed from outside. */
  set(value: string | null): void;
  /** The marked dates changed. */
  mark(dates: readonly string[]): void;
  destroy(): void;
}

const DAY = 86_400_000;
const ms = (iso: string): number => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const iso = (t: number): string => new Date(t).toISOString().slice(0, 10);
const add = (date: string, days: number): string => iso(ms(date) + days * DAY);
const addMonths = (date: string, n: number): string => {
  const d = new Date(ms(date));
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  // The 31st of a month that has 30 is its 30th.
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return iso(d.getTime());
};
const chevron = (d: string): string => `<svg viewBox="0 0 16 16" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
let made = 0;

export function attachDatePicker(button: HTMLElement, panel: HTMLElement, options: DatePickerOptions = {}): DatePickerHandle {
  const locale = options.locale ?? (document.documentElement.lang || undefined);
  const first = options.weekStart ?? 1;
  const week = options.mode === 'week';
  const fmt = (o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' });
  const monthName = fmt({ month: 'long', year: 'numeric' });
  const dayName = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortDay = fmt({ weekday: 'short' });
  const now = new Date();
  const today = iso(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const startOf = (date: string): string => add(date, -((new Date(ms(date)).getUTCDay() - first + 7) % 7));
  const out = (date: string): boolean => (options.min !== undefined && date < options.min) || (options.max !== undefined && date > options.max);

  let value = options.value ?? null;
  let marks = new Set(options.marks);
  let view = '';
  let focus = '';
  const id = `fx-date-${++made}`;

  topRule();
  panel.setAttribute('popover', 'manual');
  panel.setAttribute(TOP_ATTR, '');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', `${id}-month`);
  panel.dataset.mode = week ? 'week' : 'day';
  panel.hidden = false;
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');

  const nav = (to: number, label: string): string => `<button type="button" class="fx-date__nav" data-to="${to}" aria-label="${label}">${chevron(to < 0 ? 'M10 3.5 5.5 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5')}</button>`;
  // The names of the days stay while the month goes; each day says its whole name to a screen reader.
  panel.innerHTML = `<div class="fx-date__head">${nav(-1, options.labels?.previous ?? 'Previous month')}<span class="fx-date__month" id="${id}-month" aria-live="polite"></span>${nav(1, options.labels?.next ?? 'Next month')}</div><div class="fx-date__row" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<span class="fx-date__dow">${shortDay.format(ms(add(startOf(today), i)))}</span>`).join('')}</div><div class="fx-date__body"></div>`;
  const monthEl = panel.querySelector<HTMLElement>('.fx-date__month')!;
  const body = panel.querySelector<HTMLElement>('.fx-date__body')!;
  /**
   * The old month leaves one way and the new one comes from the other; the box takes the height of the new one.
   * Each holder keeps the one it shows as its only child; the one that leaves goes out of the flow.
   */
  const relay = (holder: HTMLElement, next: Node, way: number, far: string): void => {
    const old = holder.lastElementChild as HTMLElement | null;
    const from = holder.offsetHeight;
    const wrap = document.createElement('div');
    wrap.append(next);
    holder.append(wrap);
    // Opening shows its month at once: the panel itself is what arrives.
    if (!old || !way) {
      old?.remove();
      return;
    }
    old.style.cssText = 'position:absolute;inset:0 0 auto;pointer-events:none';
    const reduced = prefersReducedMotion();
    const d = tokens.duration.normal;
    // The grid goes a whole width, as pages do; the name of the month a little. Neither crosses the other.
    const shift = (sign: number): string => (reduced ? 'none' : `translateX(calc(${sign * way} * ${far}))`);
    const timing = { duration: d, easing: tokens.easing.standard };
    old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: shift(-1) }], timing).onfinish = () => old.remove();
    wrap.animate([{ opacity: 0, transform: shift(1) }, { opacity: 1, transform: 'none' }], timing);
    const to = holder.offsetHeight;
    if (to !== from) holder.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: d, easing: tokens.easing.standard });
  };

  /** The month that has `date`, as a grid. */
  const grid = (date: string): HTMLElement => {
    const start = date.slice(0, 8) + '01';
    const from = startOf(start);
    const end = addMonths(start, 1);
    const rows = Math.ceil((ms(end) - ms(from)) / DAY / 7);
    const chosen = value && (week ? startOf(value) : value);
    let html = '';
    for (let r = 0; r < rows; r++) {
      const row = add(from, r * 7);
      const days = [0, 1, 2, 3, 4, 5, 6].map((c) => add(row, c));
      const busy = week && days.some((d) => marks.has(d));
      html += `<div role="row" class="fx-date__row"${week && row === chosen ? ' data-selected' : ''}>`;
      for (const d of days) {
        const on = week ? row === chosen : d === chosen;
        const marked = busy || marks.has(d);
        html += `<span role="gridcell" aria-selected="${on}"><button type="button" class="fx-date__day" data-date="${d}" tabindex="${d === focus ? 0 : -1}" aria-label="${dayName.format(ms(d))}${marked && options.labels?.marked ? `, ${options.labels.marked}` : ''}"${marked ? ' data-marked' : ''}${d === today ? ' aria-current="date"' : ''}${d.slice(0, 7) !== start.slice(0, 7) ? ' data-outside' : ''}${out(d) ? ' aria-disabled="true"' : ''}>${+d.slice(8)}</button></span>`;
      }
      html += '</div>';
    }
    const el = document.createElement('div');
    el.setAttribute('role', 'grid');
    el.setAttribute('aria-labelledby', `${id}-month`);
    el.className = 'fx-date__grid';
    el.innerHTML = html;
    return el;
  };

  const dayButton = (date: string): HTMLElement | null => body.lastElementChild!.querySelector(`[data-date="${date}"]`);
  /** Show the month of `date` and put the focus on it; a month after the shown one comes from the right. */
  const show = (date: string, moveFocus: boolean): void => {
    focus = date;
    const month = date.slice(0, 7);
    if (month !== view) {
      const way = !view ? 0 : month < view ? -1 : 1;
      view = month;
      const label = document.createElement('span');
      label.textContent = monthName.format(ms(date));
      relay(monthEl, label, way, '2em');
      relay(body, grid(date), way, '100%');
    } else {
      for (const b of body.lastElementChild!.querySelectorAll<HTMLElement>('[data-date]')) b.tabIndex = b.dataset.date === date ? 0 : -1;
    }
    if (moveFocus) dayButton(date)?.focus();
  };

  const isOpen = (): boolean => panel.matches(':popover-open');
  const open = (): void => {
    if (isOpen()) return;
    view = '';
    show(value ?? (out(today) ? options.min ?? options.max ?? today : today), false);
    lift(panel, true);
    place(button, panel);
    button.setAttribute('aria-expanded', 'true');
    dayButton(focus)?.focus();
    document.addEventListener('pointerdown', onOutside, true);
    addEventListener('scroll', onMoved, true);
    addEventListener('resize', onMoved);
  };
  const close = (back = true): void => {
    if (!isOpen()) return;
    const inside = panel.contains(document.activeElement);
    lift(panel, false);
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutside, true);
    removeEventListener('scroll', onMoved, true);
    removeEventListener('resize', onMoved);
    if (back && inside) button.focus();
  };
  const choose = (date: string): void => {
    if (out(date)) return;
    value = week ? startOf(date) : date;
    close();
    options.onChoose?.(value);
  };

  // Fixed to the window, it goes with its button when the page scrolls.
  const onMoved = (): void => place(button, panel);
  const onOutside = (e: PointerEvent): void => {
    const t = e.target as Node;
    if (!panel.contains(t) && !button.contains(t)) close(false);
  };
  const onButton = (): void => (isOpen() ? close() : open());
  const onClick = (e: MouseEvent): void => {
    const t = e.target as Element;
    const to = t.closest<HTMLElement>('[data-to]');
    if (to) show(addMonths(focus, Number(to.dataset.to)), false);
    const day = t.closest<HTMLElement>('[data-date]');
    if (day) choose(day.dataset.date!);
  };
  const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      // Its own: a dialog it is in stays open.
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    const day = (e.target as Element).closest<HTMLElement>('[data-date]');
    if (!day) return;
    const at = day.dataset.date!;
    let next: string | null = null;
    if (e.key in STEPS) next = add(at, STEPS[e.key]!);
    else if (e.key === 'Home') next = startOf(at);
    else if (e.key === 'End') next = add(startOf(at), 6);
    else if (e.key === 'PageUp' || e.key === 'PageDown') next = addMonths(at, (e.key === 'PageUp' ? -1 : 1) * (e.shiftKey ? 12 : 1));
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(at);
      return;
    }
    if (next) {
      e.preventDefault();
      show(next, true);
    }
  };
  const onFocusOut = (e: FocusEvent): void => {
    const to = e.relatedTarget as Node | null;
    if (to && !panel.contains(to) && !button.contains(to)) close(false);
  };

  button.addEventListener('click', onButton);
  panel.addEventListener('click', onClick);
  panel.addEventListener('keydown', onKey);
  panel.addEventListener('focusout', onFocusOut);

  return {
    open,
    close,
    set(next) {
      value = next;
      if (isOpen()) {
        view = '';
        show(focus, true);
      }
    },
    mark(dates) {
      marks = new Set(dates);
      if (isOpen()) {
        const inside = panel.contains(document.activeElement);
        view = '';
        show(focus, inside);
      }
    },
    destroy() {
      close(false);
      button.removeEventListener('click', onButton);
      panel.removeEventListener('click', onClick);
      panel.removeEventListener('keydown', onKey);
      panel.removeEventListener('focusout', onFocusOut);
      panel.replaceChildren();
    },
  };
}
