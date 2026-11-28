// The movement of the pieces, tanda B (SPEC §15.14): drawn marks, a button that confirms, toggles that give,
// notices and bubbles that say how it went, an empty state that arrives, Success, and haptics by registration.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ExpoHaptics from 'expo-haptics';
import { Text } from 'react-native';
import { Bubble } from '../src/Bubble';
import { Button } from '../src/Button';
import { Checkbox, Switch } from '../src/controls';
import { EmptyState } from '../src/EmptyState';
import { setHaptics } from '../src/feel';
import { enableHaptics, haptic } from '../src/haptics';
import { Success } from '../src/icon';
import { BANG, Mark, TICK } from '../src/marks';
import { ThemeProvider } from '../src/theme';
import { ToastProvider, useToast } from '../src/Toast';

jest.mock('expo-haptics', () => ({
  __esModule: true,
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

let mockReduced = false;
jest.mock('react-native-reanimated', () => ({ __esModule: true, ...jest.requireActual('react-native-reanimated'), useReducedMotion: () => mockReduced }));

type Styled = { props: { jestAnimatedStyle?: { value: { opacity?: number; transform?: Record<string, number>[] } } } };
const style = (el: Styled) => el.props.jestAnimatedStyle?.value ?? {};
const transform = (el: Styled, key: string) => (style(el).transform ?? []).find((t) => key in t)?.[key];
/** How much of each stroke of a mark is drawn, 0–1. */
const drawn = (id: string) => (screen.getByTestId(id, { includeHiddenElements: true }).children as unknown as Styled[]).map((bar) => +(((style(bar).opacity ?? 0) * Number(transform(bar, 'scaleX') ?? 0)) as number).toFixed(2));
const wrap = async (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);
const wait = async (ms: number) => act(async () => void jest.advanceTimersByTime(ms));

beforeEach(() => {
  jest.useFakeTimers();
  mockReduced = false;
  setHaptics(null);
  jest.clearAllMocks();
});

describe('marks drawn with views', () => {
  it('a tick is written stroke by stroke, the second after the first, and unwritten back', async () => {
    const view = await wrap(<Mark testID="m" segments={TICK} shown={false} color="#000" />);
    expect(drawn('m')).toEqual([0, 0]);
    await view.rerender(
      <ThemeProvider>
        <Mark testID="m" segments={TICK} shown color="#000" />
      </ThemeProvider>,
    );
    await wait(16);
    const [first, second] = drawn('m');
    expect(first).toBeGreaterThan(0);
    expect(second).toBe(0);
    await wait(1000);
    expect(drawn('m')).toEqual([1, 1]);
    await view.rerender(
      <ThemeProvider>
        <Mark testID="m" segments={TICK} shown={false} color="#000" />
      </ThemeProvider>,
    );
    await wait(1000);
    expect(drawn('m')).toEqual([0, 0]);
  });

  it('each stroke turns along its line: the tick of the icons, and the bar and dot of an exclamation', async () => {
    await wrap(
      <>
        <Mark testID="t" segments={TICK} shown color="#000" />
        <Mark testID="b" segments={BANG} shown color="#000" />
      </>,
    );
    const angles = (id: string) => (screen.getByTestId(id, { includeHiddenElements: true }).children as unknown as Styled[]).map((bar) => transform(bar, 'rotate'));
    expect(angles('t')).toEqual([`${Math.atan2(3, 3)}rad`, `${Math.atan2(-7, 6)}rad`]);
    expect(angles('b')).toEqual([`${Math.PI / 2}rad`, '0rad']);
  });
});

describe('toggles', () => {
  it('Checkbox writes its tick when checked, and a dash when mixed', async () => {
    const view = await wrap(<Checkbox label="Acepto" />);
    expect([drawn('tick'), drawn('dash')]).toEqual([[0, 0], [0]]);
    await fireEvent.press(screen.getByRole('checkbox'));
    await wait(1000);
    expect([drawn('tick'), drawn('dash')]).toEqual([[1, 1], [0]]);
    await view.rerender(
      <ThemeProvider>
        <Checkbox label="Acepto" mixed />
      </ThemeProvider>,
    );
    await wait(1000);
    expect([drawn('tick'), drawn('dash')]).toEqual([[0, 0], [1]]);
  });

  it('the knob of a Switch widens while pressed and gives back when let go, and a toggle is felt', async () => {
    const felt = jest.fn();
    setHaptics(felt);
    await wrap(<Switch label="Recordatorios" />);
    const knob = () => (screen.getByRole('switch').children[0] as unknown as { children: Styled[] }).children[0]!;
    await fireEvent(screen.getByRole('switch'), 'pressIn');
    await wait(400);
    expect(transform(knob(), 'scaleX')).toBeCloseTo(1.15, 2);
    await fireEvent(screen.getByRole('switch'), 'pressOut');
    await wait(400);
    expect(transform(knob(), 'scaleX')).toBeCloseTo(1, 2);
    await fireEvent.press(screen.getByRole('switch'));
    expect(felt).toHaveBeenCalledWith('selection');
  });
});

describe('a button that confirms', () => {
  // The view that moves the text: the nearest one above it with an opacity of its own.
  const label = () => {
    let node = screen.getByText('Guardar').parent as unknown as (Styled & { parent: unknown }) | null;
    while (node && style(node).opacity === undefined) node = node.parent as typeof node;
    return node!;
  };

  it('done: its text goes, a tick is written, and the text comes back; it is felt as a success', async () => {
    const felt = jest.fn();
    setHaptics(felt);
    await wrap(
      <Button feedback onPress={() => Promise.resolve()}>
        Guardar
      </Button>,
    );
    expect(drawn('feedback')).toEqual([0, 0]);
    await fireEvent.press(screen.getByRole('button'));
    // The text goes first; the tick is written once it has gone.
    await wait(100);
    expect(drawn('feedback')).toEqual([0, 0]);
    await wait(100);
    await wait(400);
    expect(style(label()).opacity).toBe(0);
    expect(drawn('feedback')).toEqual([1, 1]);
    expect(felt).toHaveBeenCalledWith('success');
    // It stays, is unwritten, and the text comes back (the order is checked frame by frame in a browser).
    await wait(400);
    await wait(300);
    expect(drawn('feedback')).toEqual([0, 0]);
    await wait(1000);
    expect(style(label()).opacity).toBe(1);
  });

  it('failed: its text shakes once and comes back to where it was; it is felt as an error', async () => {
    const felt = jest.fn();
    setHaptics(felt);
    await wrap(
      <Button feedback onPress={() => Promise.reject(new Error('no'))}>
        Guardar
      </Button>,
    );
    await fireEvent.press(screen.getByRole('button'));
    await wait(48);
    expect(Math.abs(Number(transform(label(), 'translateX')))).toBeGreaterThan(2);
    expect(felt).toHaveBeenCalledWith('error');
    await wait(2000);
    expect(transform(label(), 'translateX')).toBe(0);
    expect(drawn('feedback')).toEqual([0, 0]);
  });

  it('with reduced motion it does not shake, and without `feedback` it has no tick', async () => {
    mockReduced = true;
    await wrap(
      <>
        <Button feedback onPress={() => Promise.reject(new Error('no'))}>
          Guardar
        </Button>
        <Button>Otro</Button>
      </>,
    );
    await fireEvent.press(screen.getAllByRole('button')[0]!);
    await wait(48);
    expect(transform(label(), 'translateX') ?? 0).toBe(0);
    expect(screen.queryAllByTestId('feedback', { includeHiddenElements: true })).toHaveLength(1);
  });
});

describe('what says how it went', () => {
  it('a notice writes its mark by its tone: a tick, an exclamation, or a dot', async () => {
    let toast: ReturnType<typeof useToast> = () => {};
    const Grab = () => {
      toast = useToast();
      return null;
    };
    await wrap(
      <ToastProvider>
        <Grab />
      </ToastProvider>,
    );
    await act(async () => {
      toast({ title: 'Guardado', tone: 'success' });
      toast({ title: 'No se pudo', tone: 'danger' });
      toast({ title: 'Para saber' });
    });
    await wait(1000);
    expect(drawn('mark-success')).toEqual([1, 1]);
    expect(drawn('mark-danger')).toEqual([1, 1]);
    expect(screen.queryByTestId('mark-info', { includeHiddenElements: true })).toBeNull();
  });

  it('a bubble of one’s own: sending is a ring, sent writes a tick, read a second, failed shakes once', async () => {
    const at = async (status: 'sending' | 'sent' | 'read' | 'failed') => {
      await view.rerender(
        <ThemeProvider>
          <Bubble testID="b" side="end" meta="10:05" status={status}>
            Hola
          </Bubble>
        </ThemeProvider>,
      );
    };
    const view = await wrap(
      <Bubble testID="b" side="end" meta="10:05" status="sending">
        Hola
      </Bubble>,
    );
    expect(screen.getByTestId('status-sending', { includeHiddenElements: true })).toBeTruthy();
    expect([drawn('status-sent'), drawn('status-read')]).toEqual([[0, 0], [0, 0]]);
    await at('sent');
    await wait(1000);
    expect(screen.queryByTestId('status-sending', { includeHiddenElements: true })).toBeNull();
    expect([drawn('status-sent'), drawn('status-read')]).toEqual([[1, 1], [0, 0]]);
    await at('read');
    await wait(1000);
    expect(drawn('status-read')).toEqual([1, 1]);
    await at('failed');
    await wait(48);
    expect(Math.abs(Number(transform(screen.getByTestId('b') as unknown as Styled, 'translateX')))).toBeGreaterThan(2);
    await wait(2000);
    expect(transform(screen.getByTestId('b') as unknown as Styled, 'translateX')).toBe(0);
    expect([drawn('status-failed'), drawn('status-sent')]).toEqual([[1, 1], [0, 0]]);
  });

  it('an empty state brings its icon with a small gesture, once', async () => {
    await wrap(<EmptyState title="Sin mensajes" icon={<Text>✉</Text>} />);
    const icon = () => screen.getByTestId('empty-icon') as unknown as Styled;
    expect([transform(icon(), 'translateY'), transform(icon(), 'scale')]).toEqual([6, 0.85]);
    await wait(2000);
    expect([transform(icon(), 'translateY'), transform(icon(), 'scale')]).toEqual([0, 1]);
  });

  it('Success grows, is named for a screen reader, and when its tick is there it is felt and says so', async () => {
    const felt = jest.fn();
    const shown = jest.fn();
    setHaptics(felt);
    await wrap(<Success testID="ok" label="Tema completado" onShown={shown} />);
    expect(screen.getByLabelText('Tema completado')).toBeTruthy();
    expect(transform(screen.getByTestId('ok') as unknown as Styled, 'scale')).toBe(0.6);
    await wait(400);
    expect(shown).not.toHaveBeenCalled();
    await wait(200);
    expect(felt).toHaveBeenCalledWith('success');
    expect(shown).toHaveBeenCalledTimes(1);
    await wait(2000);
    expect(transform(screen.getByTestId('ok') as unknown as Styled, 'scale')).toBe(1);
  });
});

describe('the haptics entry', () => {
  it('maps each kind to expo-haptics, and enableHaptics makes the pieces felt until it is undone', async () => {
    await haptic('success');
    await haptic('light');
    await haptic('selection');
    expect(ExpoHaptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(ExpoHaptics.impactAsync).toHaveBeenCalledWith('light');
    expect(ExpoHaptics.selectionAsync).toHaveBeenCalledTimes(1);
    (ExpoHaptics.notificationAsync as jest.Mock).mockRejectedValueOnce(new Error('no motor'));
    await expect(haptic('error')).resolves.toBeUndefined();
    const undo = enableHaptics();
    await wrap(<Checkbox label="Acepto" />);
    await fireEvent.press(screen.getByRole('checkbox'));
    expect(ExpoHaptics.selectionAsync).toHaveBeenCalledTimes(2);
    undo();
    await fireEvent.press(screen.getByRole('checkbox'));
    expect(ExpoHaptics.selectionAsync).toHaveBeenCalledTimes(2);
  });
});
