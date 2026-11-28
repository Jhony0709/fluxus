# @fluxus-ui/native

Fluxus for React Native: the same tokens and motion vocabulary as the web, on Reanimated. Design and decisions: `SPEC.md` §15.

```sh
npx expo install @fluxus-ui/native react-native-reanimated react-native-worklets
```

It needs the New Architecture (Reanimated 4 does). Peer dependencies: `react`, `react-native`, `react-native-reanimated`, `react-native-worklets`.

With Expo, `babel-preset-expo` already adds the worklets plugin. Without Expo, add it to the app's Babel config, last in the list:

```js
module.exports = { presets: ['module:@react-native/babel-preset'], plugins: ['react-native-worklets/plugin'] };
```

Inside a monorepo, the app must run one copy of React and of Reanimated: see `examples/native/metro.config.js`.

```tsx
import { Button, Text, ThemeProvider, themes } from '@fluxus-ui/native';

export default function App() {
  return (
    <ThemeProvider theme={themes.base}>
      <Text variant="title">Lecciones</Text>
      <Button variant="primary" onPress={() => {}}>
        Entrar
      </Button>
    </ThemeProvider>
  );
}
```

`src/generated/tokens.ts` is written by `pnpm --filter @fluxus-ui/ui tokens:native` from `packages/ui/tokens/*.tokens.json`: a theme is the same file for the web and for here.

Some pieces need a library of their own, and live in their own entry so that nobody else installs it:

```tsx
import { Icon } from '@fluxus-ui/native/icon'; // react-native-svg and @fluxus-ui/icons
import { Screen } from '@fluxus-ui/native/screen'; // react-native-safe-area-context
import { Swap } from '@fluxus-ui/native/blur'; // expo-blur: the Swap that loses focus on a phone too
import { Audio } from '@fluxus-ui/native/audio'; // expo-audio: the player, playing
import { enableHaptics } from '@fluxus-ui/native/haptics'; // expo-haptics: what the hand feels
```

The main entry never imports them: an app without them works. What it can use of them it is given: haptics by registration (`enableHaptics()`, once at the root), an icon as a prop or a child.

What is pressed can wait: if `onPress` of a `Button`, a `Card` or a `ListItem`, or `onChange` of `Tabs`, returns a promise, it fills from where it was pressed until the promise settles. If the promise is rejected, the fill goes back to the finger: the app says why, in its own `catch`. `<Swap id={what}>` makes what is shown give way to what comes.

Forms: `TextField` (with `reveal` for a password, `rows` for several lines), `TextArea`, `SearchField`, `Checkbox`, `Switch`, `RadioGroup` and `Slider`. The slider takes the touch with React Native's own responder: it needs no gesture library.

What opens above: `BottomSheet` and `Dialog` (with `ConfirmDialog`) take `open` and `onClose`; `Menu` and `Popover` take a `trigger`; `Select` is a field that opens a sheet. They are a `Modal` of React Native with nothing of its own: no library. Back on Android always closes. If what is chosen or confirmed returns a promise, what was pressed waits and the window closes once it is fulfilled; if it fails, it stays open. `BottomSheet` and `Select` take `inset`: the safe area at the bottom, which the app knows (`useSafeAreaInsets().bottom`).

A notice of `useToast` called while one of them is open is painted inside it too: behind the window nobody would see it. A window of the app's own (`Modal`) gets them with `<ToastLayer />`.

`Disclosure` and `Accordion` show and hide what is under a title. It is the one piece that animates a height: what is below travels with it.

`Screen` with `scroll` gives its `ScrollView`: `scrollRef` to take it somewhere (`scrollToEnd` in a chat), `scrollProps` for what else it takes (`onScroll`). Its padding stays the one of the theme.

`Link` is a link in text: alone, with a target of 44 points; `inline`, inside a sentence. It opens `href` with the system, or calls `onPress` (the browser of the app, a screen). If `onPress` returns a promise the link waits for it: faded, and taking no other press. `Bubble` is a message of a chat, on the side of who wrote it (`side="start"` or `"end"`), with `author` and `meta`.

`AudioPlayer` is a button, how far it is and the time; it plays nothing by itself (`playing`, `position`, `duration`, `onToggle`, `onSeek`, and `loading` while the sound is not here yet). `<Audio source={…} labels={{ play, pause }} />`, from `@fluxus-ui/native/audio`, is the same playing with `expo-audio`: it waits from the press until the sound comes, and tells `onError` if it cannot.

The icons of `@fluxus-ui/icons` move as on the web, on the UI thread: `<Icon icon={menu} />`. Inside a `Button`, a `Card` or a `ListItem` an icon takes the state of the control (`on` when it has `aria-expanded` or `aria-checked`), its colour, and its push when pressed: a `menu` in the trigger of a `Menu` becomes a cross while the menu is open, and nobody wires it. `state` and `progress` set them by hand. With reduced motion a state changes at once and nothing is pushed. An icon with no other state and no push draws once, with nothing animated. `setMotionScale(4)` makes every animation of Fluxus four times slower, to look at it.

Components answer: a `Button` with `feedback` draws a tick where its text was when what its press returns is fulfilled, and shakes its text once if it fails. A `Checkbox` draws its tick, the knob of a `Switch` widens towards where it goes while pressed, a `Toast` draws its mark by tone, a `Bubble` with `status` (`sending`, `sent`, `read`, `failed`) draws its ticks and shakes once when it fails, and the `icon` of an `EmptyState` comes with a small gesture. `<Success label="Pago enviado" />`, from the `icon` entry, grows and draws a tick in a circle. With `enableHaptics()` the hand feels them too. The ticks are drawn with views, without SVG. With reduced motion nothing shakes or grows, and marks appear drawn.

The app's own font, loaded with `expo-font`: `<ThemeProvider fonts={{ regular: 'Atkinson-Regular', medium: 'Atkinson-Medium', bold: 'Atkinson-Bold' }}>`. Without it, the font of the system.

Nothing jumps: `<Appear>` is a view that comes rising, goes fading and glides to a new place; `presence()` gives the three props for any `Animated.View`. In a browser they are off.

An app's own theme: `npx fluxus-native-theme --theme its.tokens.json --out its-theme.ts` (the command of `@fluxus-ui/ui`, a dev dependency of the app), then `<ThemeProvider theme={theme}>`. `examples/native` does it with an example of ALBA.

A theme may add the tokens of its app under the group `app` (`app.surface.note`), with their `$type`; nothing else can be added. `useTheme<typeof theme>()` gives them by name, and a wrong name does not compile.

Checked by `node verify-native.mjs` (types and Jest). Jest runs no native code and paints nothing: how it looks and moves is checked on a phone.
