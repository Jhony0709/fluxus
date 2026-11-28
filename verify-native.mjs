// Checks @fluxus-ui/native: the tokens for React Native, and the package (SPEC §15).
// Jest does not run native code nor paint: what passes here says nothing of how it looks on a phone.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
const native = join(root, 'packages/native');
if (statSync(join(ui, 'dist/theme.js')).mtimeMs < statSync(join(ui, 'src/theme/native.ts')).mtimeMs) {
  console.error('packages/ui/dist is older than src/theme/native.ts: run `npx tsup` in packages/ui first.');
  process.exit(1);
}
const { tokensToNative, describeTokens } = await import(join(ui, 'dist/theme.js'));

const checks = {};
const results = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const json = (f) => JSON.parse(readFileSync(join(ui, 'tokens', f), 'utf8'));
const base = json('base.tokens.json');
const oaf = json('themes/oaf.tokens.json');

/* ---- The tokens: the same values as the web, in what a StyleSheet takes ---- */
{
  const mismatches = [];
  for (const [name, doc] of [['base', undefined], ['oaf', oaf]]) {
    const t = tokensToNative(base, doc);
    const all = describeTokens(base, doc);
    for (const token of all.filter((x) => x.type === 'color')) {
      for (const mode of ['light', 'dark']) if (!t.color[mode][token.path]?.startsWith(token[mode])) mismatches.push(`${name}.${mode}.${token.path}`);
    }
    results[name] = { colors: Object.keys(t.color.light).length, sizes: Object.keys(t.size).length, numbers: Object.keys(t.number).length, weights: Object.keys(t.weight).length };
    check('tokens', `${name}HasEveryColorSizeNumberAndWeight`, results[name].colors === all.filter((x) => x.type === 'color').length && results[name].sizes === all.filter((x) => x.type === 'dimension').length && results[name].numbers === all.filter((x) => x.type === 'number').length && results[name].weights === all.filter((x) => x.type === 'fontWeight').length && t.name === name);
  }
  results.mismatches = mismatches;
  check('tokens', 'everyColorIsTheOneOfTheWeb', mismatches.length === 0);
  const t = tokensToNative(base);
  check('tokens', 'remAndPxArePoints', t.size['space.3'] === 12 && t.size['radius.full'] === 999 && t.size['control.h.md'] === 36 && t.size['target.min'] === 44 && t.size['button.radius'] === t.size['radius.2']);
  check('tokens', 'alphaIsKept', t.color.light['surface.overlay'] === '#16161673' && t.color.dark['surface.overlay'] === '#00000099' && /^#[0-9a-f]{6}$/.test(t.color.light['text.default']));
  check('tokens', 'aliasesResolved', t.weight['type.label.weight'] === '500' && t.number['type.body.line'] === 1.5 && Object.values(t.size).every((v) => Number.isFinite(v)));
  check('tokens', 'aTenantThemeChangesOnlyItsOwn', tokensToNative(base, oaf).color.light['accent.default'] === '#ffc629' && tokensToNative(base, oaf).size['space.3'] === 12);
  let refused = '';
  try {
    tokensToNative({ ...base, space: { ...base.space, 3: { $value: { value: 2, unit: 'vw' } } } });
  } catch (e) {
    refused = String(e.message);
  }
  results.refused = refused;
  check('tokens', 'aUnitWithNoPointsStopsTheBuild', refused !== '');
}

/* ---- The generated file is the one the generator writes now ---- */
{
  const before = readFileSync(join(native, 'src/generated/tokens.ts'), 'utf8');
  execFileSync('node', ['scripts/build-native-tokens.mjs'], { cwd: ui });
  check('build', 'generatedIsFresh', readFileSync(join(native, 'src/generated/tokens.ts'), 'utf8') === before);
  // An app's own theme, from its own file: the one of the example.
  const example = join(root, 'examples/native/themes');
  const alba = readFileSync(join(example, 'alba.ts'), 'utf8');
  execFileSync('node', ['scripts/build-native-tokens.mjs', '--theme', join(example, 'alba.tokens.json'), '--out', join(example, 'alba.ts')], { cwd: ui, stdio: 'pipe' });
  const now = readFileSync(join(example, 'alba.ts'), 'utf8');
  check('build', 'anAppThemeIsFreshAndKeepsItsBrand', now === alba && now.includes('"name": "alba"') && now.includes('"accent.default": "#0047ba"') && now.includes('"accent.default": "#8fb6f0"') && now.includes('satisfies ThemeTokens'));
  // The tokens of the app (`app.…`) come through, in both modes (SPEC §15.9).
  check('build', 'anAppThemeKeepsItsOwnTokens', now.includes('"app.surface.note": "#fef4dc"') && now.includes('"app.surface.note": "#3a2a08"') && now.includes('"app.status.locked": "#9fadbe"') && now.includes('"app.brand.yellow": "#f5c400"') && !readFileSync(join(native, 'src/generated/tokens.ts'), 'utf8').includes('"app.'));
}

/* ---- The package: no DOM, no core at runtime, types and tests ---- */
{
  const files = readdirSync(join(native, 'src')).filter((f) => /\.tsx?$/.test(f));
  const src = files.map((f) => readFileSync(join(native, 'src', f), 'utf8')).join('\n');
  const pkg = JSON.parse(readFileSync(join(native, 'package.json'), 'utf8'));
  check('package', 'theEightPieces', ['ThemeProvider', 'useTheme', 'Text', 'Button', 'TextField', 'Card', 'Badge', 'Progress', 'Message', 'Appear', 'presence', 'Stack', 'Row', 'Divider', 'Spinner', 'Skeleton', 'ListItem', 'EmptyState', 'Avatar', 'Tabs', 'ToastProvider', 'useToast', 'Swap', 'usePending', 'useAsyncPress', 'Checkbox', 'Switch', 'RadioGroup', 'Slider', 'TextArea', 'SearchField', 'BottomSheet', 'Dialog', 'ConfirmDialog', 'Popover', 'Menu', 'MenuItem', 'MenuSeparator', 'Disclosure', 'Accordion', 'Select', 'settle', 'place', 'ToastLayer', 'AppToken', 'Link', 'Bubble', 'AudioPlayer', 'clock'].every((n) => new RegExp(`\\b${n}\\b`).test(readFileSync(join(native, 'src/index.ts'), 'utf8'))));
  check('package', 'noDomNorCore', !/@fluxus-ui\/core|\bdocument\.|\bwindow\./.test(src));
  const optional = Object.keys(pkg.peerDependenciesMeta ?? {}).filter((p) => pkg.peerDependenciesMeta[p].optional).sort();
  check('package', 'onlyPeersAtRuntime', !pkg.dependencies && ['react', 'react-native', 'react-native-reanimated', 'react-native-worklets'].every((p) => pkg.peerDependencies[p]) && Object.keys(pkg.peerDependencies).length === 4 + optional.length);
  // In the monorepo it is its source; published, it is `lib/`, compiled, with the same entries (SPEC §16.2).
  const published = pkg.publishConfig ?? {};
  check('package', 'publishedCompiledWithTheSameEntries', pkg.main === './src/index.ts' && published.access === 'public' && published.main === './lib/module/index.js' && published.types === './lib/typescript/index.d.ts' && Object.keys(published.exports ?? {}).join() === Object.keys(pkg.exports).join() && pkg.files.join() === 'lib,src' && pkg.scripts.prepack === 'bob build');
  // The theme of an app is made by a command of the ui package, not by a path into this repository.
  const uiPkg = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
  const made = join(tmpdir(), 'fluxus-theme-check.ts');
  const ran = spawnSync('node', [join(ui, 'bin/native-theme.mjs'), '--theme', join(root, 'examples/native/themes/alba.tokens.json'), '--out', made], { encoding: 'utf8' });
  const same = ran.status === 0 && readFileSync(made, 'utf8') === readFileSync(join(root, 'examples/native/themes/alba.ts'), 'utf8');
  rmSync(made, { force: true });
  check('build', 'theThemeCommand', uiPkg.bin?.['fluxus-native-theme'] === './bin/native-theme.mjs' && uiPkg.files.includes('bin') && same && spawnSync('node', [join(ui, 'bin/native-theme.mjs')], { encoding: 'utf8' }).status === 2);
  // What needs another library is an entry of its own, and the main one never imports it.
  const main = files.filter((f) => !['icon.tsx', 'icon-shape.ts', 'success.tsx', 'haptics.tsx', 'screen.tsx', 'blur.tsx', 'audio.tsx'].includes(f)).map((f) => readFileSync(join(native, 'src', f), 'utf8')).join('\n');
  check('package', 'optionalLibrariesOnlyInTheirEntries', optional.join() === '@fluxus-ui/icons,expo-audio,expo-blur,expo-haptics,react-native-safe-area-context,react-native-svg' && !/@fluxus-ui\/icons|react-native-svg|react-native-safe-area-context|expo-blur|expo-audio|expo-haptics|\.\/icon-shape'|\.\/success'|\.\/haptics'|\.\/icon'|\.\/screen'|\.\/blur'|\.\/audio'/.test(main) && pkg.exports['./icon'] === './src/icon.tsx' && pkg.exports['./screen'] === './src/screen.tsx' && pkg.exports['./blur'] === './src/blur.tsx' && pkg.exports['./audio'] === './src/audio.tsx' && pkg.exports['./haptics'] === './src/haptics.tsx');
  // Rows of a list carry no animated view, and nothing animates a layout property: only Disclosure, its height (SPEC §15.8).
  const animated = (text) => [...text.matchAll(/useAnimatedStyle\(([\s\S]*?)\);\n/g)].map((m) => m[1]);
  const layout = /\b(width|height|top|bottom|left|right|start|end|margin\w*|padding\w*|flex\w*):/;
  const moving = files.filter((f) => animated(readFileSync(join(native, 'src', f), 'utf8')).some((body) => layout.test(body)));
  results.animatedStyles = animated(src).length;
  check('package', 'noLayoutPropertyAnimated', animated(src).length >= 20 && moving.join() === 'Disclosure.tsx' && !/Animated|reanimated/.test(readFileSync(join(native, 'src/ListItem.tsx'), 'utf8')));
  // `flex: 1` has no width of its own: a text by a control never takes it, or in a menu it breaks letter by letter (SPEC §15.8).
  check('package', 'whatFillsARowHasItsOwnWidth', files.filter((f) => /flex: 1\b/.test(readFileSync(join(native, 'src', f), 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''))).join() === 'Tabs.tsx,TextField.tsx,Toast.tsx,screen.tsx' && /fill: ViewStyle = \{ flexGrow: 1, flexShrink: 1, flexBasis: 'auto' \}/.test(src));
  // `role` and `aria-*` wherever React Native translates them; the old props only where it does not (SPEC §15.9).
  const uses = (pattern) => files.filter((f) => pattern.test(readFileSync(join(native, 'src', f), 'utf8'))).join();
  check('package', 'roleAndAriaWhereTheyAreTranslated', uses(/accessibilityRole|accessibilityLabel\b|accessibilityState/) === 'icon.tsx' && uses(/accessibilityLiveRegion/) === 'TextField.tsx');
  // A wait that fails is seen: the rejection of the promise drains the fill.
  const pending = readFileSync(join(native, 'src/pending.tsx'), 'utf8');
  check('package', 'aFailedWaitDrains', /ending === 'failed'\) grow\.value = withTiming\(0,/.test(pending) && ['Button.tsx', 'Card.tsx', 'ListItem.tsx', 'Tabs.tsx'].every((f) => /usePending\([^)]*failed\)/.test(readFileSync(join(native, 'src', f), 'utf8'))));
  // What opens above is a window of React Native, with no library for it, and Back closes every one.
  const overlay = readFileSync(join(native, 'src/overlay.tsx'), 'utf8');
  check('package', 'overlaysAreOneModal', (src.match(/<Modal\b/g) ?? []).length === 1 && /<Modal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose=\{onClose\}/.test(overlay) && /onAccessibilityEscape=\{onClose\}/.test(overlay) && !/bottom-sheet|react-native-modal|portal/i.test(JSON.stringify(pkg)));
  // What the first app asked for (SPEC §15.10, §15.11): the screen gives its ScrollView and keeps its padding, a link waits as the rest does, and a bubble is a plain view.
  const read = (f) => readFileSync(join(native, 'src', f), 'utf8');
  check('package', 'whatTheFirstAppAskedFor', /\{\.\.\.scrollProps\} ref=\{scrollRef\} contentContainerStyle=\{\[inner, scrollProps\?\.contentContainerStyle\]\}/.test(read('screen.tsx')) && /role="link"/.test(read('Link.tsx')) && /useAsyncPress<void>\(/.test(read('Link.tsx')) && /if \(status === undefined\) \{\n    return \(\n      <View/.test(read('Bubble.tsx')) && !/expo-audio/.test(read('AudioPlayer.tsx')) && /from 'expo-audio'/.test(read('audio.tsx')));
  // Live icons (SPEC §15.12): the springs of the web engine, a spring that keeps its speed when sent back, and the controls that tell their icons.
  const motionTs = read('motion.ts');
  check('package', 'liveIconsMoveAsOnTheWeb', /ICON_SPRINGS\.state/.test(read('icon.tsx')) && /ICON_SPRINGS\.(turn|push)/.test(read('icon.tsx')) && /a\.velocity = \(previous\?\.velocity \?\? 0\) \+ \(config\.velocity \?\? 0\)/.test(motionTs) && !/withSpring/.test(read('icon.tsx')) && ['Button.tsx', 'Card.tsx', 'ListItem.tsx'].every((f) => /useHostFor\(isOn\(rest\)/.test(read(f)) && /icons\.push\('press'\)/.test(read(f))));
  // The movement of the pieces (SPEC §15.14): marks drawn without SVG, only the springs of the tokens, haptics by registration.
  const feelTs = read('feel.ts');
  check('package', 'componentsMoveOnTokensAndFeelByRegistration', !/^import /m.test(feelTs) && /from 'expo-haptics'/.test(read('haptics.tsx')) && /setHaptics\(haptic\)/.test(read('haptics.tsx')) && /<Mark testID="feedback"/.test(read('Button.tsx')) && /motion\.spring\.bouncy/.test(read('Button.tsx')) && /<Mark testID="tick"/.test(read('controls.tsx')) && /feel\('selection'\)/.test(read('controls.tsx')) && /springify\(\)/.test(read('Toast.tsx')) && /status === undefined/.test(read('Bubble.tsx')) && /spring\(1, 'bouncy'\)/.test(read('EmptyState.tsx')) && /feel\('success'\)/.test(read('success.tsx')) && !/withSpring|withTiming/.test(read('marks.tsx')));
  // The slider takes the touch with React Native's responder: no gesture library, whatever its version.
  check('package', 'noGestureLibrary', !/gesture-handler/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')) && !pkg.peerDependencies['react-native-gesture-handler']);
  // React Native cannot animate a blur on a phone: `filter` is only set for the browser.
  check('package', 'filterOnlyInTheBrowser', (src.match(/\{ filter:/g) ?? []).length === 1 && /web \? \{ filter:/.test(src));
  check('package', 'noColorNorSizeByHand', !/#[0-9a-fA-F]{3,8}\b/.test(src.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')));
  const tsc = spawnSync('npx', ['tsc', '--noEmit'], { cwd: native, encoding: 'utf8' });
  results.tsc = tsc.stdout.trim().split('\n').slice(0, 5);
  check('package', 'typesPass', tsc.status === 0);
  const jest = spawnSync('npx', ['jest', '--json', '--silent'], { cwd: native, encoding: 'utf8', maxBuffer: 1 << 26 });
  let report = {};
  try {
    report = JSON.parse(jest.stdout.slice(jest.stdout.indexOf('{')));
  } catch {}
  results.jest = { passed: report.numPassedTests, failed: report.numFailedTests, total: report.numTotalTests };
  check('package', 'testsPass', jest.status === 0 && report.numFailedTests === 0 && report.numPassedTests >= 96);
}

const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(JSON.stringify(results, null, 1));
console.log(failed.length ? `${total - failed.length}/${total} checks passed; failed: ${failed.join(', ')}` : `${total}/${total} checks passed`);
process.exit(failed.length ? 1 : 0);
