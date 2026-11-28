// The live icons of @fluxus-ui/native/icon against the engine of the web (SPEC §15.12).
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as icons from '@fluxus-ui/icons';
import { attrsOf, chevron, inbox, menu, poseOf, refresh, upload, type IconDef } from '@fluxus-ui/icons';
import { Button } from '../src/Button';
import { Icon } from '../src/icon';
import { outline, RADIUS, X } from '../src/icon-shape';
import { setMotionScale } from '../src/motion';
import { ThemeProvider } from '../src/theme';

// A part is a view that keeps every prop it is given: react-native-svg passes on only the ones it knows.
jest.mock('react-native-svg', () => {
  const actual = jest.requireActual('react-native-svg');
  const { View } = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  const Path = React.forwardRef((props: object, ref: unknown) => React.createElement(View, { ...props, ref, testID: 'part' }));
  return { __esModule: true, ...actual, Path };
});

let mockReduced = false;
jest.mock('react-native-reanimated', () => ({ __esModule: true, ...jest.requireActual('react-native-reanimated'), useReducedMotion: () => mockReduced }));

type Drawn = { d: string; opacity: number; strokeWidth: number; strokeDasharray?: number[] };

/** What each part shows now: what the UI thread wrote, or what it was rendered with. */
const parts = (): Drawn[] =>
  screen.getAllByTestId('part', { includeHiddenElements: true }).map((el) => {
    const props = el.props as Drawn & { jestAnimatedProps?: { value: Partial<Drawn> } };
    return { d: props.d, opacity: props.opacity ?? 1, strokeWidth: props.strokeWidth ?? 1.5, strokeDasharray: props.strokeDasharray, ...props.jestAnimatedProps?.value };
  });

const draw = async (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);
const wait = async (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

/** The points of an outline, and its radii. */
const geometry = (d: string) => {
  const { shape, outline: o } = outline(d);
  const points: [number, number][] = [];
  const radii: number[] = [];
  for (let i = 0; i < o.nums.length; i++) {
    if (shape.kinds[i] === X) points.push([o.nums[i]!, o.nums[++i]!]);
    else if (shape.kinds[i] === RADIUS) radii.push(o.nums[i]!);
  }
  return { points, radii };
};

/** The transform attribute of the web as a function of a point (pose.ts `attrsOf`). */
const transformOf = (t: string, part: icons.IconPart) => {
  const [cx, cy] = part.c ?? [8, 8];
  const tr = /translate\((-?[\d.]+) (-?[\d.]+)\)(?!scale)/.exec(t);
  const ro = /rotate\((-?[\d.]+)/.exec(t);
  const sc = /scale\((-?[\d.]+)\)/.exec(t);
  const [x, y] = tr && !t.startsWith('translate(' + cx) ? [Number(tr[1]), Number(tr[2])] : [0, 0];
  const r = ((ro ? Number(ro[1]) : 0) * Math.PI) / 180;
  const s = sc ? Number(sc[1]) : 1;
  return { s, at: ([px, py]: [number, number]): [number, number] => [cx + s * ((px - cx) * Math.cos(r) - (py - cy) * Math.sin(r)) + x, cy + s * ((px - cx) * Math.sin(r) + (py - cy) * Math.cos(r)) + y] };
};

const ALL = Object.values(icons).filter((v): v is IconDef => typeof v === 'object' && v !== null && 'parts' in v);
const isLive = (def: IconDef) => !!def.kicks || def.parts.some((p) => p.on);

beforeEach(() => {
  jest.useFakeTimers();
  mockReduced = false;
});

describe('live icons on native', () => {
  it('at rest, in every state of every icon, each part is what the web draws', async () => {
    expect(ALL.length).toBeGreaterThanOrEqual(31);
    let compared = 0;
    for (const def of ALL) {
      const states = ['rest', ...new Set(def.parts.flatMap((p) => Object.keys(p.on ?? {})))];
      for (const state of states) {
        const view = await draw(<Icon icon={def} state={state} progress={0.4} />);
        await wait(3000);
        const expected = def.parts.map((part) => ({ part, attrs: attrsOf(part, poseOf(part, state, 0.4)) })).filter(({ attrs }) => isLive(def) || attrs.visibility === null);
        const got = parts();
        expect([def.name, state, got.length]).toEqual([def.name, state, expected.length]);
        expected.forEach(({ part, attrs }, i) => {
          const p = got[i]!;
          const where = `${def.name}@${state}:${part.id}`;
          if (attrs.visibility === 'hidden') {
            expect([where, p.opacity]).toEqual([where, 0]);
            return;
          }
          expect([where, p.opacity]).toEqual([where, attrs.opacity === null ? 1 : Number(attrs.opacity)]);
          if (attrs['stroke-dasharray'] === null) {
            // Whole: no dash, or one longer than the outline.
            if (p.strokeDasharray) expect([where, p.strokeDasharray[1]]).toEqual([where, 1]);
          } else {
            const [dash, gap] = p.strokeDasharray!;
            expect([where, +((2 * dash!) / (gap! - 1)).toFixed(2)]).toEqual([where, Number(attrs['stroke-dasharray'].split(' ')[0])]);
          }
          if (attrs.transform === null) {
            expect([where, p.d]).toEqual([where, attrs.d]);
            return;
          }
          // Moved, turned or scaled: the same points as the web's outline under its transform.
          const { s, at } = transformOf(attrs.transform, part);
          const web = geometry(attrs.d!);
          const mine = geometry(p.d);
          expect([where, mine.points.length]).toEqual([where, web.points.length]);
          web.points.forEach((pt, j) => {
            const [ex, ey] = at(pt);
            expect(Math.abs(mine.points[j]![0] - ex) + Math.abs(mine.points[j]![1] - ey)).toBeLessThan(0.03);
          });
          web.radii.forEach((r, j) => expect(mine.radii[j]).toBeCloseTo(r * s, 1));
          expect(p.strokeWidth).toBeCloseTo(1.5 * s, 3);
        });
        compared += expected.length;
        await view.unmount();
      }
    }
    expect(compared).toBeGreaterThan(100);
  });

  it('a change of state goes through the poses between, and ends exactly in the new one', async () => {
    const view = await draw(<Icon icon={menu} />);
    expect(parts().map((p) => p.d)).toEqual(['M3 4.5 L13 4.5', 'M3 8 L13 8', 'M3 11.5 L13 11.5']);
    await view.rerender(
      <ThemeProvider>
        <Icon icon={menu} state="on" />
      </ThemeProvider>,
    );
    await wait(48);
    const top = parts()[0]!.d;
    expect(top).not.toBe('M3 4.5 L13 4.5');
    expect(top).not.toBe('M4 4 L12 12');
    await wait(2000);
    expect(parts().map((p) => [p.d, p.opacity])).toEqual([
      ['M4 4 L12 12', 1],
      [parts()[1]!.d, 0],
      ['M4 12 L12 4', 1],
    ]);
  });

  it('sent back half way, it turns round with the speed it had, and never jumps', async () => {
    // The angle of the first point of the chevron around its pivot.
    const angle = () => {
      const [[x, y]] = geometry(parts()[0]!.d).points as [[number, number]];
      return (Math.atan2(y - 8, x - 8) * 180) / Math.PI;
    };
    const view = await draw(<Icon icon={chevron} />);
    const start = angle();
    await view.rerender(
      <ThemeProvider>
        <Icon icon={chevron} state="on" />
      </ThemeProvider>,
    );
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      await wait(16);
      seen.push(angle());
    }
    await view.rerender(
      <ThemeProvider>
        <Icon icon={chevron} />
      </ThemeProvider>,
    );
    for (let i = 0; i < 40; i++) {
      await wait(16);
      seen.push(angle());
    }
    const steps = seen.map((a, i) => ((i ? a - seen[i - 1]! : a - start) + 540) % 360 - 180);
    // On its way it turns one way; the frame after it is sent back it still turns that way: it has speed.
    expect(Math.sign(steps[3]!)).not.toBe(0);
    expect(Math.sign(steps[4]!)).toBe(Math.sign(steps[3]!));
    expect(steps.some((s) => Math.sign(s) === -Math.sign(steps[3]!))).toBe(true);
    expect(Math.max(...steps.map(Math.abs))).toBeLessThan(25);
    await wait(2000);
    expect(parts()[0]!.d).toBe('M4.5 6.25 L8 9.75 L11.5 6.25');
  });

  it('in a control, it is on when the control is open, and it is pushed when the control is pressed', async () => {
    const view = await draw(
      <>
        <Button aria-expanded onPress={() => {}}>
          <Icon icon={chevron} />
        </Button>
        <Button testID="again" onPress={() => {}}>
          <Icon icon={refresh} />
        </Button>
      </>,
    );
    await wait(2000);
    const [open, arc] = parts();
    expect(geometry(open!.d).points[0]![0]).toBeCloseTo(11.5, 1);
    const rest = arc!.d;
    await fireEvent.press(screen.getByTestId('again'));
    await wait(120);
    expect(parts()[1]!.d).not.toBe(rest);
    await wait(4000);
    expect(parts()[1]!.d).toBe(rest);
    await view.unmount();
  });

  it('a state it enters can push it, and progress draws the parts that follow it as far as it goes', async () => {
    const at = (p: Drawn) => +((2 * p.strokeDasharray![0]!) / (p.strokeDasharray![1]! - 1)).toFixed(2);
    const view = await draw(<Icon icon={upload} />);
    const head = parts()[3]!.d;
    await view.rerender(
      <ThemeProvider>
        <Icon icon={upload} state="busy" />
      </ThemeProvider>,
    );
    await wait(40);
    // `busy` pushes the arrow up, and it comes back.
    expect(geometry(parts()[3]!.d).points[0]![1]).toBeLessThan(geometry(head).points[0]![1] - 0.05);
    await wait(3000);
    expect(parts()[3]!.d).toBe(head);
    // Nothing drawn yet: the fill is hidden, not a dot.
    expect(parts()[1]!.opacity).toBe(0);
    await view.rerender(
      <ThemeProvider>
        <Icon icon={upload} state="busy" progress={0.25} />
      </ThemeProvider>,
    );
    await wait(40);
    // A change of progress is not a new state: no push.
    expect(parts()[3]!.d).toBe(head);
    await wait(3000);
    expect(at(parts()[1]!)).toBe(0.25);
    await view.rerender(
      <ThemeProvider>
        <Icon icon={upload} state="busy" progress={0.75} />
      </ThemeProvider>,
    );
    await wait(3000);
    expect(at(parts()[1]!)).toBe(0.75);
  });

  it('with reduced motion a state changes at once, and nothing is pushed', async () => {
    mockReduced = true;
    const view = await draw(
      <>
        <Icon icon={menu} />
        <Button testID="again" onPress={() => {}}>
          <Icon icon={refresh} />
        </Button>
      </>,
    );
    const arc = parts()[3]!.d;
    await view.rerender(
      <ThemeProvider>
        <Icon icon={menu} state="on" />
        <Button testID="again" onPress={() => {}}>
          <Icon icon={refresh} />
        </Button>
      </ThemeProvider>,
    );
    await wait(0);
    expect(parts()[0]!.d).toBe('M4 4 L12 12');
    await fireEvent.press(screen.getByTestId('again'));
    await wait(100);
    expect(parts()[3]!.d).toBe(arc);
  });

  it('an icon with nothing to move carries nothing animated', async () => {
    await draw(<Icon icon={inbox} />);
    for (const el of screen.getAllByTestId('part', { includeHiddenElements: true })) expect(el.props.jestAnimatedProps).toBeUndefined();
  });

  it('at a slower scale the same change takes longer, and the same pose comes at the end', async () => {
    const run = async (k: number) => {
      setMotionScale(k);
      const view = await draw(<Icon icon={menu} />);
      await view.rerender(
        <ThemeProvider>
          <Icon icon={menu} state="on" />
        </ThemeProvider>,
      );
      await wait(600);
      const mid = parts()[0]!.d;
      await wait(6000);
      const end = parts()[0]!.d;
      await view.unmount();
      return [mid, end];
    };
    const [fast, fastEnd] = await run(1);
    const [slow, slowEnd] = await run(4);
    setMotionScale(1);
    expect(fast).toBe('M4 4 L12 12');
    expect(slow).not.toBe('M4 4 L12 12');
    expect([fastEnd, slowEnd]).toEqual(['M4 4 L12 12', 'M4 4 L12 12']);
  });
});
