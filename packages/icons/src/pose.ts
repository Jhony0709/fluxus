/**
 * What an icon is, and what it looks like in a state. No DOM here: the server,
 * the build and the engine all read an icon through these. (SPEC §14.36)
 */

export interface Pose {
  /** Another outline with the same commands: the part morphs into it. */
  d?: string;
  x?: number;
  y?: number;
  /** Degrees, around the pivot of the part. */
  r?: number;
  s?: number;
  /** How much of the stroke is drawn, 0–1; 'p' follows the progress of the icon. */
  draw?: number | 'p';
  o?: number;
}

export interface IconPart {
  id: string;
  /** Its outline at rest, on a 16 × 16 grid: absolute commands, numbers apart by single spaces (`M3 4.5 L13 4.5`). */
  d: string;
  /** The pivot of `r` and `s`. Default: the centre of the grid. */
  c?: readonly [number, number];
  /** It sets off this much later than the rest, 0–0.5 of the way. */
  lag?: number;
  /** Filled as well as stroked. */
  fill?: boolean;
  /** Its pose at rest, when it is not the plain one. */
  rest?: Pose;
  /** Its pose in each other state, over the one at rest. */
  on?: Readonly<Record<string, Pose>>;
}

export interface Kick {
  /** The part it pushes; '*' is all of them. */
  p: string;
  k: 'x' | 'y' | 'r' | 's';
  /** Speed it starts with, units per second. */
  v?: number;
  /** Where it ends; it must look like 0 (a full turn). Default: 0. */
  to?: number;
  /** It waits this long, ms. */
  wait?: number;
}

export interface IconDef {
  name: string;
  parts: readonly IconPart[];
  /** Pushes by what sets them off: 'hover', 'press' or the name of a state it enters. */
  kicks?: Readonly<Record<string, readonly Kick[]>>;
}

/** A pose with nothing left out. */
export interface Full {
  d: string;
  x: number;
  y: number;
  r: number;
  s: number;
  draw: number;
  o: number;
}

export const REST = 'rest';

/** The springs of the engine, the same on every platform: a change of state, a push, and a whole turn. */
export const ICON_SPRINGS = {
  state: { stiffness: 320, damping: 26 },
  push: { stiffness: 180, damping: 12 },
  turn: { stiffness: 120, damping: 20 },
} as const;

export const poseOf = (part: IconPart, state: string | undefined, progress: number): Full => {
  const p: Pose = { ...part.rest, ...(state ? part.on?.[state] : undefined) };
  return { d: p.d ?? part.d, x: p.x ?? 0, y: p.y ?? 0, r: p.r ?? 0, s: p.s ?? 1, draw: p.draw === 'p' ? progress : (p.draw ?? 1), o: p.o ?? 1 };
};

/** Whether its stroke is ever less than whole: it needs `pathLength`. */
export const draws = (part: IconPart): boolean => [part.rest, ...Object.values(part.on ?? {})].some((p) => p?.draw !== undefined);

const n = (v: number): string => String(+v.toFixed(2));

/** The attributes of a part in a pose; null is «not there». The engine and the markup write the same ones. */
export const attrsOf = (part: IconPart, pose: Full): Record<'d' | 'transform' | 'stroke-dasharray' | 'visibility' | 'opacity', string | null> => {
  const [cx, cy] = part.c ?? [8, 8];
  const t =
    (pose.x || pose.y ? `translate(${n(pose.x)} ${n(pose.y)})` : '') +
    (pose.r ? `rotate(${n(pose.r)} ${cx} ${cy})` : '') +
    (pose.s !== 1 ? `translate(${cx} ${cy})scale(${n(pose.s)})translate(${-cx} ${-cy})` : '');
  const hidden = pose.draw < 0.001 || pose.o < 0.001;
  return {
    d: pose.d,
    transform: t || null,
    // With round caps a dash of 0 still paints a dot: a part not drawn at all is hidden instead.
    'stroke-dasharray': pose.draw > 0.999 || hidden ? null : `${n(pose.draw)} 2`,
    visibility: hidden ? 'hidden' : null,
    opacity: pose.o > 0.999 || hidden ? null : n(pose.o),
  };
};

export interface MarkupOptions {
  state?: string;
  /** 0–1, for the parts that follow it. */
  progress?: number;
  /** Its name for a screen reader; without it the icon is decoration. */
  label?: string;
  className?: string;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The parts of an icon in a state, as markup. */
export const partsMarkup = (def: IconDef, state?: string, progress = 0): string =>
  def.parts
    .map((part) => {
      const attrs = attrsOf(part, poseOf(part, state, progress));
      let out = `<path data-p="${part.id}"`;
      if (draws(part)) out += ' pathLength="1"';
      if (part.fill) out += ' fill="currentColor"';
      for (const [k, v] of Object.entries(attrs)) if (v !== null) out += ` ${k}="${v}"`;
      return `${out}/>`;
    })
    .join('');

/** An icon as an `<svg>`, in a state: what a server sends, and what the engine leaves at rest. */
export const iconMarkup = (def: IconDef, { state, progress, label, className }: MarkupOptions = {}): string =>
  `<svg class="${esc(className ? `fx-i ${className}` : 'fx-i')}" data-fx-icon="${def.name}"` +
  (state ? ` data-state="${esc(state)}"` : '') +
  (progress !== undefined ? ` data-progress="${n(progress)}"` : '') +
  ' viewBox="0 0 16 16" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"' +
  (label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"') +
  `>${partsMarkup(def, state, progress)}</svg>`;

/* ---- Outlines as numbers ---- */

/** An outline split into its commands and its numbers. */
export const parse = (d: string): Array<string | number> => (d.match(/[A-Z]|-?[\d.]+/g) ?? []).map((t) => (/[A-Z]/.test(t) ? t : Number(t)));

/** Between two outlines with the same commands. */
export const mix = (a: Array<string | number>, b: Array<string | number>, t: number): string =>
  a.map((v, i) => (typeof v === 'number' ? n(v + ((b[i] as number) - v) * t) : v)).join(' ');

/* ---- Drawing rules ---- */

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

const shape = (d: string): { cmds: string; flags: string } | string => {
  const num = '-?\\d+(?:\\.\\d+)?';
  const cmd = `[MLHVCSQTAZ](?:${num}(?: ${num})*)?`;
  if (!new RegExp(`^${cmd}(?: ${cmd})*$`).test(d)) return 'absolute commands and numbers apart by single spaces';
  let cmds = '';
  let flags = '';
  for (const chunk of d.split(/ (?=[A-Z])/)) {
    const cmd = chunk[0] as string;
    const args = chunk.slice(1).split(' ').filter(Boolean);
    const per = ARGS[cmd] as number;
    if (per === 0 ? args.length !== 0 : args.length === 0 || args.length % per !== 0) return `${cmd} takes ${per} numbers`;
    cmds += `${cmd}${args.length}`;
    if (cmd === 'A') for (let i = 0; i < args.length; i += 7) flags += `${args[i + 3]}${args[i + 4]}`;
  }
  return { cmds, flags };
};

/** What is wrong with an icon; nothing when it follows the rules. */
export function validateIcon(def: IconDef): string[] {
  const out: string[] = [];
  const bad = (what: string): void => void out.push(`${def.name}: ${what}`);
  if (!/^[a-z][a-z0-9-]*$/.test(def.name)) bad('its name is not kebab-case');
  const ids = new Set<string>();
  for (const part of def.parts) {
    if (!part.id || ids.has(part.id)) bad(`part id "${part.id}" is empty or repeated`);
    ids.add(part.id);
    const base = shape(part.d);
    if (typeof base === 'string') bad(`${part.id}: ${base}`);
    if (part.lag !== undefined && (part.lag < 0 || part.lag > 0.5)) bad(`${part.id}: lag is 0–0.5`);
    for (const [state, pose] of [['rest', part.rest], ...Object.entries(part.on ?? {})] as Array<[string, Pose | undefined]>) {
      if (!pose) continue;
      if (pose.d !== undefined) {
        const other = shape(pose.d);
        if (typeof other === 'string') bad(`${part.id}@${state}: ${other}`);
        else if (typeof base !== 'string' && other.cmds !== base.cmds) bad(`${part.id}@${state}: not the same commands as at rest`);
        else if (typeof base !== 'string' && other.flags !== base.flags) bad(`${part.id}@${state}: arc flags differ from the ones at rest`);
      }
      if (typeof pose.draw === 'number' && (pose.draw < 0 || pose.draw > 1)) bad(`${part.id}@${state}: draw is 0–1`);
      if (pose.o !== undefined && (pose.o < 0 || pose.o > 1)) bad(`${part.id}@${state}: o is 0–1`);
    }
  }
  for (const [name, kicks] of Object.entries(def.kicks ?? {})) {
    for (const kick of kicks) {
      if (kick.p !== '*' && !ids.has(kick.p)) bad(`kick ${name}: no part "${kick.p}"`);
      if (!'xyrs'.includes(kick.k) || kick.k.length !== 1) bad(`kick ${name}: "${kick.k}" is not x, y, r or s`);
    }
  }
  return out;
}
