// Checks docs/slider.html: the slider of @fluxus-ui/ui and attachSlider of the core (SPEC §14.46).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
const DOCS = pathToFileURL(join(root, 'docs/slider.html')).href;
const sources = [join(ui, 'src/react/forms.tsx'), join(ui, 'css/slider.css'), join(ui, 'scripts/slider-demo.tsx'), join(root, 'packages/core/src/slider.ts')];
if (statSync(join(root, 'docs/slider.html')).mtimeMs < Math.max(...sources.map((f) => statSync(f).mtimeMs))) {
  console.error('docs/slider.html is older than its sources: run `node build-slider-docs.mjs` first.');
  process.exit(1);
}

const checks = {};
const results = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const read = (f) => readFileSync(join(ui, f), 'utf8');
const esbuild = (input, ...flags) => execFileSync('npx', ['esbuild', '--bundle', '--minify', '--format=esm', '--loader=tsx', '--jsx=automatic', '--external:react', '--external:react/jsx-runtime', ...flags], { cwd: root, input });
const gz = (buf) => gzipSync(buf, { level: 9 }).length;

/* ---- What is shipped ---- */
{
  const forms = read('src/react/forms.tsx');
  // As RadioGroup, FileDrop and Combobox: on forms.tsx without them, what it gains with it alone.
  const head = forms.slice(0, forms.indexOf('export interface RadioOption')).replace(/^import \{[^}]*\} from '@fluxus-ui\/core\/base';\n/m, '');
  const size = (src) => gz(esbuild(src, '--external:@fluxus-ui/*', '--sourcefile=forms.tsx'));
  results.weight = {
    slider: size("import { attachSlider, type SliderHandle } from '@fluxus-ui/core/base';\n" + head + forms.slice(forms.indexOf('export interface SliderProps'), forms.indexOf('export interface DatePickerProps'))) - size(head),
    attachSlider: gz(esbuild(`export { attachSlider } from './packages/core/src/base.ts';`, '--loader=ts')),
    css: gz(readFileSync(join(ui, 'css/slider.css'))),
  };
  check('weight', 'sliderUnderHalfAKilobyte', results.weight.slider <= 512);
  check('weight', 'attachSliderUnderOneAndAHalfKilobytes', results.weight.attachSlider <= 1536);
  check('weight', 'sheetUnderOneKilobyte', results.weight.css <= 1024);
  const pkg = JSON.parse(read('package.json'));
  check('build', 'exportedAndInTheSheet', pkg.exports['./slider.css'] === './css/slider.css' && read('css/styles.css').includes('.fx-slider__thumb') && read('src/react/index.ts').includes('Slider') && readFileSync(join(root, 'packages/core/src/base.ts'), 'utf8').includes('attachSlider'));
}

/* ---- On a server: the markup before any script ---- */
let serverMarkup;
{
  const dir = mkdtempSync(join(tmpdir(), 'fx-slider-'));
  const src = (pkg, file) => join(root, 'packages', pkg, 'src', file);
  const out = join(dir, 'server.mjs');
  execFileSync('npx', ['esbuild', '--bundle', '--format=esm', '--platform=node', '--loader=tsx', '--jsx=automatic', `--outfile=${out}`, '--external:react', '--external:react-dom', `--alias:@fluxus-ui/core/base=${src('core', 'base.ts')}`, `--alias:@fluxus-ui/react/base=${src('react', 'base.ts')}`, `--alias:@fluxus-ui/icons/react=${src('icons', 'react.tsx')}`, `--alias:@fluxus-ui/icons=${src('icons', 'index.ts')}`], {
    cwd: root,
    input: `export { Slider, Field } from './packages/ui/src/react/index.ts';`,
  });
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  writeFileSync(out, readFileSync(out, 'utf8').replace(/from "react\/jsx-runtime"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react/jsx-runtime')).href)}`).replace(/from "react"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react')).href)}`).replace(/from "react-dom"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react-dom')).href)}`));
  const S = await import(pathToFileURL(out).href);
  serverMarkup = html(h(S.Field, { label: 'Velocidad' }, h(S.Slider, { name: 't', min: 0.5, max: 2, step: 0.05, defaultValue: 1.3, format: (v) => `${v}x` })));
  results.server = serverMarkup;
  const input = /<input[^>]*type="range"[^>]*>/.exec(serverMarkup)?.[0] ?? '';
  check('server', 'aRangeWithItsValueAndText', ['name="t"', 'min="0.5"', 'max="2"', 'step="0.05"', 'value="1.3"', 'aria-valuetext="1.3x"'].every((a) => input.includes(a)) && serverMarkup.includes('<output class="fx-slider__value" aria-hidden="true">1.3x</output>'));
  check('server', 'theDrawnOneWhereTheValueIs', /<span class="fx-slider__rail" style="--fx-slider:0\.533/.test(serverMarkup) && new RegExp(`<label class="fx-field__label" for="${/ id="([^"]+)"/.exec(input)?.[1]}">`).test(serverMarkup));
}

/* ---- In the browser ---- */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const open = async (options = {}) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 700 }, ...options });
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.addInitScript(() => {
    window.state = (id) => {
      const input = document.getElementById(id);
      const rail = input.parentElement;
      const r = rail.getBoundingClientRect();
      const t = rail.querySelector('.fx-slider__thumb').getBoundingClientRect();
      const size = parseFloat(getComputedStyle(rail).getPropertyValue('--fx-slider-thumb')) * parseFloat(getComputedStyle(document.documentElement).fontSize);
      return {
        value: input.value,
        text: rail.parentElement.querySelector('output').textContent,
        valuetext: input.getAttribute('aria-valuetext'),
        // Where the thumb is, 0 → 1, read from what is drawn.
        at: Math.round(((t.left - r.left) / (r.width - size)) * 1000) / 1000,
        want: Math.round(((Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 1000) / 1000,
        fill: Math.round((rail.querySelector('.fx-slider__fill').getBoundingClientRect().width / rail.querySelector('.fx-slider__track').getBoundingClientRect().width) * 1000) / 1000,
        rail: r.toJSON(),
        size,
      };
    };
    window.sample = (fn, ms) =>
      new Promise((done) => {
        const frames = [];
        const t0 = performance.now();
        const tick = () => {
          frames.push(fn());
          if (performance.now() - t0 < ms) requestAnimationFrame(tick);
          else done(frames);
        };
        tick();
      });
  });
  await page.goto(DOCS);
  await page.waitForTimeout(500);
  return page;
};
const st = (page, id = 'tempo') => page.evaluate((i) => window.state(i), id);
const near = (a, b, by = 0.01) => Math.abs(a - b) <= by;

/* ---- A: what is drawn is where the value is; a press on the track goes there without a jump ---- */
{
  const page = await open();
  const rest = await st(page);
  const x = rest.rail.left + rest.size / 2 + 0.2 * (rest.rail.width - rest.size);
  const run = page.evaluate(() => window.sample(() => window.state('tempo').at, 600));
  await page.mouse.click(x, rest.rail.top + rest.rail.height / 2);
  const frames = await run;
  await page.waitForTimeout(200);
  const pressed = await st(page);
  results.press = { rest, pressed, distinct: new Set(frames).size, step: Math.max(...frames.slice(1).map((v, i) => Math.abs(v - frames[i]))) };
  check('drawn', 'whereTheValueIs', near(rest.at, rest.want) && near(rest.fill, rest.want) && rest.want === 0.533);
  check('motion', 'aPressGoesThereWithoutAJump', results.press.distinct >= 5 && results.press.step < 0.2 && near(pressed.at, pressed.want) && near(pressed.want, 0.2, 0.04) && pressed.text === `${Number(pressed.value).toFixed(2).replace('.', ',')}×`);

  /* ---- B: a drag follows the finger ---- */
  const from = rest.rail.left + rest.size / 2 + 0.2 * (rest.rail.width - rest.size);
  await page.mouse.move(from, rest.rail.top + rest.rail.height / 2);
  await page.mouse.down();
  const lags = [];
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(from + i * 30, rest.rail.top + rest.rail.height / 2);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const s = await st(page);
    lags.push(Math.round(Math.abs(s.at - s.want) * (s.rail.width - s.size)));
  }
  await page.mouse.up();
  results.drag = lags;
  check('motion', 'aDragFollowsTheFinger', Math.max(...lags) <= 6);

  /* ---- B2: a press and a drag at once: the jump is still on its way, and it does not jump to the finger ---- */
  {
    const y = rest.rail.top + rest.rail.height / 2;
    const x0 = rest.rail.left + rest.size / 2 + 0.9 * (rest.rail.width - rest.size);
    const run2 = page.evaluate(() => window.sample(() => window.state('tempo').at, 700));
    await page.mouse.move(x0, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(x0 - i * 25, y);
    await page.mouse.up();
    const both = await run2;
    await page.waitForTimeout(400);
    const end = await st(page);
    results.pressAndDrag = { step: Math.max(...both.slice(1).map((v, i) => Math.abs(v - both[i]))), end: [end.at, end.want] };
    check('motion', 'aPressThenADragNeverJumps', results.pressAndDrag.step < 0.2 && near(end.at, end.want));
  }

  /* ---- C: keys ---- */
  await page.focus('#tempo');
  const before = await st(page);
  const runKey = page.evaluate(() => window.sample(() => window.state('tempo').at, 400));
  await page.keyboard.press('ArrowRight');
  const keyFrames = await runKey;
  const after = await st(page);
  results.keys = { before, after, distinct: new Set(keyFrames).size };
  check('keys', 'anArrowStepsAndIsSaid', near(Number(after.value) - Number(before.value), 0.05, 0.001) && after.valuetext === after.text && near(after.at, after.want) && results.keys.distinct >= 3);

  /* ---- D: a value from outside, and the form ---- */
  const runOut = page.evaluate(() => window.sample(() => window.state('tempo').at, 600));
  await page.click('#tempo-set');
  const outFrames = await runOut;
  const outside = await st(page);
  await page.click('#tempo-send');
  results.outside = { outside, distinct: new Set(outFrames).size, sent: await page.evaluate(() => window.sent.tempo) };
  check('react', 'aValueFromOutsideMovesTooAndTheFormSendsIt', outside.value === '0.5' && outside.at === 0 && outside.text === '0,50×' && results.outside.distinct >= 5 && JSON.stringify(results.outside.sent) === '[["tempo","0.5"]]');

  /* ---- E: one change per input, in StrictMode; the disabled one ---- */
  await page.evaluate(() => {
    window.changes.length = 0;
  });
  await page.focus('#tempo');
  await page.keyboard.press('ArrowRight');
  results.strict = await page.evaluate(() => [window.changes.join(), document.getElementById('n').disabled, document.querySelectorAll('[data-fx-live]').length]);
  check('react', 'strictModeOnceEach', results.strict[0] === '0.55' && results.strict[1] === true && results.strict[2] === 3);
  await page.close();
}

/* ---- F: reduced motion: it goes at once ---- */
{
  const page = await open({ reducedMotion: 'reduce' });
  const rest = await st(page, 'crf');
  const run = page.evaluate(() => window.sample(() => window.state('crf').at, 400));
  await page.mouse.click(rest.rail.left + rest.size / 2 + 0.9 * (rest.rail.width - rest.size), rest.rail.top + rest.rail.height / 2);
  results.reduced = new Set(await run).size;
  check('motion', 'reducedGoesAtOnce', results.reduced <= 2);
  await page.close();
}

/* ---- G: without a script: the native one ---- */
{
  const page = await browser.newPage({ viewport: { width: 600, height: 300 }, javaScriptEnabled: false });
  await page.setContent(`<!DOCTYPE html><html data-fx-theme="base"><head><style>${read('css/styles.css')}</style></head><body>${serverMarkup}</body></html>`);
  results.noScript = await page.evaluate(() => [getComputedStyle(document.querySelector('.fx-slider__input')).opacity, getComputedStyle(document.querySelector('.fx-slider__thumb')).display, document.querySelector('.fx-slider__input').getBoundingClientRect().width > 50]);
  check('static', 'theNativeOne', results.noScript[0] === '1' && results.noScript[1] === 'none' && results.noScript[2]);
  await page.close();
}

await browser.close();
results.errors = errors;
check('page', 'noErrors', errors.length === 0);
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(JSON.stringify(results, null, 1));
console.log(failed.length ? `${total - failed.length}/${total} checks passed; failed: ${failed.join(', ')}` : `${total}/${total} checks passed`);
process.exit(failed.length ? 1 : 0);
