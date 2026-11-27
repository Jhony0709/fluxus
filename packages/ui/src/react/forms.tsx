import {
  createContext,
  forwardRef,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { Switch as MotionSwitch, useSwap } from '@fluxus-ui/react/base';
import { attachCombobox, attachDatePicker, attachIndicator, attachSlider, type DatePickerHandle, type SliderHandle } from '@fluxus-ui/core/base';
import { chevron, iconMarkup, tick } from '@fluxus-ui/icons';
import { Icon as LiveIcon } from '@fluxus-ui/icons/react';

const join = (...names: (string | false | undefined)[]): string => names.filter(Boolean).join(' ');
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

interface Wiring {
  id?: string;
  describedBy?: string;
  invalid: boolean;
  required?: boolean;
  disabled?: boolean;
}
const FieldContext = createContext<Wiring | null>(null);

interface Wired {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: ComponentPropsWithoutRef<'input'>['aria-invalid'];
  required?: boolean;
  disabled?: boolean;
}
/** What the Field around a control gives it; the control's own props win. */
function useWiring<P extends Wired>(props: P): P {
  const field = useContext(FieldContext);
  if (!field) return props;
  return {
    ...props,
    id: props.id ?? field.id,
    'aria-describedby': join(field.describedBy, props['aria-describedby']) || undefined,
    'aria-invalid': props['aria-invalid'] ?? (field.invalid || undefined),
    required: props.required ?? field.required,
    disabled: props.disabled ?? field.disabled,
  };
}

function useMergedRef<T>(own: { current: T | null }, ref: Ref<T> | undefined): (el: T | null) => void {
  return useCallback(
    (el: T | null) => {
      own.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) (ref as { current: T | null }).current = el;
    },
    [own, ref],
  );
}

export type FieldTone = 'danger' | 'warning' | 'info';

export interface FieldMessage {
  text: ReactNode;
  /** Default: 'danger', which makes the control invalid. */
  tone?: FieldTone;
}

export interface FieldProps extends Omit<ComponentPropsWithoutRef<'div'>, 'children'> {
  label: ReactNode;
  hint?: ReactNode;
  /** One error: the same as `messages={[{ text: error }]}`, before the others. */
  error?: ReactNode;
  messages?: readonly FieldMessage[];
  /** Several controls: a fieldset with a legend, which carries the description. */
  group?: boolean;
  required?: boolean;
  disabled?: boolean;
  /** Default: whether a message is an error. */
  invalid?: boolean;
  /** The control's id. Default: the id of the control, when it is the only child and has one; else one of its own. */
  controlId?: string;
  children: ReactNode;
}

/**
 * A label, an optional hint, one control and its messages. The control gets
 * its id, its description and whether it is invalid; the messages relay as a
 * value (createSwap) and the field takes its new height on a spring.
 */
export function Field(props: FieldProps) {
  const { label, hint, error, messages = [], group = false, required, disabled, invalid, controlId, className, children, ...rest } = props;
  const auto = useId();
  // A control that brings its own id keeps it, and the label points to it.
  const own = isValidElement<{ id?: unknown }>(children) && typeof children.props.id === 'string' ? children.props.id : undefined;
  const control = controlId ?? own ?? `${auto}control`;
  const all: readonly FieldMessage[] = error !== undefined && error !== null && error !== false ? [{ text: error }, ...messages] : messages;
  const bad = invalid ?? all.some((m) => (m.tone ?? 'danger') === 'danger');
  const describedBy = join(hint !== undefined && `${auto}hint`, all.length > 0 && `${auto}messages`) || undefined;
  const list = useSwap<HTMLDivElement>({ direction: 'up' }) as RefObject<HTMLDivElement>;
  // In a group, `required` would make every box required: it stays with the app.
  const wiring: Wiring = group ? { invalid: bad } : { id: control, describedBy, invalid: bad, required, disabled };
  const body = (
    <>
      {group ? (
        <legend className="fx-field__label">{label}</legend>
      ) : (
        <label className="fx-field__label" htmlFor={control}>
          {label}
        </label>
      )}
      {hint !== undefined && (
        <div className="fx-field__hint" id={`${auto}hint`}>
          {hint}
        </div>
      )}
      <FieldContext.Provider value={wiring}>{children}</FieldContext.Provider>
      <div ref={list} className="fx-field__messages" id={`${auto}messages`}>
        <div data-fx-current="">
          {all.map((m, i) => (
            <div key={i} className="fx-field__message" data-tone={m.tone ?? 'danger'}>
              {m.text}
            </div>
          ))}
        </div>
      </div>
    </>
  );
  return group ? (
    <fieldset {...(rest as ComponentPropsWithoutRef<'fieldset'>)} className={join('fx-field', className)} aria-describedby={describedBy} disabled={disabled}>
      {body}
    </fieldset>
  ) : (
    <div {...rest} className={join('fx-field', className)}>
      {body}
    </div>
  );
}

type Size = 'sm' | 'md' | 'lg';

export interface InputProps extends Omit<ComponentPropsWithoutRef<'input'>, 'size'> {
  /** Default: 'md'. */
  size?: Size;
}
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ size = 'md', className, ...rest }, ref) {
  return <input {...useWiring(rest)} ref={ref} className={join('fx-input', className)} data-size={size} />;
});

export interface TextareaProps extends ComponentPropsWithoutRef<'textarea'> {
  size?: Size;
  /** Monospaced, for templates and code. */
  mono?: boolean;
}
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ size = 'md', mono = false, className, ...rest }, ref) {
  return <textarea {...useWiring(rest)} ref={ref} className={join('fx-input', className)} data-size={size} data-mono={mono ? '' : undefined} />;
});

export interface SelectProps extends Omit<ComponentPropsWithoutRef<'select'>, 'size'> {
  size?: Size;
}
const CHEVRON = { __html: iconMarkup(chevron) };
/** The native select with a look: its list is the system's (SPEC §14.20). `className` and `style` go to its box. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ size = 'md', className, style, children, ...rest }, ref) {
  return (
    <span className={join('fx-select', className)} style={style}>
      <select {...useWiring(rest)} ref={ref} className="fx-input" data-size={size}>
        {children}
      </select>
      <span className="fx-select__chevron" aria-hidden="true" dangerouslySetInnerHTML={CHEVRON} />
    </span>
  );
});

export interface CheckboxProps extends Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'size' | 'children'> {
  /** Neither on nor off: a dash. */
  indeterminate?: boolean;
  /** The visible label. Without it, name it with aria-label or a Field. */
  children?: ReactNode;
}
/** A native checkbox over a drawn box; its mark is the live `tick`, written and unwritten (SPEC §14.37). `className` and `style` go to the label. */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(props, ref) {
  const { indeterminate = false, children, className, style, checked, defaultChecked, onChange, ...rest } = props;
  const own = useRef<HTMLInputElement | null>(null);
  const [on, setOn] = useState(!!defaultChecked);
  const shown = checked ?? on;
  useIsoLayoutEffect(() => {
    if (own.current) own.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <label className={join('fx-checkbox', className)} style={style}>
      <input
        {...useWiring(rest)}
        ref={useMergedRef(own, ref)}
        type="checkbox"
        className="fx-checkbox__input"
        checked={checked}
        defaultChecked={defaultChecked}
        data-indeterminate={indeterminate ? '' : undefined}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          if (checked === undefined) setOn(event.target.checked);
          onChange?.(event);
        }}
      />
      <span className="fx-checkbox__box" aria-hidden="true">
        <LiveIcon icon={tick} state={indeterminate ? 'mixed' : shown ? undefined : 'off'} />
      </span>
      {children !== undefined && <span className="fx-checkbox__label">{children}</span>}
    </label>
  );
});

export interface SwitchProps extends Omit<ComponentPropsWithoutRef<'button'>, 'onChange' | 'children' | 'value' | 'role'> {
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (checked: boolean) => void;
  /** Default: 'md'. */
  size?: 'sm' | 'md';
  /** In a form: a hidden input with this name, there while it is on. */
  name?: string;
  /** Default: 'on'. */
  value?: string;
  required?: boolean;
  /** The visible label. Without it, name it with aria-label or a Field. */
  children?: ReactNode;
}
/** The core's switch (attachSwitch) with a look. With `children`, `className` and `style` go to the label. */
export function Switch(props: SwitchProps) {
  const { checked, defaultChecked = false, onChange, size = 'md', name, value = 'on', children, className, style, ...rest } = props;
  const [own, setOwn] = useState(defaultChecked);
  const on = checked ?? own;
  const { required: _required, ...wired } = useWiring(rest);
  const labelled = children !== undefined;
  const control = (
    <MotionSwitch
      {...wired}
      className={join('fx-switch', !labelled && className)}
      style={labelled ? undefined : style}
      data-size={size}
      checked={on}
      onChange={(next) => {
        if (checked === undefined) setOwn(next);
        onChange?.(next);
      }}
    />
  );
  const hidden = name !== undefined && on ? <input type="hidden" name={name} value={value} /> : null;
  return labelled ? (
    <label className={join('fx-switch-label', className)} style={style}>
      {control}
      <span>{children}</span>
      {hidden}
    </label>
  ) : (
    <>
      {control}
      {hidden}
    </>
  );
}

export interface RadioOption {
  value: string;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps {
  options: readonly RadioOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Default: one of its own. */
  name?: string;
  /** 'list' (default), or 'cards': boxes, for options with an image. */
  look?: 'list' | 'cards';
  required?: boolean;
  disabled?: boolean;
  className?: string;
}
/** Native radios with a look; one mark travels to the chosen one (attachIndicator, SPEC §14.42). In a Field, use `group`. */
export function RadioGroup({ options, value, defaultValue, onChange, name, look = 'list', required, disabled, className }: RadioGroupProps) {
  const field = useContext(FieldContext);
  const auto = useId();
  const [own, setOwn] = useState(defaultValue);
  const chosen = value ?? own;
  const box = useRef<HTMLDivElement>(null);
  const cards = look === 'cards';
  useEffect(() => {
    const el = box.current!;
    // With the engine here, the mark is the indicator; without it, CSS marks :checked.
    el.dataset.fxLive = '';
    const handle = attachIndicator(el);
    return () => {
      handle.destroy();
      delete el.dataset.fxLive;
    };
  }, []);
  return (
    <div ref={box} className={join('fx-radios', className)} data-look={look}>
      {options.map((o) => {
        const on = chosen === o.value ? '' : undefined;
        return (
          <label key={o.value} className="fx-radio" data-active={cards ? on : undefined}>
            <input
              type="radio"
              className="fx-radio__input"
              name={name ?? auto}
              value={o.value}
              checked={on === ''}
              required={required}
              disabled={disabled || o.disabled}
              aria-invalid={field?.invalid || undefined}
              onChange={() => {
                if (value === undefined) setOwn(o.value);
                onChange?.(o.value);
              }}
            />
            <span className="fx-radio__ring" data-active={cards ? undefined : on} aria-hidden="true" />
            <span className="fx-radio__text">
              {o.label}
              {o.hint !== undefined && <span className="fx-radio__hint">{o.hint}</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export interface FileDropProps extends Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'size' | 'children' | 'onChange'> {
  name: string;
  /** What the zone says. */
  label: ReactNode;
  hint?: ReactNode;
  /** What it says before the names it left out. Default: 'Not accepted:'. */
  refusedLabel?: ReactNode;
  onFiles?: (files: File[]) => void;
}

const kb = (n: number): string => (n < 1e6 ? `${Math.ceil(n / 1e3)} kB` : `${(n / 1e6).toFixed(1)} MB`);

/** The file input of a form over a zone a file can be dropped on; what does not fit `accept` is left out (SPEC §14.42). */
export function FileDrop({ label, hint, refusedLabel = 'Not accepted:', onFiles, className, style, ...rest }: FileDropProps) {
  const body = useSwap<HTMLSpanElement>({ direction: 'up' }) as RefObject<HTMLSpanElement>;
  const [files, setFiles] = useState<File[]>([]);
  const [left, setLeft] = useState<string[]>([]);
  const [over, setOver] = useState(false);
  const fits = (f: File): boolean =>
    !rest.accept ||
    rest.accept.split(',').some((a) => {
      const t = a.trim().toLowerCase();
      // 'image/*' is every image; 'image/png' only that one.
      return t[0] === '.' ? f.name.toLowerCase().endsWith(t) : f.type.startsWith(t.replace('*', ''));
    });
  return (
    // The input covers the zone: a click, a drop and the form are its own.
    <label className={join('fx-file', className)} style={style} data-over={over ? '' : undefined} onDragEnter={() => setOver(true)} onDragLeave={() => setOver(false)} onDrop={() => setOver(false)}>
      <input
        {...useWiring(rest)}
        type="file"
        className="fx-file__input"
        onChange={(e) => {
          const all = Array.from(e.target.files ?? []);
          const kept = all.filter(fits).slice(0, rest.multiple ? undefined : 1);
          // What it holds is what the form sends.
          const held = new DataTransfer();
          kept.forEach((f) => held.items.add(f));
          e.target.files = held.files;
          setFiles(kept);
          setLeft(all.filter((f) => !fits(f)).map((f) => f.name));
          onFiles?.(kept);
        }}
      />
      <span ref={body} className="fx-file__body">
        <span data-fx-current="">
          {files.length > 0
            ? files.map((f) => (
                <span key={f.name} className="fx-file__item">
                  <span className="fx-file__name">{f.name}</span>
                  <span className="fx-file__size">{kb(f.size)}</span>
                </span>
              ))
            : [<span key="l" className="fx-file__label">{label}</span>, hint !== undefined && <span key="h" className="fx-file__hint">{hint}</span>]}
          {left.length > 0 && (
            <span className="fx-file__left">
              {refusedLabel} {left.join(', ')}
            </span>
          )}
        </span>
      </span>
    </label>
  );
}

export interface ComboboxOption {
  value: string;
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}

export interface ComboboxProps extends Omit<ComponentPropsWithoutRef<'input'>, 'size' | 'value' | 'defaultValue' | 'onChange' | 'children'> {
  options: readonly ComboboxOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** What it says when nothing is left. Default: 'No results'. */
  emptyLabel?: ReactNode;
  /** Default: 'md'. */
  size?: Size;
}

/** A field that filters a list as it is typed in; what it sends is always one of its options (attachCombobox, SPEC §14.45). */
export function Combobox({ options, value, defaultValue, onChange, emptyLabel = 'No results', size = 'md', name, className, style, ...rest }: ComboboxProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [own, setOwn] = useState(defaultValue);
  const chosen = value ?? own;
  const changed = useRef(onChange);
  changed.current = onChange;
  useEffect(() => {
    const handle = attachCombobox(field.current!, list.current!, {
      onChoose: (v) => {
        setOwn(v);
        changed.current?.(v);
      },
    });
    return () => handle.destroy();
  }, []);
  const label = options.find((o) => o.value === chosen)?.label;
  // A value that changes from outside changes the text too.
  useEffect(() => {
    if (document.activeElement !== field.current) field.current!.value = label ?? '';
  }, [label]);
  return (
    <span className={join('fx-combobox', className)} style={style}>
      <input
        {...useWiring(rest)}
        ref={field}
        className="fx-input"
        data-size={size}
        role="combobox"
        aria-autocomplete="list"
        aria-controls={`${id}list`}
        autoComplete="off"
        defaultValue={label}
      />
      <span className="fx-combobox__chevron" aria-hidden="true" dangerouslySetInnerHTML={CHEVRON} />
      <ul ref={list} id={`${id}list`} role="listbox" className="fx-combobox__list" hidden>
        {options.map((o, i) => (
          <li key={o.value} id={`${id}${i}`} role="option" data-value={o.value} data-label={o.label} aria-selected={o.value === chosen} aria-disabled={o.disabled || undefined}>
            {o.label}
            {o.hint !== undefined && <span className="fx-combobox__hint">{o.hint}</span>}
          </li>
        ))}
        <li className="fx-combobox__empty" data-fx-empty="" hidden>
          {emptyLabel}
        </li>
      </ul>
      {name !== undefined && <input type="hidden" name={name} value={chosen ?? ''} />}
    </span>
  );
}

export interface SliderProps extends Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'size' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step'> {
  /** Default: 0. */
  min?: number;
  /** Default: 100. */
  max?: number;
  /** Default: 1. */
  step?: number;
  value?: number;
  defaultValue?: number;
  onChange?: (value: number) => void;
  /** The text of the value: shown beside it and read as aria-valuetext. */
  format?: (value: number) => string;
  /** Default: 'md'. */
  size?: 'sm' | 'md';
}

/** A native range over a drawn one; what is drawn moves on a spring (attachSlider, SPEC §14.46). */
export function Slider({ min = 0, max = 100, step = 1, value, defaultValue, onChange, format, size = 'md', className, style, ...rest }: SliderProps) {
  const field = useRef<HTMLInputElement>(null);
  const handle = useRef<SliderHandle | null>(null);
  const [own, setOwn] = useState(defaultValue ?? min);
  const shown = value ?? own;
  // Written once, by the server: from then on the spring writes it, and React must not.
  const first = useRef(max > min ? (shown - min) / (max - min) : 0).current;
  useEffect(() => {
    handle.current = attachSlider(field.current!);
    return () => handle.current!.destroy();
  }, []);
  useEffect(() => handle.current?.update(), [shown]);
  const text = format ? format(shown) : String(shown);
  return (
    <span className={join('fx-slider', className)} style={style} data-size={size}>
      <span className="fx-slider__rail" style={{ '--fx-slider': first } as CSSProperties}>
        <input
          {...useWiring(rest)}
          ref={field}
          type="range"
          className="fx-slider__input"
          min={min}
          max={max}
          step={step}
          value={shown}
          aria-valuetext={format && text}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (value === undefined) setOwn(v);
            onChange?.(v);
          }}
        />
        <span className="fx-slider__track" aria-hidden="true">
          <span className="fx-slider__fill" />
        </span>
        <span className="fx-slider__thumb" aria-hidden="true" />
      </span>
      <output className="fx-slider__value" aria-hidden="true">
        {text}
      </output>
    </span>
  );
}

export interface DatePickerProps extends Omit<ComponentPropsWithoutRef<'button'>, 'value' | 'defaultValue' | 'onChange' | 'children'> {
  /** YYYY-MM-DD. */
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string) => void;
  /** 'day' (default), or 'week': a whole week, given as its first day. */
  mode?: 'day' | 'week';
  min?: string;
  max?: string;
  /** The same on the server and in the browser. Default: 'en-US'. */
  locale?: string;
  name?: string;
  placeholder?: ReactNode;
  /** The text of the button. Default: the medium date of Intl; for a week, its first and last day. */
  format?: (value: string) => string;
  labels?: { previous?: string; next?: string; marked?: string };
  /** Dates that have something, YYYY-MM-DD: a line under them; in a week, under the whole week. */
  marks?: readonly string[];
  /** Default: 'md'. */
  size?: Size;
}

/** A button with the look of a field that opens a calendar (attachDatePicker, SPEC §14.47). */
export function DatePicker({ value, defaultValue = null, onChange, mode = 'day', min, max, locale = 'en-US', name, placeholder, format, labels, marks, size = 'md', className, style, ...rest }: DatePickerProps) {
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const handle = useRef<DatePickerHandle | null>(null);
  const [own, setOwn] = useState(defaultValue);
  const chosen = value === undefined ? own : value;
  const changed = useRef(onChange);
  changed.current = onChange;
  useEffect(() => {
    handle.current = attachDatePicker(button.current!, panel.current!, {
      value: chosen,
      mode,
      min,
      max,
      locale,
      labels,
      onChoose: (v) => {
        setOwn(v);
        changed.current?.(v);
      },
    });
    return () => handle.current!.destroy();
  }, []);
  useEffect(() => handle.current?.set(chosen), [chosen]);
  useEffect(() => handle.current?.mark(marks ?? []), [marks?.join()]);
  // A button is not required: the Field may say so, and it stays with the app.
  const { required: _required, ...wired } = useWiring(rest as typeof rest & { required?: boolean });
  const text = (t: number) => {
    const f = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) as Intl.DateTimeFormat & { formatRange(a: number, b: number): string };
    return mode === 'week' ? f.formatRange(t, t + 6 * 864e5) : f.format(t);
  };
  return (
    <span className={join('fx-date', className)} style={style}>
      <button {...wired} ref={button} type="button" className="fx-input fx-date__field" data-size={size}>
        <span>{chosen ? (format ? format(chosen) : text(Date.parse(chosen))) : placeholder}</span>
        <span className="fx-date__chevron" aria-hidden="true" dangerouslySetInnerHTML={CHEVRON} />
      </button>
      <div ref={panel} className="fx-date__panel" hidden />
      {name !== undefined && <input type="hidden" name={name} value={chosen ?? ''} />}
    </span>
  );
}
