'use client';
/**
 * @fluxus-ui/react — cell layouts, without the engine.
 *
 * `<Cells>` is a container that never jumps: whenever a render changes which
 * cells it holds, where they sit or how big they are, every cell travels to
 * its new place. Cells divide when a new one declares `from` an existing one,
 * and fuse when one declares `from` several.
 *
 * The engine that moves them is the heavy part of Fluxus, so it is handed in:
 * `./cells` binds it at once, `./lazy` fetches it after the first paint.
 */

import {
  Component,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type ElementType,
  type ReactNode,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import {
  attachSkeleton,
  layoutCellStyle,
  layoutContainerStyle,
  staggerIn,
  type CellLayoutHandle,
  type CellLayoutOptions,
  type LayoutCellDoc,
  type LayoutDoc,
  type SkeletonHandle,
  type SkeletonOptions,
  type StaggerOptions,
} from '@fluxus-ui/core/base';
import { useIsomorphicLayoutEffect } from './iso';

import { Cell } from './markup';

export { Bone, Cell, Part, type BoneProps, type CellProps, type PartProps } from './markup';

export type CreateCellLayout = (container: HTMLElement, options?: CellLayoutOptions) => CellLayoutHandle;

/** Where the engine comes from. */
export interface CellEngine {
  /** The engine, when it is already here. */
  ready(): CreateCellLayout | null;
  load(): Promise<CreateCellLayout>;
}

/* ------------------------------------------------------------------ */
/* <Cells>                                                             */
/* ------------------------------------------------------------------ */

interface BoundaryProps {
  before: () => void;
  after: () => void;
  children?: ReactNode;
}

/**
 * Hooks cannot observe the DOM right before React mutates it; a class can.
 * The boundary snapshots every cell in that instant and plays the transition
 * once the new DOM is in place.
 */
class CellBoundary extends Component<BoundaryProps> {
  override getSnapshotBeforeUpdate(): null {
    this.props.before();
    return null;
  }

  override componentDidUpdate(): void {
    this.props.after();
  }

  override render(): ReactNode {
    return this.props.children;
  }
}

/** Every option of the engine: `<Cells>` hands these over instead of rendering them. */
const OPTION_KEYS = [
  'spring',
  'liquid',
  'budding',
  'pinContent',
  'cellAttr',
  'fromAttr',
  'partAttr',
  'fadeOutDuration',
  'fadeInDuration',
  'fadeInDelay',
  'enterY',
  'exitY',
  'staggerChildren',
  'stagger',
  'respectReducedMotion',
  'scheme',
  'onSnap',
  'followWidth',
  'versionAttr',
] as const satisfies ReadonlyArray<keyof CellLayoutOptions>;

// A new engine option that is not listed above fails to compile here.
const everyOptionListed: Exclude<keyof CellLayoutOptions, (typeof OPTION_KEYS)[number]> extends never
  ? true
  : never = true;
void everyOptionListed;

export type CellsProps<T extends ElementType = 'div'> = CellLayoutOptions & {
  /** Element or component to render as the container. Default: 'div'. */
  as?: T;
  /** Master switch: when false the container renders with no motion. Default: true. */
  enabled?: boolean;
  /**
   * Cascade the cells in when the container mounts. Until then it carries
   * `data-fx="pre"`: hide its children with `[data-fx='pre'] > * { opacity: 0 }`
   * so server-rendered HTML does not flash before the entrance. Default: false.
   */
  appear?: boolean | StaggerOptions;
  children?: ReactNode;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/** `<Cells>` on a given engine. */
export function useCells<T extends ElementType = 'div'>(engine: CellEngine, props: CellsProps<T>) {
  const { as, children, enabled = true, appear = false, ...given } = props;

  // Options go to the engine, everything else to the element.
  const options = useRef<CellLayoutOptions>({});
  const rest: Record<string, unknown> = {};
  const picked: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(given)) {
    if ((OPTION_KEYS as readonly string[]).includes(key)) picked[key] = value;
    else rest[key] = value;
  }
  options.current = picked as CellLayoutOptions;

  const ref = useRef<HTMLElement | null>(null);
  const handle = useRef<CellLayoutHandle | null>(null);

  const [entered, setEntered] = useState(!appear);
  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (entered) return;
    if (el && enabled) void staggerIn(el.children, typeof appear === 'object' ? appear : undefined);
    setEntered(true);
    // Once, on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let created: CellLayoutHandle | null = null;
    let gone = false;
    const start = (create: CreateCellLayout): void => {
      if (gone) return;
      created = create(el, options.current);
      handle.current = created;
      // A region that appears with this commit takes in the cells that were elsewhere a moment ago.
      void created.adopt();
    };
    const create = engine.ready();
    // Until a deferred engine arrives the container is plain DOM: a change in that gap is not animated.
    if (create) start(create);
    else void engine.load().then(start, () => undefined);
    return () => {
      gone = true;
      created?.destroy();
      handle.current = null;
    };
  }, [enabled]);

  const committing = useRef(false);
  const changing = useRef(false);
  const before = (): void => {
    committing.current = true;
    handle.current?.snapshot();
  };
  const after = (): void => {
    committing.current = false;
    stage.current.flush();
    void handle.current?.play();
  };
  const stage = useRef<Stage>({
    wave: null,
    skeletons: 0,
    settle: [],
    el: () => ref.current,
    flush() {
      for (const settle of this.settle.splice(0)) settle();
    },
    sync(options) {
      const el = ref.current;
      if (this.skeletons > 0 && el) {
        if (this.wave) this.wave.refresh();
        else this.wave = attachSkeleton(el, options);
      } else if (this.wave) {
        this.wave.destroy();
        this.wave = null;
      }
    },
    change: () => {
      // Within a commit of the container itself, or after another change of this commit, it has been measured.
      if (committing.current || changing.current || !handle.current) return;
      changing.current = true;
      handle.current.snapshot();
      queueMicrotask(() => {
        changing.current = false;
        stage.current.flush();
        void handle.current?.play();
      });
    },
  });
  // The wave of its skeletons goes away with the container.
  useEffect(() => {
    const it = stage.current;
    it.sync();
    return () => {
      it.wave?.destroy();
      it.wave = null;
    };
  }, []);
  const Tag: ElementType = as ?? 'div';

  return (
    <CellBoundary before={before} after={after}>
      <StageContext.Provider value={stage.current}>
        <Tag {...rest} {...(appear ? { 'data-fx': entered ? 'on' : 'pre' } : null)} ref={ref}>
          {children}
        </Tag>
      </StageContext.Provider>
    </CellBoundary>
  );
}

/* ------------------------------------------------------------------ */
/* <Skeleton>                                                          */
/* ------------------------------------------------------------------ */

/** What a `<Cells>` offers to what it holds. */
interface Stage {
  /** The wave of every bone in the container, while a `<Skeleton>` is in it. */
  wave: SkeletonHandle | null;
  skeletons: number;
  /** What is left to do once the DOM has changed and before the engine looks at it. */
  settle: Array<() => void>;
  flush(): void;
  el(): HTMLElement | null;
  /** Start, extend or stop the wave, by how many skeletons there are. */
  sync(options?: SkeletonOptions): void;
  /** The DOM of the container is about to change in a commit the container does not render. */
  change(): void;
}

const StageContext = createContext<Stage | null>(null);

interface SkeletonMarkProps extends SkeletonOptions {
  stage: Stage | null;
  children?: ReactNode;
}

class SkeletonMark extends Component<SkeletonMarkProps> {
  private options(): SkeletonOptions {
    const { stage: _, children: __, ...options } = this.props;
    return options;
  }

  override componentDidMount(): void {
    const { stage } = this.props;
    if (!stage) return;
    stage.skeletons += 1;
    const options = this.options();
    // Mounted together with its container, it runs before the container has its element.
    if (stage.el()) stage.sync(options);
    else queueMicrotask(() => stage.sync(options));
  }

  override componentDidUpdate(): void {
    this.props.stage?.sync(this.options());
  }

  // React calls this before it takes the skeleton out of the DOM: the last moment to measure it.
  override componentWillUnmount(): void {
    const { stage } = this.props;
    if (!stage) return;
    stage.skeletons -= 1;
    // The copy that dissolves is made of these bones: they stay as bright as they are.
    const settle = stage.wave?.freeze();
    if (settle) stage.settle.push(settle);
    stage.change();
    queueMicrotask(() => {
      stage.flush();
      stage.sync();
    });
  }

  override render(): ReactNode {
    return this.props.children;
  }
}

export type SkeletonProps = SkeletonOptions & { children?: ReactNode };

/**
 * A screen that stands in for another while it loads, inside a `<Cells>`.
 * The bones of the container breathe as one wave while it is there, and when
 * React replaces it with the real screen (a Suspense boundary that resolves,
 * a `loading.tsx` in Next.js) the cells of what arrives transform from its
 * own, even though `<Cells>` does not render in that commit. Outside a
 * `<Cells>` it only renders its children: `useSkeleton` is the hook for that.
 *
 * ```tsx
 * // app/episodes/[id]/loading.tsx
 * <Skeleton>
 *   <Cell id="episode" className="card">
 *     <Part id="title" as="h3"><Bone width="40%" /></Part>
 *     <p><Bone lines={2} /></p>
 *   </Cell>
 * </Skeleton>
 * ```
 */
export function Skeleton(props: SkeletonProps) {
  const stage = useContext(StageContext);
  return <SkeletonMark {...props} stage={stage} />;
}

/* ------------------------------------------------------------------ */
/* useCellLayout                                                       */
/* ------------------------------------------------------------------ */

export interface UseCellLayoutResult<T extends HTMLElement> {
  /** Attach to the container whose direct children are the cells. */
  ref: RefObject<T | null>;
  /**
   * Apply a React state update and animate the cells to their new layout.
   * The update runs inside `flushSync`. Resolves when the layout settles.
   */
  layoutTo: (update: () => void) => Promise<void>;
}

/** `useCellLayout` on a given engine. */
export function useCellLayoutOn<T extends HTMLElement = HTMLDivElement>(
  engine: CellEngine,
  options?: CellLayoutOptions,
): UseCellLayoutResult<T> {
  const ref = useRef<T | null>(null);
  const handle = useRef<CellLayoutHandle | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      handle.current?.destroy();
      handle.current = null;
    };
  }, []);

  const alive = useRef(true);
  const layoutTo = useCallback(
    (update: () => void): Promise<void> => {
      const run = (create: CreateCellLayout): Promise<void> => {
        const el = ref.current;
        if (!el || !alive.current) {
          update();
          return Promise.resolve();
        }
        if (!handle.current) handle.current = create(el, optionsRef.current);
        return handle.current.to(() => {
          flushSync(update);
        });
      };
      const create = engine.ready();
      if (create) return run(create);
      // The update waits for a deferred engine, so it is animated too.
      return engine.load().then(run, () => update());
    },
    [engine],
  );

  return { ref, layoutTo };
}

/* ------------------------------------------------------------------ */
/* <FluxusLayout>                                                      */
/* ------------------------------------------------------------------ */

export interface FluxusLayoutProps extends CellLayoutOptions {
  /** The layout as data. Changing it morphs the interface to the new layout. */
  layout: LayoutDoc;
  /** Content of each cell, usually resolved from `cell.slot`. */
  render: (cell: LayoutCellDoc) => ReactNode;
  /** Class for every cell, or a function of the cell. */
  cellClassName?: string | ((cell: LayoutCellDoc) => string | undefined);
  className?: string;
  style?: CSSProperties;
  /** Master switch: when false the layout renders with no motion. Default: true. */
  enabled?: boolean;
}

/** `<FluxusLayout>` on a given `<Cells>`. */
export function renderLayout(Cells: (props: CellsProps<'div'>) => ReactNode, props: FluxusLayoutProps) {
  const { layout, render, cellClassName, style, ...rest } = props;
  return (
    <Cells {...rest} style={{ ...layoutContainerStyle(layout), ...style }}>
      {layout.cells.map((cell) => (
        <Cell
          key={cell.id}
          id={cell.id}
          from={cell.from}
          className={typeof cellClassName === 'function' ? cellClassName(cell) : cellClassName}
          style={layoutCellStyle(cell)}
        >
          {render(cell)}
        </Cell>
      ))}
    </Cells>
  );
}
