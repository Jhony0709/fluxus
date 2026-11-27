import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ElementType,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  attachDialog,
  attachMenu,
  attachTooltip,
  type DialogHandle,
  type MenuHandle,
  type MenuPlacement,
  type TooltipHandle,
  type TooltipPlacement,
} from '@fluxus-ui/core/base';
import { useMorph } from '@fluxus-ui/react/base';
import { chevron } from '@fluxus-ui/icons';
import { Icon as LiveIcon } from '@fluxus-ui/icons/react';

const join = (...names: (string | false | undefined)[]): string => names.filter(Boolean).join(' ');

/**
 * A primitive of the core hooked to the first element of a `display: contents`
 * wrapper: the trigger is the author's element, and no component has to pass its ref on.
 */
function useAnchored<P extends HTMLElement, H extends { destroy(): void }>(
  attach: (trigger: HTMLElement, panel: P) => H,
  ready?: () => boolean,
): { anchor: RefObject<HTMLSpanElement>; panel: RefObject<P>; handle: RefObject<H | null> } {
  const anchor = useRef<HTMLSpanElement>(null) as RefObject<HTMLSpanElement>;
  const panel = useRef<P>(null) as RefObject<P>;
  const handle = useRef<H | null>(null);
  const attachRef = useRef(attach);
  attachRef.current = attach;
  useEffect(() => {
    let done = false;
    let tries = 0;
    const hook = (): void => {
      const trigger = anchor.current?.firstElementChild;
      if (done || !(trigger instanceof HTMLElement) || !panel.current) return;
      // A submenu waits for its parent, whose effect runs after its own.
      if (ready && !ready() && tries++ < 8) {
        queueMicrotask(hook);
        return;
      }
      handle.current = attachRef.current(trigger, panel.current);
    };
    hook();
    return () => {
      done = true;
      handle.current?.destroy();
      handle.current = null;
    };
  }, []);
  return { anchor, panel, handle };
}

/* ---- Tooltip ---- */

export interface TooltipProps {
  /** What it says. */
  content: ReactNode;
  /** What it explains: one element. */
  children: ReactElement;
  placement?: TooltipPlacement;
  delay?: number;
  /** False when it only repeats the trigger's name (SPEC §14.23). Default: true. */
  describes?: boolean;
  className?: string;
  id?: string;
}

/** A tooltip born from its trigger (`attachTooltip`). Options are read when it mounts. */
export function Tooltip({ content, children, placement, delay, describes, className, id }: TooltipProps) {
  const { anchor, panel } = useAnchored<HTMLDivElement, TooltipHandle>((trigger, tip) =>
    attachTooltip(trigger, tip, { placement, delay, describes }),
  );
  return (
    <>
      <span ref={anchor} className="fx-anchor">
        {children}
      </span>
      <div ref={panel} id={id} className={join('fx-tooltip', className)} role="tooltip" hidden>
        {content}
      </div>
    </>
  );
}

/* ---- Menu ---- */

const MenuParent = createContext<RefObject<MenuHandle | null> | null>(null);

export interface MenuProps {
  /** The element that opens it: a Button, an IconButton or, in a submenu, a MenuItem. */
  trigger: ReactElement;
  children: ReactNode;
  placement?: MenuPlacement;
  /** Name of the menu, for a screen reader. */
  label?: string;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

/** A panel born from its trigger (`attachMenu`). A Menu inside the panel of another is a submenu. */
export function Menu({ trigger, children, placement, label, className, onOpenChange }: MenuProps) {
  const parent = useContext(MenuParent);
  const changed = useRef(onOpenChange);
  changed.current = onOpenChange;
  const { anchor, panel, handle } = useAnchored<HTMLDivElement, MenuHandle>(
    (button, box) =>
      attachMenu(button, box, {
        placement,
        parent: parent?.current ?? undefined,
        items: '[role="menuitem"], [role="separator"]',
        onOpenChange: (open) => changed.current?.(open),
      }),
    parent ? () => parent.current !== null : undefined,
  );
  return (
    <>
      <span ref={anchor} className="fx-anchor">
        {trigger}
      </span>
      <div ref={panel} role="menu" aria-label={label} className={join('fx-menu', className)} hidden>
        <MenuParent.Provider value={handle}>{children}</MenuParent.Provider>
      </div>
    </>
  );
}

export type MenuItemProps<T extends ElementType = 'button'> = {
  /** A button (default) or a link. */
  as?: T;
  /** Before the label, hidden from a screen reader. */
  icon?: ReactNode;
  disabled?: boolean;
  /** When it is chosen; the menu closes. */
  onSelect?: () => void;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children' | 'onSelect' | 'disabled'>;

export function MenuItem<T extends ElementType = 'button'>(props: MenuItemProps<T>) {
  const { as, icon, disabled = false, onSelect, className, children, onClick, ...rest } = props as MenuItemProps<'button'>;
  const Tag: ElementType = as ?? 'button';
  const button = Tag === 'button';
  return (
    <Tag
      {...(button ? { type: 'button', disabled: disabled || undefined } : { 'aria-disabled': disabled || undefined })}
      {...rest}
      role="menuitem"
      tabIndex={-1}
      className={join('fx-menu__item', className)}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        if (disabled) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
        onSelect?.();
      }}
    >
      {icon != null && icon !== false && (
        <span className="fx-menu__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </Tag>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="fx-menu__separator" />;
}

/* ---- Dialog ---- */

export interface DialogProps {
  /** The element that opens it. */
  trigger: ReactElement;
  title: ReactNode;
  children?: ReactNode;
  /** The buttons; one with `data-fx-close` closes it. */
  actions?: ReactNode;
  closeOnBackdrop?: boolean;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

/** A modal born from its trigger (`attachDialog`), on a native `<dialog>`. */
export function Dialog({ trigger, title, children, actions, closeOnBackdrop, className, onOpenChange }: DialogProps) {
  const titleId = useId();
  const changed = useRef(onOpenChange);
  changed.current = onOpenChange;
  const { anchor, panel } = useAnchored<HTMLDialogElement, DialogHandle>((button, dialog) =>
    attachDialog(button, dialog, { closeOnBackdrop, onOpenChange: (open) => changed.current?.(open) }),
  );
  return (
    <>
      <span ref={anchor} className="fx-anchor">
        {trigger}
      </span>
      <dialog ref={panel} className={join('fx-dialog', className)} aria-labelledby={titleId}>
        <h2 className="fx-dialog__title" id={titleId}>
          {title}
        </h2>
        {children !== undefined && <div className="fx-dialog__body">{children}</div>}
        {actions !== undefined && <div className="fx-dialog__actions">{actions}</div>}
      </dialog>
    </>
  );
}

/* ---- Disclosure ---- */

export interface DisclosureProps {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  /** Controlled: change it in `onOpenChange`, which runs while the body is measured. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

/** A button that shows and hides a region; the body takes its height on a spring (`createMorph`). */
export function Disclosure({ summary, children, defaultOpen = false, open, onOpenChange, className }: DisclosureProps) {
  const [own, setOwn] = useState(defaultOpen);
  const isOpen = open ?? own;
  const region = useId();
  const { ref, morphTo } = useMorph<HTMLDivElement>({ staggerChildren: 30 });
  const toggle = (): void => {
    const next = !isOpen;
    void morphTo(() => {
      if (open === undefined) setOwn(next);
      onOpenChange?.(next);
    });
  };
  return (
    <div className={join('fx-disclosure', className)}>
      <button type="button" className="fx-disclosure__button" aria-expanded={isOpen} aria-controls={region} onClick={toggle}>
        <span className="fx-disclosure__icon" aria-hidden="true">
          <LiveIcon icon={chevron} />
        </span>
        <span>{summary}</span>
      </button>
      <div ref={ref as RefObject<HTMLDivElement>} className="fx-disclosure__body">
        <div id={region} hidden={!isOpen}>
          {children}
        </div>
      </div>
    </div>
  );
}
