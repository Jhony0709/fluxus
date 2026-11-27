/**
 * The stack of toasts of a page: a container of cells in the top layer, where
 * a new toast buds from the one before and one that goes dissolves while the
 * rest travel to the gap. What is said goes to two hidden live regions.
 * (SPEC §14.28)
 */
import type { CellLayoutHandle as CellLayout } from '@fluxus-ui/core/base';
import { attachIcon, close as closeIcon, iconMarkup, type IconHandle } from '@fluxus-ui/icons';

export type ToastTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export interface ToastInput {
  title: string;
  body?: string;
  /** Default: 'neutral'. 'danger' is said at once (`role="alert"`) and does not go by itself. */
  tone?: ToastTone;
  /** A toast with an action does not go by itself. */
  action?: { label: string; onAction: () => void };
  /** Before it goes by itself, in ms; 0 keeps it. Default: the toaster's. */
  duration?: number;
}

export interface ToasterOptions {
  /** Name of the stack. Default: 'Notifications'. */
  label?: string;
  /** Name of the button that closes a toast. Default: 'Close'. */
  closeLabel?: string;
  /** The most shown at once; one more makes the oldest go. Default: 3. */
  max?: number;
  /** Default: 5000. */
  duration?: number;
}

export interface Toaster {
  show(toast: ToastInput): string;
  dismiss(id: string): void;
  destroy(): void;
}

const CLOSE = iconMarkup(closeIcon);
let made = 0;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export function createToaster(options: ToasterOptions = {}): Toaster {
  const max = options.max ?? 3;
  const wait = options.duration ?? 5000;
  const region = el('section', 'fx-toasts');
  region.setAttribute('aria-label', options.label ?? 'Notifications');
  const list = el('ol', 'fx-toasts__list');
  region.append(list);
  const top = typeof region.showPopover === 'function';
  if (top) region.setAttribute('popover', 'manual');
  const voices = (['status', 'alert'] as const).map((role) => {
    const voice = el('div', 'fx-visually-hidden');
    voice.setAttribute('role', role);
    return voice;
  });
  document.body.append(region, ...voices);
  let engine: Promise<CellLayout> | null = null;
  const timers = new Map<string, number>();
  const timed = new Map<string, number>();
  let held = false;

  const live = (): HTMLElement[] => Array.from(list.querySelectorAll<HTMLElement>(':scope > .fx-toast:not([data-fx-ghost])'));
  const lift = (up: boolean): void => {
    if (!top || region.matches(':popover-open') === up) return;
    if (up) region.showPopover();
    else region.hidePopover();
  };
  const change = (mutate: () => void): Promise<void> => {
    engine ??= import('@fluxus-ui/core/cells').then((m) => m.createCellLayout(list, { scheme: 'standard' }));
    return engine.then((layout) => layout.to(mutate));
  };
  const clock = (id: string): void => {
    clearTimeout(timers.get(id));
    const ms = timed.get(id);
    if (ms && !held) timers.set(id, window.setTimeout(() => dismiss(id), ms));
  };
  // The clock stops while the pointer is on the stack or the focus is in it, and starts again in full.
  const hold = (on: boolean): void => {
    held = on;
    for (const id of timed.keys()) on ? clearTimeout(timers.get(id)) : clock(id);
  };
  region.addEventListener('pointerenter', () => hold(true));
  region.addEventListener('pointerleave', () => !region.contains(document.activeElement) && hold(false));
  region.addEventListener('focusin', () => hold(true));
  region.addEventListener('focusout', (e) => !region.contains(e.relatedTarget as Node | null) && !region.matches(':hover') && hold(false));

  const button = (label: string, variant: string): HTMLButtonElement => {
    const b = el('button', 'fx-button');
    b.type = 'button';
    b.dataset.variant = variant;
    b.dataset.size = 'sm';
    return Object.assign(b, { textContent: label });
  };

  const icons = new Map<string, IconHandle>();
  const unhook = (id: string): void => {
    icons.get(id)?.destroy();
    icons.delete(id);
  };

  const show = (toast: ToastInput): string => {
    const id = `fx-toast-${++made}`;
    const tone = toast.tone ?? 'neutral';
    const item = el('li', 'fx-toast');
    item.dataset.fxCell = id;
    item.dataset.tone = tone;
    const text = el('div', 'fx-toast__text');
    text.append(el('p', 'fx-toast__title', toast.title));
    if (toast.body) text.append(el('p', 'fx-toast__body', toast.body));
    const actions = el('div', 'fx-toast__actions');
    if (toast.action) {
      const act = button(toast.action.label, 'secondary');
      const run = toast.action.onAction;
      act.addEventListener('click', () => {
        run();
        dismiss(id);
      });
      actions.append(act);
    }
    const close = button('', 'ghost');
    close.dataset.iconOnly = '';
    close.setAttribute('aria-label', options.closeLabel ?? 'Close');
    close.title = close.getAttribute('aria-label')!;
    close.innerHTML = `<span class="fx-button__label">${CLOSE}</span>`;
    icons.set(id, attachIcon(close.querySelector('svg')!, closeIcon));
    close.addEventListener('click', () => dismiss(id));
    actions.append(close);
    item.append(el('span', 'fx-toast__tone'), text, actions);
    const voice = voices[tone === 'danger' ? 1 : 0]!;
    voice.textContent = '';
    lift(true);
    void change(() => {
      list.append(item);
      for (const old of live().slice(0, -max)) {
        clearTimeout(timers.get(old.dataset.fxCell!));
        timed.delete(old.dataset.fxCell!);
        unhook(old.dataset.fxCell!);
        old.remove();
      }
    });
    // Emptied first, then said: a live region announces what changes in it.
    window.setTimeout(() => (voice.textContent = toast.body ? `${toast.title}. ${toast.body}` : toast.title), 50);
    const ms = toast.duration ?? wait;
    if (!toast.action && tone !== 'danger' && ms > 0) {
      timed.set(id, ms);
      clock(id);
    }
    return id;
  };

  const dismiss = (id: string): void => {
    clearTimeout(timers.get(id));
    timed.delete(id);
    const item = live().find((t) => t.dataset.fxCell === id);
    if (!item) return;
    unhook(id);
    void change(() => item.remove()).then(() => {
      if (!live().length) lift(false);
    });
  };

  return {
    show,
    dismiss,
    destroy() {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      timed.clear();
      icons.forEach((icon) => icon.destroy());
      icons.clear();
      void engine?.then((layout) => layout.destroy());
      region.remove();
      voices.forEach((v) => v.remove());
    },
  };
}
