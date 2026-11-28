import { act, render, screen, fireEvent } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { Icon } from '../src/icon';
import { Swap as BlurSwap } from '../src/blur';
import { Screen } from '../src/screen';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-blur', () => {
  const { View } = require('react-native');
  return { BlurView: View, BlurTargetView: View };
});
import { Audio } from '../src/audio';

const mockAudio = { player: { play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(() => Promise.resolve()) }, status: { playing: false, currentTime: 0, duration: 64, didJustFinish: false, error: null as string | null }, sources: [] as unknown[] };
jest.mock('expo-audio', () => ({
  useAudioPlayer: (source: unknown) => {
    mockAudio.sources.push(source);
    return mockAudio.player;
  },
  useAudioPlayerStatus: () => ({ ...mockAudio.status }),
}));
import { AudioPlayer, Bubble, Link, clock, Accordion, BottomSheet, ConfirmDialog, Dialog, Disclosure, Menu, MenuItem, MenuSeparator, Popover, Select, place, settle, Appear, presence, Checkbox, RadioGroup, SearchField, Slider, Switch, TextArea, Swap, Card as PressCard, Avatar, Divider, EmptyState, ListItem, Row, Skeleton, Spinner, Stack, Tabs, ToastProvider, announce, initials, useToast, Badge, Button, Card, Message, Progress, RISE, STAGGER, Text, TextField, ThemeProvider, buttonStyle, cardStyle, enter, exit, motion, shift, textStyle, themes, toneColors, useAsyncPress, useTheme, type Theme, type ThemeTokens } from '../src';

const themeOf = (name: keyof typeof themes, mode: 'light' | 'dark'): Theme => ({ ...themes[name], mode, color: themes[name].color[mode] });
const flat = (style: unknown) => ReactNative.StyleSheet.flatten(style as ReactNative.StyleProp<ReactNative.ViewStyle>) as Record<string, unknown>;
const child = (node: { children: unknown[] }) => node.children[0] as { props: Record<string, any> };
const wrap = async (ui: React.ReactElement, props: object = {}) => render(<ThemeProvider {...props}>{ui}</ThemeProvider>);

describe('theme', () => {
  it('follows the system, and can be fixed', async () => {
    const scheme = jest.spyOn(ReactNative, 'useColorScheme');
    const Probe = () => <ReactNative.Text testID="probe">{`${useTheme().name}/${useTheme().mode}/${useTheme().color['surface.page']}`}</ReactNative.Text>;
    scheme.mockReturnValue('dark');
    const view = await wrap(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent(`base/dark/${themes.base.color.dark['surface.page']}`);
    scheme.mockReturnValue('light');
    await view.rerender(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByTestId('probe')).toHaveTextContent(`base/light/${themes.base.color.light['surface.page']}`);
    await view.rerender(<ThemeProvider theme={themes.oaf} mode="dark"><Probe /></ThemeProvider>);
    expect(screen.getByTestId('probe')).toHaveTextContent(`oaf/dark/${themes.oaf.color.dark['surface.page']}`);
    scheme.mockRestore();
  });

  it('a theme may carry the tokens of its app, under app.: read by name, in the mode it is in', async () => {
    const own = {
      ...themes.base,
      name: 'own',
      color: { light: { ...themes.base.color.light, 'app.surface.note': '#fef4dc' }, dark: { ...themes.base.color.dark, 'app.surface.note': '#3a2a08' } },
      size: { ...themes.base.size, 'app.note.pad': 20 },
    } satisfies ThemeTokens;
    const Probe = () => {
      const theme = useTheme<typeof own>();
      // @ts-expect-error a token of the app with another name is not there
      void theme.color['app.surface.nota'];
      // @ts-expect-error and neither is one that is not Fluxus's nor the app's
      void theme.color['surface.note'];
      return <ReactNative.Text testID="probe">{`${theme.color['app.surface.note']}/${theme.size['app.note.pad']}/${theme.color['surface.page']}`}</ReactNative.Text>;
    };
    const view = await wrap(<Probe />, { theme: own, mode: 'light' });
    expect(screen.getByTestId('probe')).toHaveTextContent(`#fef4dc/20/${themes.base.color.light['surface.page']}`);
    await view.rerender(<ThemeProvider theme={own} mode="dark"><Probe /></ThemeProvider>);
    expect(screen.getByTestId('probe')).toHaveTextContent(`#3a2a08/20/${themes.base.color.dark['surface.page']}`);
    // @ts-expect-error outside app., a theme cannot add
    const closed = { ...themes.base, size: { ...themes.base.size, 'note.pad': 20 } } satisfies ThemeTokens;
    expect(closed.name).toBe('base');
  });

  it('says what is missing without a provider', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    const Probe = () => <ReactNative.Text>{useTheme().name}</ReactNative.Text>;
    await expect(render(<Probe />)).rejects.toThrow('Wrap the app in <ThemeProvider>');
    quiet.mockRestore();
  });

  it('carries the motion vocabulary of the web', () => {
    expect(motion.duration).toEqual({ fast: 150, normal: 250, gentle: 350, slow: 500 });
    expect(motion.spring.snappy).toEqual({ stiffness: 300, damping: 24, mass: 1 });
    expect(motion.easing.standard).toEqual([0.8, 0, 0.2, 1]);
  });
});

describe('Text', () => {
  it('takes its size, line and weight from the type scale', () => {
    const t = themeOf('base', 'light');
    expect(textStyle(t)).toEqual({ color: t.color['text.default'], fontSize: 14, lineHeight: 21, fontWeight: '400' });
    expect(textStyle(t, 'label', 'muted')).toEqual({ color: t.color['text.muted'], fontSize: 13, lineHeight: 20, fontWeight: '500' });
    expect(textStyle(t, 'heading')).toEqual({ color: t.color['text.default'], fontSize: 24, lineHeight: 29, fontWeight: '600' });
  });

  it('is a heading for a screen reader when it is a title, and scales with the system', async () => {
    await wrap(
      <>
        <Text variant="title">Lecciones</Text>
        <Text testID="body">Texto</Text>
      </>,
    );
    expect(screen.getByRole('heading')).toHaveTextContent('Lecciones');
    const body = screen.getByTestId('body');
    expect(body.props.role).toBeUndefined();
    expect(body.props.allowFontScaling).not.toBe(false);
  });
});

describe('Button', () => {
  it('paints each variant with tokens, in both modes', () => {
    for (const mode of ['light', 'dark'] as const) {
      const t = themeOf('oaf', mode);
      const primary = buttonStyle(t, 'primary');
      expect(primary.box.backgroundColor).toBe('#ffc629');
      expect(primary.ink).toBe(t.color['button.fg']);
      expect(buttonStyle(t, 'secondary').box.borderColor).toBe(t.color['border.control']);
      expect(buttonStyle(t, 'ghost').box.backgroundColor).toBe('transparent');
      expect(buttonStyle(t, 'danger').ink).toBe(t.color['state.danger.text']);
    }
  });

  it('is at least a 44 point target at any size, and its height is a minimum', () => {
    const t = themeOf('base', 'light');
    for (const size of ['sm', 'md', 'lg'] as const) {
      const { box, slop } = buttonStyle(t, 'secondary', size);
      expect(box.height).toBeUndefined();
      expect((box.minHeight as number) + 2 * slop).toBeGreaterThanOrEqual(44);
    }
    expect(buttonStyle(t, 'secondary', 'sm')).toMatchObject({ box: { minHeight: 28 }, slop: 8 });
    expect(buttonStyle(t, 'secondary', 'lg').slop).toBe(0);
  });

  it('is a button that says its state, and takes a press', async () => {
    const press = jest.fn();
    await wrap(<Button onPress={press}>Entrar</Button>);
    const button = screen.getByRole('button', { name: 'Entrar' });
    expect(button.props.accessibilityState).toEqual({ disabled: false, busy: false });
    await fireEvent.press(button);
    expect(press).toHaveBeenCalledTimes(1);
  });

  it('takes no press when disabled or busy, and says so', async () => {
    const press = jest.fn();
    await wrap(
      <>
        <Button testID="off" disabled onPress={press}>Guardar</Button>
        <Button testID="busy" busy onPress={press}>Enviando</Button>
      </>,
    );
    const off = screen.getByTestId('off');
    const busy = screen.getByTestId('busy');
    expect(off.props.accessibilityState).toEqual({ disabled: true, busy: false });
    expect(busy.props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(flat(off.props.style).opacity).toBe(0.5);
    expect(flat(busy.props.style).opacity).toBeUndefined();
    await fireEvent.press(off);
    await fireEvent.press(busy);
    expect(press).not.toHaveBeenCalled();
  });

  it('gives when pressed and comes back, on the spring', async () => {
    jest.useFakeTimers();
    await wrap(<Button testID="b">Entrar</Button>);
    const button = screen.getByTestId('b');
    expect(button).toHaveAnimatedStyle({ transform: [{ scale: 1 }] });
    await fireEvent(button, 'pressIn');
    jest.advanceTimersByTime(60);
    const onTheWay = (flat(screen.getByTestId('b').props.jestAnimatedStyle?.value ?? {}).transform as { scale: number }[])[0]!.scale;
    jest.advanceTimersByTime(2000);
    expect(screen.getByTestId('b')).toHaveAnimatedStyle({ transform: [{ scale: 0.97 }] });
    await fireEvent(button, 'pressOut');
    jest.advanceTimersByTime(2000);
    expect(screen.getByTestId('b')).toHaveAnimatedStyle({ transform: [{ scale: 1 }] });
    // Not a jump: between 1 and 0.97 there is a frame in the middle.
    expect(onTheWay).toBeLessThan(1);
    expect(onTheWay).toBeGreaterThan(0.97);
    jest.useRealTimers();
  });
});

describe('Badge', () => {
  it('takes the ground and the ink of its tone, and says it with text', async () => {
    const t = themeOf('base', 'light');
    expect(toneColors(t, 'danger')).toEqual({ subtle: t.color['state.danger.subtle'], ink: t.color['state.danger.text'], solid: t.color['state.danger.solid'] });
    expect(toneColors(t)).toMatchObject({ subtle: t.color['surface.sunken'], ink: t.color['text.muted'] });
    await wrap(
      <>
        <Badge testID="tint" tone="success">Publicado</Badge>
        <Badge testID="dot" tone="warning" look="dot">Pendiente</Badge>
      </>,
      { mode: 'light' },
    );
    expect(flat(screen.getByTestId('tint').props.style).backgroundColor).toBe(t.color['state.success.subtle']);
    expect(flat(screen.getByText('Publicado').props.style).color).toBe(t.color['state.success.text']);
    const dot = screen.getByTestId('dot');
    expect(flat(dot.props.style).backgroundColor).toBe(t.color['surface.sunken']);
    expect(flat(child(dot).props.style).backgroundColor).toBe(t.color['state.warning.solid']);
    expect(screen.getByText('Pendiente')).toBeTruthy();
  });
});

describe('Card', () => {
  it('is a surface of tokens that takes no touch, or a button when it leads somewhere', async () => {
    const t = themeOf('base', 'dark');
    expect(cardStyle(t)).toEqual({ padding: t.size['card.pad'], borderWidth: 1, borderColor: t.color['card.border'], borderRadius: t.size['card.radius'], backgroundColor: t.color['card.bg'] });
    const press = jest.fn();
    const inner = jest.fn();
    await wrap(
      <>
        <Card testID="plain"><Button onPress={inner}>Dentro</Button></Card>
        <Card testID="link" onPress={press} accessibilityLabel="Lección 1"><Text>Lección 1</Text></Card>
      </>,
    );
    // A plain card is not one element for a screen reader: what it holds is reached, and pressed, piece by piece.
    const plain = screen.getByTestId('plain');
    expect(plain.props.role).toBeUndefined();
    expect(plain.props.accessible).toBeUndefined();
    expect(plain.props.accessibilityState).toBeUndefined();
    await fireEvent.press(screen.getByRole('button', { name: 'Dentro' }));
    expect(inner).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByRole('button')).toHaveLength(2);
    await fireEvent.press(screen.getByRole('button', { name: 'Lección 1' }));
    expect(press).toHaveBeenCalledTimes(1);
  });
});

describe('Progress', () => {
  it('says how far it is to a screen reader, and stays between its ends', async () => {
    const view = await wrap(<Progress testID="p" label="Avance del curso" value={3} max={12} />);
    const bar = screen.getByRole('progressbar', { name: 'Avance del curso' });
    expect([bar.props['aria-valuemin'], bar.props['aria-valuemax'], bar.props['aria-valuenow']]).toEqual([0, 12, 3]);
    await view.rerender(<ThemeProvider><Progress testID="p" label="Avance del curso" value={40} max={12} /></ThemeProvider>);
    expect(screen.getByTestId('p').props['aria-valuenow']).toBe(12);
  });

  it('travels to a new value on the spring', async () => {
    jest.useFakeTimers();
    const view = await wrap(<Progress testID="p" label="Avance" value={25} />);
    const fill = () => child(screen.getByTestId('p'));
    // Only its transform moves: the bar is whole, and slid 75 % out of its track.
    expect(fill()).toHaveAnimatedStyle({ transform: [{ translateX: '-75%' }] });
    expect(flat(fill().props.style).width).toBeUndefined();
    await view.rerender(<ThemeProvider><Progress testID="p" label="Avance" value={75} /></ThemeProvider>);
    jest.advanceTimersByTime(80);
    const onTheWay = parseFloat(String((fill().props.jestAnimatedStyle?.value as { transform: { translateX: string }[] }).transform[0]!.translateX));
    jest.advanceTimersByTime(3000);
    expect(fill()).toHaveAnimatedStyle({ transform: [{ translateX: '-25%' }] });
    expect(onTheWay).toBeGreaterThan(-75);
    expect(onTheWay).toBeLessThan(-25);
    jest.useRealTimers();
  });
});

describe('Message', () => {
  it('is an alert when it is a danger, and waits its turn otherwise', async () => {
    const t = themeOf('base', 'light');
    await wrap(
      <>
        <Message testID="danger" tone="danger" title="No se pudo guardar">Revisa la conexión.</Message>
        <Message testID="info">La lección se publica el lunes.</Message>
        <Message testID="quiet" live={false}>Nota</Message>
      </>,
      { mode: 'light' },
    );
    const danger = screen.getByTestId('danger');
    expect(danger.props.role).toBe('alert');
    expect(danger.props['aria-live']).toBe('assertive');
    expect(flat(danger.props.style).backgroundColor).toBe(t.color['state.danger.subtle']);
    expect(flat(screen.getByText('No se pudo guardar').props.style).color).toBe(t.color['state.danger.text']);
    expect(screen.getByTestId('info').props.role).toBeUndefined();
    expect(screen.getByTestId('info').props['aria-live']).toBe('polite');
    expect(screen.getByTestId('quiet').props['aria-live']).toBe('off');
  });
});

describe('TextField', () => {
  it('gives the field its label and its help, and is a target of 44 points', async () => {
    const change = jest.fn();
    await wrap(<TextField testID="f" label="Correo" hint="El de tu matrícula" onChangeText={change} />);
    const input = screen.getByLabelText('Correo');
    expect(input.props.accessibilityHint).toBe('El de tu matrícula');
    expect(flat(input.props.style).minHeight).toBe(44);
    expect(flat(input.props.style).height).toBeUndefined();
    expect(screen.getByText('El de tu matrícula')).toBeTruthy();
    await fireEvent.changeText(input, 'ana@alba.co');
    expect(change).toHaveBeenCalledWith('ana@alba.co');
  });

  it('says the error in place of the help, and announces it', async () => {
    const t = themeOf('base', 'light');
    await wrap(<TextField label="Correo" hint="El de tu matrícula" error="Escribe un correo con @" />, { mode: 'light' });
    expect(screen.getByLabelText('Correo').props.accessibilityHint).toBe('Escribe un correo con @');
    expect(screen.queryByText('El de tu matrícula')).toBeNull();
    const error = screen.getByText('Escribe un correo con @');
    expect(flat(error.props.style).color).toBe(t.color['state.danger.text']);
    expect(error.props.accessibilityLiveRegion).toBe('polite');
  });

  it('shows the focus on a ring that is always there, so nothing moves', async () => {
    jest.useFakeTimers();
    const t = themeOf('base', 'light');
    const onFocus = jest.fn();
    await wrap(<TextField testID="f" label="Correo" onFocus={onFocus} />, { mode: 'light' });
    const input = screen.getByLabelText('Correo');
    const ring = () => input.parent!.parent!;
    const before = flat(ring().props.style).borderWidth;
    await fireEvent(input, 'focus');
    jest.advanceTimersByTime(1000);
    expect(onFocus).toHaveBeenCalled();
    expect(flat(ring().props.style).borderWidth).toBe(before);
    expect(String((ring().props.jestAnimatedStyle?.value as { borderColor: string }).borderColor).toLowerCase()).toContain('rgba(');
    await fireEvent(input, 'blur');
    jest.advanceTimersByTime(1000);
    jest.useRealTimers();
    expect(t.color['accent.default']).toBeTruthy();
  });
});

describe('presence', () => {
  it('comes, goes and glides with the values of the web', () => {
    const coming = enter(2) as unknown as Record<string, unknown>;
    expect(coming.durationV).toBe(motion.duration.normal);
    expect(coming.delayV).toBe(2 * STAGGER);
    expect(coming.initialValues).toEqual({ transform: [{ translateY: RISE }] });
    expect([RISE, STAGGER]).toEqual([12, 70]);
    expect((enter() as unknown as Record<string, unknown>).delayV).toBe(0);
    expect((exit() as unknown as Record<string, unknown>).durationV).toBe(motion.duration.fast);
    const gliding = shift() as unknown as Record<string, unknown>;
    expect([gliding.stiffnessV, gliding.dampingV, gliding.massV]).toEqual([170, 26, 1]);
    // Reduced motion follows the system in the three.
    expect(new Set([coming.reduceMotionV, (exit() as unknown as Record<string, unknown>).reduceMotionV, gliding.reduceMotionV]).size).toBe(1);
  });

  it('Appear is a view that takes the three', async () => {
    await wrap(
      <Appear testID="a" index={1} accessibilityLabel="Fila">
        <Text>Dentro</Text>
      </Appear>,
    );
    expect(screen.getByTestId('a')).toBeTruthy();
    expect(screen.getByText('Dentro')).toBeTruthy();
    expect(Object.keys(presence(1)).sort()).toEqual(['entering', 'exiting', 'layout']);
    // In a browser the three are off: Reanimated pins there a view that has them.
    const os = ReactNative.Platform.OS;
    ReactNative.Platform.OS = 'web';
    expect(presence(1)).toEqual({});
    ReactNative.Platform.OS = os;
  });
});

describe('fonts', () => {
  it('takes the face the app loaded for a weight, and no weight with it', () => {
    const t = { ...themeOf('base', 'light'), font: { regular: 'Atkinson-Regular', bold: 'Atkinson-Bold' } };
    expect(textStyle(t)).toMatchObject({ fontFamily: 'Atkinson-Regular' });
    expect(textStyle(t).fontWeight).toBeUndefined();
    expect(textStyle(t, 'heading')).toMatchObject({ fontFamily: 'Atkinson-Bold' });
    expect(textStyle(t, 'heading').fontWeight).toBeUndefined();
    // No face for the medium: the regular one, and the weight for the system to draw.
    expect(textStyle(t, 'label')).toMatchObject({ fontFamily: 'Atkinson-Regular', fontWeight: '500' });
    expect(textStyle(t, 'caption', 'default', 'bold')).toMatchObject({ fontFamily: 'Atkinson-Bold' });
  });

  it('reaches every text through the provider', async () => {
    await wrap(<Button testID="b">Entrar</Button>, { fonts: { regular: 'Atkinson-Regular', medium: 'Atkinson-Medium' } });
    expect(flat(screen.getByText('Entrar').props.style)).toMatchObject({ fontFamily: 'Atkinson-Medium' });
    expect(flat(screen.getByText('Entrar').props.style).fontWeight).toBeUndefined();
  });
});

describe('focus and what appears', () => {
  it('rings a focused button outside its box, so nothing moves', async () => {
    const t = themeOf('base', 'light');
    await wrap(<Button testID="b">Entrar</Button>, { mode: 'light' });
    const before = flat(screen.getByTestId('b').props.style);
    expect(before.outlineWidth).toBeUndefined();
    await fireEvent(screen.getByTestId('b'), 'focus');
    const on = flat(screen.getByTestId('b').props.style);
    expect(on).toMatchObject({ outlineStyle: 'solid', outlineWidth: t.size['focus.width'], outlineOffset: t.size['focus.offset'], outlineColor: t.color['focus.ring'] });
    expect([on.borderWidth, on.minHeight, on.paddingHorizontal]).toEqual([before.borderWidth, before.minHeight, before.paddingHorizontal]);
    await fireEvent(screen.getByTestId('b'), 'blur');
    expect(flat(screen.getByTestId('b').props.style).outlineWidth).toBeUndefined();
  });

  it('keeps the label while the spinner comes and goes', async () => {
    const view = await wrap(<Button testID="b">Enviar</Button>);
    await view.rerender(<ThemeProvider><Button testID="b" busy>Enviar</Button></ThemeProvider>);
    expect(screen.getByText('Enviar')).toBeTruthy();
    expect(screen.getByTestId('b').props.accessibilityState).toEqual({ disabled: true, busy: true });
  });
});

describe('the base of a screen', () => {
  it('Stack and Row space what they hold with a token, in the direction of the language', async () => {
    const t = themeOf('base', 'light');
    await wrap(
      <Stack testID="s" gap="4">
        <Row testID="r" wrap>
          <Text>a</Text>
        </Row>
        <Divider testID="d" />
      </Stack>,
      { mode: 'light' },
    );
    expect(flat(screen.getByTestId('s').props.style)).toMatchObject({ gap: t.size['space.4'] });
    expect(flat(screen.getByTestId('r').props.style)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', gap: t.size['space.2'], alignItems: 'center' });
    const rule = screen.getByTestId('d', { includeHiddenElements: true });
    expect(flat(rule.props.style)).toMatchObject({ height: 1, backgroundColor: t.color['border.default'] });
    expect(screen.queryByTestId('d')).toBeNull();
  });

  it('Spinner is a named state, or decoration', async () => {
    await wrap(
      <>
        <Spinner label="Cargando lecciones" />
        <Spinner testID="quiet" />
      </>,
    );
    expect(screen.getByLabelText('Cargando lecciones').props.accessibilityState ?? screen.getByLabelText('Cargando lecciones').props['aria-busy']).toBeTruthy();
    expect(screen.queryByTestId('quiet')).toBeNull();
    expect(screen.getByTestId('quiet', { includeHiddenElements: true })).toBeTruthy();
  });

  it('Skeleton is the shape of what comes, hidden from a screen reader, and breathes', async () => {
    jest.useFakeTimers();
    const t = themeOf('base', 'light');
    await wrap(<Skeleton testID="k" width={120} height={20} />, { mode: 'light' });
    expect(screen.queryByTestId('k')).toBeNull();
    const bone = () => screen.getByTestId('k', { includeHiddenElements: true });
    expect(flat(bone().props.style)).toMatchObject({ width: 120, height: 20, backgroundColor: t.color['surface.sunken'] });
    jest.advanceTimersByTime(600);
    const light = (bone().props.jestAnimatedStyle?.value as { opacity: number }).opacity;
    expect(light).toBeLessThan(1);
    expect(light).toBeGreaterThanOrEqual(0.5);
    jest.useRealTimers();
  });

  it('ListItem is one button with its two lines, a target of 44 points, with no animated view', async () => {
    const t = themeOf('base', 'light');
    const press = jest.fn();
    await wrap(
      <>
        <ListItem testID="row" title="Matemáticas" description="3 de 12 lecciones" trailing={<Badge>En curso</Badge>} onPress={press} />
        <ListItem testID="plain" title="Sin enlace" />
        <ListItem testID="off" title="Bloqueada" onPress={press} disabled />
      </>,
      { mode: 'light' },
    );
    const row = screen.getByRole('button', { name: /Matemáticas/ });
    expect(flat(row.props.style)).toMatchObject({ minHeight: t.size['target.min'], flexDirection: 'row' });
    expect(row.props.jestAnimatedStyle).toBeUndefined();
    expect(screen.getByText('3 de 12 lecciones')).toBeTruthy();
    await fireEvent.press(row);
    expect(press).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('plain').props.role).toBeUndefined();
    await fireEvent.press(screen.getByTestId('off'));
    expect(press).toHaveBeenCalledTimes(1);
    expect(flat(screen.getByTestId('off').props.style).opacity).toBe(0.5);
  });

  it('EmptyState says there is nothing, and what to do', async () => {
    const press = jest.fn();
    await wrap(
      <EmptyState title="Sin notificaciones" action={<Button onPress={press}>Actualizar</Button>}>
        Cuando haya algo nuevo, saldrá aquí.
      </EmptyState>,
    );
    expect(screen.getByRole('heading')).toHaveTextContent('Sin notificaciones');
    expect(screen.getByText('Cuando haya algo nuevo, saldrá aquí.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Actualizar' }));
    expect(press).toHaveBeenCalled();
  });

  it('Avatar takes the initials as the web does, and is a named image or decoration', async () => {
    expect([initials('Ana María López'), initials('Jhonny · owner'), initials('  josé  '), initials('3M Colombia')]).toEqual(['AM', 'JO', 'J', '3C']);
    const t = themeOf('base', 'light');
    await wrap(
      <>
        <Avatar testID="named" name="Ana María" label="Ana María López" />
        <Avatar testID="deco" name="Ana María" size="lg" />
      </>,
      { mode: 'light' },
    );
    expect(screen.getByLabelText('Ana María López')).toBeTruthy();
    expect(screen.queryByTestId('deco')).toBeNull();
    const deco = screen.getByTestId('deco', { includeHiddenElements: true });
    expect(flat(deco.props.style)).toMatchObject({ width: t.size['control.h.lg'], height: t.size['control.h.lg'], borderRadius: t.size['control.h.lg'] });
  });

  it('Tabs is a list of tabs with one chosen, and the mark travels by its transform', async () => {
    jest.useFakeTimers();
    const change = jest.fn();
    const items = [{ key: 'ruta', label: 'Mi ruta' }, { key: 'notas', label: 'Notas' }, { key: 'cuenta', label: 'Cuenta' }];
    const view = await wrap(<Tabs testID="tabs" label="Secciones" items={items} value="ruta" onChange={change} />);
    await fireEvent(screen.getByTestId('tabs'), 'layout', { nativeEvent: { layout: { width: 304, height: 36 } } });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.props['aria-selected'] ?? tab.props.accessibilityState?.selected)).toEqual([true, false, false]);
    await fireEvent.press(screen.getByRole('tab', { name: 'Cuenta' }));
    expect(change).toHaveBeenCalledWith('cuenta');
    await view.rerender(<ThemeProvider><Tabs testID="tabs" label="Secciones" items={items} value="cuenta" onChange={change} /></ThemeProvider>);
    await fireEvent(screen.getByTestId('tabs'), 'layout', { nativeEvent: { layout: { width: 304, height: 36 } } });
    jest.advanceTimersByTime(3000);
    // 304 wide, 2 of padding each side: three steps of 100; the third is 200 along.
    const mark = child(screen.getByTestId('tabs'));
    expect(mark).toHaveAnimatedStyle({ transform: [{ translateX: 200 }] });
    expect(flat(mark.props.style).width).toBe(100);
    jest.useRealTimers();
  });

  it('TextField hides a password and shows it with a named button', async () => {
    await wrap(<TextField label="Contraseña" reveal={{ show: 'Ver', hide: 'Ocultar' }} />);
    expect(screen.getByLabelText('Contraseña').props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Ver' }));
    expect(screen.getByLabelText('Contraseña').props.secureTextEntry).toBe(false);
    expect(screen.getByRole('button', { name: 'Ocultar' })).toBeTruthy();
  });
});

describe('Toast', () => {
  const Go = (props: { tone?: 'danger' }) => {
    const toast = useToast();
    return <Button onPress={() => toast({ title: 'Guardado', description: 'La evidencia se envió.', ...props })}>Lanzar</Button>;
  };

  it('shows a notice, says it on iOS too, and it leaves by itself', async () => {
    jest.useFakeTimers();
    const said = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    await wrap(<ToastProvider dismissLabel="Cerrar"><Go /></ToastProvider>);
    expect(screen.queryByText('Guardado')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Lanzar' }));
    expect(screen.getByText('Guardado')).toBeTruthy();
    expect(screen.getByRole('alert').props.accessibilityHint).toBe('Cerrar');
    expect(said).toHaveBeenCalledWith('Guardado. La evidencia se envió.');
    await act(async () => {
      jest.advanceTimersByTime(5100);
    });
    expect(screen.queryByText('Guardado')).toBeNull();
    said.mockRestore();
    jest.useRealTimers();
  });

  it('a danger stays until it is pressed', async () => {
    jest.useFakeTimers();
    const said = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    await wrap(<ToastProvider><Go tone="danger" /></ToastProvider>);
    await fireEvent.press(screen.getByRole('button', { name: 'Lanzar' }));
    await act(async () => {
      jest.advanceTimersByTime(20000);
    });
    expect(screen.getByText('Guardado')).toBeTruthy();
    await fireEvent.press(screen.getByRole('alert'));
    expect(screen.queryByText('Guardado')).toBeNull();
    said.mockRestore();
    jest.useRealTimers();
  });

  it('says what is missing without a provider, and announce is for iOS only', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(wrap(<Go />)).rejects.toThrow('Wrap the app in <ToastProvider>');
    quiet.mockRestore();
    const said = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const os = ReactNative.Platform.OS;
    ReactNative.Platform.OS = 'android';
    said.mockClear();
    announce('x');
    expect(said).not.toHaveBeenCalled();
    ReactNative.Platform.OS = os;
    said.mockRestore();
  });
});

describe('the entries of their own', () => {
  it('Icon draws the parts of an icon that show at rest, as a named image or decoration', async () => {
    const icon = { parts: [{ id: 'a', d: 'M3 8 L13 8' }, { id: 'hidden', d: 'M1 1 L2 2', rest: { o: 0 } }, { id: 'later', d: 'M1 1 L2 2', rest: { draw: 0 } }] };
    const t = themeOf('base', 'light');
    await wrap(
      <>
        <Icon testID="named" icon={icon} label="Siguiente" />
        <Icon testID="deco" icon={icon} size="lg" />
      </>,
      { mode: 'light' },
    );
    const named = screen.getByLabelText('Siguiente');
    expect(named).toBeTruthy();
    expect(screen.queryByTestId('deco')).toBeNull();
    const deco = screen.getByTestId('deco', { includeHiddenElements: true });
    expect(Object.values(deco.props as Record<string, unknown>).map(String)).toContain(String(t.size['icon.lg']));
  });

  it('Screen is the ground of the theme inside the safe area, and scrolls if asked', async () => {
    const t = themeOf('base', 'light');
    await wrap(
      <Screen testID="screen" scroll edges={['top']}>
        <Text>Dentro</Text>
      </Screen>,
      { mode: 'light' },
    );
    expect(flat(screen.getByTestId('screen').props.style)).toMatchObject({ flex: 1, backgroundColor: t.color['surface.page'] });
    expect(screen.getByText('Dentro')).toBeTruthy();
  });
});

describe('TextField, as asked by the first app', () => {
  it('says its error on iOS when it appears, once, and not its help', async () => {
    const said = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    const view = await wrap(<TextField label="Correo" hint="El de tu matrícula" />);
    expect(said).not.toHaveBeenCalled();
    await view.rerender(<ThemeProvider><TextField label="Correo" error="Falta el correo." /></ThemeProvider>);
    await view.rerender(<ThemeProvider><TextField label="Correo" error="Falta el correo." /></ThemeProvider>);
    expect(said.mock.calls).toEqual([['Falta el correo.']]);
    said.mockRestore();
  });

  it('its ring, and the one of Select, are of the colour of the focus, not of the accent', async () => {
    jest.useFakeTimers();
    const own = { ...themes.base, color: { ...themes.base.color, light: { ...themes.base.color.light, 'focus.ring': '#ff0000' } } } satisfies ThemeTokens;
    await wrap(
      <>
        <TextField label="Correo" />
        <Select testID="sel" label="Grado" options={[]} />
      </>,
      { theme: own, mode: 'light' },
    );
    const input = screen.getByLabelText('Correo');
    await fireEvent(input, 'focus');
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(String((input.parent!.parent!.props.jestAnimatedStyle.value as { borderColor: string }).borderColor).replace(/\s/g, '')).toBe('rgba(255,0,0,1)');
    await fireEvent(screen.getByTestId('sel'), 'focus');
    expect(flat(screen.getByTestId('sel').parent!.props.style).borderColor).toBe('#ff0000');
    jest.useRealTimers();
  });
});

describe('Message on iOS', () => {
  it('is said when it appears: a live region is only read on Android', async () => {
    const said = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    await wrap(<Message tone="danger" title="No se pudo guardar">Revisa la conexión.</Message>);
    expect(said).toHaveBeenCalledWith('No se pudo guardar. Revisa la conexión.');
    said.mockClear();
    await wrap(<Message live={false}>Nota</Message>);
    expect(said).not.toHaveBeenCalled();
    said.mockRestore();
  });
});

describe('the wait is born from the finger', () => {
  const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

  it('a button whose press returns a promise waits for it: busy, deaf to presses, and filled after 150 ms', async () => {
    jest.useFakeTimers();
    const press = jest.fn(() => later(1000));
    await wrap(<Button testID="b" onPress={press}>Guardar</Button>);
    const button = () => screen.getByTestId('b');
    expect(button().children).toHaveLength(1);
    await fireEvent.press(button());
    expect(button().props.accessibilityState).toEqual({ disabled: true, busy: true });
    await fireEvent.press(button());
    expect(press).toHaveBeenCalledTimes(1);
    // A short wait shows nothing.
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    expect(button().children).toHaveLength(1);
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    expect(button().children).toHaveLength(2);
    const fill = child(button());
    expect(fill.props.pointerEvents).toBe('none');
    expect(flat(fill.props.style).position).toBe('absolute');
    expect(flat(button().props.style).overflow).toBe('hidden');
    // It grows by its transform, and never to the whole while it waits.
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    const growing = (child(button()).props.jestAnimatedStyle?.value as { transform: { scale: number }[] }).transform[0]!.scale;
    expect(growing).toBeGreaterThan(0);
    expect(growing).toBeLessThanOrEqual(0.9);
    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(button().children).toHaveLength(1);
    expect(button().props.accessibilityState).toEqual({ disabled: false, busy: false });
    jest.useRealTimers();
  });

  it('a wait that fails drains back to the finger and goes; the rejection goes no further', async () => {
    jest.useFakeTimers();
    const fail = (ms: number) => new Promise<void>((_, no) => setTimeout(() => no(new Error('no')), ms));
    const Probe = () => {
      const [waiting, run, failed] = useAsyncPress(() => fail(1000));
      return <ReactNative.Text testID="probe" onPress={run}>{`${waiting}/${failed}`}</ReactNative.Text>;
    };
    await wrap(
      <>
        <Button testID="b" onPress={() => fail(1000)}>Guardar</Button>
        <Button testID="fast" onPress={() => fail(50)}>Rápido</Button>
        <Probe />
      </>,
    );
    const button = () => screen.getByTestId('b');
    const scale = () => (child(button()).props.jestAnimatedStyle?.value as { opacity: number; transform: { scale: number }[] }).transform[0]!.scale;
    await fireEvent.press(button());
    await fireEvent.press(screen.getByTestId('fast'));
    await fireEvent.press(screen.getByTestId('probe'));
    expect(screen.getByTestId('probe')).toHaveTextContent('true/false');
    await act(async () => {
      jest.advanceTimersByTime(60);
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(140);
    });
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    // One that fails before 150 ms never had a fill to give back.
    expect(screen.getByTestId('fast').children).toHaveLength(1);
    expect(button().children).toHaveLength(2);
    const grown = scale();
    expect(grown).toBeGreaterThan(0.3);
    await act(async () => {
      jest.advanceTimersByTime(200);
      await Promise.resolve();
    });
    expect(screen.getByTestId('probe')).toHaveTextContent('false/true');
    expect(button().props.accessibilityState).toEqual({ disabled: false, busy: false });
    // It goes back, with its colour, instead of filling.
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    await act(async () => {
      jest.advanceTimersByTime(motion.duration.normal - 60);
    });
    expect(button().children).toHaveLength(2);
    expect(scale()).toBeLessThan(grown / 2);
    expect((child(button()).props.jestAnimatedStyle.value as { opacity: number }).opacity).toBeCloseTo(0.14);
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    expect(button().children).toHaveLength(1);
    // The next press starts clean.
    await fireEvent.press(screen.getByTestId('probe'));
    expect(screen.getByTestId('probe')).toHaveTextContent('true/false');
    jest.useRealTimers();
  });

  it('a tab that fails gives the mark back to the current one', async () => {
    jest.useFakeTimers();
    const items = [{ key: 'a', label: 'Uno' }, { key: 'b', label: 'Dos' }];
    await wrap(<Tabs items={items} value="a" onChange={() => new Promise((_, no) => setTimeout(() => no(new Error('no')), 500))} />);
    const chosen = () => screen.getAllByRole('tab').map((tab) => tab.props.accessibilityState?.selected ?? tab.props['aria-selected']);
    await fireEvent.press(screen.getByRole('tab', { name: 'Dos' }));
    expect(chosen()).toEqual([false, true]);
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    expect(chosen()).toEqual([true, false]);
    jest.useRealTimers();
  });

  it('a wait shorter than 150 ms never shows, and a press that returns nothing does not wait', async () => {
    jest.useFakeTimers();
    await wrap(
      <>
        <Button testID="quick" onPress={() => later(50)}>Rápido</Button>
        <Button testID="plain" onPress={() => {}}>Normal</Button>
      </>,
    );
    await fireEvent.press(screen.getByTestId('plain'));
    expect(screen.getByTestId('plain').props.accessibilityState).toEqual({ disabled: false, busy: false });
    await fireEvent.press(screen.getByTestId('quick'));
    await act(async () => {
      jest.advanceTimersByTime(60);
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(screen.getByTestId('quick').children).toHaveLength(1);
    jest.useRealTimers();
  });

  it('a card, a row and a tab wait the same way, and the tab is marked at once', async () => {
    jest.useFakeTimers();
    const items = [{ key: 'a', label: 'Uno' }, { key: 'b', label: 'Dos' }];
    await wrap(
      <>
        <PressCard testID="card" onPress={() => later(1000)}><Text>Curso</Text></PressCard>
        <ListItem testID="row" title="Fila" onPress={() => later(1000)} />
        <Tabs testID="tabs" items={items} value="a" onChange={() => later(1000)} />
      </>,
    );
    await fireEvent.press(screen.getByTestId('card'));
    await fireEvent.press(screen.getByTestId('row'));
    await fireEvent.press(screen.getByRole('tab', { name: 'Dos' }));
    expect(screen.getByTestId('card').props.accessibilityState).toMatchObject({ busy: true });
    expect(screen.getByTestId('row').props.accessibilityState?.busy ?? screen.getByTestId('row').props['aria-busy']).toBe(true);
    const tabs = () => screen.getAllByRole('tab').map((tab) => [tab.props.accessibilityState?.selected ?? tab.props['aria-selected'], !!(tab.props.accessibilityState?.busy ?? tab.props['aria-busy'])]);
    expect(tabs()).toEqual([[false, false], [true, true]]);
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(screen.getByTestId('row').children.length).toBe(2);
    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    // The app did not change `value`: the mark goes back.
    expect(tabs()).toEqual([[true, false], [false, false]]);
    jest.useRealTimers();
  });
});

describe('Swap', () => {
  it('the old gives way to the new: out, then the new comes in', async () => {
    jest.useFakeTimers();
    const view = await wrap(<Swap testID="s" id="a"><Text>Uno</Text></Swap>);
    const box = () => screen.getByTestId('s');
    expect(box()).toHaveAnimatedStyle({ opacity: 1 });
    await view.rerender(<ThemeProvider><Swap testID="s" id="b"><Text>Dos</Text></Swap></ThemeProvider>);
    // The old is still what is shown while it goes.
    expect(screen.getByText('Uno')).toBeTruthy();
    expect(screen.queryByText('Dos')).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(80);
    });
    const going = (box().props.jestAnimatedStyle?.value as { opacity: number; transform: { scale: number }[] });
    expect(going.opacity).toBeLessThan(1);
    expect(going.transform[0]!.scale).toBeLessThan(1);
    await act(async () => {
      jest.advanceTimersByTime(80);
    });
    expect(screen.getByText('Dos')).toBeTruthy();
    expect(screen.queryByText('Uno')).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(box()).toHaveAnimatedStyle({ opacity: 1 });
    jest.useRealTimers();
  });

  it('new children under the same id just show', async () => {
    const view = await wrap(<Swap id="a"><Text>Uno</Text></Swap>);
    await view.rerender(<ThemeProvider><Swap id="a"><Text>Uno, cambiado</Text></Swap></ThemeProvider>);
    expect(screen.getByText('Uno, cambiado')).toBeTruthy();
  });

  it('the one of the blur entry puts a veil over it only while it changes', async () => {
    jest.useFakeTimers();
    const view = await wrap(<BlurSwap testID="s" id="a"><Text>Uno</Text></BlurSwap>);
    expect(screen.getByTestId('s').children).toHaveLength(1);
    await view.rerender(<ThemeProvider><BlurSwap testID="s" id="b"><Text>Dos</Text></BlurSwap></ThemeProvider>);
    expect(screen.getByTestId('s').children).toHaveLength(2);
    expect(child({ children: [screen.getByTestId('s').children[1]] }).props.pointerEvents).toBe('none');
    await act(async () => {
      jest.advanceTimersByTime(160);
    });
    expect(screen.getByText('Dos')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(screen.getByTestId('s').children).toHaveLength(1);
    jest.useRealTimers();
  });
});

describe('forms', () => {
  const state = (node: { props: Record<string, any> }) => node.props.accessibilityState?.checked ?? node.props['aria-checked'];

  it('Checkbox is one row to press, of 44 points, that says its state; mixed is neither', async () => {
    const t = themeOf('base', 'light');
    const change = jest.fn();
    await wrap(
      <>
        <Checkbox testID="c" label="Acepto el reglamento" hint="Lo puedes leer en Mi cuenta" onChange={change} />
        <Checkbox testID="m" label="Todas las materias" mixed />
        <Checkbox testID="off" label="Bloqueada" disabled onChange={change} />
      </>,
      { mode: 'light' },
    );
    const box = screen.getByRole('checkbox', { name: 'Acepto el reglamento. Lo puedes leer en Mi cuenta' });
    expect(state(box)).toBe(false);
    expect(flat(box.props.style)).toMatchObject({ minHeight: t.size['target.min'], flexDirection: 'row' });
    await fireEvent.press(box);
    expect(change).toHaveBeenCalledWith(true);
    expect(state(screen.getByTestId('c'))).toBe(true);
    expect(state(screen.getByTestId('m'))).toBe('mixed');
    await fireEvent.press(screen.getByTestId('off'));
    expect(change).toHaveBeenCalledTimes(1);
    expect(flat(screen.getByTestId('off').props.style).opacity).toBe(0.5);
  });

  it('a controlled one shows what the app says, not what was pressed', async () => {
    const change = jest.fn();
    await wrap(<Checkbox testID="c" label="Fija" checked={false} onChange={change} />);
    await fireEvent.press(screen.getByTestId('c'));
    expect(change).toHaveBeenCalledWith(true);
    expect(state(screen.getByTestId('c'))).toBe(false);
  });

  it('Switch is a switch after its text, and its knob travels by its transform', async () => {
    jest.useFakeTimers();
    await wrap(<Switch testID="s" label="Recordatorios" defaultChecked />);
    const row = () => screen.getByRole('switch', { name: 'Recordatorios' });
    expect(state(row())).toBe(true);
    expect(flat(row().props.style).flexDirection).toBe('row-reverse');
    const knob = () => child(child(row()) as unknown as { children: unknown[] });
    expect(knob()).toHaveAnimatedStyle({ transform: [{ translateX: 21 }, { scaleX: 1 }] });
    await fireEvent.press(row());
    jest.advanceTimersByTime(2000);
    expect(state(row())).toBe(false);
    expect(knob()).toHaveAnimatedStyle({ transform: [{ translateX: 0 }, { scaleX: 1 }] });
    jest.useRealTimers();
  });

  it('RadioGroup is a named group where one is chosen', async () => {
    const change = jest.fn();
    await wrap(<RadioGroup testID="g" label="Jornada" defaultValue="sab" onChange={change} options={[{ value: 'sab', label: 'Sabatina' }, { value: 'noc', label: 'Nocturna', hint: 'De 6 a 9' }, { value: 'vir', label: 'Virtual', disabled: true }]} />);
    expect(screen.getByTestId('g').props.role ?? screen.getByTestId('g').props.accessibilityRole).toBe('radiogroup');
    const radios = () => screen.getAllByRole('radio').map(state);
    expect(radios()).toEqual([true, false, false]);
    await fireEvent.press(screen.getByRole('radio', { name: 'Nocturna. De 6 a 9' }));
    expect(change).toHaveBeenCalledWith('noc');
    expect(radios()).toEqual([false, true, false]);
    await fireEvent.press(screen.getByRole('radio', { name: 'Virtual' }));
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('Slider says its value, steps with a screen reader, and follows the finger in steps', async () => {
    const change = jest.fn();
    await wrap(<Slider testID="sl" label="Velocidad" min={0} max={2} step={0.5} defaultValue={1} valueText={(v) => `${v} ×`} onChange={change} />);
    const slider = () => screen.getByTestId('sl');
    expect([slider().props['aria-valuemin'], slider().props['aria-valuemax'], slider().props['aria-valuenow'], slider().props['aria-valuetext']]).toEqual([0, 2, 1, '1 ×']);
    expect(flat(slider().props.style).height).toBe(44);
    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(change).toHaveBeenLastCalledWith(1.5);
    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(change).toHaveBeenLastCalledWith(0.5);
    // 228 wide with a thumb of 28: a run of 200. A touch at 164 is 150 along: three quarters, 1.5.
    await fireEvent(slider(), 'layout', { nativeEvent: { layout: { width: 228, height: 44 } } });
    await fireEvent(slider(), 'responderGrant', { nativeEvent: { locationX: 164, pageX: 164 } });
    expect(change).toHaveBeenLastCalledWith(1.5);
    await fireEvent(slider(), 'responderMove', { nativeEvent: { locationX: 400, pageX: 400 } });
    expect(change).toHaveBeenLastCalledWith(2);
    await fireEvent(slider(), 'responderMove', { nativeEvent: { locationX: 70, pageX: 70 } });
    expect(change).toHaveBeenLastCalledWith(0.5);
    await fireEvent(slider(), 'responderRelease', { nativeEvent: {} });
    expect(slider().props['aria-valuenow']).toBe(0.5);
  });

  it('a disabled Slider takes no touch nor step', async () => {
    const change = jest.fn();
    await wrap(<Slider testID="sl" label="Velocidad" disabled onChange={change} />);
    expect(screen.getByTestId('sl').props.onStartShouldSetResponder()).toBe(false);
    await fireEvent(screen.getByTestId('sl'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(change).not.toHaveBeenCalled();
  });

  it('TextArea is three lines tall at least, and SearchField searches and empties', async () => {
    const search = jest.fn();
    await wrap(
      <>
        <TextArea label="Respuesta" />
        <SearchField label="Buscar lección" clearLabel="Borrar" placeholder="Buscar" onSearch={search} />
      </>,
    );
    const area = screen.getByLabelText('Respuesta');
    expect(area.props.multiline).toBe(true);
    expect(flat(area.props.style).minHeight).toBe(3 * 21 + 16);
    const field = screen.getByLabelText('Buscar lección');
    expect(screen.queryByText('Buscar lección')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Borrar' })).toBeNull();
    await fireEvent.changeText(field, 'fracciones');
    await fireEvent(screen.getByLabelText('Buscar lección'), 'submitEditing');
    expect(search).toHaveBeenCalledWith('fracciones');
    await fireEvent.press(screen.getByRole('button', { name: 'Borrar' }));
    expect(screen.getByLabelText('Buscar lección').props.value).toBe('');
  });
});


describe('what opens above', () => {
  const later = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
  const gone = async () =>
    act(async () => {
      jest.advanceTimersByTime(motion.duration.fast);
    });
  type Node = { type: unknown; props: Record<string, any>; parent: Node | null; children: unknown[] };
  // The window a panel is in, and what is outside the panel in it.
  const windowOf = (panel: Node): Node => {
    let node: Node | null = panel;
    while (node && node.type !== 'Modal') node = node.parent;
    return node!;
  };
  const outsideOf = (panel: Node): Node => {
    let box: Node = panel;
    while (box.parent!.type !== 'Modal') box = box.parent!;
    return (box.children as Node[]).find((n) => n.props['aria-hidden'])!;
  };
  const expanded = (node: { props: Record<string, any> }): unknown => node.props.accessibilityState?.expanded ?? node.props['aria-expanded'];
  const checked = (node: { props: Record<string, any> }): unknown => node.props.accessibilityState?.checked ?? node.props['aria-checked'];
  const flag = (node: { props: Record<string, any> }, name: 'busy' | 'disabled'): unknown => node.props.accessibilityState?.[name] ?? node.props[`aria-${name}`];
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('settle runs at once without a promise, after it with one, and never if it fails', async () => {
    const done = jest.fn();
    expect(settle(undefined, done)).toBeUndefined();
    expect(done).toHaveBeenCalledTimes(1);
    await settle(Promise.resolve(1), done);
    expect(done).toHaveBeenCalledTimes(2);
    await settle(Promise.reject(new Error('no')), done);
    expect(done).toHaveBeenCalledTimes(2);
  });

  it('BottomSheet is a named window that moves by its transform; back, the handle and outside close it', async () => {
    const close = jest.fn();
    const Probe = ({ open, dismissible }: { open: boolean; dismissible?: boolean }) => (
      <BottomSheet testID="sheet" open={open} onClose={close} title="Filtros" closeLabel="Cerrar" inset={34} dismissible={dismissible}>
        <Text>Dentro</Text>
      </BottomSheet>
    );
    const view = await wrap(<Probe open={false} />);
    expect(screen.queryByTestId('sheet')).toBeNull();
    await view.rerender(<ThemeProvider><Probe open /></ThemeProvider>);
    const sheet = screen.getByTestId('sheet');
    expect(sheet.props.role).toBe('dialog');
    expect(sheet.props.accessibilityViewIsModal).toBe(true);
    expect(sheet.props['aria-label']).toBe('Filtros');
    expect(Object.keys(sheet.props.jestAnimatedStyle.value)).toEqual(['transform']);
    expect(screen.getByRole('heading', { name: 'Filtros' })).toBeTruthy();
    expect(screen.getByText('Dentro')).toBeTruthy();
    // The window itself: nothing of its own, the whole screen, and back closes it.
    const modal = windowOf(sheet as never);
    expect(modal.props).toMatchObject({ transparent: true, animationType: 'none', statusBarTranslucent: true, navigationBarTranslucent: true });
    modal.props.onRequestClose();
    await fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));
    await fireEvent.press(outsideOf(sheet as never) as never);
    expect(close).toHaveBeenCalledTimes(3);
    // It stays while it goes, and then it is not there.
    await view.rerender(<ThemeProvider><Probe open={false} /></ThemeProvider>);
    expect(screen.getByTestId('sheet')).toBeTruthy();
    await gone();
    expect(screen.queryByTestId('sheet')).toBeNull();
    // One that is not dismissible has no handle.
    await view.rerender(<ThemeProvider><Probe open dismissible={false} /></ThemeProvider>);
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull();
  });

  it('Dialog is a dialog with its title and buttons; as an alert, a press outside does not close it', async () => {
    const close = jest.fn();
    const view = await wrap(
      <Dialog testID="d" open onClose={close} title="Salir" description="Se pierde lo escrito." actions={<Button onPress={close}>Vale</Button>} />,
    );
    const dialog = screen.getByTestId('d');
    expect(dialog.props.role).toBe('dialog');
    expect(flat(dialog.props.style).maxWidth).toBe(512);
    expect(screen.getByText('Se pierde lo escrito.')).toBeTruthy();
    const outside = () => outsideOf(screen.getByTestId('d') as never);
    await fireEvent.press(outside() as never);
    expect(close).toHaveBeenCalledTimes(1);
    await view.rerender(<ThemeProvider><Dialog testID="d" alert open onClose={close} title="Salir" /></ThemeProvider>);
    expect(screen.getByTestId('d').props.role).toBe('alertdialog');
    await fireEvent.press(outside() as never);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('ConfirmDialog waits for what it confirms and then closes; if it fails it stays', async () => {
    const close = jest.fn();
    const confirm = jest.fn(() => later(1000));
    await wrap(<ConfirmDialog open onClose={close} title="¿Borrar la entrega?" confirm="Borrar" cancel="Cancelar" confirmVariant="danger" onConfirm={confirm} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
    expect(close).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Borrar' }));
    expect(screen.getByRole('button', { name: 'Borrar' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(close).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(1000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(close).toHaveBeenCalledTimes(2);
    confirm.mockImplementation(() => Promise.reject(new Error('no')));
    await fireEvent.press(screen.getByRole('button', { name: 'Borrar' }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(close).toHaveBeenCalledTimes(2);
  });

  it('a notice called while a window is open is painted in the window too: behind it nobody would see it', async () => {
    const Probe = () => {
      const toast = useToast();
      return (
        <ConfirmDialog testID="c" open onClose={() => {}} title="¿Borrar?" confirm="Borrar" onConfirm={() => toast({ title: 'No se pudo borrar', tone: 'danger' })}>
          <Message tone="danger" title="Sin conexión">Vuelve a intentarlo.</Message>
        </ConfirmDialog>
      );
    };
    await render(<ThemeProvider><ToastProvider><Probe /></ToastProvider></ThemeProvider>);
    expect(screen.getByText('Sin conexión')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Borrar' }));
    const notices = screen.getAllByText('No se pudo borrar');
    expect(notices).toHaveLength(2);
    const inWindow = (node: Node | null): boolean => !!node && (node.type === 'Modal' || inWindow(node.parent));
    expect(notices.map((n) => inWindow(n as never))).toEqual([true, false]);
  });

  it('place puts it below, or above when it does not fit, inside the screen and by the right corner', () => {
    const phone = { width: 390, height: 800 };
    const size = { width: 200, height: 120 };
    expect(place({ x: 20, y: 100, width: 80, height: 36 }, size, phone)).toEqual({ left: 20, top: 140, origin: 'left top' });
    expect(place({ x: 20, y: 700, width: 80, height: 36 }, size, phone)).toEqual({ left: 20, top: 576, origin: 'left bottom' });
    expect(place({ x: 290, y: 100, width: 80, height: 36 }, size, phone, 'bottom-end')).toEqual({ left: 170, top: 140, origin: 'right top' });
    expect(place({ x: 290, y: 400, width: 80, height: 36 }, size, phone, 'top-end')).toEqual({ left: 170, top: 276, origin: 'right bottom' });
    // In a language written from the right, `start` is the right edge.
    expect(place({ x: 290, y: 100, width: 80, height: 36 }, size, phone, 'bottom-start', true).left).toBe(170);
    // Never off the screen.
    expect(place({ x: 300, y: 100, width: 80, height: 36 }, size, phone).left).toBe(182);
    expect(place({ x: 0, y: 10, width: 80, height: 36 }, { width: 500, height: 900 }, phone)).toMatchObject({ left: 8, top: 8 });
  });

  it('Menu opens from its trigger, which says so; choosing closes it, after the wait if there is one', async () => {
    const pressed = jest.fn();
    const copy = jest.fn();
    const remove = jest.fn(() => later(500));
    const opened = jest.fn();
    await wrap(
      <Menu testID="menu" label="Acciones" onOpenChange={opened} trigger={<Button onPress={pressed}>Más</Button>}>
        <MenuItem label="Copiar" onSelect={copy} />
        <MenuSeparator />
        <MenuItem label="Borrar" onSelect={remove} />
        <MenuItem label="Mover" disabled />
      </Menu>,
    );
    const trigger = () => screen.getByRole('button', { name: 'Más' });
    expect(expanded(trigger())).toBe(false);
    expect(screen.queryByTestId('menu')).toBeNull();
    await fireEvent.press(trigger());
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenLastCalledWith(true);
    expect(expanded(trigger())).toBe(true);
    const menu = screen.getByTestId('menu');
    expect(menu.props.role).toBe('menu');
    expect(menu.props['aria-label']).toBe('Acciones');
    expect(screen.getAllByRole('menuitem')).toHaveLength(3);
    expect(flag(screen.getByRole('menuitem', { name: 'Mover' }), 'disabled')).toBe(true);
    // No veil behind a menu.
    expect((outsideOf(menu as never).parent!.children as Node[]).map((n) => flat(n.props.style)?.backgroundColor)).not.toContain(themes.base.color.light['surface.overlay']);
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Copiar' }));
    expect(copy).toHaveBeenCalledTimes(1);
    expect(opened).toHaveBeenLastCalledWith(false);
    await gone();
    expect(screen.queryByTestId('menu')).toBeNull();
    // One that waits keeps the menu open until it is done.
    await fireEvent.press(trigger());
    await fireEvent.press(screen.getByRole('menuitem', { name: 'Borrar' }));
    expect(flag(screen.getByRole('menuitem', { name: 'Borrar' }), 'busy')).toBe(true);
    expect(opened).toHaveBeenLastCalledWith(true);
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(opened).toHaveBeenLastCalledWith(false);
  });

  it('what fills a row has a width of its own: in a menu, which is as wide as what it holds, the text does not break', async () => {
    await wrap(
      <>
        <Menu testID="menu" trigger={<Button>Más</Button>}>
          <MenuItem label="Enviar al docente" />
        </Menu>
        <Checkbox label="Con video" />
        <Disclosure title="Pregunta">
          <Text>Respuesta</Text>
        </Disclosure>
        <Select label="Grado" placeholder="Elige" options={[]} />
      </>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Más' }));
    const boxes = [screen.getByText('Enviar al docente').parent!, screen.getByText('Con video').parent!, screen.getByText('Pregunta'), screen.getByText('Elige')];
    for (const box of boxes) {
      expect(flat(box.props.style)).toMatchObject({ flexGrow: 1, flexShrink: 1, flexBasis: 'auto' });
      expect(flat(box.props.style).flex).toBeUndefined();
    }
  });

  it('a MenuItem outside a Menu says what is missing', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(wrap(<MenuItem label="Copiar" />)).rejects.toThrow('inside a <Menu>');
    quiet.mockRestore();
  });

  it('Popover holds anything, gives what closes it, and is placed once its origin and its size are known', async () => {
    const measure = jest.fn((done: (x: number, y: number, w: number, h: number) => void) => done(20, 100, 80, 36));
    const own = { current: null as unknown };
    await wrap(
      <Popover testID="pop" label="Ayuda" trigger={<ReactNative.Pressable role="button" aria-label="Info" ref={own as never} />}>
        {(close) => <Button onPress={close}>Entendido</Button>}
      </Popover>,
    );
    // Its own ref still gets the element.
    expect(own.current).not.toBeNull();
    (own.current as { measureInWindow: unknown }).measureInWindow = measure;
    await fireEvent.press(screen.getByRole('button', { name: 'Info' }));
    expect(measure).toHaveBeenCalledTimes(1);
    const pop = () => screen.getByTestId('pop');
    expect(pop().props.role).toBe('dialog');
    expect(pop().props.jestAnimatedStyle.value.opacity).toBe(0);
    await fireEvent(pop(), 'layout', { nativeEvent: { layout: { width: 200, height: 120 } } });
    expect(flat(pop().props.style)).toMatchObject({ left: 20, top: 140, transformOrigin: 'left top', minWidth: 80 });
    await fireEvent.press(screen.getByRole('button', { name: 'Entendido' }));
    await gone();
    expect(screen.queryByTestId('pop')).toBeNull();
  });

  it('Disclosure says whether it is open, hides what it holds when closed, and its height follows', async () => {
    const change = jest.fn();
    await wrap(
      <Disclosure testID="dis" title="¿Cómo se califica?" onOpenChange={change}>
        <Text>Con la rúbrica.</Text>
      </Disclosure>,
    );
    const head = () => screen.getByTestId('dis');
    expect(expanded(head())).toBe(false);
    expect(flat(head().props.style).minHeight).toBe(44);
    expect(screen.queryByText('Con la rúbrica.')).toBeNull();
    const body = () => screen.getByText('Con la rúbrica.', { includeHiddenElements: true }).parent!.parent!;
    await fireEvent(screen.getByText('Con la rúbrica.', { includeHiddenElements: true }).parent!, 'layout', { nativeEvent: { layout: { height: 80 } } });
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    expect(body().props.jestAnimatedStyle.value).toEqual({ opacity: 0, height: 0 });
    await fireEvent.press(head());
    expect(change).toHaveBeenCalledWith(true);
    expect(expanded(head())).toBe(true);
    expect(screen.getByText('Con la rúbrica.')).toBeTruthy();
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(body().props.jestAnimatedStyle.value).toEqual({ opacity: 1, height: 80 });
  });

  it('in an Accordion opening one closes the others, unless several may be open', async () => {
    const items = [
      { key: 'a', title: 'Uno', content: <Text>A</Text> },
      { key: 'b', title: 'Dos', content: <Text>B</Text> },
    ];
    const change = jest.fn();
    const view = await wrap(<Accordion items={items} defaultOpen={['a']} onChange={change} />);
    const open = () => screen.getAllByRole('button').map(expanded);
    expect(open()).toEqual([true, false]);
    await fireEvent.press(screen.getByRole('button', { name: 'Dos' }));
    expect(open()).toEqual([false, true]);
    expect(change).toHaveBeenLastCalledWith(['b']);
    await view.unmount();
    await wrap(<Accordion items={items} multiple defaultOpen={['a']} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Dos' }));
    expect(open()).toEqual([true, true]);
  });

  it('Select is a combobox that opens a sheet of radios; choosing sets it and closes', async () => {
    const change = jest.fn();
    await wrap(
      <Select
        testID="sel"
        label="Grado"
        placeholder="Elige un grado"
        hint="El de este año."
        onChange={change}
        options={[
          { value: '9', label: 'Noveno' },
          { value: '10', label: 'Décimo', description: 'Media' },
          { value: '11', label: 'Once', disabled: true },
        ]}
      />,
    );
    const field = () => screen.getByTestId('sel');
    expect(field().props.role).toBe('combobox');
    expect(expanded(field())).toBe(false);
    expect(field().props.accessibilityLabel ?? field().props['aria-label']).toBe('Grado, Elige un grado');
    expect(field().props.accessibilityHint).toBe('El de este año.');
    expect(flat(field().props.style).minHeight).toBe(44);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    await fireEvent.press(field());
    expect(expanded(field())).toBe(true);
    expect(screen.getAllByRole('radio')[0]!.parent!.props).toMatchObject({ role: 'radiogroup', 'aria-label': 'Grado' });
    expect(screen.getAllByRole('radio').map(checked)).toEqual([false, false, false]);
    expect(flag(screen.getByRole('radio', { name: 'Once' }), 'disabled')).toBe(true);
    await fireEvent.press(screen.getByRole('radio', { name: /Décimo/ }));
    expect(change).toHaveBeenCalledWith('10');
    expect(expanded(field())).toBe(false);
    expect(field().props.accessibilityLabel ?? field().props['aria-label']).toBe('Grado, Décimo');
    await gone();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    // Open again, the chosen one is marked.
    await fireEvent.press(field());
    expect(screen.getAllByRole('radio').map(checked)).toEqual([false, true, false]);
  });

  it('a controlled Select shows what the app says, waits for a slow choice, and says its error', async () => {
    const change = jest.fn(() => later(300));
    await wrap(<Select testID="sel" label="Grado" value="9" error="Falta el grado." onChange={change} options={[{ value: '9', label: 'Noveno' }, { value: '10', label: 'Décimo' }]} />);
    const field = () => screen.getByTestId('sel');
    expect(field().props.accessibilityHint).toBe('Falta el grado.');
    expect(flat(field().props.style).borderColor).toBe(themes.base.color.light['state.danger.solid']);
    await fireEvent.press(field());
    await fireEvent.press(screen.getByRole('radio', { name: 'Décimo' }));
    expect(expanded(field())).toBe(true);
    expect(flag(screen.getByRole('radio', { name: 'Décimo' }), 'busy')).toBe(true);
    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(expanded(field())).toBe(false);
    expect(field().props.accessibilityLabel ?? field().props['aria-label']).toBe('Grado, Noveno');
  });
});

describe('what the first app asked for', () => {
  const busy = (el: { props: Record<string, any> }) => el.props.accessibilityState?.busy ?? el.props['aria-busy'];
  it('Screen gives its ScrollView, and passes it what the app says, keeping its own padding', async () => {
    const ref = { current: null as unknown };
    const scrolled = jest.fn();
    await wrap(
      <Screen scroll scrollRef={ref as never} scrollProps={{ testID: 'sv', onScroll: scrolled, contentContainerStyle: { paddingBottom: 99 } }}>
        <Text>Dentro</Text>
      </Screen>,
    );
    expect(ref.current).not.toBeNull();
    const sv = screen.getByTestId('sv');
    expect(sv.props.keyboardShouldPersistTaps).toBe('handled');
    expect(flat(sv.props.contentContainerStyle)).toMatchObject({ padding: themes.base.size['layout.gutter'], gap: themes.base.size['space.4'], paddingBottom: 99 });
    await fireEvent.scroll(sv, { nativeEvent: { contentOffset: { y: 10 } } });
    expect(scrolled).toHaveBeenCalled();
  });

  it('Link is a link: pressed alone with a target of 44 points, or a nested text in a sentence', async () => {
    const press = jest.fn();
    const open = jest.spyOn(ReactNative.Linking, 'openURL').mockResolvedValue(undefined as never);
    await wrap(
      <>
        <Link onPress={press}>Hazlo en la web</Link>
        <Text>
          Lee el <Link inline href="https://example.org/reglamento">reglamento</Link>.
        </Text>
      </>,
      { mode: 'light' },
    );
    const alone = screen.getByRole('link', { name: 'Hazlo en la web' });
    const text = screen.getByText('Hazlo en la web');
    expect(flat(text.props.style)).toMatchObject({ color: themes.base.color.light['text.accent'], textDecorationLine: 'underline' });
    // What its line lacks to be 44 points, half above and half below.
    expect((flat(text.props.style).lineHeight as number) + 2 * alone.props.hitSlop).toBe(44);
    await fireEvent.press(alone);
    expect(press).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    const inline = screen.getByRole('link', { name: 'reglamento' });
    expect(inline.props.hitSlop).toBeUndefined();
    await fireEvent.press(inline);
    expect(open).toHaveBeenCalledWith('https://example.org/reglamento');
    open.mockRestore();
  });

  it('Link waits for what its press returns: faded, busy and taking no other press, alone or in a sentence', async () => {
    const settle: Record<string, { ok: () => void; no: () => void }> = {};
    const press = (name: string) => jest.fn(() => new Promise<void>((ok, no) => (settle[name] = { ok, no: () => no(new Error('no')) })));
    const [alone, inline] = [press('alone'), press('inline')];
    const open = jest.spyOn(ReactNative.Linking, 'openURL').mockResolvedValue(undefined as never);
    await wrap(
      <>
        <Link testID="alone" onPress={alone}>
          Hazlo en la web
        </Link>
        <Text>
          Lee el{' '}
          <Link inline testID="inline" href="https://example.org/reglamento" onPress={inline}>
            reglamento
          </Link>
          .
        </Text>
      </>,
    );
    const state = (id: string) => {
      const el = screen.getByTestId(id);
      return [!!busy(el), !!(el.props.accessibilityState?.disabled ?? el.props['aria-disabled'] ?? el.props.disabled), flat(el.props.style).opacity ?? 1];
    };
    expect([state('alone'), state('inline')]).toEqual([[false, false, 1], [false, false, 1]]);
    await fireEvent.press(screen.getByTestId('alone'));
    await fireEvent.press(screen.getByTestId('alone'));
    expect(alone).toHaveBeenCalledTimes(1);
    expect([state('alone'), state('inline')]).toEqual([[true, true, 0.6], [false, false, 1]]);
    await act(async () => settle.alone?.ok());
    expect(state('alone')).toEqual([false, false, 1]);
    // It failed: it is a link again, and the rejection goes no further.
    await fireEvent.press(screen.getByTestId('alone'));
    await act(async () => settle.alone?.no());
    expect(state('alone')).toEqual([false, false, 1]);
    await fireEvent.press(screen.getByTestId('alone'));
    expect(alone).toHaveBeenCalledTimes(3);
    // In a sentence, and with an address: it waits for both, and opens the address once.
    await fireEvent.press(screen.getByTestId('inline'));
    await fireEvent.press(screen.getByTestId('inline'));
    expect([inline.mock.calls.length, open.mock.calls.length]).toEqual([1, 1]);
    expect(state('inline')).toEqual([true, true, 0.6]);
    await act(async () => settle.inline?.ok());
    expect(state('inline')).toEqual([false, false, 1]);
    open.mockRestore();
  });

  it('Bubble is on the side of who wrote it, with who above and when below, and is a plain view', async () => {
    const t = themeOf('base', 'light');
    await wrap(
      <>
        <Bubble testID="in" side="start" author="Ana" meta="10:02">
          ¿A qué hora es la clase?
        </Bubble>
        <Bubble testID="out" side="end" meta="10:05">
          <Text>A las 10.</Text>
        </Bubble>
      </>,
      { mode: 'light' },
    );
    const incoming = screen.getByTestId('in');
    const own = screen.getByTestId('out');
    expect(flat(incoming.props.style)).toMatchObject({ alignSelf: 'flex-start', maxWidth: '88%', backgroundColor: t.color['surface.raised'], borderColor: t.color['border.default'], borderBottomStartRadius: t.size['radius.1'] });
    expect(flat(own.props.style)).toMatchObject({ alignSelf: 'flex-end', backgroundColor: t.color['accent.subtle'], borderBottomEndRadius: t.size['radius.1'] });
    expect(incoming.props.jestAnimatedStyle).toBeUndefined();
    expect(incoming.props.accessible).toBeUndefined();
    expect(incoming.children.map((c) => (c as { children: unknown[] }).children.join(''))).toEqual(['Ana', '¿A qué hora es la clase?', '10:02']);
    expect(own.children).toHaveLength(2);
  });

  it('AudioPlayer names its button by what it would do, shows how far it is, and is dragged only if it can seek', async () => {
    const toggle = jest.fn();
    const seek = jest.fn();
    expect([clock(0), clock(64), clock(605.9), clock(-3)]).toEqual(['0:00', '1:04', '10:05', '0:00']);
    const view = await wrap(<AudioPlayer playing={false} position={12} duration={64} onToggle={toggle} labels={{ play: 'Reproducir', pause: 'Pausar', position: 'Avance' }} />);
    const button = screen.getByRole('button', { name: 'Reproducir' });
    expect(flat(button.props.style)).toMatchObject({ width: 44, height: 44, borderRadius: 22 });
    // In a bubble its row is as wide as what it holds: the bar asks for its own width, and gives it up where there is none.
    let around = screen.getByRole('progressbar', { name: 'Avance' }).parent;
    while (around && flat(around.props.style)?.flexBasis === undefined) around = around.parent;
    expect(flat(around?.props.style)).toMatchObject({ flexGrow: 1, flexShrink: 1, flexBasis: 'auto', width: 160, minWidth: themes.base.size['space.16'] });
    await fireEvent.press(button);
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(screen.getByText('0:12 / 1:04')).toBeTruthy();
    const bar = screen.getByRole('progressbar', { name: 'Avance' });
    expect([bar.props['aria-valuenow'], bar.props['aria-valuemax']]).toEqual([12, 64]);
    expect(screen.queryByRole('slider')).toBeNull();
    await view.rerender(<ThemeProvider><AudioPlayer playing position={12} duration={64} onToggle={toggle} onSeek={seek} labels={{ play: 'Reproducir', pause: 'Pausar', position: 'Avance' }} /></ThemeProvider>);
    expect(screen.getByRole('button', { name: 'Pausar' })).toBeTruthy();
    const slider = screen.getByRole('slider', { name: 'Avance' });
    expect([slider.props['aria-valuenow'], slider.props['aria-valuemax'], slider.props['aria-valuetext']]).toEqual([12, 64, '0:12 / 1:04']);
    await fireEvent(slider, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(seek).toHaveBeenCalledWith(13);
    expect(JSON.stringify(view.toJSON())).not.toContain('ActivityIndicator');
    // Asked to play and the sound is not here: it waits with the spinner of the system, and is still pressed.
    await view.rerender(<ThemeProvider><AudioPlayer loading playing position={0} duration={64} onToggle={toggle} labels={{ play: 'Reproducir', pause: 'Pausar' }} /></ThemeProvider>);
    expect(busy(screen.getByRole('button', { name: 'Pausar' }))).toBe(true);
    expect(JSON.stringify(view.toJSON())).toContain('ActivityIndicator');
    await fireEvent.press(screen.getByRole('button', { name: 'Pausar' }));
    expect(toggle).toHaveBeenCalledTimes(2);
    // Nothing to play yet: it takes no press, and says so.
    await view.rerender(<ThemeProvider><AudioPlayer disabled playing={false} position={0} duration={0} onToggle={toggle} labels={{ play: 'Reproducir', pause: 'Pausar' }} /></ThemeProvider>);
    await fireEvent.press(screen.getByRole('button', { name: 'Reproducir' }));
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('progressbar', { name: 'Position' }).props['aria-valuemax']).toBe(1);
  });

  it('Audio plays with expo-audio: it waits from the press until the sound comes, pauses, starts again at the end, and says when it cannot', async () => {
    const labels = { play: 'Reproducir', pause: 'Pausar' };
    const { player, status } = mockAudio;
    const failed = jest.fn();
    const source = { uri: 'https://example.org/a.m4a' };
    const again = () => view.rerender(<ThemeProvider><Audio source={source} labels={labels} onError={failed} /></ThemeProvider>);
    const view = await wrap(<Audio source={null} labels={labels} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Reproducir' }));
    expect(player.play).not.toHaveBeenCalled();
    await again();
    expect(mockAudio.sources.at(-1)).toEqual(source);
    await fireEvent.press(screen.getByRole('button', { name: 'Reproducir' }));
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(player.seekTo).not.toHaveBeenCalled();
    // The sound is not here yet: the button already says what a press would do, and that it waits.
    expect(busy(screen.getByRole('button', { name: 'Pausar' }))).toBe(true);
    Object.assign(status, { playing: true, currentTime: 20 });
    await again();
    expect(busy(screen.getByRole('button', { name: 'Pausar' }))).toBeFalsy();
    await fireEvent.press(screen.getByRole('button', { name: 'Pausar' }));
    expect(player.pause).toHaveBeenCalledTimes(1);
    await fireEvent(screen.getByRole('slider'), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(player.seekTo).toHaveBeenLastCalledWith(19);
    Object.assign(status, { playing: false, currentTime: 64, didJustFinish: true });
    await again();
    await fireEvent.press(screen.getByRole('button', { name: 'Reproducir' }));
    expect(player.seekTo).toHaveBeenLastCalledWith(0);
    await Promise.resolve();
    expect(player.play).toHaveBeenCalledTimes(2);
    // A press while it waits calls it off.
    await fireEvent.press(screen.getByRole('button', { name: 'Pausar' }));
    expect(player.pause).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Reproducir' })).toBeTruthy();
    // It cannot be played: it stops waiting, and the app is told once.
    await fireEvent.press(screen.getByRole('button', { name: 'Reproducir' }));
    Object.assign(status, { error: 'No se pudo cargar' });
    await again();
    await again();
    expect(busy(screen.getByRole('button', { name: 'Reproducir' }))).toBeFalsy();
    expect(failed.mock.calls).toEqual([['No se pudo cargar']]);
    Object.assign(status, { error: null, didJustFinish: false, currentTime: 0 });
  });
});
