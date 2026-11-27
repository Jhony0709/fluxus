// Checks docs/combobox.html: the combobox of @fluxus-ui/ui and attachCombobox of the core (SPEC §14.45).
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
const DOCS = pathToFileURL(join(root, 'docs/combobox.html')).href;
const sources = [join(ui, 'src/react/forms.tsx'), join(ui, 'css/combobox.css'), join(ui, 'scripts/combobox-demo.tsx'), join(root, 'packages/core/src/combobox.ts')];
if (statSync(join(root, 'docs/combobox.html')).mtimeMs < Math.max(...sources.map((f) => statSync(f).mtimeMs))) {
  console.error('docs/combobox.html is older than its sources: run `node build-combobox-docs.mjs` first.');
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
  // As verify-essentials.mjs measures RadioGroup and FileDrop: on forms.tsx without the three, what it gains with it alone.
  const head = forms.slice(0, forms.indexOf('export interface RadioOption')).replace(/^import \{[^}]*\} from '@fluxus-ui\/core\/base';\n/m, '');
  const size = (src) => gz(esbuild(src, '--external:@fluxus-ui/*', '--sourcefile=forms.tsx'));
  results.weight = {
    combobox: size("import { attachCombobox } from '@fluxus-ui/core/base';\n" + head + forms.slice(forms.indexOf('export interface ComboboxOption'), forms.indexOf('export interface SliderProps'))) - size(head),
    // The primitive of the core, imported alone.
    attachCombobox: gz(esbuild(`export { attachCombobox } from './packages/core/src/base.ts';`, '--loader=ts')),
    css: gz(readFileSync(join(ui, 'css/combobox.css'))),
  };
  check('weight', 'comboboxUnderHalfAKilobyte', results.weight.combobox <= 512);
  check('weight', 'attachComboboxUnder2AndAHalfKilobytes', results.weight.attachCombobox <= 2560);
  check('weight', 'sheetUnderOneKilobyte', results.weight.css <= 1024);
  const pkg = JSON.parse(read('package.json'));
  check('build', 'exportedAndInTheSheet', pkg.exports['./combobox.css'] === './css/combobox.css' && read('css/styles.css').includes('.fx-combobox__list') && read('src/react/index.ts').includes('Combobox') && readFileSync(join(root, 'packages/core/src/base.ts'), 'utf8').includes('attachCombobox'));
}

/* ---- On a server: the markup before any script ---- */
{
  const dir = mkdtempSync(join(tmpdir(), 'fx-combobox-'));
  const src = (pkg, file) => join(root, 'packages', pkg, 'src', file);
  const out = join(dir, 'server.mjs');
  execFileSync('npx', ['esbuild', '--bundle', '--format=esm', '--platform=node', '--loader=tsx', '--jsx=automatic', `--outfile=${out}`, '--external:react', '--external:react-dom', `--alias:@fluxus-ui/core/base=${src('core', 'base.ts')}`, `--alias:@fluxus-ui/react/base=${src('react', 'base.ts')}`, `--alias:@fluxus-ui/icons/react=${src('icons', 'react.tsx')}`, `--alias:@fluxus-ui/icons=${src('icons', 'index.ts')}`], {
    cwd: root,
    input: `export { Combobox, Field } from './packages/ui/src/react/index.ts';`,
  });
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  writeFileSync(out, readFileSync(out, 'utf8').replace(/from "react\/jsx-runtime"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react/jsx-runtime')).href)}`).replace(/from "react"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react')).href)}`).replace(/from "react-dom"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react-dom')).href)}`));
  const S = await import(pathToFileURL(out).href);
  const options = [{ value: 'a', label: 'Alfa' }, { value: 'b', label: 'Beta', hint: 'h', disabled: true }];
  const s = html(h(S.Field, { label: 'L', required: true }, h(S.Combobox, { name: 'n', defaultValue: 'a', options })));
  results.server = s;
  const input = /<input[^>]*role="combobox"[^>]*>/.exec(s)?.[0] ?? '';
  const listId = /aria-controls="([^"]+)"/.exec(input)?.[1];
  check('server', 'aComboboxWithItsLabelAndValue', input.includes('value="Alfa"') && input.includes('aria-autocomplete="list"') && input.includes('required=""') && input.includes('autoComplete="off"') && new RegExp(`<label class="fx-field__label" for="${/ id="([^"]+)"/.exec(input)?.[1]}">`).test(s));
  check('server', 'aHiddenListbox', listId && s.includes(`<ul id="${listId}" role="listbox" class="fx-combobox__list" hidden="">`) && /role="option" data-value="a" data-label="Alfa" aria-selected="true"/.test(s) && /data-value="b"[^>]*aria-selected="false" aria-disabled="true"/.test(s) && s.includes('class="fx-combobox__hint">h<'));
  check('server', 'theFormGetsTheValue', s.includes('<input type="hidden" name="n" value="a"/>'));
}

/* ---- In the browser ---- */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const open = async (options = {}) => {
  const page = await browser.newPage({ viewport: { width: 900, height: 800 }, ...options });
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.addInitScript(() => {
    window.state = (id) => {
      const input = document.getElementById(id);
      const list = document.getElementById(input.getAttribute('aria-controls'));
      const shown = [...list.querySelectorAll('[role="option"]')].filter((o) => !o.hidden);
      const active = input.getAttribute('aria-activedescendant');
      return {
        expanded: input.getAttribute('aria-expanded'),
        open: list.matches(':popover-open'),
        text: input.value,
        shown: shown.map((o) => o.dataset.label),
        active: active ? document.getElementById(active)?.dataset.label : null,
        marked: list.querySelector('[data-active]')?.dataset.label ?? null,
        selected: list.querySelector('[aria-selected="true"]')?.dataset.label ?? null,
        empty: !list.querySelector('[data-fx-empty]').hidden,
        focused: document.activeElement === input,
        opacity: Number(getComputedStyle(list).opacity),
        side: list.dataset.side,
        list: list.getBoundingClientRect().toJSON(),
        field: input.getBoundingClientRect().toJSON(),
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
const st = (page, id = 'combo') => page.evaluate((i) => window.state(i), id);

/* ---- A: it opens on the chosen one, and grows ---- */
{
  const page = await open();
  const closed = await st(page);
  const run = page.evaluate(() => window.sample(() => Number(getComputedStyle(document.getElementById(document.getElementById('combo').getAttribute('aria-controls'))).opacity), 400));
  await page.click('#combo');
  const opacities = await run;
  await page.waitForTimeout(300);
  const opened = await st(page);
  results.open = { closed, opened, steps: opacities.filter((o) => o > 0.05 && o < 0.95).length };
  check('aria', 'closedThenExpandedOnTheChosen', closed.expanded === 'false' && !closed.open && closed.text === 'barco' && opened.expanded === 'true' && opened.open && opened.active === 'barco' && opened.marked === 'barco' && opened.shown.length === 23 && opened.focused);
  check('motion', 'itGrowsWithoutAJump', results.open.steps >= 3 && opened.opacity === 1);
  check('place', 'besideTheFieldAndAsWide', Math.abs(opened.list.top - opened.field.bottom - 4) <= 1 && Math.abs(opened.list.left - opened.field.left) <= 1 && opened.list.width >= opened.field.width - 1 && opened.side === 'bottom');

  /* ---- B: it filters without case or accents, and says when nothing is left ---- */
  await page.keyboard.press('Control+A');
  await page.keyboard.type('piramide');
  await page.waitForTimeout(100);
  const found = await st(page);
  await page.keyboard.type('zzz');
  await page.waitForTimeout(100);
  const none = await st(page);
  results.filter = { found, none };
  check('filter', 'withoutCaseOrAccents', found.shown.join() === 'Pirámide' && found.active === 'Pirámide' && found.open);
  check('filter', 'nothingLeftIsSaid', none.shown.length === 0 && none.empty && none.active === null && none.open);

  /* ---- C: the keys: down skips the disabled, Enter chooses, Escape closes and then gives the text back ---- */
  await page.keyboard.press('Control+A');
  await page.keyboard.type('ba');
  await page.waitForTimeout(100);
  const typed = await st(page);
  // An empty field opens the whole list on the chosen one, barco; the next is faro, disabled, and then Pirámide.
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  const f = await st(page);
  await page.keyboard.press('ArrowDown');
  const down = await st(page);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const chosen = await st(page);
  const reported = await page.evaluate(() => [document.getElementById('combo-value').textContent, window.changes.join()]);
  results.keys = { typed, f, down, chosen, reported };
  check('keys', 'downSkipsTheDisabledAndEnterChooses', typed.shown.join() === 'barco' && f.shown.length === 23 && f.active === 'barco' && down.active === 'Pirámide' && chosen.text === 'Pirámide' && chosen.selected === 'Pirámide' && chosen.expanded === 'false' && !chosen.open && reported.join('|') === 'pirámide|pirámide');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  const reopened = await st(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const escaped = await st(page);
  // Typing opens it again: the first Escape closes, the second gives the text back.
  await page.keyboard.type('abc');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const typedAndClosed = await st(page);
  await page.keyboard.press('Escape');
  const escapedTwice = await st(page);
  results.escape = { reopened, escaped, typedAndClosed, escapedTwice };
  check('keys', 'escapeClosesThenGivesTheTextBack', reopened.open && !escaped.open && escaped.expanded === 'false' && !typedAndClosed.open && typedAndClosed.text.endsWith('abc') && !escapedTwice.open && escapedTwice.text === chosen.text);

  /* ---- D: a click chooses and the field keeps the focus ---- */
  await page.click('#combo');
  await page.waitForTimeout(300);
  await page.evaluate(() => [...document.querySelectorAll('#demo-combo [role="option"]')].find((o) => o.dataset.label === 'reloj').scrollIntoView({ block: 'nearest' }));
  await page.click('#demo-combo [role="option"][data-label="reloj"]');
  await page.waitForTimeout(300);
  const clicked = await st(page);
  await page.click('#combo');
  await page.waitForTimeout(300);
  await page.click('#demo-combo [role="option"][data-label="faro"]', { force: true });
  await page.waitForTimeout(200);
  const disabled = await st(page);
  results.click = { clicked, disabled };
  check('pointer', 'aClickChoosesAndKeepsTheFocus', clicked.text === 'reloj' && clicked.selected === 'reloj' && !clicked.open && clicked.focused && disabled.open && disabled.selected === 'reloj');

  /* ---- E: leaving the field gives the text of the chosen one back ---- */
  await page.keyboard.press('Control+A');
  await page.keyboard.type('algo que no es');
  await page.keyboard.press('Tab');
  await page.waitForTimeout(300);
  const left = await st(page);
  results.blur = left;
  check('blur', 'neverATextThatIsNotAnOption', left.text === 'reloj' && !left.open && left.expanded === 'false' && !left.focused);

  /* ---- F2: a value that changes from outside changes the text ---- */
  await page.click('#combo-set');
  await page.waitForTimeout(200);
  results.outside = await st(page);
  check('react', 'aValueFromOutsideChangesTheText', results.outside.text === 'volcán' && results.outside.selected === 'volcán');
  await page.evaluate(() => {
    window.changes.length = 0;
  });

  /* ---- F: the form ---- */
  await page.click('#combo-send');
  results.sent = await page.evaluate(() => window.sent.icon);
  check('form', 'itSendsTheValue', JSON.stringify(results.sent) === '[["icon","volcán"]]');
  await page.close();
}

/* ---- G0: the list is named as its field, and does not go out on the right ---- */
{
  const page = await open();
  const name = await page.evaluate(() => {
    const list = document.getElementById(document.getElementById('combo').getAttribute('aria-controls'));
    return document.getElementById(list.getAttribute('aria-labelledby'))?.textContent;
  });
  await page.evaluate(() => document.getElementById('combo-right').scrollIntoView({ block: 'center' }));
  await page.click('#combo-right');
  await page.waitForTimeout(400);
  const right = await page.evaluate(() => {
    const list = document.getElementById(document.getElementById('combo-right').getAttribute('aria-controls')).getBoundingClientRect();
    return { right: list.right, left: list.left, width: list.width, window: innerWidth, field: document.getElementById('combo-right').getBoundingClientRect().width };
  });
  results.named = { name, right };
  check('aria', 'theListIsNamedAsItsField', name === 'Icono del invitado');
  check('place', 'neverOutOnTheRight', right.width > right.field + 20 && right.right <= right.window + 0.5 && right.left >= 0);
  await page.close();
}

/* ---- G: with no room below, it opens upwards and grows from there ---- */
{
  const page = await open();
  await page.evaluate(() => {
    const r = document.getElementById('combo-low').getBoundingClientRect();
    scrollBy(0, r.bottom - innerHeight + 20);
  });
  await page.waitForTimeout(200);
  await page.click('#combo-low');
  await page.waitForTimeout(400);
  const low = await st(page, 'combo-low');
  results.low = { side: low.side, list: low.list, field: low.field, origin: await page.evaluate(() => getComputedStyle(document.getElementById(document.getElementById('combo-low').getAttribute('aria-controls'))).transformOrigin) };
  check('place', 'upwardsWhenItDoesNotFit', low.side === 'top' && Math.abs(low.field.top - low.list.bottom - 4) <= 1 && parseFloat(results.low.origin.split(' ')[1]) > low.list.height - 1);
  await page.close();
}

/* ---- H: reduced motion: only opacity ---- */
{
  const page = await open({ reducedMotion: 'reduce' });
  await page.click('#combo');
  await page.waitForTimeout(400);
  results.reduced = await page.evaluate(() => getComputedStyle(document.getElementById(document.getElementById('combo').getAttribute('aria-controls'))).transitionProperty);
  check('motion', 'reducedIsOnlyOpacity', !results.reduced.includes('scale'));
  await page.close();
}

/* ---- I: React 19 in StrictMode: one list in the top layer, one change per choice ---- */
{
  const page = await open();
  await page.click('#combo');
  await page.waitForTimeout(300);
  await page.click('#demo-combo [role="option"][data-label="mapa"]');
  await page.waitForTimeout(300);
  results.strict = await page.evaluate(() => [document.querySelectorAll('#demo-combo [role="listbox"][popover]').length, window.changes.join()]);
  check('react', 'strictModeOnceEach', results.strict[0] === 1 && results.strict[1] === 'mapa');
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
