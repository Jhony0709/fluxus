import { useEffect, useRef, type ComponentPropsWithoutRef, type CSSProperties, type ElementType, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Swap, usePress } from '@fluxus-ui/react/base';
import type { PressOptions } from '@fluxus-ui/core/base';
import { attachProgress } from '../atoms/attach';
import { Spinner } from '../markup';

const join = (...names: (string | undefined)[]): string => names.filter(Boolean).join(' ');

export type ButtonProps<T extends ElementType = 'button'> = {
  /** Element or component to render: a button (default) or a link. */
  as?: T;
  /** Default: 'secondary'. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  /** Default: 'md'. */
  size?: 'sm' | 'md' | 'lg';
  /** Busy: the label hands over to a spinner, the click is ignored and the button keeps its focus and its name. */
  loading?: boolean;
  /** Before the label, hidden from a screen reader. */
  icon?: ReactNode;
  /** After the label, hidden from a screen reader. */
  iconEnd?: ReactNode;
  /** The press; false leaves it out. */
  press?: PressOptions | false;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/** A button that sinks under the finger and comes back on a spring. */
export function Button<T extends ElementType = 'button'>(props: ButtonProps<T>) {
  const { as, variant = 'secondary', size = 'md', loading, icon, iconEnd, press, className, children, onClick, ...rest } =
    props as ButtonProps<'button'>;
  const Tag: ElementType = as ?? 'button';
  const ref = usePress<HTMLElement>({ ...(press || {}), enabled: press !== false });
  const busy = loading === true;
  const label =
    loading === undefined ? (
      <span className="fx-button__label">{children}</span>
    ) : (
      <Swap className="fx-button__label">
        {busy ? (
          <>
            <Spinner />
            <span className="fx-visually-hidden">{children}</span>
          </>
        ) : (
          children
        )}
      </Swap>
    );
  return (
    <Tag
      {...((as as ElementType) === undefined || (as as ElementType) === 'button' ? { type: 'button' } : {})}
      {...rest}
      ref={ref as RefObject<HTMLButtonElement>}
      className={join('fx-button', className)}
      data-variant={variant}
      data-size={size}
      aria-busy={busy || undefined}
      aria-disabled={busy || rest['aria-disabled'] || undefined}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    >
      {icon != null && icon !== false && (
        <span className="fx-button__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {label}
      {iconEnd != null && iconEnd !== false && (
        <span className="fx-button__icon" aria-hidden="true">
          {iconEnd}
        </span>
      )}
    </Tag>
  );
}

export type IconButtonProps<T extends ElementType = 'button'> = Omit<ButtonProps<T>, 'icon' | 'iconEnd' | 'children'> & {
  /** Its name: what it does, for a screen reader and as a tooltip of the system. */
  label: string;
  /** The icon. */
  children: ReactNode;
};

/** A button that is only an icon. Its name is `label`. */
export function IconButton<T extends ElementType = 'button'>({ label, children, ...rest }: IconButtonProps<T>) {
  const props = { ...rest, 'aria-label': label, title: label, 'data-icon-only': '' } as unknown as ButtonProps<T>;
  return <Button {...props}>{children}</Button>;
}

export interface ProgressProps extends Omit<ComponentPropsWithoutRef<'div'>, 'children'> {
  /** Between `min` and `max`. */
  value: number;
  /** Default: 0. */
  min?: number;
  /** Default: 100. */
  max?: number;
  /** What it measures, for a screen reader. */
  label: string;
}

/** How far something has got. The server paints the value; a new one is reached on a spring. */
export function Progress({ value, min = 0, max = 100, label, className, style, ...rest }: ProgressProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Written once, by the server: from then on the spring writes it, and React must not.
  const first = useRef(max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0).current;
  useEffect(() => {
    if (!ref.current) return;
    const progress = attachProgress(ref.current);
    return () => progress.destroy();
  }, []);
  return (
    <div
      ref={ref}
      className={join('fx-progress', className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      style={{ '--fx-progress': first, ...style } as CSSProperties}
      {...rest}
    >
      <span className="fx-progress__bar" />
    </div>
  );
}
