/**
 * Cell layout — a container whose children behave like living cells.
 *
 * When the layout changes, nothing is torn down and rebuilt: every direct
 * child (a "cell") travels from where it was to where it now belongs. Cells
 * can move, resize, divide (1 → N), fuse (N → 1), appear and leave.
 *
 * Identity is the contract. A cell is recognised across mutations by its
 * `data-fx-cell` id (or by node identity when it has none), and provenance is
 * declared with `data-fx-from`: a new cell that names an existing one is born
 * from it (division); a cell that names several is the fusion of them.
 *
 * Division and fusion are liquid. The shells of the cells involved are drawn
 * by a membrane layer behind them: one SVG path per colour, rebuilt every
 * frame, with no filter. A new cell buds off like a drop: the mother gathers
 * itself, a small bulb leaves through a neck that thins and snaps beside it,
 * a few droplets fly, and the bulb inflates into the new cell while the tail
 * is drawn back. The content dissolves out of focus and condenses back.
 * Everything else is FLIP on real
 * geometry: cells are absolutely positioned at interpolated rectangles, so
 * content reflows truthfully instead of being stretched by a scale.
 */

import { clock, spring, type SpringHandle } from './spring';
import {
  clamp01,
  lerp,
  mix,
  move,
  nearest,
  rootOf,
  neckOf,
  neckPath,
  num,
  pt,
  roundRect,
  smooth,
  surface,
  unit,
  type Neck,
  type Point,
  type Rect,
  type Shape,
} from './liquid';
import {
  MEASURE_EVENT,
  prefersReducedMotion,
  resolveSpring,
  supportsWaapi,
  tokens,
  type SpringConfig,
  type SpringPreset,
} from './tokens';

export interface CellLayoutOptions {
  /**
   * Spring preset or custom config shared by every cell.
   * Default: 'liquid' when a membrane is involved, 'smooth' otherwise.
   */
  spring?: SpringPreset | Partial<SpringConfig>;
  /**
   * Liquid membrane for divisions and fusions (mitosis). Needs cells with a
   * solid background colour; falls back to plain shells otherwise. Default: true.
   */
  liquid?: boolean;
  /**
   * A new cell that names no origin is born from its nearest sibling that
   * was already there, so adding a box is a division too. Default: true.
   */
  budding?: boolean;
  /**
   * Lay the content of a cell out as it will end, from the first frame: text
   * that would change its line breaks is held at its final width and relayed
   * from the old layout, instead of re-wrapping while the cell resizes.
   * Default: true.
   */
  pinContent?: boolean;
  /** Attribute carrying a cell's stable id. Default: 'data-fx-cell'. */
  cellAttr?: string;
  /** Attribute listing the ids a cell comes from (space separated). Default: 'data-fx-from'. */
  fromAttr?: string;
  /**
   * Attribute naming an element inside a cell that keeps its identity when the
   * content around it changes: it travels, and changes size, from where it
   * was to where it is. Default: 'data-fx-part'.
   */
  partAttr?: string;
  /** Fade-out of cells that leave, in ms. Default: tokens.duration.fast (150). */
  fadeOutDuration?: number;
  /** Fade-in of new content, in ms. Default: tokens.duration.normal (250). */
  fadeInDuration?: number;
  /** Delay before new content fades in, in ms. Default: 60. */
  fadeInDelay?: number;
  /** Initial vertical offset of a cell entering with no origin, in px. Default: 10. */
  enterY?: number;
  /** Vertical drift of a cell leaving with no destination, in px. Default: -8. */
  exitY?: number;
  /** Stagger between the children of a newborn cell, in ms. Default: 30. */
  staggerChildren?: number;
  /**
   * Stagger between cells that leave or enter on their own, in ms: the ones
   * that leave go last first, the ones that enter come first first. Default: 0.
   */
  stagger?: number;
  /** Honor prefers-reduced-motion (default: true). */
  respectReducedMotion?: boolean;
  /**
   * How much show a division makes. 'expressive': a slow neck, droplets, a bulb
   * that wobbles as it settles. 'standard': the same division, quicker and
   * without droplets or wobble, for interfaces where it happens often.
   * Default: 'expressive'.
   */
  scheme?: 'expressive' | 'standard';
  /** Called at the instant a neck breaks (a place for a sound or a haptic tap). */
  onSnap?: () => void;
  /**
   * Animate a change of the container's width that no render caused (a
   * sidebar that folds, the window): its cells travel to their new places.
   * Default: true.
   */
  followWidth?: boolean;
  /**
   * Attribute with the version of what a cell shows. When it changes on the
   * same node, the content is relayed as if the node had been replaced.
   * Default: 'data-fx-version'.
   */
  versionAttr?: string;
}

/** What one transition does differently from the layout's own options. */
export interface PlayOptions {
  /** The scheme of this transition only: a change of density is no place for droplets. */
  scheme?: 'expressive' | 'standard';
}

export interface CellLayoutHandle {
  /**
   * Record where every cell is right now. Call it immediately before the DOM
   * changes (mid-flight it captures the animated position, so interruptions
   * are continuous).
   */
  snapshot(): void;
  /**
   * Animate from the last snapshot to the current DOM. Resolves when the
   * layout settles (or immediately when nothing changed).
   */
  play(options?: PlayOptions): Promise<void>;
  /** snapshot() → mutate → play(). Keep `mutate` synchronous when possible. */
  to(mutate: () => void | Promise<void>, options?: PlayOptions): Promise<void>;
  /**
   * Right after the container appears: the cells that were elsewhere on the
   * page a moment ago (in another container, at any depth) travel from there.
   */
  adopt(): Promise<void>;
  /** True while a transition is running. */
  readonly animating: boolean;
  /** Cancel in-flight work and restore every inline style. */
  destroy(): void;
}

interface Size {
  w: number;
  h: number;
}

interface Shell {
  /** Background colour as computed, or null when the cell has no plain one to draw. */
  color: string | null;
  alpha: number;
  radius: number;
  /** Border the membrane draws around it: width in px (0 for none) and colour. */
  border: number;
  edge: string;
  edgeAlpha: number;
  /** Computed box-shadow, or '' when it has none. */
  shadow: string;
}

interface Snap {
  el: HTMLElement;
  rect: Rect;
  shell: Shell | null;
  /** The named elements it held, by name. */
  marks: Map<string, Mark> | null;
  /** Where its children were, relative to it. */
  kids: Map<HTMLElement, Point> | null;
  /** What it showed, when it declares a version, and a copy of it to relay. */
  version?: string | null;
  copy?: HTMLElement | null;
}

/** A named element inside a cell, as a snapshot saw it: relative to its cell. */
interface Mark {
  box: Rect;
  /** Extent of its text and size of its type, when text is all it holds. */
  text: Rect | null;
  font: number;
  label: string;
  /** It was seen on the copy that was flying it into its cell. */
  flying: boolean;
}

/** What changed inside a cell that is still the same node. */
interface Inner {
  /** Where each child was, relative to its cell; null for the ones that were not there. */
  was: Array<Point | null>;
  /** The children that were not there. */
  born: HTMLElement[];
}

/** A named element found again in the new content of its cell, or of another one. */
interface Match {
  mark: Mark;
  /** The cell that held it, and where that one was in the container. */
  from: string;
  base: Point;
  /** It starts outside the cell that holds it now: a copy of it flies over the cells, uncut. */
  flies: boolean;
  /** For text: the size it starts at, as a scale of the type it has now. */
  scale: number;
  /** It does not look the same at that size (other words, other line breaks): its new self condenses. */
  cross: boolean;
}

interface LiveCell {
  key: string;
  el: HTMLElement;
  from: Rect;
  to: Rect;
  /** Its shell is drawn by the membrane while in flight, with this look. */
  liquid: boolean;
  look?: Shell;
  /** A bud's box follows its bulb instead of travelling in a straight line. */
  follow?: (frame: Frame) => Rect;
  /** It neither moves nor resizes: placed once, then left alone. */
  still: boolean;
  saved: string[];
  /** It travels in a straight line: what it carries trails it a little (inertia). */
  travels: boolean;
  /** Its children, when they trail it or are laid out as they will end. */
  parts: Part[];
  /** Where the old layout had each of them, until the new one has been measured against it. */
  was: Array<Point | null> | null;
  /** It holds content wider than itself while in flight. */
  clip: boolean;
  /** Where its children and named elements end up in it: what it is on its way to, inside. */
  rest: Rest | null;
}

/** The layout inside a cell at rest, relative to it. */
interface Rest {
  kids: Map<HTMLElement, Point> | null;
  marks: Map<HTMLElement, Rect>;
}

/** A child of a cell in flight, or a named element further inside it. */
interface Part {
  el: HTMLElement;
  /** A child trails its cell; an element further inside goes with whatever carries it. */
  trails: boolean;
  /** The width it is held at, the one it ends with; null when it follows the live layout. */
  hold: string | null;
  /** How far the old layout had it from where the new one puts it. */
  dx: number;
  dy: number;
  /** The size it starts at, as a scale of the one it has. */
  sx: number;
  sy: number;
  /** Where the snapshot saw it, until the new layout has been measured against that. */
  mark: Match | null;
  /** For a named element: the cell it was in and its name, to pick its momentum up. */
  id: string | null;
  /** An inline box that has to slide: for that long it is a block in its line. */
  inline: boolean;
  /** Its width is not this one's: it holds none, or it is the container of another layout in transition. */
  own: boolean;
  saved: string[];
  /** The offset last written, to skip frames where it has not changed. */
  shift: string;
}

/** One instant of a transition, as every moving part sees it. */
interface Frame {
  /** Build-up before a neck snaps, eased 0 → 1 (1 once released). */
  t: number;
  /** Release spring, 0 → 1 with overshoot (0 during the build-up). */
  p: number;
  /** How far every rectangle is on its way from start to end. */
  g: number;
}

/**
 * A copy of a cell, at the size it will end with, that shows nothing but the
 * named elements flying into it: they come from outside it, where the cell
 * itself would cut them.
 */
interface Carrier {
  el: HTMLElement;
  cell: LiveCell;
  parts: Part[];
  /** The elements themselves, out of sight until their copies land, and their copies. */
  hidden: Array<{ el: HTMLElement; twin: HTMLElement; saved: string }>;
}

interface Ghost {
  el: HTMLElement;
  from: Rect;
  to: Rect;
  /** Content only: it keeps this size, so it keeps its line breaks, and is cut to its cell. */
  size?: Size;
  /** The cell it rides on, when that one does not travel in a straight line. */
  follow?: (frame: Frame) => Rect;
}

/** A piece of the membrane at a given instant, as path data; `border` is the rim drawn around it. */
type Draw = (frame: Frame, border: number) => string;

/** Every piece that shares a colour: a single path. */
interface Ink {
  path: SVGPathElement;
  /** Backs a translucent border with the shell's colour. */
  base: SVGPathElement | null;
  border: number;
  draws: Draw[];
  d: string;
}

/** The shadow a shell casts while the membrane draws it. */
interface Shade {
  el: HTMLElement;
  at: (frame: Frame) => Shape;
}

interface Transition {
  cells: LiveCell[];
  carriers: Carrier[];
  layer: HTMLElement | null;
  svg: SVGSVGElement | null;
  inks: Map<string, Ink>;
  shades: Shade[];
  fromSize: Size;
  toSize: Size;
  containerSaved: string[] | null;
  /** It opens with a build-up: a bud necking off its mother. */
  pinching: boolean;
  phase: 'pinch' | 'release';
  /** Linear progress of the build-up, 0 → 1. */
  t: number;
  /** Release spring (0 → 1, may overshoot). */
  p: number;
  /** Where the content is: it follows `g` with a short delay. */
  lag: number;
  /** When the last frame was drawn, ms. */
  stamp: number;
  spring: SpringHandle | null;
  staged: boolean;
  promise: Promise<void>;
  resolve: () => void;
}

const GHOST_ATTR = 'data-fx-ghost';
/** Value of the ghost attribute on a cell that leaves on its own: it goes under the ones that stay. */
const UNDER = 'under';
const MEMBRANE_ATTR = 'data-fx-membrane';
/** On the copy of a cell that leaves: the id it had. */
const WAS_ATTR = 'data-fx-was';
/** On an ancestor that must not cut off a cell on its way in. */
const UNCLIP_ATTR = 'data-fx-unclip';
let unclipRuled = false;
const unclipRule = (): void => {
  if (unclipRuled) return;
  unclipRuled = true;
  const rule = document.createElement('style');
  rule.textContent = `[${UNCLIP_ATTR}]{overflow:visible!important}`;
  document.head.appendChild(rule);
};

/* Every live layout of the page (SPEC §14.4): a change that reaches several is seen by all before any moves. */
interface Engine {
  container: HTMLElement;
  snapshot(): void;
  foresee(): void;
  play(options?: PlayOptions): Promise<void>;
  busy(): boolean;
  /** It has recorded where its cells are and has not played yet. */
  pending(): boolean;
  /** Take the layout at rest as the starting point, if the width changed since. */
  wake(): boolean;
  /** Record the layout at rest. */
  rest(): void;
  /** When it last took its cells out of flow, counted in stagings of the page. */
  stagedAt: number;
  /** Its cell in flight that holds `el`, at the size it ends; gives back how to undo it. */
  settle(el: HTMLElement): (() => void) | null;
}
const engines = new Set<Engine>();
let stagings = 0;
const related = (a: HTMLElement, b: HTMLElement): boolean => a !== b && (a.contains(b) || b.contains(a));
const depthOf = (el: HTMLElement): number => {
  let depth = 0;
  for (let up = el.parentElement; up; up = up.parentElement) depth++;
  return depth;
};

/**
 * One change, every layout of the page: each records where its cells are,
 * all of them see where they end before any is taken out of flow, and they
 * move together. For a change no single container owns: a shell that folds
 * with a grid inside it, a density.
 */
export async function layoutTransaction(mutate: () => void | Promise<void>, options?: PlayOptions): Promise<void> {
  const live = [...engines].filter((engine) => engine.container.isConnected);
  for (const engine of live) engine.snapshot();
  await mutate();
  const left = live.filter((engine) => engine.container.isConnected);
  for (const engine of left) engine.foresee();
  // Inner ones first, as React commits them: the outer ones then know which of their children move on their own.
  left.sort((a, b) => depthOf(b.container) - depthOf(a.container));
  await Promise.all(left.map((engine) => engine.play(options)));
}

/* Identity across containers (SPEC §13): where each cell of the page was a moment ago. */
interface Sighting {
  el: HTMLElement;
  /** On screen, at the snapshot. */
  screen: Rect;
  marks: Map<string, Mark> | null;
  at: number;
}
/** Long enough for one commit, short enough not to find a cell of another one. */
const SIGHTING_MS = 500;
const sightings = new Map<string, Sighting>();
/** Ids that came from another container in this commit. */
const claims = new Set<string>();
const sweepers = new Set<() => void>();
let sweepQueued = false;
const queueSweep = (): void => {
  if (sweepQueued) return;
  sweepQueued = true;
  // After every container of the commit has played, before the frame is painted.
  queueMicrotask(() => {
    sweepQueued = false;
    if (claims.size > 0) for (const sweep of sweepers) sweep();
    claims.clear();
    // Sightings stay until they expire: StrictMode mounts a region twice, the second time after this.
    const now = performance.now();
    for (const [key, seen] of sightings) if (now - seen.at > SIGHTING_MS) sightings.delete(key);
  });
};
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Inline properties a staged cell owns for the duration of a transition. */
const CELL_PROPS = [
  'position',
  'left',
  'top',
  // A cell pinned to the far edge (a bar at the bottom) would be aligned inside what is left between its
  // insets instead of placed by left and top.
  'right',
  'bottom',
  'align-self',
  'justify-self',
  'width',
  'height',
  // A cell in flight may be smaller than its CSS allows at rest (a bud starts as a bulb).
  'min-width',
  'min-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'box-sizing',
  'transition',
  'overflow',
  // An absolutely positioned grid item is laid out against its grid area
  // unless its placement is auto; neutralise it so left/top mean the same
  // thing in every kind of container.
  'grid-row-start',
  'grid-row-end',
  'grid-column-start',
  'grid-column-end',
] as const;

/** What makes a cell look like a box; hidden while the membrane draws it. */
const SHELL_PROPS = [
  'background-color',
  'background-image',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'box-shadow',
] as const;

const LIQUID_PROPS = [...CELL_PROPS, ...SHELL_PROPS] as const;
/** Inline properties a child of a staged cell may be given. */
const PART_PROPS = [
  'width',
  'min-width',
  'max-width',
  'translate',
  'scale',
  'display',
] as const;
/** The same, for a child that is the container of another layout in transition. */
const PART_OWN_PROPS = ['translate', 'scale', 'display'] as const;
/** Beyond this many children a cell is a list: its content is left to the live layout. */
const PARTS_MAX = 40;
const CONTAINER_PROPS = ['width', 'height', 'box-sizing', 'transition'] as const;

const EPSILON = 0.5;
/** Drops closer than this bridge before they touch, px. */
const WELD = 26;
/** Length of the build-up before the neck snaps, ms. */
const PINCH_MS = 380;
/** The same build-up in the 'standard' scheme. */
const PINCH_QUICK_MS = 220;
/** Share of its journey every rectangle covers during the build-up. */
const SPLIT = 0.5;
/** Share of its way a bud has travelled when its neck snaps. */
const TRAVEL = 0.7;
/** Share of its retreat the body has made by then: it must clear the bud for a neck to show. */
const RETREAT = 0.85;
/** The most a side gives when a shell is squashed or stretched, px. */
const DEFORM = 10;
/** How long the content takes to catch up with its shell, ms, and the most it trails, px. */
const INERTIA_MS = 70;
const INERTIA_PX = 12;
const CONTENT_BLUR = 'blur(6px)';
/** The longest a cascade of exits may take to start its last one, ms: exits are quick. */
const CASCADE_MS = 120;
/** And the longest a cascade of entrances may take to start its last one, ms. */
const ENTER_MS = 300;

const sameRect = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) < EPSILON &&
  Math.abs(a.y - b.y) < EPSILON &&
  Math.abs(a.w - b.w) < EPSILON &&
  Math.abs(a.h - b.h) < EPSILON;

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const sameSize = (a: Size, b: Size): boolean =>
  Math.abs(a.w - b.w) < EPSILON && Math.abs(a.h - b.h) < EPSILON;

const union = (rects: Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.w));
  const bottom = Math.max(...rects.map((r) => r.y + r.h));
  return { x, y, w: right - x, h: bottom - y };
};

const rectAt = (from: Rect, to: Rect, p: number): Rect => ({
  x: lerp(from.x, to.x, p),
  y: lerp(from.y, to.y, p),
  w: lerp(from.w, to.w, p),
  h: lerp(from.h, to.h, p),
});

const easeInOut = (x: number): number =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

const centre = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

const disc = (c: Point, radius: number): Shape => ({
  x: c.x - radius,
  y: c.y - radius,
  w: radius * 2,
  h: radius * 2,
  r: radius,
});

/**
 * Stretch a rectangle along `axis` and thin it across (negative squashes),
 * keeping its centre. No side changes by more than DEFORM px, so a large card
 * gives as gently as a small drop.
 */
const stretch = (r: Rect, axis: Point, amount: number): Rect => {
  const limit = DEFORM / Math.max(1, r.w, r.h);
  const k = Math.max(-limit, Math.min(limit, amount * (axis.x * axis.x - axis.y * axis.y)));
  const w = r.w * (1 + k);
  const h = r.h * (1 - k);
  return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
};

/** After a snap: stretched along the way while it travels, then a squash as the spring overshoots. */
const wobble = (frame: Frame): number =>
  frame.t < 1
    ? 0
    : -Math.max(-0.25, Math.min(0.25, frame.p - 1)) * smooth(0, 0.35, frame.p) * 0.5;

const frameOf = (tx: Transition): Frame => {
  const t = tx.phase === 'pinch' ? easeInOut(tx.t) : 1;
  const p = tx.phase === 'pinch' ? 0 : tx.p;
  const g = !tx.pinching ? p : tx.phase === 'pinch' ? SPLIT * t : SPLIT + (1 - SPLIT) * p;
  return { t, p, g };
};

/**
 * Share `whole` among the rectangles in `parts`: slices along the axis on
 * which the parts are spread, in their order, sized by their extent on it.
 * It is how an heir is split among the cells that fuse into it, wherever
 * they come from.
 */
const slices = (whole: Rect, parts: Rect[]): Rect[] => {
  const cx = parts.map((r) => r.x + r.w / 2);
  const cy = parts.map((r) => r.y + r.h / 2);
  const horizontal = Math.max(...cx) - Math.min(...cx) >= Math.max(...cy) - Math.min(...cy);
  const along = horizontal ? cx : cy;
  const weights = parts.map((r) => Math.max(1, horizontal ? r.w : r.h));
  const total = weights.reduce((sum, w) => sum + w, 0);
  const order = parts.map((_, i) => i).sort((a, b) => (along[a] ?? 0) - (along[b] ?? 0));
  const out: Rect[] = parts.map(() => whole);
  let offset = 0;
  for (const i of order) {
    const share = (weights[i] ?? 0) / total;
    out[i] = horizontal
      ? { x: whole.x + offset * whole.w, y: whole.y, w: share * whole.w, h: whole.h }
      : { x: whole.x, y: whole.y + offset * whole.h, w: whole.w, h: share * whole.h };
    offset += share;
  }
  return out;
};

/** Grow `r` by `by` on every side without leaving `within` (siblings overlap, so they read as one body). */
const swell = (r: Rect, by: number, within: Rect): Rect => {
  const x = Math.max(within.x, r.x - by);
  const y = Math.max(within.y, r.y - by);
  const right = Math.min(within.x + within.w, r.x + r.w + by);
  const bottom = Math.min(within.y + within.h, r.y + r.h + by);
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
};

/* ------------------------------------------------------------------ */
/* Membrane geometry: path data, every subpath clockwise               */
/* ------------------------------------------------------------------ */

/** Shrink a shape by the border drawn around it. */
const pad = (s: Shape, by: number): Shape =>
  by > 0
    ? { x: s.x + by, y: s.y + by, w: s.w - by * 2, h: s.h - by * 2, r: Math.max(0, s.r - by) }
    : s;

/** A pointed tongue of `shape` reaching `length` towards `toward`, `half` wide at its root. */
const cusp = (shape: Shape, toward: Point, half: number, length: number): string => {
  const e = surface(toward, shape);
  if (e.gap <= 0 || !(half > 0) || !(length > 0)) return '';
  const n = { x: -e.out.y, y: e.out.x };
  const [a, alongA, sinkA] = rootOf(shape, e, { x: -n.x, y: -n.y }, half);
  const [b, alongB, sinkB] = rootOf(shape, e, n, half);
  const tip = pt(move(e.at, e.out, length));
  const spine = pt(move(e.at, e.out, length * 0.4));
  return (
    `M${pt(a)}C${pt(move(a, alongA, half * 0.7))} ${spine} ${tip}` +
    `C${spine} ${pt(move(b, alongB, half * 0.7))} ${pt(b)}L${pt(sinkB)}L${pt(sinkA)}Z`
  );
};

/**
 * The liquid between two drops, `k` of the way to being one: a thread
 * between their facing ends, rooted on their corners, that thickens until it
 * fills the notch between them.
 */
const weld = (a: Shape, b: Shape, k: number): string => {
  const gapX = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
  const gapY = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
  const flat = gapX >= gapY;
  // Read both shapes along the axis that separates them: start, end, near side, far side, radius.
  type Span = [number, number, number, number, number];
  const read = (s: Shape): Span => {
    const r = Math.max(0, Math.min(s.r, s.w / 2, s.h / 2));
    return flat ? [s.x, s.x + s.w, s.y, s.y + s.h, r] : [s.y, s.y + s.h, s.x, s.x + s.w, r];
  };
  const [one, two] = [read(a), read(b)].sort((p, q) => p[0] + p[1] - q[0] - q[1]) as [Span, Span];
  const lo = Math.max(one[2], two[2]);
  const hi = Math.min(one[3], two[3]);
  const fill = k * (1 - smooth(0, WELD, two[0] - one[1]));
  if (hi - lo < 4 || fill <= 0 || one[1] - one[4] >= two[0] + two[4]) return '';
  const mid = (lo + hi) / 2;
  const half = (hi - lo) / 2;
  const thread = half * fill * fill;
  const root = half * Math.pow(fill, 0.6);
  // Mirroring onto the other axis would turn the subpath around: flip it back.
  const turn = flat ? 1 : -1;
  const p = (along: number, across: number): string =>
    flat ? `${num(along)} ${num(across)}` : `${num(across)} ${num(along)}`;
  /** One edge of the thread, from `one` to `two`: `side` is -1 on the near side, 1 on the far one. */
  const edge = (side: number): [string, string, string, string] => {
    const sag = (y1: number, y2: number): number =>
      Math.max(0, (mid + side * thread - (y1 + y2) / 2) * -side);
    // Where it leaves a shape's facing end: on the flat of it or round its corner.
    const leave = (s: Span, end: number, dir: number): [number, number, number, number] => {
      const y = mid + side * root;
      const into = side < 0 ? s[2] + s[4] - y : y - (s[3] - s[4]);
      const cos = s[4] > 0 ? clamp01(into / s[4]) : 0;
      const sin = Math.sqrt(1 - cos * cos);
      return [end - dir * s[4] * (1 - sin), into > s[4] ? (side < 0 ? s[2] : s[3]) : y, cos, sin];
    };
    const [x1, y1, cos1, sin1] = leave(one, one[1], 1);
    const [x2, y2, cos2, sin2] = leave(two, two[0], -1);
    const reach = Math.hypot(x2 - x1, y2 - y1) * 1.5;
    // It follows each outline away and sags to the thread's thickness.
    const pull = (sin: number): number =>
      sin > 0.05 ? Math.min(reach, sag(y1, y2) / (0.75 * sin)) : 0;
    return [
      p(x1, y1),
      p(x1 + cos1 * pull(sin1), y1 - side * sin1 * pull(sin1)),
      p(x2 - cos2 * pull(sin2), y2 - side * sin2 * pull(sin2)),
      p(x2, y2),
    ];
  };
  const near = edge(-turn);
  const far = edge(turn);
  return (
    `M${near[0]}C${near[1]} ${near[2]} ${near[3]}` +
    `L${far[3]}C${far[2]} ${far[1]} ${far[0]}Z`
  );
};

const hasText = (el: Element): boolean => (el.textContent ?? '').trim() !== '';

/** How many lines of text an element shows. */
const linesOf = (el: Element): number => {
  const range = document.createRange();
  range.selectNodeContents(el);
  const boxes = Array.from(range.getClientRects())
    .filter((r) => r.width > 0 && r.height > 0)
    .sort((a, b) => a.top - b.top);
  let lines = 0;
  let floor = -Infinity;
  for (const box of boxes) {
    // A box that starts below the middle of everything so far opens a line.
    if (box.top + box.height / 2 > floor) lines += 1;
    floor = Math.max(floor, box.bottom);
  }
  return lines;
};

/** Extent of the text of an element that holds nothing else, or null. */
const textOf = (el: Element): DOMRect | null => {
  if (el.children.length > 0 || !hasText(el)) return null;
  const range = document.createRange();
  range.selectNodeContents(el);
  const box = range.getBoundingClientRect();
  return box.width > 0 && box.height > 0 ? box : null;
};

const childrenOf = (el: Element): HTMLElement[] =>
  Array.from(el.children).filter((c): c is HTMLElement => c instanceof HTMLElement);

const save = (el: HTMLElement, props: readonly string[]): string[] =>
  props.map((prop) => el.style.getPropertyValue(prop));

const restore = (el: HTMLElement, props: readonly string[], saved: string[]): void => {
  props.forEach((prop, i) => {
    const value = saved[i];
    if (value) el.style.setProperty(prop, value);
    else el.style.removeProperty(prop);
  });
};

const placeAt = (el: HTMLElement, rect: Rect): void => {
  el.style.left = `${rect.x}px`;
  el.style.top = `${rect.y}px`;
  el.style.width = `${Math.max(0, rect.w)}px`;
  el.style.height = `${Math.max(0, rect.h)}px`;
};

const pinOutOfFlow = (el: HTMLElement): void => {
  el.style.position = 'absolute';
  el.style.right = 'auto';
  el.style.bottom = 'auto';
  el.style.alignSelf = 'auto';
  el.style.justifySelf = 'auto';
  el.style.minWidth = '0';
  el.style.minHeight = '0';
  el.style.margin = '0';
  el.style.boxSizing = 'border-box';
  el.style.transition = 'none';
  el.style.gridRowStart = 'auto';
  el.style.gridRowEnd = 'auto';
  el.style.gridColumnStart = 'auto';
  el.style.gridColumnEnd = 'auto';
};

const hideShell = (el: HTMLElement): void => {
  el.style.setProperty('background-color', 'transparent', 'important');
  el.style.setProperty('background-image', 'none', 'important');
  el.style.setProperty('border-color', 'transparent', 'important');
  el.style.setProperty('box-shadow', 'none', 'important');
};

/** Alpha of a computed colour, whatever its notation: rgba(), or anything ending in "/ a)". */
const alphaOf = (color: string): number => {
  const modern = /\/\s*([\d.]+)(%?)\s*\)\s*$/.exec(color);
  if (modern) return parseFloat(modern[1] ?? '1') / (modern[2] ? 100 : 1);
  const legacy = /^rgba\((?:[^,]+,){3}\s*([\d.]+)\s*\)$/.exec(color.trim());
  return legacy ? parseFloat(legacy[1] ?? '1') : 1;
};

/** What the membrane needs to stand in for an element that is in the document. */
const shellOf = (el: HTMLElement): Shell => {
  const cs = getComputedStyle(el);
  const alpha = alphaOf(cs.backgroundColor);
  const round = cs.borderTopLeftRadius;
  const width = parseFloat(cs.borderTopWidth) || 0;
  const edgeAlpha = width > 0 ? alphaOf(cs.borderTopColor) : 0;
  return {
    // A gradient or an image cannot be poured: such a cell keeps its own shell.
    color: alpha > 0 && cs.backgroundImage === 'none' ? cs.backgroundColor : null,
    alpha,
    radius: round.endsWith('%')
      ? (parseFloat(round) / 100) * Math.min(el.offsetWidth, el.offsetHeight)
      : parseFloat(round) || 0,
    border: edgeAlpha > 0 ? width : 0,
    edge: cs.borderTopColor,
    edgeAlpha,
    shadow: cs.boxShadow === 'none' ? '' : cs.boxShadow,
  };
};

export function createCellLayout(
  container: HTMLElement,
  options: CellLayoutOptions = {},
): CellLayoutHandle {
  const liquid = options.liquid ?? true;
  const budding = options.budding ?? true;
  const pinContent = options.pinContent ?? true;
  const cellAttr = options.cellAttr ?? 'data-fx-cell';
  const fromAttr = options.fromAttr ?? 'data-fx-from';
  const partAttr = options.partAttr ?? 'data-fx-part';
  const versionAttr = options.versionAttr ?? 'data-fx-version';
  const followWidth = options.followWidth ?? true;
  const fadeOutDuration = options.fadeOutDuration ?? tokens.duration.fast;
  const fadeInDuration = options.fadeInDuration ?? tokens.duration.normal;
  const fadeInDelay = options.fadeInDelay ?? 60;
  const enterY = options.enterY ?? 10;
  const exitY = options.exitY ?? -8;
  const staggerChildren = options.staggerChildren ?? 30;
  const stagger = options.stagger ?? 0;
  const respectRM = options.respectReducedMotion ?? true;
  /** The scheme of the transition being played: the layout's own unless that one asks for another. */
  let lively = (options.scheme ?? 'expressive') === 'expressive';
  /** How long the neck takes to thin out and break. */
  let pinchMs = lively ? PINCH_MS : PINCH_QUICK_MS;
  /** Where it ends, seen before a related layout was staged (see layoutTransaction). */
  let foreseen: { after: Map<string, HTMLElement>; rects: Map<string, Rect>; size: Size; origin: Point; at: number } | null = null;

  let snap: Map<string, Snap> | null = null;
  let snapSize: Size | null = null;
  /** How fast each cell was going when a snapshot caught it in flight, in px/s per side. */
  let snapMotion: Map<string, Rect> | null = null;
  /** Where the container and the page scroll were at the snapshot. */
  let snapOrigin: Point | null = null;
  /** Scroll of the window (null) and of every ancestor, at the snapshot. */
  let snapScroll: Array<[Element | null, number, number]> | null = null;

  /** The running transition, or one paused by snapshot() waiting for play(). */
  let current: Transition | null = null;
  const ghosts = new Set<Ghost>();
  /** Membranes of interrupted transitions, on their way out. */
  const fading = new Set<HTMLElement>();
  let savedPosition: string | null = null;

  // Cells without an id are still recognised while their node survives.
  const autoKeys = new WeakMap<Element, string>();
  let autoKeyCount = 0;
  const keyOf = (el: Element): string => {
    const explicit = el.getAttribute(cellAttr);
    if (explicit) return explicit;
    let key = autoKeys.get(el);
    if (!key) {
      autoKeyCount += 1;
      key = `\u0000auto-${autoKeyCount}`;
      autoKeys.set(el, key);
    }
    return key;
  };

  const sourcesOf = (el: Element): string[] =>
    (el.getAttribute(fromAttr) ?? '').split(/\s+/).filter(Boolean);

  const collect = (): Map<string, HTMLElement> => {
    const cells = new Map<string, HTMLElement>();
    for (const child of Array.from(container.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child.hasAttribute(GHOST_ATTR) || child.hasAttribute(MEMBRANE_ATTR)) continue;
      cells.set(keyOf(child), child);
    }
    return cells;
  };

  /** Origin of the container's padding box; read it once per pass. */
  const originOf = (): Point => {
    const c = container.getBoundingClientRect();
    return {
      x: c.left + container.clientLeft - container.scrollLeft,
      y: c.top + container.clientTop - container.scrollTop,
    };
  };

  /** Border box of `el` relative to the container's padding box. */
  const rectOf = (el: HTMLElement, origin: Point): Rect => {
    const r = el.getBoundingClientRect();
    return { x: r.left - origin.x, y: r.top - origin.y, w: r.width, h: r.height };
  };

  const sizeOf = (): Size => {
    const r = container.getBoundingClientRect();
    return { w: r.width, h: r.height };
  };

  const scrollsOf = (): Array<[Element | null, number, number]> => {
    const all: Array<[Element | null, number, number]> = [[null, window.scrollX, window.scrollY]];
    for (let el = container.parentElement; el; el = el.parentElement) all.push([el, el.scrollLeft, el.scrollTop]);
    return all;
  };

  const scrolledSince = (then: Array<[Element | null, number, number]>): boolean =>
    then.some(([el, x, y]) =>
      el ? el.scrollLeft !== x || el.scrollTop !== y : window.scrollX !== x || window.scrollY !== y,
    );

  /** What a named element belongs to: the nearest cell around it, or the copy of one. */
  const hostOf = (el: Element): Element | null =>
    el.parentElement?.closest(`[${cellAttr}], [${GHOST_ATTR}]`) ?? null;

  /** The named elements of `root`; the ones of a cell nested in it are that cell's. */
  const marksIn = (root: Element): HTMLElement[] =>
    Array.from(root.querySelectorAll<HTMLElement>(`[${partAttr}]`)).filter((el) => {
      const host = hostOf(el);
      return !host || host === root || !root.contains(host);
    });

  /** A named element as it is now, relative to the cell that holds it. */
  const markOf = (el: HTMLElement, cell: Rect, origin: Point): Mark => {
    const within = (r: DOMRect): Rect => ({
      x: r.left - origin.x - cell.x,
      y: r.top - origin.y - cell.y,
      w: r.width,
      h: r.height,
    });
    const text = textOf(el);
    const cs = text ? getComputedStyle(el) : null;
    return {
      box: within(el.getBoundingClientRect()),
      text: text ? within(text) : null,
      // The size its type looks: caught in flight, it is still scaled.
      font: cs ? (parseFloat(cs.fontSize) || 0) * (parseFloat(cs.scale) || 1) : 0,
      label: el.textContent ?? '',
      flying: false,
    };
  };

  /** Where the children of a cell are, relative to it; the ones that take no room are left out. */
  const kidsOf = (el: HTMLElement, cell: Rect, origin: Point): Map<HTMLElement, Point> | null => {
    const kids = childrenOf(el);
    if (kids.length === 0 || kids.length > PARTS_MAX) return null;
    const where = new Map<HTMLElement, Point>();
    for (const kid of kids) {
      const r = kid.getBoundingClientRect();
      if (r.width > 0 || r.height > 0) {
        where.set(kid, { x: r.left - origin.x - cell.x, y: r.top - origin.y - cell.y });
      }
    }
    return where;
  };

  /** The layout inside a cell that is in flow: its children and its named elements. */
  const restOf = (el: HTMLElement, cell: Rect, origin: Point): Rest => {
    const marks = new Map<HTMLElement, Rect>();
    for (const part of marksIn(el)) {
      const r = rectOf(part, origin);
      marks.set(part, { x: r.x - cell.x, y: r.y - cell.y, w: r.w, h: r.h });
    }
    return { kids: pinContent ? kidsOf(el, cell, origin) : null, marks };
  };

  const sameRest = (a: Rest, b: Rest): boolean => {
    if (a.marks.size !== b.marks.size || (a.kids?.size ?? -1) !== (b.kids?.size ?? -1)) return false;
    for (const [el, box] of a.marks) {
      const other = b.marks.get(el);
      if (!other || !sameRect(box, other)) return false;
    }
    for (const [el, at] of a.kids ?? []) {
      const other = b.kids?.get(el);
      if (!other || Math.abs(at.x - other.x) >= EPSILON || Math.abs(at.y - other.y) >= EPSILON) {
        return false;
      }
    }
    return true;
  };

  /* ---------------------------------------------------------------- */
  /* Frame                                                             */
  /* ---------------------------------------------------------------- */

  /** What the old layout had elsewhere, or smaller, gets to where the new one puts it. */
  const moveParts = (parts: Part[], trailX: number, trailY: number, left: number): void => {
    for (const part of parts) {
      const x = (part.trails ? trailX : 0) + part.dx * left;
      const y = (part.trails ? trailY : 0) + part.dy * left;
      const grown = part.sx !== 1 || part.sy !== 1;
      const scale = grown
        ? `${(1 + (part.sx - 1) * left).toFixed(4)} ${(1 + (part.sy - 1) * left).toFixed(4)}`
        : '';
      const shift = `${x.toFixed(1)}px ${y.toFixed(1)}px${scale}`;
      if (shift === part.shift) continue;
      part.shift = shift;
      part.el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      if (grown) part.el.style.scale = scale;
    }
  };

  const render = (tx: Transition, first = false): void => {
    const frame = frameOf(tx);
    const now = performance.now();
    tx.lag += (frame.g - tx.lag) * (1 - Math.exp(-Math.max(0, now - tx.stamp) / INERTIA_MS));
    tx.stamp = now;
    for (const cell of tx.cells) {
      if (cell.still && !first) continue;
      const rect = cell.follow ? cell.follow(frame) : rectAt(cell.from, cell.to, frame.g);
      placeAt(cell.el, rect);
      if (cell.parts.length === 0) continue;
      let trailX = 0;
      let trailY = 0;
      if (cell.travels) {
        // The shell leads and what it carries follows: two layers of motion.
        const behind = rectAt(cell.from, cell.to, tx.lag);
        trailX = Math.max(-INERTIA_PX, Math.min(INERTIA_PX, behind.x - rect.x));
        trailY = Math.max(-INERTIA_PX, Math.min(INERTIA_PX, behind.y - rect.y));
      }
      moveParts(cell.parts, trailX, trailY, Math.max(0, 1 - frame.g));
    }
    for (const carrier of tx.carriers) {
      const { cell } = carrier;
      const rect = cell.follow ? cell.follow(frame) : rectAt(cell.from, cell.to, frame.g);
      carrier.el.style.left = `${num(rect.x)}px`;
      carrier.el.style.top = `${num(rect.y)}px`;
      moveParts(carrier.parts, 0, 0, Math.max(0, 1 - frame.g));
    }
    for (const ghost of ghosts) {
      if (ghost.from === ghost.to && !ghost.follow) continue;
      const rect = ghost.follow ? ghost.follow(frame) : rectAt(ghost.from, ghost.to, frame.g);
      if (!ghost.size) {
        placeAt(ghost.el, rect);
        continue;
      }
      let x = rect.x;
      let y = rect.y;
      if (!ghost.follow) {
        // It trails its shell exactly as the content that takes its place does.
        const behind = rectAt(ghost.from, ghost.to, tx.lag);
        x += Math.max(-INERTIA_PX, Math.min(INERTIA_PX, behind.x - rect.x));
        y += Math.max(-INERTIA_PX, Math.min(INERTIA_PX, behind.y - rect.y));
      }
      ghost.el.style.left = `${num(x)}px`;
      ghost.el.style.top = `${num(y)}px`;
      const right = Math.max(0, ghost.size.w - rect.w);
      const bottom = Math.max(0, ghost.size.h - rect.h);
      ghost.el.style.clipPath = right + bottom > 0.5 ? `inset(0 ${num(right)}px ${num(bottom)}px 0)` : '';
    }

    for (const shade of tx.shades) {
      const shape = shade.at(frame);
      placeAt(shade.el, shape);
      shade.el.style.borderRadius = `${num(Math.max(0, shape.r))}px`;
    }
    for (const ink of tx.inks.values()) {
      let d = '';
      for (const draw of ink.draws) d += draw(frame, ink.border);
      // A frame that cannot be drawn (NaN, Infinity) keeps the last one that could.
      if (d === ink.d || /[NI]/.test(d)) continue;
      ink.d = d;
      ink.path.setAttribute('d', d);
      ink.base?.setAttribute('d', d);
    }

    if (first || !sameSize(tx.fromSize, tx.toSize)) {
      container.style.width = `${Math.max(0, lerp(tx.fromSize.w, tx.toSize.w, frame.g))}px`;
      container.style.height = `${Math.max(0, lerp(tx.fromSize.h, tx.toSize.h, frame.g))}px`;
    }
  };

  /* ---------------------------------------------------------------- */
  /* Stage                                                             */
  /* ---------------------------------------------------------------- */

  const ensurePositioned = (): void => {
    if (savedPosition !== null) return;
    if (getComputedStyle(container).position === 'static') {
      savedPosition = container.style.position;
      container.style.position = 'relative';
    }
  };

  /** Take the cells out of flow and hand their shells to the membrane. */
  const stage = (tx: Transition): void => {
    self.stagedAt = ++stagings;
    ensurePositioned();
    tx.containerSaved = save(container, CONTAINER_PROPS);
    container.style.boxSizing = 'border-box';
    container.style.transition = 'none';
    for (const cell of tx.cells) {
      cell.saved = save(cell.el, cell.liquid ? LIQUID_PROPS : CELL_PROPS);
      cell.still = !cell.follow && sameRect(cell.from, cell.to) && cell.parts.length === 0;
      pinOutOfFlow(cell.el);
      if (cell.liquid) hideShell(cell.el);
      if (cell.clip) {
        cell.el.style.overflow = 'hidden';
        cell.el.style.overflow = 'clip';
      }
      for (const part of cell.parts) {
        // A width it does not hold is someone else's to write in flight (an indicator), and to keep.
        part.own = part.hold === null || ownStage(part.el);
        part.saved = save(part.el, part.own ? PART_OWN_PROPS : PART_PROPS);
        part.shift = '';
        if (part.inline) part.el.style.display = 'inline-block';
        if (part.own || part.hold === null) continue;
        part.el.style.width = part.el.style.minWidth = part.el.style.maxWidth = part.hold;
      }
    }
    for (const carrier of tx.carriers) {
      // Over everything, the ghosts included.
      if (carrier.el !== container.lastElementChild) container.appendChild(carrier.el);
      for (const one of carrier.hidden) {
        one.saved = one.el.style.visibility;
        one.el.style.visibility = 'hidden';
      }
      for (const part of carrier.parts) part.shift = '';
    }
    tx.stamp = performance.now();
    if (tx.layer && !tx.layer.isConnected) {
      // Over what is leaving on its own, under everything that stays.
      let over = container.firstElementChild;
      while (over?.getAttribute(GHOST_ATTR) === UNDER) over = over.nextElementSibling;
      container.insertBefore(tx.layer, over);
    }
    tx.staged = true;
    render(tx, true);

    // Holding some children at their final size moved the others from where the
    // old layout had them: measured once, they slide from there.
    let shifted = false;
    for (const cell of tx.cells) {
      const was = cell.was;
      if (!was) continue;
      cell.was = null;
      const box = cell.el.getBoundingClientRect();
      cell.parts.forEach((part, i) => {
        const old = was[i];
        if (!old) return;
        const now = part.el.getBoundingClientRect();
        const dx = old.x - (now.left - box.left);
        const dy = old.y - (now.top - box.top);
        if (Math.abs(dx) < EPSILON && Math.abs(dy) < EPSILON) return;
        if (getComputedStyle(part.el).display === 'inline') {
          // Text that runs over several lines is not one box: it stays with its lines.
          if (linesOf(part.el) > 1) return;
          part.inline = true;
          part.el.style.display = 'inline-block';
        }
        part.dx = dx;
        part.dy = dy;
        shifted = true;
      });
    }
    // A named element starts where, and as big as, the snapshot saw it: in its
    // cell, or in the copy that flies it in from outside.
    const origin = originOf();
    const holders: Array<{ el: HTMLElement; parts: Part[]; rides: boolean }> = [
      ...tx.cells.map((cell) => ({ el: cell.el, parts: cell.parts, rides: true })),
      ...tx.carriers.map((carrier) => ({ el: carrier.el, parts: carrier.parts, rides: false })),
    ];
    for (const holder of holders) {
      const named = holder.parts.filter((part) => part.mark);
      if (named.length === 0) continue;
      for (const part of named) {
        const { mark, scale, base, cross } = part.mark as Match;
        part.mark = null;
        const cs = getComputedStyle(part.el);
        if (cs.display === 'inline') {
          // Text that runs over several lines is not one box: it stays with its lines.
          if (linesOf(part.el) > 1) continue;
          part.inline = true;
          part.el.style.display = 'inline-block';
        }
        const own = part.el.getBoundingClientRect();
        const text = scale > 0 ? textOf(part.el) : null;
        const then = mark.text && text ? mark.text : mark.box;
        const now = text ?? own;
        if (!(now.width > 0) || !(now.height > 0)) continue;
        // It starts as big as it was, from where it began. The same words are measured, not
        // scaled by their type: a font spaces its letters differently at each size. Other
        // words have no old extent to match, and start at the size of type they had.
        const typed = text !== null && cross;
        const sy = Math.min(5, Math.max(0.2, typed ? scale : then.h / now.height));
        const sx = typed ? sy : Math.min(5, Math.max(0.2, then.w / now.width));
        const resized = Math.abs(sx - 1) > 0.01 || Math.abs(sy - 1) > 0.01;
        // It is scaled about its own origin: the offset makes up for what that moves.
        const [ox = 0, oy = 0] = cs.transformOrigin.split(' ').map(parseFloat);
        const pivotX = own.left + ox;
        const pivotY = own.top + oy;
        const startX = resized ? pivotX + sx * (now.left - pivotX) : now.left;
        const startY = resized ? pivotY + sy * (now.top - pivotY) : now.top;
        // What carries it slides already: only the rest of the way is its own.
        const carrier = holder.rides
          ? holder.parts.find((other) => other !== part && other.trails && other.el.contains(part.el))
          : undefined;
        // Where it was is known in the container; where its holder is, on screen.
        const dx = base.x + then.x - (startX - origin.x) - (carrier?.dx ?? 0);
        const dy = base.y + then.y - (startY - origin.y) - (carrier?.dy ?? 0);
        const moved = Math.abs(dx) >= EPSILON || Math.abs(dy) >= EPSILON;
        if (!moved && !resized) continue;
        part.dx = dx;
        part.dy = dy;
        if (resized) {
          part.sx = sx;
          part.sy = sy;
        }
        shifted = true;
      }
    }
    if (shifted) render(tx, true);
  };

  /** Put every cell back into normal flow. The membrane, if any, stays. */
  const unstage = (tx: Transition): void => {
    if (!tx.staged) return;
    // Shells come back while transitions are still off: a cell that animates
    // its own colours would otherwise fade in from nothing with the membrane gone.
    for (const cell of tx.cells) {
      if (cell.liquid) restore(cell.el, SHELL_PROPS, cell.saved.slice(CELL_PROPS.length));
    }
    for (const cell of tx.cells) {
      if (cell.liquid) void getComputedStyle(cell.el).backgroundColor;
    }
    for (const cell of tx.cells) {
      restore(cell.el, CELL_PROPS, cell.saved);
      if (cell.el.getAttribute('style') === '') cell.el.removeAttribute('style');
      for (const part of cell.parts) {
        restore(part.el, part.own ? PART_OWN_PROPS : PART_PROPS, part.saved);
        // No trace left: an empty style attribute would make it differ from a fresh copy.
        if (part.el.getAttribute('style') === '') part.el.removeAttribute('style');
      }
    }
    for (const carrier of tx.carriers) {
      for (const one of carrier.hidden) {
        one.el.style.visibility = one.saved;
        if (one.el.getAttribute('style') === '') one.el.removeAttribute('style');
      }
    }
    if (tx.containerSaved) restore(container, CONTAINER_PROPS, tx.containerSaved);
    tx.containerSaved = null;
    tx.staged = false;
  };

  /** The copies that were flying named elements in are done: the elements are back in sight. */
  const land = (tx: Transition): void => {
    for (const carrier of tx.carriers) carrier.el.remove();
    tx.carriers = [];
  };

  /** Ancestors that would cut off a cell arriving from outside them. */
  let unclipped: HTMLElement[] = [];
  const reclip = (): void => {
    for (const el of unclipped) el.removeAttribute(UNCLIP_ATTR);
    unclipped = [];
  };

  /** Drop a transition where it stands; `fade` lets what the membrane alone was drawing dissolve. */
  const discard = (tx: Transition, fade = false): void => {
    tx.spring?.stop();
    unstage(tx);
    reclip();
    land(tx);
    // A ghost that was travelling keeps its destination: the next
    // transition carries it on from where it is now.
    const frame = frameOf(tx);
    for (const ghost of ghosts) {
      if (ghost.follow) {
        ghost.from = ghost.to = ghost.follow(frame);
        ghost.follow = undefined;
      } else if (ghost.from !== ghost.to) {
        ghost.from = rectAt(ghost.from, ghost.to, frame.g);
      }
    }
    const layer = tx.layer;
    if (layer && fade && supportsWaapi(layer)) {
      // The shells are back under it: only the neck and the droplets are seen to go.
      const remove = (): void => {
        fading.delete(layer);
        layer.remove();
      };
      fading.add(layer);
      layer
        .animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: fadeOutDuration,
          easing: tokens.easing.accelerate,
          fill: 'forwards',
        })
        .finished.then(remove, remove);
    } else {
      layer?.remove();
    }
    if (current === tx) current = null;
    tx.resolve();
  };

  const finish = (tx: Transition): void => {
    unstage(tx);
    reclip();
    land(tx);
    if (tx.layer) {
      // The real shells are back. Where one no longer looks like what the membrane
      // drew for it (its state changed in flight, or its rim was never drawn because
      // it is translucent), it eases from the one look into the other.
      for (const cell of tx.cells) {
        const look = cell.look;
        if (!cell.liquid || !look || !supportsWaapi(cell.el)) continue;
        const cs = getComputedStyle(cell.el);
        const rim = look.alpha < 1 || look.border === 0 ? 'transparent' : look.edge;
        const frames: PropertyIndexedKeyframes = {};
        if (cs.borderTopColor !== rim && parseFloat(cs.borderTopWidth) > 0) {
          frames.borderTopColor = [rim, cs.borderTopColor];
          frames.borderRightColor = [rim, cs.borderRightColor];
          frames.borderBottomColor = [rim, cs.borderBottomColor];
          frames.borderLeftColor = [rim, cs.borderLeftColor];
        }
        if (look.color && cs.backgroundColor !== look.color) {
          frames.backgroundColor = [look.color, cs.backgroundColor];
        }
        if (Object.keys(frames).length > 0) {
          cell.el.animate(frames, {
            duration: tokens.duration.fast,
            easing: tokens.easing.decelerate,
          });
        }
      }
      tx.layer.remove();
    }
    if (current === tx) current = null;
    tx.resolve();
    remember();
  };

  const startRelease = (tx: Transition, config: SpringConfig, velocity: number): void => {
    tx.phase = 'release';
    tx.spring = spring({
      from: 0,
      to: 1,
      velocity,
      ...config,
      restDelta: 0.001,
      restSpeed: 0.001,
      onUpdate: (p) => {
        tx.p = p;
        if (tx.staged) render(tx);
      },
      onRest: () => finish(tx),
    });
  };

  /** The build-up: tension grows on an exact clock until the neck snaps. */
  const startPinch = (tx: Transition, config: SpringConfig): void => {
    tx.phase = 'pinch';
    tx.spring = clock({
      duration: pinchMs,
      onUpdate: (t) => {
        tx.t = t;
        if (tx.staged) render(tx);
      },
      onRest: () => {
        startRelease(tx, config, 0);
        options.onSnap?.();
      },
    });
  };

  /* ---------------------------------------------------------------- */
  /* Membrane, ghosts and content                                      */
  /* ---------------------------------------------------------------- */

  const createMembrane = (tx: Transition): void => {
    const layer = document.createElement('div');
    layer.setAttribute(MEMBRANE_ATTR, '');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:absolute;inset:0;margin:0;pointer-events:none;';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;';
    layer.append(svg);
    tx.layer = layer;
    tx.svg = svg;
  };

  /** The path that draws every piece of membrane with the look of `shell`. */
  const inkOf = (tx: Transition, shell: Shell, was?: Shell): Ink => {
    // Its own rim would show through a translucent shell: that border fades in at the end instead.
    const border = shell.alpha < 1 ? 0 : shell.border;
    const key = `${shell.color}|${border}|${border > 0 ? shell.edge : ''}`;
    const known = tx.inks.get(key);
    if (known) return known;
    if (!tx.svg) createMembrane(tx);
    const fill = shell.color ?? 'none';
    const stroke = (color: string): SVGPathElement => {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('fill', fill);
      if (border > 0) {
        // Painted before the fill, a stroke only shows around the union of the subpaths.
        path.setAttribute('stroke', color);
        path.setAttribute('stroke-width', String(border * 2));
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('paint-order', 'stroke');
      }
      tx.svg?.append(path);
      return path;
    };
    const base = border > 0 && shell.edgeAlpha < 1 ? stroke(fill) : null;
    const ink: Ink = { path: stroke(shell.edge), base, border, draws: [], d: '' };
    if (was?.color && (was.color !== shell.color || was.edge !== shell.edge)) {
      // The cell it stands in for looked different a moment ago (hovered, pressed, another
      // card): the membrane takes over with that look and settles into the new one.
      const timing = { duration: tokens.duration.normal, easing: tokens.easing.decelerate };
      const rim = was.border > 0 ? was.edge : 'transparent';
      ink.path.animate({ fill: [was.color, fill], stroke: [rim, shell.edge] }, timing);
      base?.animate({ fill: [was.color, fill], stroke: [was.color, fill] }, timing);
    }
    tx.inks.set(key, ink);
    return ink;
  };

  const addShade = (tx: Transition, shadow: string, at: Shade['at']): void => {
    if (!shadow || !tx.layer) return;
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.boxShadow = shadow;
    tx.layer.insertBefore(el, tx.svg);
    tx.shades.push({ el, at });
  };

  /** A clone of a cell, out of flow at `from`, for what is no longer in the document. */
  const ghostOf = (
    source: HTMLElement,
    from: Rect,
    contentOnly: boolean,
    under = false,
  ): HTMLElement => {
    const el = source.cloneNode(true) as HTMLElement;
    el.removeAttribute(cellAttr);
    el.removeAttribute(fromAttr);
    el.removeAttribute('id');
    el.setAttribute(GHOST_ATTR, under ? UNDER : '');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('inert', '');
    pinOutOfFlow(el);
    el.style.pointerEvents = 'none';
    if (contentOnly) {
      hideShell(el);
      el.style.setProperty('box-shadow', 'none', 'important');
    }
    placeAt(el, from);
    // What leaves on its own does so behind the cells that stay, and behind their membrane.
    if (under) container.insertBefore(el, container.firstChild);
    else container.appendChild(el);
    return el;
  };

  /** Let a ghost dissolve. With `travelTo` or `follow` it goes with the cells that take its place. */
  const dissolve = (
    el: HTMLElement,
    from: Rect,
    travelTo: Rect | null,
    contentOnly: boolean,
    delay = 0,
    follow?: (frame: Frame) => Rect,
  ): void => {
    const ghost: Ghost = { el, from, to: travelTo ?? from, follow };
    // Content that travels keeps the size it had, and with it its line breaks.
    if (contentOnly && (travelTo || follow)) ghost.size = { w: from.w, h: from.h };
    ghosts.add(ghost);
    const remove = (): void => {
      ghosts.delete(ghost);
      el.remove();
    };
    const keyframes: Keyframe[] = contentOnly
      ? [
          { opacity: 1, filter: 'blur(0px)' },
          { opacity: 0, filter: CONTENT_BLUR },
        ]
      : travelTo
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { opacity: 1, transform: 'translateY(0)' },
            { opacity: 0, transform: `translateY(${exitY}px)` },
          ];
    const timing: KeyframeAnimationOptions = {
      duration: contentOnly || travelTo ? Math.round(fadeOutDuration * 1.5) : fadeOutDuration,
      // Dissolving content loses focus at once; a leaving shell accelerates away.
      easing: contentOnly ? tokens.easing.decelerate : tokens.easing.accelerate,
      delay,
      fill: 'forwards',
    };
    // A shell the membrane cannot pour goes to its heirs whole; what it holds still loses focus.
    if (!contentOnly && travelTo) for (const child of Array.from(el.children)) child.animate([{ filter: 'blur(0px)' }, { filter: CONTENT_BLUR }], { ...timing, easing: tokens.easing.decelerate });
    el.animate(keyframes, timing).finished.then(remove, remove);
  };

  /** Hide in a ghost every child node that `keep` does not ask for. */
  const keepOnly = (el: HTMLElement, keep: (index: number) => boolean): void => {
    Array.from(el.childNodes).forEach((child, i) => {
      if (keep(i)) return;
      if (child instanceof HTMLElement || child instanceof SVGElement) {
        child.style.visibility = 'hidden';
      } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
        // Loose text cannot be hidden: a hidden copy keeps its place.
        const blank = document.createElement('span');
        blank.style.visibility = 'hidden';
        blank.textContent = child.textContent;
        child.replaceWith(blank);
      }
    });
  };

  /**
   * Show a clone of a cell that left the document while it dissolves.
   * `travelTo` makes it follow the cells that absorb it; `contentOnly` drops
   * its shell (the membrane draws it) and blurs it out instead of drifting.
   */
  const addGhost = (
    source: HTMLElement,
    from: Rect,
    travelTo: Rect | null,
    contentOnly: boolean,
    delay = 0,
    keep?: (child: ChildNode, index: number) => boolean,
    follow?: (frame: Frame) => Rect,
    under = false,
  ): HTMLElement => {
    const el = ghostOf(source, from, contentOnly, under);
    // Only part of what it held goes away: the rest is already in the new cell.
    if (keep) keepOnly(el, (i) => keep(source.childNodes[i] as ChildNode, i));
    dissolve(el, from, travelTo, contentOnly, delay, follow);
    return el;
  };

  /** Cells under this container that arrived in another one in this commit. */
  const arrivals = (): HTMLElement[] =>
    Array.from(claims)
      .map((key) =>
        // The live one, not its copy in a block that is leaving.
        Array.from(container.querySelectorAll<HTMLElement>(`[${cellAttr}="${CSS.escape(key)}"]`)).find(
          (el) => !el.closest(`[${GHOST_ATTR}]`),
        ),
      )
      .filter((el): el is HTMLElement => el !== undefined && el.parentElement !== container);

  /** What fades in, minus the cells that arrive from elsewhere and what holds them. */
  const spare = (targets: Element[]): Element[] => {
    const kept = arrivals();
    if (kept.length === 0) return targets;
    const out: Element[] = [];
    const visit = (target: Element): void => {
      if (kept.includes(target as HTMLElement)) return;
      if (kept.some((el) => target.contains(el))) {
        for (const child of Array.from(target.children)) visit(child);
        return;
      }
      out.push(target);
    };
    targets.forEach(visit);
    return out;
  };

  /** A cell that went to another container is not seen leaving this one. */
  const sweep = (): void => {
    // Every container of the commit has staged: what follows a moving one is placed again before the paint.
    if (current?.staged) render(current);
    for (const copy of Array.from(container.querySelectorAll<HTMLElement>(`:scope > [${GHOST_ATTR}]`))) {
      const was = copy.getAttribute(WAS_ATTR);
      if (was && claims.has(was)) {
        for (const ghost of ghosts) if (ghost.el === copy) ghosts.delete(ghost);
        copy.remove();
        continue;
      }
      for (const inner of Array.from(copy.querySelectorAll<HTMLElement>(`[${cellAttr}]`))) {
        if (claims.has(inner.getAttribute(cellAttr) ?? '')) inner.style.visibility = 'hidden';
      }
    }
  };
  sweepers.add(sweep);

  /** New content appears inside a shell that is already there. */
  const revealContent = (
    el: HTMLElement,
    delay: number,
    condense: boolean,
    only?: Element[],
  ): void => {
    const children: Element[] = Array.from(el.children).filter(
      (c): c is HTMLElement => c instanceof HTMLElement,
    );
    const targets = spare(only ?? (children.length > 0 ? children : [el]));
    const keyframes: Keyframe[] = condense
      ? [
          { opacity: 0, filter: CONTENT_BLUR },
          { opacity: 1, filter: 'blur(0px)' },
        ]
      : [{ opacity: 0 }, { opacity: 1 }];
    targets.forEach((target, i) => {
      target.animate(keyframes, {
        duration: condense ? Math.round(fadeInDuration * 1.3) : fadeInDuration,
        delay: delay + i * staggerChildren,
        easing: tokens.easing.decelerate,
        fill: 'backwards',
      });
    });
  };

  /* ---------------------------------------------------------------- */
  /* Public API                                                        */
  /* ---------------------------------------------------------------- */

  const measure = (record: boolean): void => {
    const next = new Map<string, Snap>();
    const origin = originOf();
    for (const [key, el] of collect()) {
      const rect = rectOf(el, origin);
      const kids = pinContent ? kidsOf(el, rect, origin) : null;
      const version = el.getAttribute(versionAttr);
      // The copy stands in for what it shows now, if it shows something else when it plays.
      const copy = version === null ? null : (el.cloneNode(true) as HTMLElement);
      next.set(key, { el, rect, shell: null, marks: null, kids, version, copy });
    }
    // Named elements are measured in the cell that holds them, as they look right now.
    const named = container.querySelectorAll<HTMLElement>(`[${partAttr}]`);
    if (named.length > 0) {
      const owners = new Map<Element, Snap>();
      for (const entry of next.values()) owners.set(entry.el, entry);
      // One that is flying in is where its copy is, not where it waits out of sight.
      const flying = new Map<HTMLElement, HTMLElement>();
      for (const carrier of current?.carriers ?? []) {
        for (const one of carrier.hidden) flying.set(one.el, one.twin);
      }
      for (const el of named) {
        // It belongs to the nearest cell around it: one of ours, or it is not ours.
        const host = hostOf(el);
        const owner = host ? owners.get(host) : undefined;
        const name = el.getAttribute(partAttr);
        if (!owner || !name) continue;
        const marks = (owner.marks ??= new Map<string, Mark>());
        if (marks.has(name)) continue;
        const twin = flying.get(el);
        marks.set(name, { ...markOf(twin ?? el, owner.rect, origin), flying: twin !== undefined });
      }
    }
    if (record) {
      // Every cell under this one, at any depth, may turn up in another container.
      const at = performance.now();
      for (const el of Array.from(container.querySelectorAll<HTMLElement>(`[${cellAttr}]`))) {
        const key = el.getAttribute(cellAttr);
        if (!key || el.closest(`[${GHOST_ATTR}]`)) continue;
        const r = el.getBoundingClientRect();
        const cell = { x: r.left - origin.x, y: r.top - origin.y, w: r.width, h: r.height };
        let marks: Map<string, Mark> | null = null;
        for (const named of marksIn(el)) {
          const name = named.getAttribute(partAttr);
          if (!name || marks?.has(name)) continue;
          (marks ??= new Map()).set(name, markOf(named, cell, origin));
        }
        sightings.set(key, { el, screen: { x: r.left, y: r.top, w: r.width, h: r.height }, marks, at });
      }
    }
    snapOrigin = origin;
    snapScroll = scrollsOf();
    snapSize = sizeOf();
    snapMotion = null;
    const tx = current;
    if (tx) {
      // What was moving keeps its momentum, wherever it is sent next.
      if (tx.phase === 'release' && tx.spring && !tx.spring.done) {
        const speed = tx.spring.velocity * (tx.pinching ? 1 - SPLIT : 1);
        snapMotion = new Map();
        for (const cell of tx.cells) {
          if (cell.follow) continue;
          snapMotion.set(cell.key, {
            x: (cell.to.x - cell.from.x) * speed,
            y: (cell.to.y - cell.from.y) * speed,
            w: (cell.to.w - cell.from.w) * speed,
            h: (cell.to.h - cell.from.h) * speed,
          });
        }
        // A named element on its way has a speed of its own, on top of its cell's.
        const drift = (key: string, parts: Part[]): void => {
          for (const part of parts) {
            const name = part.id === null ? null : part.el.getAttribute(partAttr);
            if (!name || (part.dx === 0 && part.dy === 0)) continue;
            snapMotion?.set(`${key}\n${name}`, { x: -part.dx * speed, y: -part.dy * speed, w: 0, h: 0 });
          }
        };
        if (frameOf(tx).g < 1) {
          for (const cell of tx.cells) drift(cell.key, cell.parts);
          for (const carrier of tx.carriers) drift(carrier.cell.key, carrier.parts);
        }
      }
      // Pause it and give the DOM back in pristine flow before anything
      // mutates it; play() decides whether to resume or to start anew.
      tx.spring?.stop();
      unstage(tx);
    }
    // Shells are read last: a staged cell has handed its shell to the membrane.
    if (liquid) {
      for (const entry of next.values()) entry.shell = shellOf(entry.el);
    }
    snap = next;
  };

  const record = (): void => {
    foreseen = null;
    measure(true);
  };
  // A layout inside one of its cells may end up elsewhere with this change: it records too.
  const snapshot = (): void => {
    record();
    for (const engine of engines) {
      if (engine !== self && !engine.pending() && container.contains(engine.container)) engine.snapshot();
    }
  };

  /** What places itself by measuring (the mark of an indicator) gets there before the layout is read. */
  const announce = (): void => {
    if (typeof Event === 'function') container.dispatchEvent(new Event(MEASURE_EVENT));
  };

  const foresee = (): void => {
    if (!snap || foreseen) return;
    announce();
    foreseen = atEnd(() => {
      const after = collect();
      const origin = originOf();
      const rects = new Map<string, Rect>();
      for (const [key, el] of after) rects.set(key, rectOf(el, origin));
      return { after, rects, size: sizeOf(), origin, at: stagings };
    });
  };

  /** A child that is the container of a layout in transition. */
  const ownStage = (kid: HTMLElement): boolean => {
    for (const engine of engines) if (engine !== self && engine.busy() && kid === engine.container) return true;
    return false;
  };
  /** A child that is, or holds, a layout in transition: what is inside moves on its own, so it is not relayed. */
  const selfMoving = (kid: HTMLElement): boolean => {
    for (const engine of engines) {
      if (engine !== self && engine.busy() && (kid === engine.container || kid.contains(engine.container))) return true;
    }
    return false;
  };

  /** A render that changed nothing about the layout must not restart the motion. */
  const canResume = (
    tx: Transition,
    after: Map<string, HTMLElement>,
    afterRects: Map<string, Rect>,
    afterSize: Size,
    origin: Point,
  ): boolean => {
    if (!tx.spring || after.size !== tx.cells.length || !sameSize(afterSize, tx.toSize)) {
      return false;
    }
    return tx.cells.every((cell) => {
      const rect = afterRects.get(cell.key);
      if (after.get(cell.key) !== cell.el || rect === undefined || !sameRect(rect, cell.to)) {
        return false;
      }
      // The same box is not enough: what it holds has to end where it was going to.
      return cell.rest === null || sameRest(cell.rest, restOf(cell.el, rect, origin));
    });
  };

  /** Where it ends is read inside the cells around it as they end, not as they are in flight. */
  const atEnd = <T>(read: () => T): T => {
    const undo: Array<() => void> = [];
    for (const engine of engines) {
      if (engine === self || !engine.container.contains(container)) continue;
      const back = engine.settle(container);
      if (back) undo.push(back);
    }
    try {
      return read();
    } finally {
      for (const back of undo.reverse()) back();
    }
  };
  const settle = (el: HTMLElement): (() => void) | null => {
    const cell = current?.staged ? current.cells.find((one) => one.el !== el && one.el.contains(el)) : undefined;
    if (!cell) return null;
    const { width, height } = cell.el.style;
    cell.el.style.width = `${Math.max(0, cell.to.w)}px`;
    cell.el.style.height = `${Math.max(0, cell.to.h)}px`;
    return () => {
      cell.el.style.width = width;
      cell.el.style.height = height;
    };
  };

  const play = (override?: PlayOptions): Promise<void> => atEnd(() => playNow(override));
  const playNow = (override?: PlayOptions): Promise<void> => {
    // The layouts inside that recorded with this one and nobody has played go first, the innermost first.
    const nested = [...engines].filter((engine) => engine !== self && engine.pending() && container.contains(engine.container));
    if (snap && nested.length > 0) {
      foresee();
      nested.sort((a, b) => depthOf(b.container) - depthOf(a.container));
      for (const engine of nested) void engine.play(override);
    }
    const before = snap;
    const beforeSize = snapSize;
    const motion = snapMotion;
    const beforeOrigin = snapOrigin;
    const beforeScroll = snapScroll;
    snap = null;
    snapSize = null;
    snapOrigin = null;
    snapScroll = null;
    snapMotion = null;
    const seen = foreseen;
    foreseen = null;
    if (!before || !beforeSize) return current ? current.promise : Promise.resolve();

    announce();
    // The layouts around this one see where they end now, before this one is in their way.
    for (const engine of engines) if (related(engine.container, container)) engine.foresee();
    const after = collect();
    const waapi = supportsWaapi(container);
    const paused = current;

    if (respectRM && prefersReducedMotion()) {
      if (paused) discard(paused);
      if (waapi) {
        for (const [key, el] of after) {
          if (before.has(key)) continue;
          el.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: tokens.duration.fast,
            easing: 'linear',
          });
        }
      }
      return Promise.resolve();
    }

    // A related layout staged since this one looked: what it saw then is where it ends.
    const trusted =
      seen !== null &&
      seen.after.size === after.size &&
      [...after].every(([key, el]) => seen.after.get(key) === el) &&
      [...engines].some((engine) => engine.stagedAt > seen.at && related(engine.container, container))
        ? seen
        : null;
    const afterRects = trusted ? trusted.rects : new Map<string, Rect>();
    const origin = trusted ? trusted.origin : originOf();
    if (!trusted) for (const [key, el] of after) afterRects.set(key, rectOf(el, origin));

    /**
     * Inside a cell that is still the same node: where its children were, when one
     * of them is elsewhere now, and the ones that were not there.
     */
    const inner = new Map<string, Inner | null>();
    const insideOf = (key: string): Inner | null => {
      const known = inner.get(key);
      if (known !== undefined) return known;
      const old = before.get(key);
      const el = after.get(key);
      const rect = afterRects.get(key);
      const now = old?.kids && el && rect && old.el === el ? kidsOf(el, rect, origin) : null;
      let found: Inner | null = null;
      if (now && old?.kids && el) {
        let moved = false;
        const born: HTMLElement[] = [];
        const was = childrenOf(el).map((kid) => {
          const here = now.get(kid);
          const there = old.kids?.get(kid);
          if (here && !there) born.push(kid);
          if (!here || !there) return null;
          if (Math.abs(here.x - there.x) >= EPSILON || Math.abs(here.y - there.y) >= EPSILON) moved = true;
          return there;
        });
        if (moved || born.length > 0) found = { was, born };
      }
      inner.set(key, found);
      return found;
    };
    /** A named element of the cell is not where, or as big as, the snapshot saw it. */
    const marksMoved = (key: string): boolean => {
      const marks = before.get(key)?.marks;
      const rect = afterRects.get(key);
      if (!marks || !rect) return false;
      const here = new Set<string>();
      const moved = marksIn(after.get(key) as HTMLElement).some((el) => {
        const name = el.getAttribute(partAttr) ?? '';
        here.add(name);
        const mark = marks.get(name);
        if (!mark) return false;
        const now = rectOf(el, origin);
        return !sameRect(mark.box, { x: now.x - rect.x, y: now.y - rect.y, w: now.w, h: now.h });
      });
      // One that is no longer in its cell may be in another: that is a move too.
      return moved || Array.from(marks.keys()).some((name) => !here.has(name));
    };
    const afterSize = trusted ? trusted.size : sizeOf();

    // The page scrolled with the mutation (a navigation resets it): everything
    // starts from where it was on screen, not from where it was in the container.
    if (beforeOrigin && beforeScroll && scrolledSince(beforeScroll)) {
      const dx = beforeOrigin.x - origin.x;
      const dy = beforeOrigin.y - origin.y;
      for (const entry of before.values()) {
        entry.rect = { ...entry.rect, x: entry.rect.x + dx, y: entry.rect.y + dy };
      }
    }

    // A cell new here that was elsewhere on the page a moment ago comes from there.
    const arrived = new Map<string, Sighting>();
    const now = performance.now();
    for (const [key, el] of after) {
      if (before.has(key)) continue;
      const seen = sightings.get(key);
      if (!seen || now - seen.at > SIGHTING_MS || (seen.el !== el && seen.el.isConnected)) continue;
      const { screen } = seen;
      before.set(key, {
        el: seen.el,
        rect: { x: screen.x - origin.x, y: screen.y - origin.y, w: screen.w, h: screen.h },
        shell: null,
        marks: seen.marks,
        kids: null,
      });
      arrived.set(key, seen);
      claims.add(key);
    }
    queueSweep();

    if (paused) {
      if (canResume(paused, after, afterRects, afterSize, origin)) {
        stage(paused);
        paused.spring?.retarget(1);
        return paused.promise;
      }
      discard(paused, true);
    }
    lively = (override?.scheme ?? options.scheme ?? 'expressive') === 'expressive';
    pinchMs = lively ? PINCH_MS : PINCH_QUICK_MS;

    /* ---- What happened to each cell ---- */

    let changed = !sameSize(beforeSize, afterSize);
    const cells = new Map<string, LiveCell>();
    /** New cells and the cells (present before) they are born from. */
    const newborn = new Map<string, string[]>();
    const entered: HTMLElement[] = [];
    /** New cells born from one that is not a cell of this container. */
    const budded: HTMLElement[] = [];
    /** Cells that kept their id on another node with other content: one screen replaced by the next. */
    const replaced: string[] = [];
    const order = Array.from(after.keys());

    /** The nearest sibling that was already there: before it first, then after it. */
    const neighbour = (index: number): string | undefined => {
      for (let i = index - 1; i >= 0; i -= 1) {
        const key = order[i];
        if (key !== undefined && before.has(key)) return key;
      }
      return order.slice(index + 1).find((key) => before.has(key));
    };

    order.forEach((key, index) => {
      const el = after.get(key) as HTMLElement;
      const to = afterRects.get(key) as Rect;
      const previous = before.get(key);
      let from = to;
      if (previous) {
        from = previous.rect;
        // Same cell on another node: only what it holds can have changed.
        if (previous.el !== el && !previous.el.isConnected && previous.el.innerHTML !== el.innerHTML) {
          changed = true;
          replaced.push(key);
        } else if (previous.el === el && previous.copy && previous.version !== el.getAttribute(versionAttr)) {
          // Another version on the same node: the copy is the node it replaces.
          previous.el = previous.copy;
          changed = true;
          replaced.push(key);
        }
      } else {
        changed = true;
        let origins = sourcesOf(el).filter((source) => before.has(source));
        if (origins.length === 0 && budding) {
          const mother = neighbour(index);
          if (mother !== undefined) origins = [mother];
        }
        // An origin in another container, or deeper in this one, was seen there a moment ago.
        const far = origins.length > 0 ? [] : sourcesOf(el).flatMap((source) => {
          const seen = sightings.get(source);
          return seen && now - seen.at <= SIGHTING_MS ? [seen.screen] : [];
        });
        if (origins.length > 0) {
          from = union(origins.map((origin) => (before.get(origin) as Snap).rect));
          newborn.set(key, origins);
        } else if (far.length > 0) {
          from = union(far.map((r) => ({ x: r.x - origin.x, y: r.y - origin.y, w: r.w, h: r.h })));
          budded.push(el);
        } else {
          entered.push(el);
        }
      }
      if (!sameRect(from, to)) changed = true;
      cells.set(key, {
        key,
        el,
        from,
        to,
        liquid: false,
        still: false,
        saved: [],
        travels: false,
        parts: [],
        was: null,
        clip: false,
        rest: null,
      });
    });

    // What arrived from elsewhere goes with its container, which may be moving too.
    for (const [key, seen] of arrived) {
      const cell = cells.get(key);
      if (!cell) continue;
      const to = cell.to;
      cell.follow = (frame) => {
        const o = originOf();
        const from = { x: seen.screen.x - o.x, y: seen.screen.y - o.y, w: seen.screen.w, h: seen.screen.h };
        return rectAt(from, to, frame.g);
      };
    }

    const leaving = new Map<string, Snap>();
    for (const [key, previous] of before) {
      if (after.has(key)) continue;
      changed = true;
      // It went to another container, which takes it from here.
      if (claims.has(key)) continue;
      // Only a node that really left the document can be shown as a ghost.
      if (!previous.el.isConnected) leaving.set(key, previous);
    }
    // Provenance works both ways: a cell that leaves goes back into the one
    // it was born from, if that one is still there.
    const returning = new Map<string, string[]>();
    for (const [key, previous] of leaving) {
      const home = sourcesOf(previous.el).find((source) => before.has(source) && after.has(source));
      if (home !== undefined) returning.set(home, [...(returning.get(home) ?? []), key]);
    }

    if (!changed) {
      // No cell moved: a child or a named element may still have, inside one that stayed.
      changed = order.some((key) => insideOf(key) !== null || marksMoved(key));
    }
    if (!changed) return Promise.resolve();

    let resolve: () => void = () => undefined;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    const tx: Transition = {
      cells: [],
      carriers: [],
      layer: null,
      svg: null,
      inks: new Map(),
      shades: [],
      fromSize: beforeSize,
      toSize: afterSize,
      containerSaved: null,
      pinching: false,
      phase: 'release',
      t: 0,
      p: 0,
      lag: 0,
      stamp: 0,
      spring: null,
      staged: false,
      promise,
      resolve,
    };

    /* ---- Families: who divides from whom, who fuses into whom ---- */

    const useMembrane = liquid && waapi;
    // Leaving cells whose shell and travel are handled by a liquid family.
    const absorbed = new Map<string, Rect | null>();
    const condensing = new Map<string, number>();
    let pinching = false;

    if (useMembrane) {
      // Division: every newborn that names exactly one origin joins its family.
      const divisions = new Map<string, string[]>();
      for (const [key, origins] of newborn) {
        const origin = origins.length === 1 ? origins[0] : undefined;
        if (origin !== undefined) divisions.set(origin, [...(divisions.get(origin) ?? []), key]);
      }
      for (const [origin, daughters] of divisions) {
        const mother = before.get(origin) as Snap;
        const persists = after.has(origin);
        // One member carries on as the body of the mother; the others bud off it.
        const bodyKey = persists ? origin : (daughters[0] as string);
        const buds = daughters.filter((key) => key !== bodyKey);
        const bodyShell = shellOf(after.get(bodyKey) as HTMLElement);
        const budShells = buds.map((key) => shellOf(after.get(key) as HTMLElement));
        if (!mother.shell?.color || !bodyShell.color || budShells.some((s) => !s.color)) continue;
        const ink = inkOf(tx, bodyShell, mother.shell);
        const whole = mother.rect;

        const body = cells.get(bodyKey) as LiveCell;
        const bodyTo = body.to;
        body.liquid = true;
        body.look = bodyShell;
        if (!persists) {
          body.from = whole;
          condensing.set(bodyKey, buds.length > 0 ? Math.round(pinchMs / 2) : fadeInDelay);
        }
        if (leaving.has(origin)) absorbed.set(origin, null);
        // With buds, the body draws back ahead of everything else to free them.
        const bodyAt = (frame: Frame): Rect =>
          buds.length === 0
            ? rectAt(whole, bodyTo, frame.g)
            : rectAt(whole, bodyTo, RETREAT * frame.t + (1 - RETREAT) * frame.p);
        if (buds.length > 0) body.follow = bodyAt;
        const firstBud = buds[0] === undefined ? undefined : cells.get(buds[0]);
        const bodyAxis = unit(centre(whole), centre(firstBud ? firstBud.to : bodyTo));
        const bodyShape = (frame: Frame): Shape => {
          // It gathers itself before the bud leaves and recoils after the snap.
          const gather = buds.length > 0 ? -0.04 * Math.sin(Math.PI * clamp01(frame.t / 0.45)) : 0;
          const recoil = buds.length > 0 && lively ? wobble(frame) * 0.4 : 0;
          return { ...stretch(bodyAt(frame), bodyAxis, gather + recoil), r: bodyShell.radius };
        };
        addShade(tx, bodyShell.shadow, bodyShape);
        ink.draws.push((frame, border) => roundRect(pad(bodyShape(frame), border)));
        if (buds.length === 0) continue;

        const snapFrame: Frame = { t: 1, p: 0, g: SPLIT };
        buds.forEach((key, i) => {
          const cell = cells.get(key) as LiveCell;
          const shell = budShells[i] as Shell;
          const to = cell.to;
          const target = centre(to);
          const size = Math.min(34, Math.max(12, Math.min(to.w, to.h) * 0.22));
          // It starts inside the mother, at the point nearest to where it is going.
          const start = nearest(target, whole, size + 2);
          const axis = unit(centre(whole), target);
          const snapAt = mix(start, target, TRAVEL);
          const bulbCentre = (frame: Frame): Point =>
            mix(start, target, TRAVEL * frame.t + (1 - TRAVEL) * frame.p);
          const bulb = (frame: Frame): Shape => {
            if (frame.t < 1) return disc(bulbCentre(frame), size * (0.55 + 0.45 * frame.t));
            // Released: the small bulb inflates into the whole cell.
            const rect = rectAt(disc(snapAt, size), to, frame.p);
            return {
              ...stretch(rect, axis, lively ? wobble(frame) : 0),
              r: lerp(size, shell.radius, clamp01(frame.p)),
            };
          };
          cell.liquid = true;
          cell.look = shell;
          cell.from = disc(start, size * 0.55);
          cell.follow = bulb;
          condensing.set(key, pinchMs);
          addShade(tx, shell.shadow, bulb);
          inkOf(tx, shell).draws.push((frame, border) => roundRect(pad(bulb(frame), border)));

          // Droplets fly from where the neck snaps out along the gap that opens
          // between the two cells: the only place where they stay in sight.
          const across = { x: -axis.y, y: axis.x };
          const gap = mix(nearest(target, bodyTo, 0), nearest(centre(bodyTo), to, 0), 0.5);
          const drops = lively
            ? [
                [14, 3, 4.4],
                [-24, -2, 3.4],
                [37, -3, 2.6],
                [-45, 2, 2],
              ]
            : [];
          const droplets = drops.map(([side = 0, along = 0, radius = 0]) => ({
            // A small bud throws small droplets, and not as far.
            to: move(move(gap, across, (side * size) / 34), axis, along),
            size: radius * Math.max(0.5, size / 34),
          }));
          /** What the neck was when it snapped: the tail and the nub draw back from there. */
          let parted: Neck | null | undefined;

          ink.draws.push((frame, border) => {
            const from = pad(bodyShape(frame), border);
            const tip = bulbCentre(frame);
            if (frame.t < 1) {
              const neck = neckOf(from, tip, size * (0.55 + 0.45 * frame.t) - border, frame.t);
              return neck ? neckPath(neck) : '';
            }
            if (parted === undefined) {
              parted = neckOf(pad(bodyShape(snapFrame), border), snapAt, size - border, 1);
            }
            if (!parted) return '';
            const k = clamp01(frame.p);
            // The mother draws her tail back; the bud swallows its own sooner.
            const tail = Math.pow(1 - clamp01(k / 0.55), 2);
            const nub = Math.pow(1 - clamp01(k / 0.3), 2);
            let d = cusp(from, tip, parted.half * (0.35 + 0.65 * tail), parted.waist * tail);
            if (nub > 0) {
              d += cusp(
                pad(bulb(frame), border),
                surface(tip, from).at,
                size * 0.8 * nub,
                (parted.span - parted.waist) * nub,
              );
            }
            const flight = 1 - (1 - k) * (1 - k);
            for (const droplet of droplets) {
              const radius = droplet.size * smooth(0, 0.05, k) * Math.pow(1 - k, 0.8);
              if (radius > 0.3) d += roundRect(disc(mix(parted.at, droplet.to, flight), radius));
            }
            return d;
          });
        });
        pinching = true;
      }

      // Fusion: cells that leave into an heir travel to their share of it.
      for (const [heirKey, heirEl] of after) {
        if (cells.get(heirKey)?.liquid) continue;
        const sources = [...sourcesOf(heirEl), ...(returning.get(heirKey) ?? [])].filter(
          (s, i, all) => leaving.has(s) && !absorbed.has(s) && all.indexOf(s) === i,
        );
        const persists = before.has(heirKey);
        if (sources.length === 0 || (!persists && sources.length < 2)) continue;
        const heir = cells.get(heirKey) as LiveCell;
        const heirShell = shellOf(heirEl);
        const parts = sources.map((s) => leaving.get(s) as Snap);
        if (!heirShell.color || parts.some((part) => !part.shell?.color)) continue;
        const ink = inkOf(tx, heirShell);
        const rects = parts.map((part) => part.rect);
        // An heir that was already there is the body: the others pour into it.
        const shares = slices(heir.to, rects).map((share) =>
          swell(share, heirShell.radius + 2, heir.to),
        );
        // Fusing cells round off midway, like two drops about to touch.
        const drop =
          (from: Rect, to: Rect, radius: number): Shade['at'] =>
          (frame) => {
            const d = Math.sin(Math.PI * clamp01(frame.g));
            const r = rectAt(from, to, frame.g);
            const inset = 1.5 * d;
            return {
              x: r.x + inset,
              y: r.y + inset,
              w: r.w - inset * 2,
              h: r.h - inset * 2,
              r: radius + d * Math.min(36, Math.min(r.w, r.h) * 0.3),
            };
          };
        const drops = parts.map((part, i) => {
          const shell = part.shell as Shell;
          const at = drop(part.rect, shares[i] as Rect, shell.radius);
          addShade(tx, shell.shadow, at);
          inkOf(tx, shell).draws.push((frame, border) => roundRect(pad(at(frame), border)));
          absorbed.set(sources[i] as string, shares[i] as Rect);
          return at;
        });
        if (persists) {
          // It is drawn over its whole box, so what it holds never leaves the liquid.
          const at = drop(heir.from, heir.to, heirShell.radius);
          addShade(tx, heirShell.shadow, at);
          ink.draws.push((frame, border) => roundRect(pad(at(frame), border)));
          drops.push(at);
        } else {
          condensing.set(heirKey, fadeInDelay + 100);
        }
        // What bridges them before they touch and fills the notch once they have.
        ink.draws.push((frame, border) => {
          const shapes = drops.map((at) => pad(at(frame), border));
          // Nothing bridges them at rest: the liquid comes with the motion.
          const k = smooth(0, 0.3, frame.g);
          let d = '';
          shapes.forEach((one, i) => {
            for (const other of shapes.slice(i + 1)) d += weld(one, other, k);
          });
          return d;
        });
        heir.liquid = true;
        heir.look = heirShell;
      }
      tx.pinching = pinching;
    }

    tx.cells = Array.from(cells.values());
    // What each cell is on its way to, inside: a later render resumes only towards the same.
    for (const cell of tx.cells) cell.rest = restOf(cell.el, cell.to, origin);

    /* ---- Content: carried along, and laid out as it will end ---- */

    const partOf = (
      el: HTMLElement,
      hold: string | null,
      mark: Match | null = null,
      trails = true,
    ): Part => ({
      el,
      trails,
      hold,
      dx: 0,
      dy: 0,
      sx: 1,
      sy: 1,
      mark,
      id: mark ? `${mark.from}\n${el.getAttribute(partAttr) ?? ''}` : null,
      inline: false,
      own: false,
      saved: [],
      shift: '',
    });
    /**
     * The width to hold a child at: the one it is laid out with now, as computed
     * (a pressed cell is scaled, so its measured boxes would fall short). Only
     * text in a box of its own can be held; inline text cannot.
     */
    const holdOf = (kid: HTMLElement, always = false): string | null => {
      if ((!always && !hasText(kid)) || ownStage(kid)) return null;
      const cs = getComputedStyle(kid);
      return cs.display !== 'inline' && cs.width.endsWith('px') ? cs.width : null;
    };
    /**
     * The named elements of a cell that it already held: the same ones, wherever
     * they are now. One inside another goes with it.
     */
    const matchOf = (el: HTMLElement, mark: Mark, old: Snap, from: string, flies: boolean): Match => {
      const base = old.rect;
      const reworded = mark.label !== (el.textContent ?? '');
      const text = mark.text && mark.font > 0 ? textOf(el) : null;
      if (!text) return { mark, from, base, flies, scale: 0, cross: reworded };
      // Text grows with its type. If at its old size it would not be as tall as it
      // was (other lines), or not as wide for that height (other breaks), it is not
      // the same picture: it crossfades. A font that spaces its letters differently
      // at each size, as system fonts do, stays well within these margins.
      const scale = mark.font / (parseFloat(getComputedStyle(el).fontSize) || mark.font);
      const was = mark.text;
      const tall = was && text.height > 0 ? was.h / text.height : scale;
      const reshaped =
        was !== null &&
        (Math.abs(was.h - text.height * scale) > Math.max(2, was.h * 0.2) ||
          Math.abs(was.w - text.width * tall) > Math.max(2, was.w * 0.15));
      return { mark, from, base, flies, scale, cross: reworded || reshaped };
    };
    const sameIn = (cell: LiveCell, old: Snap | undefined): Map<HTMLElement, Match> => {
      const same = new Map<HTMLElement, Match>();
      if (!old?.marks || !waapi) return same;
      const taken = new Set<Mark>();
      for (const el of marksIn(cell.el)) {
        const mark = old.marks.get(el.getAttribute(partAttr) ?? '');
        // A name stands for one element, the first that carries it.
        if (!mark || taken.has(mark)) continue;
        taken.add(mark);
        if (Array.from(same.keys()).some((outer) => outer.contains(el))) continue;
        // Caught while it was flying in, with some of it still outside its cell: it flies on.
        const inside =
          Math.max(0, Math.min(mark.box.x + mark.box.w, old.rect.w) - Math.max(mark.box.x, 0)) *
          Math.max(0, Math.min(mark.box.y + mark.box.h, old.rect.h) - Math.max(mark.box.y, 0));
        const flies = mark.flying && inside < 0.99 * mark.box.w * mark.box.h;
        same.set(el, matchOf(el, mark, old, cell.key, flies));
      }
      return same;
    };

    /* ---- Named elements that are in another cell now ---- */

    /** By the cell they are in now: where each one comes from. */
    const arrivals = new Map<string, Map<HTMLElement, Match>>();
    /** Old elements kept out of the copies made of their old cell, and what to give them back. */
    const muted: Array<[HTMLElement, string]> = [];
    /** Out of every copy of the node it was in: the element itself is on its way. */
    const mute = (old: Snap, name: string): void => {
      if (old.el.isConnected) return;
      const gone = marksIn(old.el).find((el) => el.getAttribute(partAttr) === name);
      if (!gone) return;
      muted.push([gone, gone.style.visibility]);
      gone.style.visibility = 'hidden';
    };
    if (waapi) {
      // What each cell had under a name that it no longer has...
      const loose: Array<{ key: string; name: string; mark: Mark; old: Snap }> = [];
      for (const [key, old] of before) {
        if (!old.marks) continue;
        const el = after.get(key);
        const kept = new Set(el ? marksIn(el).map((part) => part.getAttribute(partAttr)) : []);
        for (const [name, mark] of old.marks) {
          if (!kept.has(name)) loose.push({ key, name, mark, old });
        }
      }
      // ...and what each cell has under a name that it did not have.
      const wanted: Array<{ key: string; name: string; el: HTMLElement }> = [];
      if (loose.length > 0) {
        for (const [key, el] of after) {
          const had = before.get(key)?.marks;
          const seen = new Set<string>();
          for (const part of marksIn(el)) {
            const name = part.getAttribute(partAttr) ?? '';
            if (!name || seen.has(name) || had?.has(name)) continue;
            seen.add(name);
            if (loose.some((one) => one.name === name)) wanted.push({ key, name, el: part });
          }
        }
      }
      const take = (want: (typeof wanted)[number], one: (typeof loose)[number]): void => {
        loose.splice(loose.indexOf(one), 1);
        wanted.splice(wanted.indexOf(want), 1);
        const match = matchOf(want.el, one.mark, one.old, one.key, true);
        arrivals.set(want.key, (arrivals.get(want.key) ?? new Map()).set(want.el, match));
        // If it does not look the same, its old self stays where it was, to dissolve.
        if (!match.cross) mute(one.old, one.name);
      };
      const kin = (a: string, b: string): boolean =>
        newborn.get(a)?.includes(b) === true ||
        sourcesOf(after.get(a) as HTMLElement).includes(b) ||
        sourcesOf((before.get(b) as Snap).el).includes(a);
      // First between cells that provenance ties together: the one born from, or fused into, the other.
      for (const want of [...wanted]) {
        const one = loose.find((it) => it.name === want.name && kin(want.key, it.key));
        if (one) take(want, one);
      }
      // Then a name that one cell lost and one cell gained: there is no doubt whose it is.
      for (const want of [...wanted]) {
        const named = loose.filter((it) => it.name === want.name);
        const only = wanted.filter((it) => it.name === want.name).length === 1;
        if (only && named.length === 1) take(want, named[0] as (typeof loose)[number]);
      }
    }
    /** The path of `el` under `root`, walked again under a copy of `root`. */
    const twinIn = (root: Element, el: Element, copy: Element): HTMLElement | null => {
      const path: number[] = [];
      for (let node: Element = el; node !== root; node = node.parentElement as Element) {
        if (!node.parentElement) return null;
        path.unshift(Array.prototype.indexOf.call(node.parentElement.children, node));
      }
      let at: Element | undefined = copy;
      for (const index of path) at = at?.children[index];
      return at instanceof HTMLElement ? at : null;
    };
    /** Fly `fliers` into `cell` on a copy of it that nothing cuts. */
    const carry = (cell: LiveCell, fliers: Map<HTMLElement, Match>): void => {
      const copy = ghostOf(cell.el, cell.to, true);
      copy.style.visibility = 'hidden';
      copy.style.setProperty('overflow', 'visible', 'important');
      copy.style.setProperty('clip-path', 'none', 'important');
      const carrier: Carrier = { el: copy, cell, parts: [], hidden: [] };
      const condensing: HTMLElement[] = [];
      for (const [el, match] of fliers) {
        const twin = twinIn(cell.el, el, copy);
        if (!twin) continue;
        twin.style.visibility = 'visible';
        carrier.parts.push(partOf(twin, null, match, false));
        carrier.hidden.push({ el, twin, saved: '' });
        if (match.cross) condensing.push(twin);
      }
      if (carrier.parts.length === 0) {
        copy.remove();
        return;
      }
      if (condensing.length > 0) revealContent(copy, 0, true, condensing);
      tx.carriers.push(carrier);
    };

    /** What condenses when `kid` is relayed: all of it but the named elements that stay. */
    const carvedOut = (kid: HTMLElement, same: Map<HTMLElement, Match>): HTMLElement[] => {
      if (same.has(kid)) return [];
      if (!Array.from(same.keys()).some((el) => kid.contains(el))) return [kid];
      return childrenOf(kid).flatMap((child) => carvedOut(child, same));
    };
    /** Cells whose old content has to be looked at, child by child, before deciding. */
    const probes: Array<{
      cell: LiveCell;
      kids: HTMLElement[];
      old: Snap;
      same: Map<HTMLElement, Match>;
      inside: Inner | null;
    }> = [];
    /** Cells whose change of content is taken care of here. */
    const relayed = new Set<string>();
    for (const cell of tx.cells) {
      const old = before.get(cell.key);
      const swapped = replaced.includes(cell.key);
      const inside = insideOf(cell.key);
      const stays = sameRect(cell.from, cell.to) && !cell.follow && !swapped && !inside;
      const arriving = arrivals.get(cell.key);
      // A cell that stays, with everything in it where it was, is left alone.
      if (stays && !marksMoved(cell.key) && !arriving) continue;
      const same = sameIn(cell, old);
      // What starts outside the cell flies in on a copy; the rest travels in place.
      const fliers = new Map(arriving);
      for (const [el, match] of same) {
        if (!match.flies) continue;
        same.delete(el);
        fliers.set(el, match);
        if (old && !match.cross) {
          mute(old, el.getAttribute(partAttr) ?? '');
        }
      }
      if (fliers.size > 0) carry(cell, fliers);
      // Only what really travels in a straight line carries its content behind it.
      cell.travels =
        !cell.follow &&
        (Math.abs(cell.from.x - cell.to.x) >= 1 || Math.abs(cell.from.y - cell.to.y) >= 1);
      const kids = childrenOf(cell.el);
      const composed = pinContent && waapi && kids.length <= PARTS_MAX;
      if (composed && old && (swapped || Math.abs(cell.from.w - cell.to.w) > EPSILON)) {
        probes.push({ cell, kids, old, same, inside });
        relayed.add(cell.key);
        continue;
      }
      if (composed && !old) {
        // A new cell has no old layout: all its text is laid out as it will end.
        cell.parts = kids.map((kid) => partOf(kid, holdOf(kid)));
        continue;
      }
      // The live layout carries the content; what was elsewhere goes from where it was.
      cell.parts =
        cell.travels || inside ? kids.map((kid) => partOf(kid, null, same.get(kid))) : [];
      if (inside) {
        cell.was = inside.was.map((point, i) => (same.has(kids[i] as HTMLElement) ? null : point));
        if (waapi && inside.born.length > 0) revealContent(cell.el, 0, true, inside.born);
      }
      for (const [el, match] of same) {
        if (!cell.parts.some((part) => part.el === el)) {
          cell.parts.push(partOf(el, null, match, el.parentElement === cell.el));
        }
      }
      const crossed = Array.from(same).filter(([, match]) => match.cross);
      if (crossed.length > 0) revealContent(cell.el, 0, true, crossed.map(([el]) => el));
    }
    // A clone of what the cell was, at the size it had, shows the old layout;
    // the cell itself is already in the new one.
    const olds = probes.map(({ old }) => ghostOf(old.el, old.rect, true));
    const found = probes.map(({ cell, kids, same, inside }, n) => {
      const ghost = olds[n] as HTMLElement;
      const box = ghost.getBoundingClientRect();
      const twins = childrenOf(ghost);
      // Children pair up by name when they have one, by position among the rest.
      const named = (el: Element): string | null => el.getAttribute(partAttr);
      const plainKids = kids.filter((kid) => !named(kid));
      const plainTwins = twins.filter((twin) => !named(twin));
      const twinOf = (kid: HTMLElement): HTMLElement | undefined =>
        named(kid)
          ? twins.find((twin) => named(twin) === named(kid))
          : plainTwins[plainKids.indexOf(kid)];
      const paired = new Map<HTMLElement, number>();
      const was: Array<Point | null> = [];
      const hold: Array<string | null> = [];
      // A child is relayed (its old self dissolves, its new self condenses) when it
      // is another one, or the same one with other line breaks.
      const relay = kids.map((kid, i) => {
        const twin = twinOf(kid);
        if (twin) paired.set(twin, i);
        if (selfMoving(kid)) {
          hold[i] = holdOf(kid);
          was[i] = null;
          return false;
        }
        if (same.has(kid)) {
          // It keeps its identity: it travels instead, as wide as it will end.
          hold[i] = holdOf(kid, true);
          was[i] = null;
          return false;
        }
        const { width, height } = kid.getBoundingClientRect();
        const then = twin?.getBoundingClientRect();
        const differs = !twin || !twin.isEqualNode(kid);
        // The same text re-wraps when its width changes and it runs to more than a
        // line: another height says so at once; the same height has to be looked into.
        const rewraps =
          !differs &&
          then !== undefined &&
          Math.abs(then.width - width) > EPSILON &&
          (Math.abs(then.height - height) > EPSILON || linesOf(kid) > 1) &&
          holdOf(kid) !== null;
        const carries = Array.from(same.keys()).some((el) => kid.contains(el));
        hold[i] = differs || rewraps || carries ? holdOf(kid) : null;
        // The clone of a node that is still there holds what it holds now: where
        // its children really were is what the snapshot saw.
        was[i] =
          differs || rewraps || !then
            ? null
            : inside
              ? (inside.was[i] ?? null)
              : { x: then.left - box.left, y: then.top - box.top };
        return differs || rewraps;
      });
      // Loose text is compared node by node.
      const now = cell.el.childNodes;
      const leaves = Array.from(ghost.childNodes).map((node, j) => {
        if (node instanceof HTMLElement) {
          const i = paired.get(node);
          return i === undefined || relay[i] === true;
        }
        return node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim() && !now[j]?.isEqualNode(node);
      });
      return { was, hold, relay, leaves };
    });
    probes.forEach(({ cell, kids, old, same, inside }, n) => {
      const ghost = olds[n] as HTMLElement;
      const { was, hold, relay, leaves } = found[n] as (typeof found)[number];
      // What a named element was stays out of the ghost: the element itself is travelling.
      // Unless it does not look the same now: then its old self dissolves where it was
      // (when there is one to show: the clone of a cell that is still there holds the new one).
      const crossed: HTMLElement[] = [];
      const lingering: HTMLElement[] = [];
      for (const [el, match] of same) {
        const name = el.getAttribute(partAttr) ?? '';
        const twin = marksIn(ghost).find((one) => one.getAttribute(partAttr) === name);
        if (match.cross) crossed.push(el);
        if (twin && match.cross && old.el !== cell.el) lingering.push(twin);
        else if (twin) twin.style.visibility = 'hidden';
      }
      if (leaves.includes(true) || lingering.length > 0) {
        keepOnly(ghost, (j) => leaves[j] === true);
        for (const twin of lingering) twin.style.visibility = 'visible';
        dissolve(ghost, old.rect, cell.to, true, 0, cell.follow);
      } else {
        ghost.remove();
      }
      const fresh = [
        ...kids.filter((_, i) => relay[i]).flatMap((kid) => carvedOut(kid, same)),
        ...(inside?.born.filter((kid) => !relay[kids.indexOf(kid)] && !same.has(kid)) ?? []),
        ...crossed,
      ];
      if (fresh.length > 0) revealContent(cell.el, old.el === cell.el ? 0 : fadeInDelay, true, fresh);
      const relays = relay.includes(true);
      // Without a relay the live layout is continuous as it is.
      if (relays || cell.travels || same.size > 0 || inside) {
        cell.parts = kids.map((kid, i) => partOf(kid, hold[i] ?? null, same.get(kid)));
      }
      for (const [el, match] of same) {
        if (!cell.parts.some((part) => part.el === el)) cell.parts.push(partOf(el, null, match, false));
      }
      if (relays || inside) cell.was = was;
    });
    for (const cell of tx.cells) {
      // Content wider than its cell is uncovered by it as it grows.
      if (cell.parts.some((part) => part.hold !== null)) {
        cell.clip = getComputedStyle(cell.el).overflowX === 'visible';
      }
    }

    /* ---- Ghosts and content ---- */

    if (waapi) {
      const alone: Array<[Snap, Rect | null]> = [];
      for (const [key, previous] of leaving) {
        if (absorbed.has(key)) {
          addGhost(previous.el, previous.rect, absorbed.get(key) ?? null, true).setAttribute(WAS_ATTR, key);
          continue;
        }
        const heirs: Rect[] = [];
        for (const [heirKey, heirEl] of after) {
          if (sourcesOf(heirEl).includes(key) || returning.get(heirKey)?.includes(key)) {
            heirs.push(afterRects.get(heirKey) as Rect);
          }
        }
        alone.push([previous, heirs.length > 0 ? union(heirs) : null]);
      }
      // What leaves on its own goes in a short cascade: first whatever stands
      // where a cell is about to be, then the rest, last first.
      const inTheWay = ([previous]: [Snap, Rect | null]): boolean =>
        Array.from(afterRects.values()).some((to) => overlap(previous.rect, to));
      const queue = [...alone.filter(inTheWay), ...alone.filter((one) => !inTheWay(one)).reverse()];
      const step = Math.min(stagger, CASCADE_MS / Math.max(1, queue.length - 1));
      queue.forEach(([previous, heirs], i) => {
        const ghost = addGhost(previous.el, previous.rect, heirs, false, i * step, undefined, undefined, heirs === null);
        const was = previous.el.getAttribute(cellAttr);
        if (was) ghost.setAttribute(WAS_ATTR, was);
      });
      for (const key of replaced) {
        if (relayed.has(key)) continue;
        // Node by node: what both hold alike stays as it is; the rest
        // dissolves while the cell travels, and what replaces it condenses.
        const previous = before.get(key) as Snap;
        const el = after.get(key) as HTMLElement;
        const was = Array.from(previous.el.childNodes);
        const now = Array.from(el.childNodes);
        const seen = (node: ChildNode): boolean =>
          node instanceof Element || (node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim());
        const gone = (child: ChildNode, i: number): boolean => !now[i]?.isEqualNode(child);
        if (was.some((child, i) => seen(child) && gone(child, i))) {
          addGhost(
            previous.el,
            previous.rect,
            afterRects.get(key) as Rect,
            true,
            0,
            gone,
            cells.get(key)?.follow,
          );
        }
        const fresh = now.filter(
          (child, i): child is Element => child instanceof Element && !was[i]?.isEqualNode(child),
        );
        if (fresh.length > 0) revealContent(el, fadeInDelay, true, fresh);
      }
      // What is born of another condenses, also when the membrane cannot pour its shell.
      for (const key of newborn.keys()) revealContent(after.get(key) as HTMLElement, condensing.get(key) ?? fadeInDelay, true);
      for (const el of budded) revealContent(el, fadeInDelay, true);
      const enterStep = Math.min(stagger, ENTER_MS / Math.max(1, entered.length - 1));
      entered.forEach((el, i) => {
        const targets = spare([el]);
        if (targets[0] !== el) {
          // It holds a cell on its way in from elsewhere: the rest fades in around it.
          targets.forEach((target) =>
            target.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: fadeInDuration,
              delay: fadeInDelay + i * enterStep,
              easing: tokens.easing.decelerate,
              fill: 'backwards',
            }),
          );
          return;
        }
        el.animate(
          [
            { opacity: 0, transform: `translateY(${enterY}px)` },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          {
            duration: fadeInDuration,
            delay: fadeInDelay + i * enterStep,
            easing: tokens.easing.decelerate,
            fill: 'backwards',
          },
        );
      });
    }

    /* ---- Go ---- */

    // Every copy is made: the old nodes get back what was taken from them.
    for (const [el, visibility] of muted) {
      el.style.visibility = visibility;
      if (el.getAttribute('style') === '') el.removeAttribute('style');
    }

    // What arrives from outside is not cut off on its way in; scroll containers keep their scroll.
    for (const key of arrived.keys()) {
      for (let el = after.get(key)?.parentElement ?? null; el && el !== document.body; el = el.parentElement) {
        const cs = getComputedStyle(el);
        const cuts = (v: string): boolean => v === 'hidden' || v === 'clip';
        if (!cuts(cs.overflowX) && !cuts(cs.overflowY)) continue;
        if (unclipped.includes(el)) continue;
        // An attribute and a rule: the inline styles of the cells are saved and restored by their own layouts.
        unclipRule();
        unclipped.push(el);
        el.setAttribute(UNCLIP_ATTR, '');
      }
    }

    const config = resolveSpring(options.spring, tx.layer && lively ? 'liquid' : 'smooth');
    current = tx;
    // Staged in the phase it starts in, so its first frame is its first instant.
    if (pinching) tx.phase = 'pinch';
    stage(tx);
    if (pinching) {
      startPinch(tx, config);
      return promise;
    }
    // The speed things had, as much of it as goes the way of the new motion:
    // against it, they slow down and turn instead of bouncing back at once.
    let velocity = 0;
    if (motion) {
      let along = 0;
      let span = 0;
      for (const cell of tx.cells) {
        if (cell.follow) continue;
        const had = motion.get(cell.key);
        for (const side of ['x', 'y', 'w', 'h'] as const) {
          const d = cell.to[side] - cell.from[side];
          span += d * d;
          if (had) along += had[side] * d;
        }
      }
      // Named elements too, now that staging has measured how far each one has to go.
      const parts = [...tx.cells.flatMap((cell) => cell.parts), ...tx.carriers.flatMap((one) => one.parts)];
      for (const part of parts) {
        if (part.id === null) continue;
        span += part.dx * part.dx + part.dy * part.dy;
        const had = motion.get(part.id);
        if (had) along += had.x * -part.dx + had.y * -part.dy;
      }
      if (span > 1) velocity = Math.max(-30, Math.min(30, along / span));
    }
    startRelease(tx, config, velocity);
    return promise;
  };

  const to = async (mutate: () => void | Promise<void>, override?: PlayOptions): Promise<void> => {
    snapshot();
    await mutate();
    return play(override);
  };

  const adopt = (): Promise<void> => {
    if (snap || current) return Promise.resolve();
    const here = collect();
    const now = performance.now();
    const comes = (key: string): boolean => {
      const seen = sightings.get(key);
      return !!seen && now - seen.at <= SIGHTING_MS && seen.el !== here.get(key) && !seen.el.isConnected;
    };
    if (!Array.from(here.keys()).some(comes)) return Promise.resolve();
    // The rest was born here, where it is: only what was elsewhere moves.
    const origin = originOf();
    snap = new Map();
    for (const [key, el] of here) {
      if (!comes(key)) snap.set(key, { el, rect: rectOf(el, origin), shell: null, marks: null, kids: null });
    }
    snapSize = sizeOf();
    snapOrigin = origin;
    snapScroll = scrollsOf();
    snapMotion = null;
    return play();
  };

  /* A change of width that no render caused: from the layout at rest to the new one. */
  let atRest: { snap: Map<string, Snap>; size: Size; origin: Point; scroll: Array<[Element | null, number, number]> } | null = null;
  let width: number | null = null;
  const remember = (): void => {
    if (current || snap || !followWidth) return;
    measure(false);
    if (snap && snapSize && snapOrigin && snapScroll) {
      atRest = { snap, size: snapSize, origin: snapOrigin, scroll: snapScroll };
    }
    snap = null;
    snapSize = null;
    snapOrigin = null;
    snapScroll = null;
  };
  /** Its width changed while it was at rest: it takes the layout it had as where it comes from. */
  const wake = (): boolean => {
    const w = container.getBoundingClientRect().width;
    const was = width;
    width = w;
    // Its own transitions size the container: those are not news.
    if (!followWidth || was === null || Math.abs(w - was) < 0.5 || current || snap || !atRest) return false;
    ({ snap, size: snapSize, origin: snapOrigin, scroll: snapScroll } = atRest);
    atRest = null;
    return true;
  };
  const observer =
    followWidth && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          if (width === null) {
            width = container.getBoundingClientRect().width;
            remember();
            return;
          }
          if (!wake()) return;
          // The layouts around it that changed width with it go in the same change, whichever was told first.
          const family = [self, ...[...engines].filter((engine) => related(engine.container, container) && engine.wake())];
          family.sort((a, b) => depthOf(a.container) - depthOf(b.container));
          for (const engine of family) void engine.play().then(engine.rest);
        })
      : null;
  observer?.observe(container);

  const self: Engine = {
    container,
    snapshot: record,
    foresee,
    play,
    busy: () => current !== null,
    pending: () => snap !== null,
    wake,
    rest: remember,
    stagedAt: 0,
    settle,
  };
  engines.add(self);

  return {
    snapshot,
    play,
    to,
    adopt,
    get animating() {
      return current !== null;
    },
    destroy() {
      if (current) discard(current);
      snap = null;
      observer?.disconnect();
      engines.delete(self);
      sweepers.delete(sweep);
      reclip();
      for (const layer of fading) layer.remove();
      fading.clear();
      for (const ghost of Array.from(ghosts)) {
        ghosts.delete(ghost);
        ghost.el.remove();
      }
      if (savedPosition !== null) {
        container.style.position = savedPosition;
        savedPosition = null;
      }
    },
  };
}
