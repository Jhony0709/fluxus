/**
 * Dialog — a modal that is born from what opened it.
 *
 * A native `<dialog>`, so the focus trap, Escape, the inert page behind it
 * and the top layer are the browser's. What Fluxus adds is the way in and
 * out: the trigger becomes the dialog and the dialog goes back into it (see
 * `grow.ts`), and `--fx-open` (0 → 1) goes with it for the backdrop.
 */

import { createGrow } from './grow';
import type { SpringConfig, SpringPreset } from './tokens';

export interface DialogOptions {
  /** Spring preset or config of the opening. Default: 'smooth'. */
  spring?: SpringPreset | Partial<SpringConfig>;
  /** Close on a click outside the dialog's box. Default: true. */
  closeOnBackdrop?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
}

export interface DialogHandle {
  readonly isOpen: boolean;
  open(): void;
  close(): void;
  destroy(): void;
}

export function attachDialog(
  trigger: HTMLElement,
  dialog: HTMLDialogElement,
  options: DialogOptions = {},
): DialogHandle {
  if (typeof dialog.showModal !== 'function') throw new Error('attachDialog: it needs a <dialog> element');
  const closeOnBackdrop = options.closeOnBackdrop ?? true;
  let isOpen = false;

  trigger.setAttribute('aria-expanded', 'false');
  if (!trigger.hasAttribute('aria-haspopup')) trigger.setAttribute('aria-haspopup', 'dialog');

  const grow = createGrow(dialog, {
    spring: options.spring,
    respectReducedMotion: options.respectReducedMotion,
    onProgress: (at) => dialog.style.setProperty('--fx-open', at.toFixed(3)),
    onShut: () => {
      if (dialog.open) dialog.close();
      dialog.style.removeProperty('--fx-open');
    },
  });

  const open = (): void => {
    if (isOpen) return;
    isOpen = true;
    trigger.setAttribute('aria-expanded', 'true');
    const fresh = !dialog.open;
    if (fresh) {
      dialog.style.setProperty('--fx-open', '0');
      dialog.showModal();
    }
    grow.open(trigger, fresh);
    options.onOpenChange?.(true);
  };

  const close = (): void => {
    if (!isOpen) return;
    isOpen = false;
    trigger.setAttribute('aria-expanded', 'false');
    grow.close(trigger);
    options.onOpenChange?.(false);
  };

  const onTrigger = (): void => open();
  // Escape: the browser would shut it at once; it goes back the way it came instead.
  const onCancel = (e: Event): void => {
    e.preventDefault();
    close();
  };
  const onClick = (e: MouseEvent): void => {
    const target = e.target as Element | null;
    if (target?.closest('[data-fx-close]')) {
      close();
      return;
    }
    if (!closeOnBackdrop || target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
    if (!inside) close();
  };
  // Closed by something else (a form with method="dialog"): the state follows.
  const onClosed = (): void => {
    if (!isOpen) return;
    isOpen = false;
    trigger.setAttribute('aria-expanded', 'false');
    grow.destroy();
    dialog.style.removeProperty('--fx-open');
    options.onOpenChange?.(false);
  };

  trigger.addEventListener('click', onTrigger);
  dialog.addEventListener('cancel', onCancel);
  dialog.addEventListener('click', onClick);
  dialog.addEventListener('close', onClosed);

  return {
    get isOpen() {
      return isOpen;
    },
    open,
    close,
    destroy() {
      grow.destroy();
      trigger.removeEventListener('click', onTrigger);
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('click', onClick);
      dialog.removeEventListener('close', onClosed);
      dialog.style.removeProperty('--fx-open');
      trigger.removeAttribute('aria-expanded');
    },
  };
}
