import { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { useIndicator, useMorph } from '@fluxus-ui/react/base';
import type { PressOptions } from '@fluxus-ui/core/base';
import { sidebar } from '@fluxus-ui/icons';
import { Icon as LiveIcon } from '@fluxus-ui/icons/react';
import { attachNav, tabForKey } from '../nav/attach';
import { useLayout } from './provider';

const join = (...names: (string | undefined)[]): string => names.filter(Boolean).join(' ');

export interface NavProps extends ComponentPropsWithoutRef<'nav'> {
  /** Its name for a screen reader ("Main"). Two navigations on a page need different names. */
  label: string;
  /** A shape of its own. Without it, the one of the shell it is in. */
  shape?: 'rail' | 'top' | 'bottom';
  /** Before the items: a brand, a switcher. Not shown at the bottom. */
  start?: ReactNode;
  /** After the items: the account, the button that folds the rail. Not shown at the bottom. */
  end?: ReactNode;
  /** The press of every item; false leaves it out. */
  press?: PressOptions | false;
  /** The items: `<NavItem>`. */
  children?: ReactNode;
}

/**
 * The navigation of the application: a rail, a header or a bottom bar,
 * whichever the shell is. The mark of the current item slides to the next one.
 */
export function Nav({ label, shape, start, end, press, className, children, ...rest }: NavProps) {
  const ref = useRef<HTMLElement>(null);
  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    if (!ref.current) return;
    const nav = attachNav(ref.current, { press: pressRef.current });
    return () => nav.destroy();
  }, []);
  return (
    <nav ref={ref} className={join('fx-nav', className)} aria-label={label} data-fx-nav={shape} {...rest}>
      {start !== undefined && <div className="fx-nav__start">{start}</div>}
      <ul className="fx-nav__list" role="list">
        {children}
      </ul>
      {end !== undefined && <div className="fx-nav__end">{end}</div>}
    </nav>
  );
}

type Shaped = Omit<NavProps, 'shape'>;
/** A `<Nav>` that is a rail wherever it is. It folds with the cell that holds it. */
export const NavRail = (props: Shaped) => <Nav shape="rail" {...props} />;
/** A `<Nav>` that is a row wherever it is. */
export const TopBar = (props: Shaped) => <Nav shape="top" {...props} />;
/** A `<Nav>` that is a bottom bar wherever it is. */
export const BottomBar = (props: Shaped) => <Nav shape="bottom" {...props} />;

// The live `sidebar` of @fluxus-ui/icons: it reads aria-expanded and says if the bar is open (SPEC §14.37).
const SIDEBAR = <LiveIcon icon={sidebar} />;

export interface NavCollapseButtonProps extends Omit<ComponentPropsWithoutRef<'button'>, 'onClick' | 'type'> {
  /** What it says; the same folded and open, the state goes in `aria-expanded`. Default: 'Menu'. */
  children?: ReactNode;
  /** Default: the live `sidebar`. A drawing of its own that is not live is turned over when the bar is folded. */
  icon?: ReactNode;
}

/**
 * Folds and opens the rail. Folded is a layout the user keeps (`rail-compact`),
 * so it is a layout transition and it is saved with the rest. In a shell
 * without a rail it renders nothing.
 */
export function NavCollapseButton({ children = 'Menu', icon = SIDEBAR, className, ...rest }: NavCollapseButtonProps) {
  const { settings, setLayout } = useLayout();
  const id = useId();
  if (settings.shell !== 'rail' && settings.shell !== 'rail-compact') return null;
  const open = settings.shell === 'rail';
  return (
    <button
      type="button"
      className={join('fx-nav-item fx-nav-collapse', className)}
      aria-expanded={open}
      onClick={() => void setLayout({ shell: open ? 'rail-compact' : 'rail' })}
      {...rest}
    >
      <span className="fx-nav-item__icon" data-fx-part={`${id}icon`} aria-hidden="true">
        {icon}
      </span>
      <span className="fx-nav-item__label" data-fx-part={`${id}label`}>
        {children}
      </span>
    </button>
  );
}

export interface TabItem {
  id: string;
  label: ReactNode;
  content: ReactNode;
  disabled?: boolean;
}

export interface TabsProps extends Omit<ComponentPropsWithoutRef<'div'>, 'onChange' | 'defaultValue'> {
  items: readonly TabItem[];
  /** The name of the group for a screen reader. */
  label: string;
  /** The selected tab, when the parent keeps it. */
  value?: string;
  /** The tab selected at first, when it keeps it itself. Default: the first one. */
  defaultValue?: string;
  onChange?: (id: string) => void;
  /** Keep the panels that are not shown mounted. Default: false. */
  keep?: boolean;
}

/**
 * Tabs: the line slides to the selected one and the panel changes as one
 * container that takes its new size. Arrows, Home and End move between tabs.
 */
export function Tabs({ items, label, value, defaultValue, onChange, keep = false, className, ...rest }: TabsProps) {
  const base = useId();
  const [own, setOwn] = useState(defaultValue ?? items.find((item) => !item.disabled)?.id);
  const selected = value ?? own;
  const list = useIndicator<HTMLDivElement>({ axis: 'x' });
  const { ref: panels, morphTo } = useMorph<HTMLDivElement>();
  const tabId = (id: string): string => `${base}tab-${id}`;
  const panelId = (id: string): string => `${base}panel-${id}`;

  const select = (id: string, focus = false): void => {
    if (focus) document.getElementById(tabId(id))?.focus();
    if (id === selected) return;
    void morphTo(() => {
      setOwn(id);
      onChange?.(id);
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const enabled = items.filter((item) => !item.disabled);
    const at = enabled.findIndex((item) => tabId(item.id) === (event.target as HTMLElement).id);
    const to = at < 0 ? -1 : tabForKey(event.key, at, enabled.length, getComputedStyle(event.currentTarget).direction === 'rtl');
    const next = enabled[to];
    if (!next) return;
    event.preventDefault();
    select(next.id, true);
  };

  return (
    <div className={join('fx-tabs', className)} {...rest}>
      <div ref={list as RefObject<HTMLDivElement>} className="fx-tabs__list" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={tabId(item.id)}
            className="fx-tab"
            aria-selected={item.id === selected}
            aria-controls={panelId(item.id)}
            tabIndex={item.id === selected ? 0 : -1}
            disabled={item.disabled}
            onClick={() => select(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div ref={panels as RefObject<HTMLDivElement>} className="fx-tabs__panels">
        {items.map((item) => (
          <div
            key={item.id}
            role="tabpanel"
            id={panelId(item.id)}
            className="fx-tabs__panel"
            aria-labelledby={tabId(item.id)}
            tabIndex={0}
            hidden={item.id !== selected}
          >
            {item.id === selected || keep ? item.content : null}
          </div>
        ))}
      </div>
    </div>
  );
}
