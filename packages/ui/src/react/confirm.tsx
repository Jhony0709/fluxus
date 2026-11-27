import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react';
import { preloadCells, useCellLayout } from '@fluxus-ui/react/lazy';
import { Button, type ButtonProps } from './atoms';

export interface ConfirmButtonProps {
  /** What the button says. */
  children: ReactNode;
  /** What the half that confirms says. */
  confirm: ReactNode;
  /** What the other half says. Default: 'Cancel'. */
  cancel?: ReactNode;
  /** Called only by the half that confirms. */
  onConfirm: () => void;
  /** The button's icon; the half that confirms takes the same one, flying from one to the other. */
  icon?: ReactNode;
  /** Default: 'secondary'. */
  variant?: ButtonProps['variant'];
  /** Default: 'primary'; 'danger' to delete. */
  confirmVariant?: ButtonProps['variant'];
  /** Default: 'md'. */
  size?: ButtonProps['size'];
  disabled?: boolean;
  /** Ms without the pointer over it or the focus in it until it fuses back. Default: 8000; 0, never. */
  timeout?: number;
  className?: string;
}

/** A button that asks before it acts: it divides into «confirm» and «cancel» as a cell does, and fuses back (SPEC §14.39). */
export function ConfirmButton(props: ConfirmButtonProps) {
  const { children, confirm, cancel = 'Cancel', onConfirm, icon, variant, confirmVariant = 'primary', size, disabled, timeout = 8000, className } = props;
  const id = useId();
  const { ref, layoutTo } = useCellLayout<HTMLSpanElement>({ scheme: 'standard' });
  const [open, setOpen] = useState(false);
  const at = useRef(0);
  const back = useRef(false);
  const mark = isValidElement(icon) ? cloneElement(icon as ReactElement<Record<string, unknown>>, { 'data-fx-part': 'icon' }) : icon;

  const to = (next: boolean): void => {
    // The focus goes back to the button only if it was in here.
    back.current = !!ref.current?.contains(document.activeElement);
    at.current = Date.now();
    void layoutTo(() => setOpen(next));
  };

  useEffect(() => {
    if (!open || !timeout) return;
    // Time counts only while neither the pointer nor the focus is on it.
    let idle = 0;
    const tick = setInterval(() => {
      idle = ref.current?.matches(':hover, :focus-within') ? 0 : idle + 250;
      if (idle >= timeout) to(false);
    }, 250);
    return () => clearInterval(tick);
  }, [open]);

  const cell = (key: string, from: string, own: Partial<ButtonProps>, label: ReactNode) => (
    <Button key={key} data-fx-cell={id + key} data-fx-from={from} size={size} disabled={disabled} {...own}>
      {label}
    </Button>
  );

  return (
    <span
      ref={ref as RefObject<HTMLSpanElement>}
      className={className ? `fx-confirm ${className}` : 'fx-confirm'}
      onPointerEnter={preloadCells}
      onKeyDown={(e) => open && e.key === 'Escape' && to(false)}
    >
      {open
        ? [
            cell('yes', id + 'ask', {
              variant: confirmVariant,
              icon: mark,
              autoFocus: true,
              onClick: () => {
                // Born where the button was: the second click of a double click lands here.
                if (Date.now() - at.current < 400) return;
                to(false);
                onConfirm();
              },
            }, confirm),
            cell('no', id + 'ask', { onClick: () => to(false) }, cancel),
          ]
        : cell('ask', `${id}yes ${id}no`, { variant, icon: mark, autoFocus: back.current, onClick: () => to(true) }, children)}
    </span>
  );
}
