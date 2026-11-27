/**
 * Liquid geometry: rectangles, outlines and the neck that joins a body to a
 * bulb, as path data. Shared by the cell membrane and the tooltip. (SPEC §8.4, §14.27)
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Shape extends Rect {
  /** Corner radius. */
  r: number;
}

/** A point on the outline of a shape. */
export interface Edge {
  at: Point;
  /** The way out of the shape there. */
  out: Point;
  /** How far the point asked for is from the outline (negative inside). */
  gap: number;
}

/** The liquid joining a body to the bulb that leaves it. */
export interface Neck {
  /** Outline of each side from the body to the bulb: two cubics that meet at the waist. */
  sides: [Point[], Point[]];
  /** Where each side dives back into the body. */
  sinks: [Point, Point];
  /** Half-width at its root, and how far the waist and the bulb's skin are from the body. */
  half: number;
  waist: number;
  span: number;
  /** The waist, on the axis. */
  at: Point;
}

/** How deep a neck is rooted in the body it leaves, px. */
export const SINK = 3;

export const lerp = (a: number, b: number, p: number): number => a + (b - a) * p;

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

export const smooth = (a: number, b: number, x: number): number => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

export const mix = (a: Point, b: Point, k: number): Point => ({
  x: lerp(a.x, b.x, k),
  y: lerp(a.y, b.y, k),
});

export const unit = (from: Point, to: Point): Point => {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return length > 0 ? { x: (to.x - from.x) / length, y: (to.y - from.y) / length } : { x: 1, y: 0 };
};

/** The point of `rect`, kept `inset` away from its edges, nearest to `p`. */
export const nearest = (p: Point, rect: Rect, inset: number): Point => {
  const ix = Math.min(inset, rect.w / 2);
  const iy = Math.min(inset, rect.h / 2);
  return {
    x: Math.min(rect.x + rect.w - ix, Math.max(rect.x + ix, p.x)),
    y: Math.min(rect.y + rect.h - iy, Math.max(rect.y + iy, p.y)),
  };
};

export const num = (v: number): number => Math.round(v * 100) / 100;

export const pt = (p: Point): string => `${num(p.x)} ${num(p.y)}`;

export const move = (p: Point, dir: Point, by: number): Point => ({
  x: p.x + dir.x * by,
  y: p.y + dir.y * by,
});

export const roundRect = (s: Shape): string => {
  if (!(s.w > 0) || !(s.h > 0)) return '';
  const r = num(Math.max(0, Math.min(s.r, s.w / 2, s.h / 2)));
  const x = num(s.x);
  const y = num(s.y);
  const right = num(s.x + s.w);
  const bottom = num(s.y + s.h);
  if (r < 0.1) return `M${x} ${y}H${right}V${bottom}H${x}Z`;
  const arc = `A${r} ${r} 0 0 1 `;
  return (
    `M${num(x + r)} ${y}H${num(right - r)}${arc}${right} ${num(y + r)}` +
    `V${num(bottom - r)}${arc}${num(right - r)} ${bottom}` +
    `H${num(x + r)}${arc}${x} ${num(bottom - r)}V${num(y + r)}${arc}${num(x + r)} ${y}Z`
  );
};

/** The point on the outline of `s` nearest to `p`. */
export const surface = (p: Point, s: Shape): Edge => {
  const r = Math.max(0, Math.min(s.r, s.w / 2, s.h / 2));
  const core = nearest(p, s, r);
  const away = Math.hypot(p.x - core.x, p.y - core.y);
  if (away > 0.01) {
    const out = { x: (p.x - core.x) / away, y: (p.y - core.y) / away };
    return { at: move(core, out, r), out, gap: away - r };
  }
  // Deep inside: the nearest side.
  const left = p.x - s.x;
  const right = s.x + s.w - p.x;
  const top = p.y - s.y;
  const bottom = s.y + s.h - p.y;
  const least = Math.min(left, right, top, bottom);
  if (least === right) return { at: { x: s.x + s.w, y: p.y }, out: { x: 1, y: 0 }, gap: -right };
  if (least === left) return { at: { x: s.x, y: p.y }, out: { x: -1, y: 0 }, gap: -left };
  if (least === bottom) return { at: { x: p.x, y: s.y + s.h }, out: { x: 0, y: 1 }, gap: -bottom };
  return { at: { x: p.x, y: s.y }, out: { x: 0, y: -1 }, gap: -top };
};

/**
 * Where liquid leaves `shape`, `half` to one side of `e`: the point on the
 * outline, the way along the outline back towards `e`, and a point just inside.
 */
export const rootOf = (shape: Shape, e: Edge, across: Point, half: number): [Point, Point, Point] => {
  const root = surface(move(e.at, across, half), shape);
  const chord = { x: e.at.x - root.at.x, y: e.at.y - root.at.y };
  let along = { x: -root.out.y, y: root.out.x };
  const facing = along.x * chord.x + along.y * chord.y;
  if (Math.abs(facing) < 0.01) along = unit(root.at, e.at);
  else if (facing < 0) along = { x: -along.x, y: -along.y };
  return [root.at, along, move(root.at, root.out, -SINK)];
};

/** Split the cubic a → d (controls b and c) at k. */
export const split = (a: Point, b: Point, c: Point, d: Point, k: number): Point[] => {
  const ab = mix(a, b, k);
  const bc = mix(b, c, k);
  const cd = mix(c, d, k);
  const abc = mix(ab, bc, k);
  const bcd = mix(bc, cd, k);
  return [ab, abc, mix(abc, bcd, k), bcd, cd];
};

/**
 * The neck between `body` and a round bulb at `c`, `t` of the way to its snap.
 * The bulb first swells out of the body as a bump with filleted flanks; as it
 * leaves, the flanks close in on the axis, nearer the bulb, until they meet.
 */
export const neckOf = (body: Shape, c: Point, radius: number, t: number): Neck | null => {
  const e = surface(c, body);
  if (!(radius > 0) || e.gap <= -radius) return null;
  const u = e.out;
  const n = { x: -u.y, y: u.x };
  // The flanks leave the bulb further back the further out it is.
  const angle = lerp(Math.PI, Math.PI / 3, smooth(-radius, radius * 1.5, e.gap));
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const reach = e.gap - radius * cos;
  const girth = radius * sin;
  const spread =
    Math.min(radius * 0.55, Math.max(2, reach * 0.8)) * lerp(1, 0.45, smooth(0.4, 1, t));
  const half = girth + spread;
  const pinch = smooth(0.35, 1, t);
  const where = lerp(0.5, 0.68, t);
  let waist = 0;
  const side = (sign: number): [Point[], Point] => {
    const across = { x: n.x * sign, y: n.y * sign };
    const [root, along, sink] = rootOf(body, e, across, half);
    const tip = {
      x: c.x + radius * (-u.x * cos + across.x * sin),
      y: c.y + radius * (-u.y * cos + across.y * sin),
    };
    const back = { x: -(u.x * sin + across.x * cos), y: -(u.y * sin + across.y * cos) };
    const c1 = move(root, along, spread * 0.7);
    const c2 = move(tip, back, Math.min(reach * 0.6, girth * 1.6));
    const [ab, abc, mid, bcd, cd] = split(root, c1, c2, tip, where) as [
      Point,
      Point,
      Point,
      Point,
      Point,
    ];
    // Draw the waist in towards the axis.
    const off = (mid.x - e.at.x) * across.x + (mid.y - e.at.y) * across.y;
    const shift = -off * pinch;
    waist = (mid.x - e.at.x) * u.x + (mid.y - e.at.y) * u.y;
    return [
      [root, ab, move(abc, across, shift), move(mid, across, shift), move(bcd, across, shift), cd, tip],
      sink,
    ];
  };
  const [a, sinkA] = side(-1);
  const [b, sinkB] = side(1);
  return {
    sides: [a, b],
    sinks: [sinkA, sinkB],
    half,
    waist,
    span: e.gap - radius,
    at: move(e.at, u, waist),
  };
};

export const neckPath = (neck: Neck): string => {
  const [a, b] = neck.sides as [Point[], Point[]];
  const p = (side: Point[], i: number): string => pt(side[i] as Point);
  return (
    `M${p(a, 0)}C${p(a, 1)} ${p(a, 2)} ${p(a, 3)}C${p(a, 4)} ${p(a, 5)} ${p(a, 6)}` +
    `L${p(b, 6)}C${p(b, 5)} ${p(b, 4)} ${p(b, 3)}C${p(b, 2)} ${p(b, 1)} ${p(b, 0)}` +
    `L${pt(neck.sinks[1])}L${pt(neck.sinks[0])}Z`
  );
};
