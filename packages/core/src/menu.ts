/**
 * Menu — a panel that is born from its trigger.
 *
 * The panel does not pop up next to the button: it grows out of it and goes
 * back into it (see `reveal.ts`). A menu can hang from an item of another
 * one: it opens to its side and closes with it.
 *
 * Open, the panel is in the top layer of the browser (Popover API): nothing
 * around it cuts it off or covers it, and it stays where it is in the DOM.
 */

import { createReveal } from './reveal';
import { lift as liftPanel, TOP_ATTR, topRule } from './toplayer';
import type { SpringConfig, SpringPreset } from './tokens';

export type MenuPlacement =
  | 'bottom-start'
  | 'bottom-end'
  | 'top-start'
  | 'top-end'
  | 'right-start'
  | 'left-start';

export interface MenuOptions {
  /** Where the panel goes; it flips when it does not fit in the window. Default: 'bottom-start' ('right-start' for a submenu). */
  placement?: MenuPlacement;
  /** Distance between trigger and panel, in px. Default: 6. */
  gap?: number;
  /** Let the engine place the panel next to its trigger. Default: true. */
  position?: boolean;
  /**
   * Open the panel in the top layer, fixed to the window and kept beside its
   * trigger while it is open. Without it, or where the browser has no Popover
   * API, the panel is `position: absolute` and an ancestor that clips cuts it
   * off. Needs `position`. Default: true.
   */
  topLayer?: boolean;
  /** The menu this one hangs from: its trigger is one of that menu's items. */
  parent?: MenuHandle;
  /** Spring preset or config of the opening. Default: 'smooth'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** Selector of the items that come in one after another. Default: the panel's children. */
  items?: string;
  /** Delay between items, in ms. Default: 25. */
  staggerItems?: number;
  /** Room left around the panel for its shadow, in px. Default: 32. */
  shadow?: number;
  /** Close when an item is chosen. Default: true. */
  closeOnSelect?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface MenuHandle {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  toggle(): void;
  destroy(): void;
}

/** What a menu lets the menus that hang from it know and do. */
interface Family {
  trigger: HTMLElement;
  panel: HTMLElement;
  children: Set<MenuHandle>;
  owns(target: Node): boolean;
}
const families = new WeakMap<MenuHandle, Family>();

const FOCUSABLE = '[role="menuitem"], [role="option"], button, a[href], [tabindex]:not([tabindex="-1"])';
const ITEM = '[role="menuitem"], [role="option"], [data-fx-close]';
const PANEL_PROPS = ['position', 'left', 'top', 'right', 'bottom', 'margin'] as const;
const HOVER_MS = 120;
const TYPE_MS = 500;

export function attachMenu(trigger: HTMLElement, panel: HTMLElement, options: MenuOptions = {}): MenuHandle {
  const parent = options.parent;
  const placement = options.placement ?? (parent ? 'right-start' : 'bottom-start');
  const sideways = placement.startsWith('right') || placement.startsWith('left');
  const gap = options.gap ?? 6;
  const place = options.position ?? true;
  const top = place && (options.topLayer ?? true) && typeof panel.showPopover === 'function';
  const closeOnSelect = options.closeOnSelect ?? true;

  let isOpen = false;
  const saved = PANEL_PROPS.map((prop) => panel.style.getPropertyValue(prop));
  const children = new Set<MenuHandle>();

  trigger.setAttribute('aria-expanded', 'false');
  if (!trigger.hasAttribute('aria-haspopup')) trigger.setAttribute('aria-haspopup', 'menu');
  if (panel.id && !trigger.hasAttribute('aria-controls')) trigger.setAttribute('aria-controls', panel.id);
  panel.hidden = true;
  const hadPopover = panel.getAttribute('popover');
  if (top) {
    topRule();
    // Manual: closing is going back into the trigger, and that is for this menu to do.
    panel.setAttribute('popover', 'manual');
    panel.setAttribute(TOP_ATTR, '');
  }
  /** In and out of the top layer; a panel that is not in the document has no layer to be in. */
  const lift = (up: boolean): void => {
    if (top) liftPanel(panel, up);
  };

  const reveal = createReveal(panel, {
    spring: options.spring,
    items: options.items,
    staggerItems: options.staggerItems,
    shadow: options.shadow,
    respectReducedMotion: options.respectReducedMotion,
    onShut: () => {
      follow(false);
      lift(false);
      panel.hidden = true;
      if (place) PANEL_PROPS.forEach((prop, i) => panel.style.setProperty(prop, saved[i] ?? ''));
    },
  });

  const focusables = (): HTMLElement[] =>
    Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0,
    );

  /** Put the panel beside its trigger, on the side where it fits. */
  const position = (): void => {
    panel.style.position = top ? 'fixed' : 'absolute';
    panel.style.right = panel.style.bottom = 'auto';
    panel.style.margin = '0';
    panel.style.left = '0px';
    panel.style.top = '0px';
    const t = trigger.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    let left: number;
    let y: number;
    if (sideways) {
      const room = window.innerWidth - t.right;
      let side = placement.startsWith('right') ? 'right' : 'left';
      if (side === 'right' && room < p.width + gap && t.left > room) side = 'left';
      else if (side === 'left' && t.left < p.width + gap && room > t.left) side = 'right';
      left = side === 'right' ? t.right + gap : t.left - gap - p.width;
      y = Math.min(t.top, Math.max(0, window.innerHeight - p.height));
    } else {
      let [side, align] = placement.split('-') as ['bottom' | 'top', 'start' | 'end'];
      const below = window.innerHeight - t.bottom;
      if (side === 'bottom' && below < p.height + gap && t.top > below) side = 'top';
      else if (side === 'top' && t.top < p.height + gap && below > t.top) side = 'bottom';
      if (align === 'start' && t.left + p.width > window.innerWidth && t.right - p.width >= 0) align = 'end';
      else if (align === 'end' && t.right - p.width < 0 && t.left + p.width <= window.innerWidth) align = 'start';
      left = align === 'start' ? t.left : t.right - p.width;
      y = side === 'bottom' ? t.bottom + gap : t.top - gap - p.height;
    }
    // `p` is where left: 0, top: 0 puts it: the rest is the way from there.
    panel.style.left = `${(left - p.left).toFixed(1)}px`;
    panel.style.top = `${(y - p.top).toFixed(1)}px`;
  };

  // Fixed to the window, the panel does not travel with what scrolls under it: it is put beside its trigger again.
  let following = false;
  let due = 0;
  const onMoved = (): void => {
    if (due) return;
    due = requestAnimationFrame(() => {
      due = 0;
      if (!panel.hidden) position();
    });
  };
  const follow = (on: boolean): void => {
    if (!top || on === following) return;
    following = on;
    if (on) {
      window.addEventListener('scroll', onMoved, true);
      window.addEventListener('resize', onMoved);
    } else {
      window.removeEventListener('scroll', onMoved, true);
      window.removeEventListener('resize', onMoved);
      cancelAnimationFrame(due);
      due = 0;
    }
  };

  const open = (): void => {
    if (isOpen) return;
    isOpen = true;
    trigger.setAttribute('aria-expanded', 'true');
    const fresh = panel.hidden;
    if (fresh) {
      panel.hidden = false;
      lift(true);
      if (place) position();
      follow(true);
    }
    reveal.open(trigger, fresh);
    options.onOpenChange?.(true);
  };

  const close = (): void => {
    if (!isOpen) return;
    for (const child of children) child.close();
    isOpen = false;
    trigger.setAttribute('aria-expanded', 'false');
    if (panel.contains(document.activeElement)) trigger.focus();
    reveal.close(trigger);
    options.onOpenChange?.(false);
  };

  const owns = (target: Node): boolean =>
    panel.contains(target) ||
    trigger.contains(target) ||
    Array.from(children).some((child) => families.get(child)?.owns(target));

  let hover = 0;
  let typed = '';
  let typing = 0;

  // A submenu opens on hover too: a click on its item must not shut what hovering just opened.
  const onTrigger = (): void => (isOpen && !parent ? close() : open());
  const onTriggerEnter = (e: PointerEvent): void => {
    if (!parent || e.pointerType !== 'mouse') return;
    clearTimeout(hover);
    hover = window.setTimeout(open, HOVER_MS);
  };
  const onTriggerLeave = (): void => clearTimeout(hover);
  const onTriggerKey = (e: KeyboardEvent): void => {
    const into = sideways ? (placement.startsWith('right') ? 'ArrowRight' : 'ArrowLeft') : 'ArrowDown';
    if (e.key !== into && !(e.key === 'ArrowUp' && !sideways)) return;
    e.preventDefault();
    e.stopPropagation();
    open();
    const all = focusables();
    (e.key === 'ArrowUp' ? all[all.length - 1] : all[0])?.focus();
  };
  const onPanelKey = (e: KeyboardEvent): void => {
    const all = focusables();
    const index = all.indexOf(document.activeElement as HTMLElement);
    const go = (to: number): void => {
      e.preventDefault();
      e.stopPropagation();
      all[(to + all.length) % all.length]?.focus();
    };
    const back = placement.startsWith('right') ? 'ArrowLeft' : 'ArrowRight';
    if (e.key === 'ArrowDown') go(index + 1);
    else if (e.key === 'ArrowUp') go(index - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
    else if (parent && sideways && e.key === back) {
      e.preventDefault();
      e.stopPropagation();
      close();
      trigger.focus();
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Typing goes to the next item that starts with what has been typed.
      clearTimeout(typing);
      typed += e.key.toLowerCase();
      typing = window.setTimeout(() => {
        typed = '';
      }, TYPE_MS);
      const from = typed.length === 1 ? index + 1 : Math.max(0, index);
      const order = [...all.slice(from), ...all.slice(0, from)];
      const found = order.find((el) => (el.textContent ?? '').trim().toLowerCase().startsWith(typed));
      if (found) {
        e.stopPropagation();
        found.focus();
      }
    }
  };
  const onPanelClick = (e: MouseEvent): void => {
    const item = (e.target as Element | null)?.closest(ITEM);
    if (!item || !panel.contains(item)) return;
    // An item that opens another menu is not a choice.
    if (Array.from(children).some((child) => families.get(child)?.trigger === item)) return;
    if (!closeOnSelect) return;
    close();
    // A choice in a submenu closes the menus it hangs from too.
    parent?.close();
  };
  const onPanelOver = (e: PointerEvent): void => {
    const item = (e.target as Element | null)?.closest(ITEM);
    if (!item || e.pointerType !== 'mouse') return;
    // The pointer moved on to another item: the submenu of the one it left closes.
    for (const child of children) {
      const family = families.get(child);
      if (child.isOpen && family && family.trigger !== item) child.close();
    }
  };
  const onDocumentDown = (e: PointerEvent): void => {
    if (!isOpen) return;
    const target = e.target as Node | null;
    if (target && owns(target)) return;
    close();
  };
  const onDocumentKey = (e: KeyboardEvent): void => {
    if (isOpen && e.key === 'Escape') {
      close();
      trigger.focus();
    }
  };

  trigger.addEventListener('click', onTrigger);
  trigger.addEventListener('keydown', onTriggerKey);
  trigger.addEventListener('pointerenter', onTriggerEnter);
  trigger.addEventListener('pointerleave', onTriggerLeave);
  panel.addEventListener('keydown', onPanelKey);
  panel.addEventListener('click', onPanelClick);
  panel.addEventListener('pointerover', onPanelOver);
  document.addEventListener('pointerdown', onDocumentDown);
  document.addEventListener('keydown', onDocumentKey);

  const handle: MenuHandle = {
    get isOpen() {
      return isOpen;
    },
    open,
    close,
    toggle: onTrigger,
    destroy() {
      clearTimeout(hover);
      clearTimeout(typing);
      reveal.destroy();
      follow(false);
      lift(false);
      if (top) {
        panel.removeAttribute(TOP_ATTR);
        if (hadPopover === null) panel.removeAttribute('popover');
        else panel.setAttribute('popover', hadPopover);
      }
      if (parent) families.get(parent)?.children.delete(handle);
      trigger.removeEventListener('click', onTrigger);
      trigger.removeEventListener('keydown', onTriggerKey);
      trigger.removeEventListener('pointerenter', onTriggerEnter);
      trigger.removeEventListener('pointerleave', onTriggerLeave);
      panel.removeEventListener('keydown', onPanelKey);
      panel.removeEventListener('click', onPanelClick);
      panel.removeEventListener('pointerover', onPanelOver);
      document.removeEventListener('pointerdown', onDocumentDown);
      document.removeEventListener('keydown', onDocumentKey);
      PANEL_PROPS.forEach((prop, i) => panel.style.setProperty(prop, saved[i] ?? ''));
      trigger.removeAttribute('aria-expanded');
    },
  };
  families.set(handle, { trigger, panel, children, owns });
  if (parent) families.get(parent)?.children.add(handle);
  return handle;
}
