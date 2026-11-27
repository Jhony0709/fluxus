import { useEffect, useId, useRef, type ComponentPropsWithoutRef, type ElementType, type ReactNode, type RefObject } from 'react';
import { attachIndicator } from '@fluxus-ui/core/base';

export interface SegmentedItem {
  href: string;
  label: ReactNode;
  /** A number after the label, muted. */
  count?: number;
  current?: boolean;
}

export interface SegmentedProps extends Omit<ComponentPropsWithoutRef<'nav'>, 'children'> {
  /** Its name for a screen reader. */
  label: string;
  items: readonly SegmentedItem[];
  /** The component of a link, when it is not `<a>` (the one of your router). */
  link?: ElementType;
}

/** Links of which one is where the user is; a mark slides to it (SPEC §14.29). Not ARIA tabs: each one is a URL. */
export function Segmented({ label, items, link, className, ...rest }: SegmentedProps) {
  const Link: ElementType = link ?? 'a';
  const list = useRef<HTMLUListElement>(null) as RefObject<HTMLUListElement>;
  const part = useId();
  useEffect(() => {
    // A named part: when its cell moves, the layout carries the mark with the link it is on.
    const mark = Object.assign(document.createElement('span'), { ariaHidden: 'true' });
    Object.assign(mark.dataset, { fxIndicator: '', fxPart: `fx-seg${part}` });
    const ul = list.current!;
    ul.prepend(mark);
    const handle = attachIndicator(ul, { indicator: mark });
    return () => {
      handle.destroy();
      mark.remove();
    };
  }, []);
  return (
    <nav className={className ? `fx-segmented ${className}` : 'fx-segmented'} aria-label={label} {...rest}>
      <ul ref={list} className="fx-segmented__list" role="list">
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className="fx-segmented__link" aria-current={item.current ? 'page' : undefined}>
              {item.label}
              {item.count !== undefined && <span className="fx-segmented__count">{item.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
