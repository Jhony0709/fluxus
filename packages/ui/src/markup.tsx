/**
 * What is only markup: a server component renders it and sends no JavaScript.
 * Layout primitives set the space between what they hold; an item of
 * navigation and the breadcrumbs are a link and a list.
 */
import { Fragment, useId, type ComponentPropsWithoutRef, type CSSProperties, type ElementType, type ReactNode } from 'react';

type Props<T extends ElementType> = {
  /** Element or component to render. Default: 'div'. */
  as?: T;
  /** The space between its children, as any CSS length or token. */
  gap?: string;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

const primitive = (name: string, property: string) =>
  function Primitive<T extends ElementType = 'div'>(props: Props<T>) {
    const { as, gap, className, style, ...rest } = props as Props<'div'>;
    const Tag: ElementType = as ?? 'div';
    const set = gap === undefined ? style : ({ ...style, [property]: gap } as CSSProperties);
    return <Tag className={className ? `${name} ${className}` : name} style={set} {...rest} />;
  };

/** One thing under another. */
export const Stack = primitive('fx-stack', '--fx-stack-gap');
/** Things in a row that wrap. */
export const Cluster = primitive('fx-cluster', '--fx-cluster-gap');
/** Two parts side by side while there is room, one under the other when there is not. */
export const Split = primitive('fx-split', '--fx-split-gap');

const join = (...names: (string | undefined)[]): string => names.filter(Boolean).join(' ');

export type NavItemProps<T extends ElementType = 'a'> = {
  /** Element or component to render: a link (default) or a button. */
  as?: T;
  /** Drawn before the label and hidden from a screen reader. A rail that folds needs it: it is what stays. */
  icon?: ReactNode;
  /** It is where the user is: marked with `aria-current="page"`. */
  current?: boolean;
  /** The label. It is the accessible name, also when folding cuts it off. */
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/** One destination of a `<Nav>`. Icon and label are named parts: they travel when the bar changes shape. */
export function NavItem<T extends ElementType = 'a'>(props: NavItemProps<T>) {
  const { as, icon, current, children, className, ...rest } = props as NavItemProps<'a'>;
  const Tag: ElementType = as ?? 'a';
  const id = useId();
  return (
    <li>
      <Tag
        className={join('fx-nav-item', className)}
        aria-current={current ? 'page' : undefined}
        {...((as as ElementType) === 'button' ? { type: 'button' } : {})}
        {...rest}
      >
        {icon != null && icon !== false && (
          <span className="fx-nav-item__icon" data-fx-part={`${id}icon`} aria-hidden="true">
            {icon}
          </span>
        )}
        <span className="fx-nav-item__label" data-fx-part={`${id}label`}>
          {children}
        </span>
      </Tag>
    </li>
  );
}

export interface Crumb {
  label: ReactNode;
  /** Where it leads. The last one, where the user is, needs none. */
  href?: string;
}

export interface BreadcrumbsProps extends Omit<ComponentPropsWithoutRef<'nav'>, 'children'> {
  /** From the root to where the user is. */
  items: readonly Crumb[];
  /** Its name for a screen reader. Default: 'Breadcrumb'. */
  label?: string;
  /** The component of a link, when it is not `<a>` (the one of your router). */
  link?: ElementType;
}

/** Where the user is, as the path that leads there. The last item is the current page and is not a link. */
export function Breadcrumbs({ items, label = 'Breadcrumb', link, className, ...rest }: BreadcrumbsProps) {
  const Link: ElementType = link ?? 'a';
  return (
    <nav className={join('fx-crumbs', className)} aria-label={label} {...rest}>
      <ol className="fx-crumbs__list">
        {items.map((item, i) => (
          <li key={i}>
            {i === items.length - 1 || item.href === undefined ? (
              <span aria-current={i === items.length - 1 ? 'page' : undefined}>{item.label}</span>
            ) : (
              <Link href={item.href}>{item.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export type IconProps = {
  /** Its name for a screen reader, when it says something no text next to it says. Without it, it is hidden from one. */
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  /** The SVG. */
  children: ReactNode;
} & Omit<ComponentPropsWithoutRef<'span'>, 'children'>;

/** An icon: an SVG in a box of the size of the icons of the theme. */
export function Icon({ label, size, className, children, ...rest }: IconProps) {
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  return (
    <span className={join('fx-icon', className)} data-size={size} {...a11y} {...rest}>
      {children}
    </span>
  );
}

/**
 * An `Icon` bound to the icons of an application: `const Icon = createIcons({ inbox: <svg … /> })`,
 * then `<Icon name="inbox" />`. There is no registry to fill: it works on the server and in the browser.
 */
export function createIcons<N extends string>(icons: Readonly<Record<N, ReactNode>>) {
  return function NamedIcon({ name, ...rest }: Omit<IconProps, 'children'> & { name: N }) {
    return <Icon {...rest}>{icons[name]}</Icon>;
  };
}

export type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info';

export type BadgeProps = {
  tone?: Tone;
  /** A dot of the colour of the tone before the text. */
  dot?: boolean;
  /** 'tint' (default): background and text of the tone. 'dot': the tone only in the dot, the text neutral. */
  look?: 'tint' | 'dot';
  /** What it says. For a value that changes, wrap it in `<Swap>`: the old one leaves and the new one arrives. */
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<'span'>, 'children'>;

/** A short label of state. Its tone is a pair of colours the theme validator checks. */
export function Badge({ tone = 'neutral', dot = false, look = 'tint', className, children, ...rest }: BadgeProps) {
  return (
    <span className={join('fx-badge', className)} data-tone={tone} data-dot={dot ? '' : undefined} data-look={look === 'dot' ? 'dot' : undefined} {...rest}>
      {children}
    </span>
  );
}

export type SpinnerProps = {
  /** What is loading, for a screen reader. Without it the spinner is decoration and is hidden from one. */
  label?: string;
  /** Default: the size of the text around it. */
  size?: 'sm' | 'md' | 'lg';
} & Omit<ComponentPropsWithoutRef<'span'>, 'children'>;

/** Something is loading. Where there is a layout to show, a skeleton instead (SPEC §12). */
export function Spinner({ label, size, className, ...rest }: SpinnerProps) {
  const a11y = label ? { role: 'status', 'aria-label': label } : { 'aria-hidden': true as const };
  return <span className={join('fx-spinner', className)} data-size={size} {...a11y} {...rest} />;
}

/* ---- Content (SPEC §14.26) ---- */

export type CardProps<T extends ElementType = 'div'> = {
  /** Element or component to render. Default: 'div'. To make it a cell: `<Cell as={Card} id="…">`. */
  as?: T;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/** A surface. It is not a button: what is pressed is a link (`LinkCard`) or a button inside. */
export function Card<T extends ElementType = 'div'>(props: CardProps<T>) {
  const { as, className, ...rest } = props as CardProps<'div'>;
  const Tag: ElementType = as ?? 'div';
  return <Tag className={join('fx-card', className)} {...rest} />;
}

export type EmptyStateProps = {
  title: ReactNode;
  /** Default: 'h3'. */
  titleAs?: ElementType;
  /** What to do about it. */
  children?: ReactNode;
  /** Decoration, hidden from a screen reader. */
  icon?: ReactNode;
  /** A button or a link that does it. */
  action?: ReactNode;
} & Omit<ComponentPropsWithoutRef<'div'>, 'title' | 'children'>;

/** Nothing here yet. Inside a container of cells it comes and goes as one (SPEC §14.26). */
export function EmptyState({ title, titleAs, children, icon, action, className, ...rest }: EmptyStateProps) {
  const Title: ElementType = titleAs ?? 'h3';
  return (
    <div className={join('fx-empty', className)} {...rest}>
      {icon != null && icon !== false && (
        <span className="fx-empty__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <Title className="fx-empty__title">{title}</Title>
      {children != null && children !== false && <div className="fx-empty__body">{children}</div>}
      {action != null && action !== false && <div className="fx-empty__action">{action}</div>}
    </div>
  );
}

export type DataRowProps<T extends ElementType = 'a'> = {
  /** Its cell: the same id wherever the row is, in this list, another or another screen. */
  id: string;
  /** Cells it comes from (SPEC §8.2). */
  from?: string | string[];
  title: ReactNode;
  /** Where its title leads: the title is a link that covers the row. */
  href?: string;
  /** The link of a router, given `href`. Default: 'a'. */
  as?: T;
  /** Before the title: a dot of state, a key. */
  lead?: ReactNode;
  /** After the title, muted. */
  meta?: ReactNode;
  /** Buttons over the row, beside its link. */
  actions?: ReactNode;
  /** The one shown in the detail, or the page it leads to: `aria-current` on its link. */
  current?: boolean | 'page' | 'true';
  muted?: boolean;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'id' | 'title' | 'children' | 'href'>;

/** A row of a `DataList`. Its title is a named part: it travels when the row becomes something else. */
export function DataRow<T extends ElementType = 'a'>(props: DataRowProps<T>) {
  const { id, from, title, href, as, lead, meta, actions, current, muted, className, ...rest } = props as DataRowProps<'a'>;
  const Link: ElementType = as ?? 'a';
  const now = current === true ? 'true' : current || undefined;
  return (
    <li
      className={join('fx-row', className)}
      data-fx-cell={id}
      data-fx-from={Array.isArray(from) ? from.join(' ') : from}
      data-muted={muted ? '' : undefined}
    >
      {lead != null && lead !== false && <span className="fx-row__lead">{lead}</span>}
      {href !== undefined ? (
        <Link {...rest} href={href} className="fx-row__title fx-row__link" data-fx-part="title" aria-current={now}>
          {title}
        </Link>
      ) : (
        <span className="fx-row__title" data-fx-part="title">
          {title}
        </span>
      )}
      {meta != null && meta !== false && <span className="fx-row__meta">{meta}</span>}
      {actions != null && actions !== false && <span className="fx-row__actions">{actions}</span>}
    </li>
  );
}

export type MessageProps = {
  /** Default: 'neutral'. */
  tone?: Exclude<Tone, 'accent'>;
  title?: ReactNode;
  /** A button or a link after the text. */
  action?: ReactNode;
  /** Raw text, an API error: a `<pre>` that scrolls instead of widening its column. */
  mono?: boolean;
  /** Said by a screen reader: 'alert' if it is danger, 'status' otherwise. Default: true. */
  live?: boolean;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<'div'>, 'title' | 'children'>;

/** A notice in its place, not floating as a toast does (SPEC §14.42). */
export function Message({ tone = 'neutral', title, action, mono = false, live = true, className, children, ...rest }: MessageProps) {
  const Body = mono ? 'pre' : 'div';
  return (
    <div className={join('fx-message', className)} data-tone={tone} role={live ? (tone === 'danger' ? 'alert' : 'status') : undefined} {...rest}>
      <span className="fx-message__tone" aria-hidden="true" />
      <div className="fx-message__text">
        {title !== undefined && <p className="fx-message__title">{title}</p>}
        {children !== undefined && <Body className="fx-message__body">{children}</Body>}
      </div>
      {action !== undefined && <div className="fx-message__action">{action}</div>}
    </div>
  );
}

const TONES = ['accent', 'info', 'success', 'warning', 'danger'] as const;

export type AvatarProps = {
  /** Gives the initials and the colour: the same name, the same colour. */
  name: string;
  /** A picture over the initials. */
  src?: string;
  /** Default: 'md'. */
  size?: 'sm' | 'md' | 'lg';
  /** Its name for a screen reader; without it, it is decoration (the name is written beside it). */
  label?: string;
  className?: string;
};

/** Initials, or a picture, in a circle (SPEC §14.42). */
export function Avatar({ name, src, size = 'md', label, className }: AvatarProps) {
  // A separator («Ana · admin») is not a word.
  const words = name.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2);
  const initials = words.map((w) => Array.from(w)[0] ?? '').join('').toUpperCase();
  const tone = TONES[Array.from(name).reduce((sum, c) => sum + (c.codePointAt(0) ?? 0), 0) % TONES.length];
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  return (
    <span className={join('fx-avatar', className)} data-size={size} data-tone={tone} {...a11y}>
      {initials}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src !== undefined && <img className="fx-avatar__img" src={src} alt="" />}
    </span>
  );
}

export type TagProps<T extends ElementType = 'span'> = {
  /** 'span' (default), 'code', 'mark', 'button' or a component. */
  as?: T;
  /** Default: 'neutral'. */
  tone?: 'neutral' | 'accent';
  /** Monospaced: a key, a variable. */
  mono?: boolean;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/** A chip: a key, a variable, a label. A state is a Badge (SPEC §14.43). */
export function Tag<T extends ElementType = 'span'>(props: TagProps<T>) {
  const { as, tone = 'neutral', mono = false, className, ...rest } = props as TagProps<'span'>;
  const Element: ElementType = as ?? 'span';
  return (
    <Element
      className={join('fx-tag', className)}
      data-tone={tone}
      data-mono={mono ? '' : undefined}
      {...((as as ElementType) === 'button' ? { type: 'button' } : {})}
      {...rest}
    />
  );
}

export interface Description {
  term: ReactNode;
  value: ReactNode;
  /** Default: its place in the list. */
  key?: string;
}

export type DescriptionListProps = {
  /** What is falsy is left out: `cond && { term, value }` works whatever `cond` is. */
  items: readonly (Description | false | null | undefined | '' | 0)[];
  /** 'columns' (default): term and value side by side, one under the other when it is narrow. */
  layout?: 'columns' | 'stacked';
} & Omit<ComponentPropsWithoutRef<'dl'>, 'children'>;

/** Pairs of a term and its value (SPEC §14.43). */
export function DescriptionList({ items, layout = 'columns', className, ...rest }: DescriptionListProps) {
  return (
    <dl className={join('fx-dl', className)} data-layout={layout} {...rest}>
      {items.map((item, i) =>
        // A 0 must not be painted as one.
        item ? (
          <Fragment key={item.key ?? i}>
            <dt>{item.term}</dt>
            <dd>{item.value}</dd>
          </Fragment>
        ) : null,
      )}
    </dl>
  );
}

export type StatProps = {
  label: ReactNode;
  /** A number, or a Counter of @fluxus-ui/react when it has to roll. */
  value: ReactNode;
  hint?: ReactNode;
  /** 'accent' when the figure asks for attention. Default: 'neutral'. */
  tone?: 'neutral' | 'accent';
} & Omit<ComponentPropsWithoutRef<'div'>, 'children'>;

/** A figure with its label (SPEC §14.43). */
export function Stat({ label, value, hint, tone = 'neutral', className, ...rest }: StatProps) {
  return (
    <div className={join('fx-stat', className)} data-tone={tone} {...rest}>
      <span className="fx-stat__label">{label}</span>
      <span className="fx-stat__value">{value}</span>
      {hint !== undefined && <span className="fx-stat__hint">{hint}</span>}
    </div>
  );
}
