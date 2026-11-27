'use client';
/**
 * @fluxus-ui/react — hooks.
 *
 * Thin React bindings over @fluxus-ui/core. Every hook returns a ref you attach
 * to a DOM element; the core operates on the real node, so there is no
 * virtual-DOM overhead and animations survive re-renders.
 */

import { useCallback, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import {
  attachDialog,
  attachIndicator,
  attachMenu,
  attachPress,
  attachSkeleton,
  attachSwitch,
  attachTooltip,
  createCounter,
  createMorph,
  createSwap,
  staggerIn,
  staggerOut,
  type CounterHandle,
  type CounterOptions,
  type DialogHandle,
  type DialogOptions,
  type IndicatorOptions,
  type MenuHandle,
  type MenuOptions,
  type MorphHandle,
  type MorphOptions,
  type PressOptions,
  type SkeletonOptions,
  type StaggerOptions,
  type StaggerOutOptions,
  type SwapDirection,
  type SwapHandle,
  type SwapOptions,
  type SwitchOptions,
  type TooltipHandle,
  type TooltipOptions,
} from '@fluxus-ui/core/base';

import { useIsomorphicLayoutEffect } from './iso';

export { useIsomorphicLayoutEffect };

/* ------------------------------------------------------------------ */
/* useMorph                                                            */
/* ------------------------------------------------------------------ */

export interface UseMorphResult<T extends HTMLElement> {
  /** Attach to the container element. */
  ref: React.RefObject<T | null>;
  /**
   * Apply a React state update and morph the container to its new natural
   * size. The update runs inside `flushSync` so the DOM mutates synchronously
   * and the morph can measure before/after. Resolves when the morph settles.
   */
  morphTo: (update: () => void) => Promise<void>;
}

/**
 * Container morph for React: the element grows/shrinks organically on a
 * spring while old content leaves with motion and new content cascades in.
 *
 * ```tsx
 * const { ref, morphTo } = useMorph<HTMLDivElement>();
 * <div ref={ref}>…</div>
 * onClick={() => morphTo(() => setView('results'))}
 * ```
 */
export function useMorph<T extends HTMLElement = HTMLDivElement>(
  options?: MorphOptions,
): UseMorphResult<T> {
  const ref = useRef<T | null>(null);
  const handle = useRef<MorphHandle | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(
    () => () => {
      handle.current?.destroy();
      handle.current = null;
    },
    [],
  );

  const morphTo = useCallback((update: () => void): Promise<void> => {
    const el = ref.current;
    if (!el) return Promise.resolve();
    if (!handle.current) handle.current = createMorph(el, optionsRef.current);
    return handle.current.to(() => {
      flushSync(update);
    });
  }, []);

  return { ref, morphTo };
}

/* ------------------------------------------------------------------ */
/* useStagger                                                          */
/* ------------------------------------------------------------------ */

export interface UseStaggerOptions extends StaggerOptions {
  /**
   * Wait until the container scrolls into view before playing the entrance
   * (IntersectionObserver). Children stay hidden until then. Default: false.
   */
  whenVisible?: boolean;
  /** Fraction of the container that must be visible to trigger. Default: 0.15. */
  visibleThreshold?: number;
  /** Play automatically on mount / on visibility. Default: true. */
  auto?: boolean;
  /**
   * Master switch for gating (e.g. a motion profile or feature flag).
   * When false the hook does nothing at all: no hiding, no observer, and
   * play()/exit() resolve immediately without touching the DOM. Default: true.
   */
  enabled?: boolean;
}

export interface UseStaggerResult<T extends HTMLElement> {
  /** Attach to the container whose direct children will cascade. */
  ref: React.RefObject<T | null>;
  /** Play the entrance cascade now. */
  play: () => Promise<void>;
  /** Play the exit cascade (children end hidden). */
  exit: (options?: StaggerOutOptions) => Promise<void>;
}

/**
 * Staggered entrance (and exit) for the direct children of a container.
 *
 * ```tsx
 * const { ref } = useStagger<HTMLDivElement>({ whenVisible: true });
 * <section ref={ref}> <Card/> <Card/> <Card/> </section>
 * ```
 */
export function useStagger<T extends HTMLElement = HTMLDivElement>(
  options?: UseStaggerOptions,
): UseStaggerResult<T> {
  const ref = useRef<T | null>(null);
  const played = useRef(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const play = useCallback((): Promise<void> => {
    const el = ref.current;
    if (!el || optionsRef.current?.enabled === false) return Promise.resolve();
    // Clear any pre-hide inline styles before animating.
    for (const child of Array.from(el.children)) {
      if (child instanceof HTMLElement) {
        child.style.opacity = '';
        child.style.pointerEvents = '';
      }
    }
    return staggerIn(el.children, optionsRef.current);
  }, []);

  const exit = useCallback((exitOptions?: StaggerOutOptions): Promise<void> => {
    const el = ref.current;
    if (!el || optionsRef.current?.enabled === false) return Promise.resolve();
    return staggerOut(el.children, exitOptions);
  }, []);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    const opts = optionsRef.current;
    if (!el || played.current || opts?.auto === false || opts?.enabled === false) return;

    if (opts?.whenVisible && typeof IntersectionObserver !== 'undefined') {
      // Hide children until the container enters the viewport.
      for (const child of Array.from(el.children)) {
        if (child instanceof HTMLElement) child.style.opacity = '0';
      }
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting) && !played.current) {
            played.current = true;
            io.disconnect();
            void play();
          }
        },
        { threshold: opts.visibleThreshold ?? 0.15 },
      );
      io.observe(el);
      return () => io.disconnect();
    }

    played.current = true;
    void play();
  }, []);

  return { ref, play, exit };
}

/* ------------------------------------------------------------------ */
/* usePress                                                            */
/* ------------------------------------------------------------------ */

export interface UsePressOptions extends PressOptions {
  /**
   * Master switch for gating (e.g. a motion profile or feature flag).
   * When false nothing is attached to the element; toggling it re-attaches
   * or detaches the press behavior. Default: true.
   */
  enabled?: boolean;
}

/**
 * Physical press feedback + ripple on any element.
 *
 * ```tsx
 * const pressRef = usePress<HTMLButtonElement>({ spring: 'snappy' });
 * <button ref={pressRef}>Generate</button>
 * ```
 */
export function usePress<T extends HTMLElement = HTMLButtonElement>(
  options?: UsePressOptions,
): React.RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const enabled = options?.enabled ?? true;

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const handle = attachPress(el, optionsRef.current);
    return () => handle.destroy();
  }, [enabled]);

  return ref;
}

/* ------------------------------------------------------------------ */
/* useSwap                                                             */
/* ------------------------------------------------------------------ */

/**
 * Value relay: whatever React renders inside the element hands over to what
 * it renders next. The value goes in a child with `data-fx-current`.
 *
 * ```tsx
 * const ref = useSwap<HTMLSpanElement>({ direction: 'up' });
 * <span ref={ref}><span data-fx-current>{status}</span></span>
 * ```
 */
export function useSwap<T extends HTMLElement = HTMLSpanElement>(
  options?: SwapOptions,
): React.RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const handle = useRef<SwapHandle | null>(null);
  const direction: SwapDirection | undefined = options?.direction;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  // After every render: it does nothing unless what is inside changed.
  useIsomorphicLayoutEffect(() => {
    if (!ref.current) return;
    if (!handle.current) handle.current = createSwap(ref.current, optionsRef.current);
    else void handle.current.refresh(direction);
  });
  useEffect(
    () => () => {
      handle.current?.destroy();
      handle.current = null;
    },
    [],
  );
  return ref;
}

/* ------------------------------------------------------------------ */
/* useCounter                                                          */
/* ------------------------------------------------------------------ */

/**
 * Rolling digits. The element is the counter's: render it empty.
 *
 * ```tsx
 * const ref = useCounter<HTMLSpanElement>(views);
 * <span ref={ref} />
 * ```
 */
export function useCounter<T extends HTMLElement = HTMLSpanElement>(
  value: number,
  options?: Omit<CounterOptions, 'value'>,
): React.RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const handle = useRef<CounterHandle | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const first = useRef(value);

  useEffect(() => {
    if (!ref.current) return;
    const counter = createCounter(ref.current, { ...optionsRef.current, value: first.current });
    handle.current = counter;
    return () => {
      counter.destroy();
      handle.current = null;
    };
  }, []);
  useEffect(() => {
    first.current = value;
    handle.current?.set(value);
  }, [value]);
  return ref;
}

/* ------------------------------------------------------------------ */
/* useSwitch                                                           */
/* ------------------------------------------------------------------ */

/**
 * A switch whose thumb travels with weight. The state is `aria-checked` on
 * the element: render it from your state and pass `onToggle` to change it.
 *
 * ```tsx
 * const ref = useSwitch<HTMLButtonElement>({ onToggle: setOn });
 * <button ref={ref} role="switch" aria-checked={on}><span data-fx-thumb /></button>
 * ```
 */
export function useSwitch<T extends HTMLElement = HTMLButtonElement>(
  options?: SwitchOptions,
): React.RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const controlled = options?.onToggle !== undefined;

  useEffect(() => {
    if (!ref.current) return;
    const handle = attachSwitch(ref.current, {
      ...optionsRef.current,
      onToggle: controlled ? (checked) => optionsRef.current?.onToggle?.(checked) : undefined,
    });
    return () => handle.destroy();
  }, [controlled]);
  return ref;
}

/* ------------------------------------------------------------------ */
/* useIndicator                                                        */
/* ------------------------------------------------------------------ */

/**
 * The mark of the active item slides to the next one. Attach it to the group;
 * it finds the active item by `aria-selected`, `aria-current` or `data-active`.
 *
 * ```tsx
 * const ref = useIndicator<HTMLDivElement>();
 * <div ref={ref} role="tablist">{tabs.map((t) => <button role="tab" aria-selected={t === tab}>…</button>)}</div>
 * ```
 */
export function useIndicator<T extends HTMLElement = HTMLDivElement>(
  options?: IndicatorOptions,
): React.RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!ref.current) return;
    const handle = attachIndicator(ref.current, optionsRef.current);
    return () => handle.destroy();
  }, []);
  return ref;
}

/* ------------------------------------------------------------------ */
/* useMenu                                                             */
/* ------------------------------------------------------------------ */

export type UseMenuOptions = Omit<MenuOptions, 'parent'> & {
  /** For a submenu: the `handle` of the menu it hangs from. */
  parent?: React.RefObject<MenuHandle | null>;
};

export interface UseMenuResult<T extends HTMLElement, P extends HTMLElement> {
  /** The menu itself; pass it as `parent` to the menus that hang from this one. */
  handle: React.RefObject<MenuHandle | null>;
  /** Attach to the button that opens the menu. */
  triggerRef: React.RefObject<T | null>;
  /** Attach to the panel; render it always, the menu hides and shows it. */
  panelRef: React.RefObject<P | null>;
  open: () => void;
  close: () => void;
  toggle: () => void;
}

/**
 * A panel that grows out of its trigger and goes back into it.
 *
 * ```tsx
 * const { triggerRef, panelRef } = useMenu();
 * <button ref={triggerRef}>Opciones</button>
 * <div ref={panelRef} role="menu" hidden>…</div>
 * ```
 */
export function useMenu<
  T extends HTMLElement = HTMLButtonElement,
  P extends HTMLElement = HTMLDivElement,
>(options?: UseMenuOptions): UseMenuResult<T, P> {
  const triggerRef = useRef<T | null>(null);
  const panelRef = useRef<P | null>(null);
  const handle = useRef<MenuHandle | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!triggerRef.current || !panelRef.current) return;
    const menu = attachMenu(triggerRef.current, panelRef.current, {
      ...optionsRef.current,
      parent: optionsRef.current?.parent?.current ?? undefined,
      onOpenChange: (open) => optionsRef.current?.onOpenChange?.(open),
    });
    handle.current = menu;
    return () => {
      menu.destroy();
      handle.current = null;
    };
  }, []);

  const open = useCallback(() => handle.current?.open(), []);
  const close = useCallback(() => handle.current?.close(), []);
  const toggle = useCallback(() => handle.current?.toggle(), []);
  return { handle, triggerRef, panelRef, open, close, toggle };
}

/* ------------------------------------------------------------------ */
/* useTooltip                                                          */
/* ------------------------------------------------------------------ */

export interface UseTooltipResult<T extends HTMLElement, P extends HTMLElement> {
  handle: React.RefObject<TooltipHandle | null>;
  /** Attach to what it explains. */
  triggerRef: React.RefObject<T | null>;
  /** Attach to the tooltip; render it always. */
  tipRef: React.RefObject<P | null>;
  open: () => void;
  close: () => void;
}

/**
 * A tooltip born from what it explains (see `attachTooltip`).
 *
 * ```tsx
 * const { triggerRef, tipRef } = useTooltip();
 * <button ref={triggerRef}>…</button>
 * <div ref={tipRef} className="tip">Guardar el borrador</div>
 * ```
 */
export function useTooltip<T extends HTMLElement = HTMLButtonElement, P extends HTMLElement = HTMLDivElement>(
  options?: TooltipOptions,
): UseTooltipResult<T, P> {
  const triggerRef = useRef<T | null>(null);
  const tipRef = useRef<P | null>(null);
  const handle = useRef<TooltipHandle | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!triggerRef.current || !tipRef.current) return;
    const tooltip = attachTooltip(triggerRef.current, tipRef.current, {
      ...optionsRef.current,
      onOpenChange: (open) => optionsRef.current?.onOpenChange?.(open),
    });
    handle.current = tooltip;
    return () => {
      tooltip.destroy();
      handle.current = null;
    };
  }, []);

  const open = useCallback(() => handle.current?.open(), []);
  const close = useCallback(() => handle.current?.close(), []);
  return { handle, triggerRef, tipRef, open, close };
}

/* ------------------------------------------------------------------ */
/* useDialog                                                           */
/* ------------------------------------------------------------------ */

export interface UseDialogResult<T extends HTMLElement> {
  /** Attach to the button that opens the dialog. */
  triggerRef: React.RefObject<T | null>;
  /** Attach to a `<dialog>`; render it always. */
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  open: () => void;
  close: () => void;
}

/**
 * A modal that grows out of its trigger and goes back into it.
 *
 * ```tsx
 * const { triggerRef, dialogRef, close } = useDialog();
 * <button ref={triggerRef}>Archivar</button>
 * <dialog ref={dialogRef}>… <button onClick={close}>Cancelar</button></dialog>
 * ```
 */
export function useDialog<T extends HTMLElement = HTMLButtonElement>(
  options?: DialogOptions,
): UseDialogResult<T> {
  const triggerRef = useRef<T | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const handle = useRef<DialogHandle | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!triggerRef.current || !dialogRef.current) return;
    const dialog = attachDialog(triggerRef.current, dialogRef.current, {
      ...optionsRef.current,
      onOpenChange: (open) => optionsRef.current?.onOpenChange?.(open),
    });
    handle.current = dialog;
    return () => {
      dialog.destroy();
      handle.current = null;
    };
  }, []);

  const open = useCallback(() => handle.current?.open(), []);
  const close = useCallback(() => handle.current?.close(), []);
  return { triggerRef, dialogRef, open, close };
}

/* ------------------------------------------------------------------ */
/* useSkeleton                                                         */
/* ------------------------------------------------------------------ */

/**
 * The bones (`<Bone>`) under an element breathe as one wave. Inside a
 * `<Cells>` use `<Skeleton>` instead, which also hands the layout over.
 *
 * ```tsx
 * const ref = useSkeleton<HTMLDivElement>();
 * <div ref={ref}>{loading ? <Bone lines={3} /> : text}</div>
 * ```
 */
export function useSkeleton<T extends HTMLElement = HTMLDivElement>(options?: SkeletonOptions) {
  const ref = useRef<T | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const wave = useRef<ReturnType<typeof attachSkeleton> | null>(null);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const created = attachSkeleton(el, optionsRef.current);
    wave.current = created;
    return () => {
      created.destroy();
      wave.current = null;
    };
  }, []);

  // Bones come and go with renders.
  useIsomorphicLayoutEffect(() => {
    wave.current?.refresh();
  });

  return ref;
}
