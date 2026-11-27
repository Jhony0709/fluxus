// Headless check of v0.14 (SPEC §14.3): tokens, themes, variants, the validator and a change of look.
// Run `node build-tokens-docs.mjs` first (it builds the package, css/tokens.css and the bundle this page uses).
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('@playwright/test'));
}

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
const newest = (dir) =>
  Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
const built = Math.min(statSync(join(ui, 'dist/theme.js')).mtimeMs, statSync(join(ui, 'dist-docs/ui.global.js')).mtimeMs);
if (built < Math.max(newest(join(ui, 'src')), newest(join(ui, 'tokens')))) {
  console.error('packages/ui/dist is older than its sources: run `node build-tokens-docs.mjs` first.');
  process.exit(1);
}
const theme = await import(pathToFileURL(join(ui, 'dist/theme.js')).href);
const { tokens: motion } = await import(pathToFileURL(join(root, 'packages/core/dist/base.js')).href);
const read = (file) => JSON.parse(readFileSync(join(ui, 'tokens', file), 'utf8'));
const base = read('base.tokens.json');
const oaf = read('themes/oaf.tokens.json');
const css = readFileSync(join(ui, 'css/tokens.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');
const gz = (text) => gzipSync(text, { level: 9 }).length;

const results = {};
const checks = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};

/* ---- Without a browser: the generator and the validator ---- */

check('build', 'cssIsCurrent', theme.tokensToCss(base, [oaf]) === css);
check('build', 'layersDeclaredFirst', css.split('\n')[1] === '@layer fx.reset, fx.tokens, fx.layout, fx.components, fx.utilities;');
check('build', 'noImportant', !css.includes('!important'));
const oafSheet = theme.themeToCss(base, oaf);
results.size = { tokensCssGzip: gz(css), tokensCssRaw: css.length, themeGzip: gz(oafSheet), themeRaw: oafSheet.length };
check('budget', 'tokensCssUnder3kB', results.size.tokensCssGzip <= 3 * 1024);
check('budget', 'themeUnder1kB', results.size.themeGzip <= 1024);
check('build', 'themeSheetIsItsBlock', css.includes(oafSheet.split('\n').slice(1, -2).join('\n')));
const axes = theme.describeAxes(base, [oaf]);
check('build', 'axes', axes.theme.join() === 'base,oaf' && axes.density.join() === 'compact,spacious' && axes.radius.join() === 'sharp,round');

const reportBase = theme.validateTheme(base);
const reportOaf = theme.validateTheme(base, oaf);
results.themes = { base: reportBase, oaf: reportOaf };
check('validator', 'basePasses', reportBase.ok && reportBase.warnings.length === 0);
check('validator', 'oafPasses', reportOaf.ok && reportOaf.warnings.length === 0);

const ext = (extra = {}) => ({ $extensions: { 'dev.fluxus': { name: 'broken', ...extra } } });
const oklch = (l, c, h, alpha) => ({ colorSpace: 'oklch', components: [l, c, h], ...(alpha === undefined ? {} : { alpha }) });
const broken = {
  lowContrast: [{ ...ext(), text: { muted: { $value: oklch(0.75, 0, 0) } } }, 'contrast'],
  // Glass that can be read in both modes: since SPEC §14.26 the validator checks text on a card.
  translucentCard: [{ ...ext(), card: { bg: { $value: oklch(1, 0, 0, 0.6), $extensions: { 'dev.fluxus': { dark: oklch(0.2, 0, 0, 0.6) } } } } }, 'membrane'],
  unknownToken: [{ ...ext(), brand: { glow: { $type: 'color', $value: oklch(0.5, 0.1, 20) } } }, 'contract'],
  smallTarget: [{ ...ext(), target: { min: { $value: { value: 2.5, unit: 'rem' } } } }, 'touch'],
  smallBody: [{ ...ext(), font: { size: { 3: { $value: { value: 0.75, unit: 'rem' } } } } }, 'font'],
  deadReference: [{ ...ext(), text: { muted: { $value: '{gray.99}' } } }, 'reference'],
  badUnit: [{ ...ext(), radius: { card: { $value: { value: 1, unit: 'em' } } } }, 'value'],
  wrongType: [{ ...ext(), radius: { card: { $type: 'color', $value: oklch(0.5, 0.1, 20) } } }, 'contract'],
};
results.broken = {};
for (const [name, [doc, rule]] of Object.entries(broken)) {
  const report = theme.validateTheme(base, doc);
  results.broken[name] = report.errors.map((issue) => `[${issue.rule}] ${issue.message}`);
  check('validator', `rejects_${name}`, !report.ok && report.errors.some((issue) => issue.rule === rule));
}
// Giving the membrane up is a declared choice: then a translucent card is a warning.
const glass = theme.validateTheme(base, { ...broken.translucentCard[0], ...ext({ capabilities: { membrane: false } }) });
check('validator', 'translucentAllowedWhenDeclared', glass.ok && glass.warnings.some((issue) => issue.rule === 'membrane'));
const reserved = theme.validateTheme({ ...base, on: { $type: 'number', $value: 1 } });
check('validator', 'rejects_reservedName', !reserved.ok && reserved.errors.some((issue) => issue.rule === 'reserved'));
const loop = theme.validateTheme(base, { ...ext(), pad: { card: { $value: '{card.pad}' } } });
check('validator', 'rejects_loop', !loop.ok && loop.errors.some((issue) => issue.rule === 'reference'));
// A user's own accent is checked with the same rules before it is saved.
const loud = theme.validateTheme(base, undefined, { seeds: { accent: { h: 95, c: 0.3 } } });
check('validator', 'userAccentIsChecked', loud.warnings.some((issue) => issue.rule === 'gamut'));
const pale = theme.validateTheme(base, { ...ext(), accent: { 9: { $value: oklch(0.9, 0.05, 95) } } });
check('validator', 'rejects_paleAccent', !pale.ok && pale.errors.some((issue) => issue.token === 'text.on-accent'));

// A theme may add its application's own tokens under `app.`, typed; everything else stays closed (SPEC §15.9).
{
  const own = { ...ext({ name: 'tenant' }), app: { $type: 'color', surface: { note: { $value: oklch(0.97, 0.03, 88), $extensions: { 'dev.fluxus': { dark: oklch(0.3, 0.05, 82) } } } }, pad: { $type: 'dimension', $value: { value: 1.25, unit: 'rem' } } } };
  const report = theme.validateTheme(base, own);
  const sheet = theme.themeToCss(base, own);
  const described = theme.describeTokens(base, own).filter((token) => token.path.startsWith('app.'));
  results.appTokens = { errors: report.errors.map((issue) => issue.message), sheet, described };
  check('validator', 'appTokensPass', report.ok);
  check('build', 'appTokensAreInTheThemeSheet', /\[data-fx-theme='tenant'\] \{[^}]*--fx-app-surface-note: light-dark\(oklch\(\.97 \.03 88\),oklch\(\.3 \.05 82\)\);[^}]*--fx-app-pad: 1\.25rem;/.test(sheet) && !theme.tokensToCss(base, [oaf]).includes('--fx-app-'));
  check('build', 'appTokensAreDescribed', described.map((token) => `${token.path}:${token.type}`).join() === 'app.surface.note:color,app.pad:dimension' && /^#[0-9a-f]{6}$/.test(described[0].light) && described[0].light !== described[0].dark);
  const native = theme.tokensToNative(base, own);
  check('build', 'appTokensGoToNative', native.color.light['app.surface.note'] === described[0].light && native.color.dark['app.surface.note'] === described[0].dark && native.size['app.pad'] === 20);
  const untyped = theme.validateTheme(base, { ...ext(), app: { glow: { $value: oklch(0.5, 0.1, 20) } } });
  check('validator', 'rejects_untypedAppToken', !untyped.ok && untyped.errors.some((issue) => issue.rule === 'contract' && /without a \$type/.test(issue.message)));
  const malformed = theme.validateTheme(base, { ...ext(), app: { glow: { $type: 'color', $value: '{gray.99}' } } });
  check('validator', 'appTokensFollowTheRules', !malformed.ok && malformed.errors.some((issue) => issue.rule === 'reference'));
  // Only a theme adds: the base of an application does not grow by a variant.
  const variant = theme.validateTheme({ ...base, $extensions: { 'dev.fluxus': { variants: { density: { compact: { app: { pad: { $type: 'dimension', $value: { value: 1, unit: 'rem' } } } } } } } } });
  check('validator', 'aVariantCannotAdd', !variant.ok && variant.errors.some((issue) => issue.rule === 'contract'));
}

/* ---- In the browser: what the stylesheet really paints ---- */

const html = `<!doctype html><html><head><meta charset="utf-8">
<style>[data-fx-density='compact']{--fx-control-h-sm:99px}</style>
<style>${css}</style>
<style>body{margin:0;background:var(--fx-surface-page)}
#swatch{width:40px;height:40px;background:var(--fx-surface-page)}
#button{width:40px;height:var(--fx-button-h);background:var(--fx-button-bg);border-radius:var(--fx-card-radius)}</style>
</head><body>
<div id="swatch"></div><div id="button"></div>
<div id="light" data-fx-mode="light"></div>
<div id="dark" data-fx-mode="dark"></div>
<div id="oaf" data-fx-theme="oaf"><div id="oaf-light" data-fx-mode="light"></div><div id="oaf-dark" data-fx-mode="dark"><div id="base-in-oaf" data-fx-theme="base"></div></div></div>
<div id="green" data-fx-theme="base" data-fx-mode="light" style="--fx-accent-h:140;--fx-accent-c:.12"></div>
<div id="compact" data-fx-density="compact"></div>
<div id="spacious" data-fx-density="spacious"></div>
<div id="sharp" data-fx-radius="sharp"></div>
<div id="round" data-fx-radius="round"></div>
<div id="oaf-compact" data-fx-theme="oaf" data-fx-density="compact" data-fx-mode="dark"></div>
<script>${bundle}</script></body></html>`;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 800, height: 600 }, colorScheme: 'light' });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});
await page.setContent(html);
await page.evaluate(() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // What a colour of the page is on screen, whatever notation the browser reports it in.
  window.rgbOf = (color) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
  };
  window.paints = (scope, name) => {
    const probe = document.createElement('div');
    probe.style.background = `var(${name})`;
    document.querySelector(scope).appendChild(probe);
    const out = window.rgbOf(getComputedStyle(probe).backgroundColor);
    probe.remove();
    return out;
  };
  window.measures = (scope, property, name) => {
    const probe = document.createElement('div');
    probe.style[property] = `var(${name})`;
    document.querySelector(scope).appendChild(probe);
    const out = parseFloat(getComputedStyle(probe)[property]);
    probe.remove();
    return out;
  };
  // Samples a function of the page on every frame for `ms`.
  window.sample = (fn, ms) =>
    new Promise((done) => {
      const frames = [];
      const start = performance.now();
      const tick = () => {
        frames.push(fn());
        if (performance.now() - start < ms) requestAnimationFrame(tick);
        else done(frames);
      };
      tick();
    });
  window.shown = (id) => window.rgbOf(getComputedStyle(document.getElementById(id)).backgroundColor);
});

// Every opaque colour of a theme, in a scope of the page, against what the engine says it is.
const worst = async (scope, doc, mode, options) => {
  const list = theme
    .describeTokens(base, doc, options)
    .filter((token) => token.type === 'color' && !token.css.includes(' / '))
    .map((token) => ({ name: token.name, hex: token[mode] }));
  return page.evaluate(
    ({ scope, list }) => {
      let off = 0;
      let at = '';
      for (const { name, hex } of list) {
        const got = window.paints(scope, name);
        const want = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
        const delta = Math.max(...got.map((v, i) => Math.abs(v - want[i])));
        if (delta > off) [off, at] = [delta, `${name} ${got} vs ${want}`];
      }
      return { off, at, count: list.length };
    },
    { scope, list },
  );
};
results.paint = {
  baseLight: await worst('#light', undefined, 'light'),
  baseDark: await worst('#dark', undefined, 'dark'),
  baseSystemLight: await worst('body', undefined, 'light'),
  oafLight: await worst('#oaf-light', oaf, 'light'),
  oafDark: await worst('#oaf-dark', oaf, 'dark'),
  baseInsideOaf: await worst('#base-in-oaf', undefined, 'dark'),
  userAccent: await worst('#green', undefined, 'light', { seeds: { accent: { h: 140, c: 0.12 } } }),
};
// One step of a byte per channel is rounding; more is a colour that is not the engine's.
for (const [name, got] of Object.entries(results.paint)) check('paint', name, got.count > 60 && got.off <= 2);
await page.emulateMedia({ colorScheme: 'dark' });
results.paint.baseSystemDark = await worst('body', undefined, 'dark');
check('paint', 'baseSystemDark', results.paint.baseSystemDark.off <= 2);
await page.emulateMedia({ colorScheme: 'light' });

results.variants = await page.evaluate(() => ({
  h: ['body', '#compact', '#spacious'].map((scope) => window.measures(scope, 'height', '--fx-control-h-md')),
  // A token that only points to the one the variant changes follows it.
  buttonH: ['body', '#compact', '#spacious'].map((scope) => window.measures(scope, 'height', '--fx-button-h')),
  cardPad: ['body', '#compact', '#spacious'].map((scope) => window.measures(scope, 'paddingLeft', '--fx-card-pad')),
  radius: ['body', '#sharp', '#round'].map((scope) => window.measures(scope, 'borderTopLeftRadius', '--fx-card-radius')),
  target: ['body', '#compact', '#spacious'].map((scope) => window.measures(scope, 'height', '--fx-target-min')),
  // Theme and density on one element: both hold.
  both: [window.paints('#oaf-compact', '--fx-button-bg'), window.measures('#oaf-compact', 'height', '--fx-button-h')],
  // Application CSS has no layer: it wins over the tokens even when it comes first.
  appWins: window.measures('#compact', 'height', '--fx-control-h-sm'),
}));
const same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.01);
check('variants', 'density', same(results.variants.h, [36, 32, 40]));
check('variants', 'densityReachesDependents', same(results.variants.buttonH, [36, 32, 40]) && same(results.variants.cardPad, [20, 12, 24]));
check('variants', 'radius', same(results.variants.radius, [12, 4, 18]));
check('variants', 'targetNeverShrinks', same(results.variants.target, [44, 44, 44]));
const yolk = theme.describeTokens(base, oaf).find((token) => token.path === 'accent.9').dark;
check('variants', 'themeAndDensityTogether', results.variants.both[1] === 32 && same(results.variants.both[0], [1, 3, 5].map((i) => parseInt(yolk.slice(i, i + 2), 16))));
check('layers', 'applicationCssWins', results.variants.appWins === 99);

results.motion = await page.evaluate(() => {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(
    ['duration-fast', 'duration-normal', 'duration-gentle', 'duration-slow', 'ease-decelerate', 'ease-accelerate', 'ease-standard'].map((name) => [
      name,
      style.getPropertyValue(`--fx-${name}`).trim(),
    ]),
  );
});
check(
  'motion',
  'sameAsCore',
  Object.entries(motion.duration).every(([name, ms]) => results.motion[`duration-${name}`] === `${ms}ms`) &&
    Object.entries(motion.easing).every(([name, curve]) => results.motion[`ease-${name}`] === curve.replace(/\s+/g, '')),
);

/* ---- A change of look is seen, not jumped to ---- */

const distinct = (frames) => new Set(frames.map((f) => f.join())).size;
// The biggest step of a channel between two frames in a row.
const step = (frames) => Math.max(0, ...frames.slice(1).map((f, i) => Math.max(...f.map((v, c) => Math.abs(v - frames[i][c])))));
const reset = () =>
  page.evaluate(async () => {
    await FluxusUI.applyAppearance(document.documentElement, { mode: 'light', theme: 'base', accent: null, radius: 'soft' }, { animate: false });
  });

await reset();
results.mode = await page.evaluate(async () => {
  const from = window.shown('swatch');
  const done = FluxusUI.applyAppearance(document.documentElement, { mode: 'dark' });
  const during = document.documentElement.hasAttribute('data-fx-theming');
  const frames = await window.sample(() => window.shown('swatch'), 450);
  await done;
  return { from, frames, during, after: document.documentElement.hasAttribute('data-fx-theming'), to: window.shown('swatch') };
});
const pageDark = theme.describeTokens(base).find((token) => token.path === 'surface.page').dark;
check('appearance', 'modeCrosses', distinct(results.mode.frames) >= 6 && step(results.mode.frames) < 90);
check('appearance', 'modeStartsWhereItWas', same(results.mode.frames[0], results.mode.from));
check('appearance', 'modeArrives', same(results.mode.to, [1, 3, 5].map((i) => parseInt(pageDark.slice(i, i + 2), 16))));
check('appearance', 'attributeOnlyWhileItLasts', results.mode.during && !results.mode.after);

await reset();
// Control: the same change without the mechanism has to jump, or the checks above prove nothing.
results.modeDry = await page.evaluate(async () => {
  const done = FluxusUI.applyAppearance(document.documentElement, { mode: 'dark' }, { animate: false });
  const frames = await window.sample(() => window.shown('swatch'), 300);
  await done;
  return { frames };
});
check('appearance', 'controlJumpsWithoutIt', distinct(results.modeDry.frames) === 1);

await reset();
results.accent = await page.evaluate(async () => {
  const done = FluxusUI.applyAppearance(document.documentElement, { accent: { h: 25 } });
  const frames = await window.sample(() => window.shown('button'), 450);
  await done;
  return { frames, inline: document.documentElement.style.getPropertyValue('--fx-accent-h') };
});
check('appearance', 'accentCrosses', distinct(results.accent.frames) >= 6 && step(results.accent.frames) < 90 && results.accent.inline === '25');

await reset();
results.theme = await page.evaluate(async () => {
  const done = FluxusUI.applyAppearance(document.documentElement, { theme: 'oaf' });
  const frames = await window.sample(() => window.shown('button'), 450);
  await done;
  return { frames, to: window.shown('button') };
});
const yolkLight = theme.describeTokens(base, oaf).find((token) => token.path === 'accent.9').light;
check('appearance', 'themeCrosses', distinct(results.theme.frames) >= 6 && step(results.theme.frames) < 90);
check('appearance', 'themeArrives', same(results.theme.to, [1, 3, 5].map((i) => parseInt(yolkLight.slice(i, i + 2), 16))));

await reset();
results.radius = await page.evaluate(async () => {
  const read = () => parseFloat(getComputedStyle(document.getElementById('button')).borderTopLeftRadius);
  const done = FluxusUI.applyAppearance(document.documentElement, { radius: 'round' });
  const frames = await window.sample(read, 450);
  await done;
  return { frames, to: read() };
});
check('appearance', 'radiusCrosses', new Set(results.radius.frames).size >= 6 && results.radius.to === 18);

await reset();
// A change that lands on another one: it goes on from where the colour is, and the first promise settles.
results.interrupted = await page.evaluate(async () => {
  let firstSettled = false;
  void FluxusUI.applyAppearance(document.documentElement, { mode: 'dark' }).then(() => (firstSettled = true));
  const before = await window.sample(() => window.shown('swatch'), 110);
  const done = FluxusUI.applyAppearance(document.documentElement, { mode: 'light' });
  const after = await window.sample(() => window.shown('swatch'), 450);
  await done;
  return { frames: [...before, ...after], firstSettled, to: window.shown('swatch'), left: document.documentElement.hasAttribute('data-fx-theming') };
});
const pageLight = theme.describeTokens(base).find((token) => token.path === 'surface.page').light;
check('appearance', 'interruptedTurnsBack', step(results.interrupted.frames) < 90 && same(results.interrupted.to, [1, 3, 5].map((i) => parseInt(pageLight.slice(i, i + 2), 16))));
check('appearance', 'interruptedSettles', results.interrupted.firstSettled && !results.interrupted.left);

await reset();
await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
results.reduced = await page.evaluate(async () => {
  const done = FluxusUI.applyAppearance(document.documentElement, { mode: 'dark' });
  const frames = await window.sample(() => window.shown('swatch'), 300);
  await done;
  return { frames };
});
check('appearance', 'stillWithReducedMotion', distinct(results.reduced.frames) === 1);
await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });

/* ---- The tokens page ---- */

const docs = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
docs.on('pageerror', (e) => errors.push(`docs pageerror: ${e.message}`));
docs.on('console', (m) => {
  if (m.type() === 'error') errors.push(`docs console: ${m.text()}`);
});
await docs.goto(pathToFileURL(join(root, 'docs/tokens.html')).href);
results.docs = await docs.evaluate(async () => {
  const sample = (fn, ms) =>
    new Promise((done) => {
      const frames = [];
      const start = performance.now();
      const tick = () => {
        frames.push(fn());
        if (performance.now() - start < ms) requestAnimationFrame(tick);
        else done(frames);
      };
      tick();
    });
  const card = document.querySelector('[data-fx-cell="b"]');
  const rows = document.querySelectorAll('tbody tr').length;
  const before = card.getBoundingClientRect().height;
  document.querySelector('[data-axis="density"] [data-value="spacious"]').click();
  await Promise.resolve();
  // Density moves boxes: the cards travel there instead of jumping.
  const heights = await sample(() => card.getBoundingClientRect().height, 900);
  document.querySelector('[data-axis="theme"] [data-value="oaf"]').click();
  await sample(() => 0, 400);
  return {
    rows,
    before,
    heights,
    density: document.documentElement.getAttribute('data-fx-density'),
    theme: document.documentElement.getAttribute('data-fx-theme'),
    pressed: document.querySelector('[data-axis="theme"] [aria-pressed="true"]').dataset.value,
    clean: document.querySelectorAll('[data-fx-ghost],[data-fx-membrane]').length,
  };
});
check('docs', 'listsEveryToken', results.docs.rows >= theme.describeTokens(base).length);
const grown = results.docs.heights;
check(
  'docs',
  'densityIsALayoutTransition',
  results.docs.density === 'spacious' &&
    Math.abs(grown[0] - results.docs.before) <= 3 &&
    grown[grown.length - 1] > results.docs.before + 8 &&
    new Set(grown.map((h) => Math.round(h))).size >= 5 &&
    Math.max(0, ...grown.slice(1).map((h, i) => Math.abs(h - grown[i]))) < (grown[grown.length - 1] - results.docs.before) * 0.6,
);
check('docs', 'controlsWork', results.docs.theme === 'oaf' && results.docs.pressed === 'oaf' && results.docs.clean === 0);

check('page', 'noErrors', errors.length === 0);

const brief = JSON.parse(JSON.stringify(results, (key, value) => ((key === 'frames' || key === 'heights') && Array.isArray(value) ? `${value.length} frames` : value)));
console.log(JSON.stringify({ results: brief, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
