/**
 * The geometry of a live icon on native, where SVG transforms are not reliable and `pathLength` does not exist:
 * an outline becomes numbers that know what they are (point, radius, angle, flag), its length is measured once,
 * and every frame writes the outline already moved, turned and scaled. (SPEC §15.12)
 */
import { parse } from '@fluxus-ui/icons';

/** What each number of an outline is: the x or y of a point, a radius, the angle of an arc, or one of its flags. */
export const X = 0;
export const Y = 1;
export const RADIUS = 2;
export const ANGLE = 3;
export const FLAG = 4;

export interface Shape {
  /** The letters, and '' where a number goes. */
  tpl: string[];
  /** What each number is, in order. */
  kinds: number[];
}

export interface Outline {
  nums: number[];
  /** Its length, in units of the 16 × 16 grid. */
  len: number;
}

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

type P = [number, number];
const dist = (a: P, b: P): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The length of a curve, by sampling it. */
const sampled = (at: (t: number) => P, steps: number): number => {
  let len = 0;
  let prev = at(0);
  for (let i = 1; i <= steps; i++) {
    const next = at(i / steps);
    len += dist(prev, next);
    prev = next;
  }
  return len;
};

const cubic = (a: P, b: P, c: P, d: P) => (t: number): P => {
  const u = 1 - t;
  return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]];
};

const quad = (a: P, b: P, c: P) => (t: number): P => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]];
};

/** An arc of SVG from its end points to its centre (SVG 1.1, F.6.5), sampled. */
const arc = (from: P, rx0: number, ry0: number, phi: number, large: number, sweep: number, to: P): number => {
  let rx = Math.abs(rx0);
  let ry = Math.abs(ry0);
  if (!rx || !ry) return dist(from, to);
  const f = (phi * Math.PI) / 180;
  const cos = Math.cos(f);
  const sin = Math.sin(f);
  const dx = (from[0] - to[0]) / 2;
  const dy = (from[1] - to[1]) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const fit = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (fit > 1) {
    rx *= Math.sqrt(fit);
    ry *= Math.sqrt(fit);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
  const cx1 = (k * rx * y1) / ry;
  const cy1 = (-k * ry * x1) / rx;
  const angle = (ux: number, uy: number, vx: number, vy: number): number => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let delta = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const mx = (from[0] + to[0]) / 2;
  const my = (from[1] + to[1]) / 2;
  return sampled((t) => {
    const a = start + delta * t;
    const px = rx * Math.cos(a);
    const py = ry * Math.sin(a);
    return [cos * px - sin * py + cos * cx1 - sin * cy1 + mx, sin * px + cos * py + sin * cx1 + cos * cy1 + my];
  }, 32);
};

/** An outline of absolute commands as a shape and its numbers. `H` and `V` become `L`: the same drawing. */
export function outline(d: string): { shape: Shape; outline: Outline } {
  const tokens = parse(d);
  const tpl: string[] = [];
  const kinds: number[] = [];
  const nums: number[] = [];
  let len = 0;
  let cur: P = [0, 0];
  let start: P = [0, 0];
  /** The last control point, for the smooth curves. */
  let ctrl: P | null = null;
  let prevCmd = '';
  const point = (p: P): void => {
    tpl.push('', '');
    kinds.push(X, Y);
    nums.push(p[0], p[1]);
  };
  let i = 0;
  while (i < tokens.length) {
    const cmd = tokens[i++] as string;
    const per = ARGS[cmd];
    if (per === undefined) throw new Error(`An outline command that is not absolute: ${cmd}`);
    if (per === 0) {
      tpl.push('Z');
      len += dist(cur, start);
      cur = start;
      ctrl = null;
      prevCmd = 'Z';
      continue;
    }
    let first = true;
    while (i < tokens.length && typeof tokens[i] === 'number') {
      const a = tokens.slice(i, i + per) as number[];
      i += per;
      // Pairs after the first of an M are lines.
      const c = cmd === 'M' && !first ? 'L' : cmd;
      first = false;
      if (c === 'M') {
        tpl.push('M');
        point([a[0]!, a[1]!]);
        cur = start = [a[0]!, a[1]!];
        ctrl = null;
      } else if (c === 'L' || c === 'H' || c === 'V') {
        const to: P = c === 'L' ? [a[0]!, a[1]!] : c === 'H' ? [a[0]!, cur[1]] : [cur[0], a[0]!];
        tpl.push('L');
        point(to);
        len += dist(cur, to);
        cur = to;
        ctrl = null;
      } else if (c === 'C' || c === 'S') {
        const reflected: P = ctrl && (prevCmd === 'C' || prevCmd === 'S') ? [2 * cur[0] - ctrl[0], 2 * cur[1] - ctrl[1]] : cur;
        const [b, cc, to]: P[] = c === 'C' ? [[a[0]!, a[1]!], [a[2]!, a[3]!], [a[4]!, a[5]!]] : [reflected, [a[0]!, a[1]!], [a[2]!, a[3]!]];
        tpl.push(c);
        if (c === 'C') point(b!);
        point(cc!);
        point(to!);
        len += sampled(cubic(cur, b!, cc!, to!), 24);
        ctrl = cc!;
        cur = to!;
      } else if (c === 'Q' || c === 'T') {
        const b: P = c === 'Q' ? [a[0]!, a[1]!] : ctrl && (prevCmd === 'Q' || prevCmd === 'T') ? [2 * cur[0] - ctrl[0], 2 * cur[1] - ctrl[1]] : cur;
        const to: P = c === 'Q' ? [a[2]!, a[3]!] : [a[0]!, a[1]!];
        tpl.push(c);
        if (c === 'Q') point(b);
        point(to);
        len += sampled(quad(cur, b, to), 24);
        ctrl = b;
        cur = to;
      } else {
        const to: P = [a[5]!, a[6]!];
        tpl.push('A', '', '', '', '', '');
        kinds.push(RADIUS, RADIUS, ANGLE, FLAG, FLAG);
        nums.push(a[0]!, a[1]!, a[2]!, a[3]!, a[4]!);
        point(to);
        len += arc(cur, a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, to);
        cur = to;
        ctrl = null;
      }
      prevCmd = c;
    }
  }
  return { shape: { tpl, kinds }, outline: { nums, len } };
}

const fmt = (v: number): string => {
  'worklet';
  return String(Math.round(v * 100) / 100);
};

/**
 * The outline between two sets of numbers, at `t`, moved by (x, y), turned by r degrees and scaled by s around
 * (cx, cy): what the transform of the web does to the same outline.
 */
export function written(shape: Shape, a: number[], b: number[], t: number, x: number, y: number, r: number, s: number, cx: number, cy: number): string {
  'worklet';
  const rad = (r * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const { tpl, kinds } = shape;
  let out = '';
  let j = 0;
  for (let i = 0; i < tpl.length; i++) {
    const letter = tpl[i];
    if (letter) {
      out += out ? ` ${letter}` : letter;
      continue;
    }
    const kind = kinds[j]!;
    const v = a[j]! + (b[j]! - a[j]!) * t;
    if (kind === X) {
      const w = a[j + 1]! + (b[j + 1]! - a[j + 1]!) * t;
      const dx = v - cx;
      const dy = w - cy;
      out += ` ${fmt(cx + s * (dx * cos - dy * sin) + x)} ${fmt(cy + s * (dx * sin + dy * cos) + y)}`;
      j += 2;
      i++;
      continue;
    }
    out += ` ${fmt(kind === RADIUS ? v * s : kind === ANGLE ? v + r : v)}`;
    j++;
  }
  return out;
}
