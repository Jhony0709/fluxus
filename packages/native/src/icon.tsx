/**
 * `@fluxus-ui/native/icon`: an icon of @fluxus-ui/icons, drawn with react-native-svg and moved on the UI thread.
 * The same data and the same engine as the web (icons/src/attach.ts): a state takes every part to its pose with
 * a spring, a push springs back, and at rest it draws what the web draws. Its own entry, so that an app that
 * draws no icons does not need the libraries. (SPEC §15.5, §15.12)
 */
import { memo, useEffect, useMemo, useRef } from 'react';
import Svg, { Path } from 'react-native-svg';
import Animated, { cancelAnimation, makeMutable, useAnimatedProps, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { ICON_SPRINGS, REST, poseOf, type Full, type IconDef, type IconPart } from '@fluxus-ui/icons';
import { useIconHost } from './icon-host';
import { outline, written, type Outline, type Shape } from './icon-shape';
import { withFluxSpring } from './motion';
import { useTheme } from './theme';

/** An icon of @fluxus-ui/icons. */
export type IconData = { name?: string; parts: IconDef['parts']; kicks?: IconDef['kicks'] };

export interface IconProps {
  icon: IconData;
  /** A size of the theme, or points. Default: 'md'. */
  size?: 'sm' | 'md' | 'lg' | number;
  /** Default: the colour of the text. */
  color?: string;
  /** What it means, for a screen reader. Without it the icon is decoration: the text beside it says it. */
  label?: string;
  /** A state the icon names. Without it, the control it is in says: 'on' when open or checked, else 'rest'. */
  state?: string;
  /** 0–1, for the parts that follow it (`draw: 'p'`). */
  progress?: number;
  testID?: string;
}

/** A pose as numbers. `d` is the outline as written, when it is one of the icon's and not a pose caught between two. */
interface Num {
  nums: number[];
  len: number;
  d: string | null;
  x: number;
  y: number;
  r: number;
  s: number;
  draw: number;
  o: number;
}

interface Prep {
  part: IconPart;
  shape: Shape;
  cx: number;
  cy: number;
  lag: number;
  outlines: Map<string, Outline>;
}

interface Live {
  /** The pose it was made in: the props of its first frame, before the UI thread writes them. */
  first: Num;
  from: SharedValue<Num>;
  to: SharedValue<Num>;
  off: Record<'x' | 'y' | 'r' | 's', SharedValue<number>>;
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const STROKE = 1.5;

const prepare = (icon: IconData): Prep[] =>
  icon.parts.map((part) => {
    const { shape, outline: rest } = outline(part.d);
    const [cx, cy] = part.c ?? [8, 8];
    return { part, shape, cx, cy, lag: part.lag ?? 0, outlines: new Map([[part.d, rest]]) };
  });

const numOf = (prep: Prep, pose: Full): Num => {
  let o = prep.outlines.get(pose.d);
  if (!o) prep.outlines.set(pose.d, (o = outline(pose.d).outline));
  return { nums: o.nums, len: o.len, d: pose.d, x: pose.x, y: pose.y, r: pose.r, s: pose.s, draw: pose.draw, o: pose.o };
};

const clamp01 = (v: number): number => {
  'worklet';
  return Math.min(1, Math.max(0, v));
};

/** Where a part is at `g` of the way between its two poses, as in attach.ts `now()`. */
const between = (a: Num, b: Num, g: number, lag: number): Num => {
  'worklet';
  const t = lag ? Math.max(0, (g - lag) / (1 - lag)) : g;
  const pose: Num = { ...b, d: t >= 1 ? b.d : t <= 0 ? a.d : a.d !== null && a.d === b.d ? a.d : null };
  pose.nums = t >= 1 ? b.nums : t <= 0 ? a.nums : a.nums.map((v, i) => v + (b.nums[i]! - v) * t);
  pose.len = a.len + (b.len - a.len) * clamp01(t);
  pose.x = a.x + (b.x - a.x) * t;
  pose.y = a.y + (b.y - a.y) * t;
  pose.r = a.r + (b.r - a.r) * t;
  pose.s = a.s + (b.s - a.s) * t;
  pose.draw = clamp01(a.draw + (b.draw - a.draw) * t);
  pose.o = clamp01(a.o + (b.o - a.o) * t);
  return pose;
};

/** The props of a part in a pose, with what the pushes add: the attributes of attach.ts, without transforms. */
const propsOf = (shape: Shape, p: Num, cx: number, cy: number, ox: number, oy: number, or: number, os: number) => {
  'worklet';
  const x = p.x + ox;
  const y = p.y + oy;
  const r = p.r + or;
  const s = p.s + os;
  const still = Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6 && Math.abs(r) < 1e-6 && Math.abs(s - 1) < 1e-6;
  const d = still && p.d !== null ? p.d : written(shape, p.nums, p.nums, 0, x, y, r, s, cx, cy);
  const hidden = p.draw < 0.001 || p.o < 0.001;
  const len = Math.max(0, p.len * s);
  return {
    d,
    strokeWidth: STROKE * Math.max(0, s),
    // A part not drawn at all is hidden: with round caps a dash of 0 would still paint a dot.
    opacity: hidden ? 0 : p.o,
    // Whole: a dash longer than the outline. Part of it: drawn from where the outline starts.
    strokeDasharray: hidden || p.draw > 0.999 ? [len * 2 + 1, 1] : [Math.max(0.001, p.draw * len), len * 2 + 1],
  };
};

const ids = new WeakMap<object, number>();
let lastId = 0;
const idOf = (icon: object): number => {
  let id = ids.get(icon);
  if (id === undefined) ids.set(icon, (id = ++lastId));
  return id;
};

/** An icon is live when it has another state or a push; else it is drawn once, with nothing animated. */
const isLive = (icon: IconData): boolean => !!(icon.kicks && Object.keys(icon.kicks).length) || icon.parts.some((p) => p.on && Object.keys(p.on).length);

export function Icon({ icon, size = 'md', color, label, state, progress = 0, testID }: IconProps) {
  const theme = useTheme();
  const host = useIconHost();
  const side = typeof size === 'number' ? size : theme.size[`icon.${size}`];
  const ink = color ?? host?.ink ?? theme.color['text.default'];
  const a11y = label ? ({ accessible: true, accessibilityRole: 'image', accessibilityLabel: label } as const) : ({ accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const);
  const preps = useMemo(() => prepare(icon), [icon]);
  const now = state ?? (host?.on ? 'on' : REST);
  return (
    <Svg testID={testID} width={side} height={side} viewBox="0 0 16 16" fill="none" stroke={ink} strokeWidth={STROKE} strokeLinecap="round" strokeLinejoin="round" {...a11y}>
      {isLive(icon) ? (
        <LiveParts key={idOf(icon)} icon={icon} preps={preps} state={now} progress={progress} ink={ink} />
      ) : (
        preps.map((prep) => {
          const pose = numOf(prep, poseOf(prep.part, now, progress));
          const props = propsOf(prep.shape, pose, prep.cx, prep.cy, 0, 0, 0, 0);
          // A part that is hidden at rest only shows in another state of the icon.
          if (props.opacity === 0) return null;
          return <Path key={prep.part.id} d={props.d} opacity={pose.o < 1 ? pose.o : undefined} strokeWidth={pose.s !== 1 ? props.strokeWidth : undefined} strokeDasharray={pose.draw < 1 ? props.strokeDasharray : undefined} fill={prep.part.fill ? ink : undefined} />;
        })
      )}
    </Svg>
  );
}

function LiveParts({ icon, preps, state, progress, ink }: { icon: IconData; preps: Prep[]; state: string; progress: number; ink: string }) {
  const host = useIconHost();
  const reduced = useReducedMotion();
  const g = useSharedValue(1);
  const lives = useMemo<Live[]>(
    () =>
      preps.map((prep) => {
        const pose = numOf(prep, poseOf(prep.part, state, progress));
        return { first: pose, from: makeMutable(pose), to: makeMutable(pose), off: { x: makeMutable(0), y: makeMutable(0), r: makeMutable(0), s: makeMutable(0) } };
      }),
    // The poses it starts in; after that the engine moves them.
    [preps],
  );
  const engine = useRef({ state, progress, ends: [state, state] as [string | null, string], aim: 1 as 0 | 1, timers: new Set<ReturnType<typeof setTimeout>>() });

  const kick = (name: string): void => {
    if (reduced) return;
    for (const k of icon.kicks?.[name] ?? []) {
      const start = (): void => {
        preps.forEach((prep, i) => {
          if (k.p !== '*' && k.p !== prep.part.id) return;
          const sv = lives[i]!.off[k.k];
          const to = k.to ?? 0;
          // One push at a time on each property: a second one adds to the speed of the first.
          sv.value = withFluxSpring(to, { ...(to ? ICON_SPRINGS.turn : ICON_SPRINGS.push), velocity: k.v ?? 0, restDelta: k.k === 's' ? 0.002 : 0.05, restSpeed: 0.05 }, (finished) => {
            'worklet';
            // A full turn looks like none: it starts from 0 again.
            if (finished) sv.value = 0;
          });
        });
      };
      if (k.wait) {
        const timer = setTimeout(() => {
          engine.current.timers.delete(timer);
          start();
        }, k.wait);
        engine.current.timers.add(timer);
      } else start();
    }
  };

  const go = (next: string, force: boolean): void => {
    const e = engine.current;
    if (next === e.state && !force) return;
    const at = g.value;
    const running = Math.abs(at - e.aim) > 0.002;
    if (reduced) {
      cancelAnimation(g);
      e.state = next;
      e.aim = 1;
      e.ends = [next, next];
      preps.forEach((prep, i) => {
        const pose = numOf(prep, poseOf(prep.part, next, e.progress));
        lives[i]!.from.value = pose;
        lives[i]!.to.value = pose;
      });
      g.value = 1;
      return;
    }
    if (running && !force && next === e.ends[1 - e.aim]) {
      // Back to where it came from: the same spring turns round with the speed it has.
      e.aim = e.aim ? 0 : 1;
      e.state = next;
      g.value = withFluxSpring(e.aim, { ...ICON_SPRINGS.state, restDelta: 0.002 });
    } else {
      // Anywhere else: from the pose it is in.
      preps.forEach((prep, i) => {
        const live = lives[i]!;
        live.from.value = between(live.from.value, live.to.value, at, prep.lag);
        live.to.value = numOf(prep, poseOf(prep.part, next, e.progress));
      });
      e.ends = [running || force ? null : e.state, next];
      e.state = next;
      e.aim = 1;
      g.value = 0;
      g.value = withFluxSpring(1, { ...ICON_SPRINGS.state, restDelta: 0.002 });
    }
    if (!force) kick(next);
  };
  const latest = useRef({ go, kick });
  latest.current = { go, kick };

  useEffect(() => {
    const e = engine.current;
    const moved = progress !== e.progress;
    e.progress = progress;
    latest.current.go(state, moved);
  }, [state, progress]);

  useEffect(() => host?.listen((name) => latest.current.kick(name)), [host]);

  useEffect(
    () => () => {
      for (const timer of engine.current.timers) clearTimeout(timer);
      cancelAnimation(g);
      for (const live of lives) for (const sv of Object.values(live.off)) cancelAnimation(sv);
    },
    [g, lives],
  );

  return (
    <>
      {preps.map((prep, i) => (
        <LivePart key={prep.part.id} prep={prep} live={lives[i]!} g={g} ink={ink} />
      ))}
    </>
  );
}

const LivePart = memo(function LivePart({ prep, live, g, ink }: { prep: Prep; live: Live; g: SharedValue<number>; ink: string }) {
  const { shape, cx, cy, lag } = prep;
  const { from, to, off } = live;
  const animated = useAnimatedProps(() => propsOf(shape, between(from.value, to.value, g.value, lag), cx, cy, off.x.value, off.y.value, off.r.value, off.s.value));
  // The same every render: React does not send it again over what the UI thread writes.
  const first = useMemo(() => propsOf(shape, live.first, cx, cy, 0, 0, 0, 0), [shape, live, cx, cy]);
  return <AnimatedPath {...first} animatedProps={animated} fill={prep.part.fill ? ink : undefined} />;
});

export { Success, type SuccessProps } from './success';
