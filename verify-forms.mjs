// Headless check of the second half of v0.17 (SPEC §14.20): fields, inputs, textareas, selects, checkboxes, switches.
// Names as a screen reader gets them, contrast as painted, the size a finger can touch, the keyboard, and every
// movement frame by frame. Run `node build-forms-docs.mjs` first (it builds the packages, the bundles and the page).
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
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
const read = (file) => readFileSync(join(ui, file), 'utf8');
const SHEETS = ['input', 'select', 'checkbox', 'switch', 'field'];
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
const built = Math.min(...['dist/forms.js', 'dist/react.js', 'dist-docs/ui.global.js', 'dist-docs/harness.global.js', 'css/styles.css'].map((f) => statSync(join(ui, f)).mtimeMs), statSync(join(root, 'docs/forms.html')).mtimeMs);
if (built < Math.max(newest(join(ui, 'src')), newest(join(ui, 'scripts')), newest(join(root, 'packages/core/src')), statSync(join(root, 'build-forms-docs.mjs')).mtimeMs, ...SHEETS.map((f) => statSync(join(ui, `css/${f}.css`)).mtimeMs))) {
  console.error('What is built is older than its sources: run `node build-forms-docs.mjs` first.');
  process.exit(1);
}

const results = {};
const checks = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const gz = (text) => gzipSync(text, { level: 9 }).length;

/* ---- Without a browser: what is shipped ---- */

const sheets = Object.fromEntries(SHEETS.map((name) => [name, read(`css/${name}.css`)]));
const { transformSync } = createRequire(realpathSync(join(ui, 'node_modules/tsup/package.json')))('esbuild');
results.size = {
  ...Object.fromEntries(SHEETS.map((name) => [`${name}CssGzip`, gz(sheets[name])])),
  formsJsMinGzip: gz(transformSync(read('dist/forms.js'), { minify: true, format: 'esm' }).code),
  reactJsGzip: gz(read('dist/react.js')),
  stylesCssGzip: gz(read('css/styles.css')),
};
check('budget', 'everySheetUnder1kB', SHEETS.every((name) => results.size[`${name}CssGzip`] <= 1024));
// §14.6: a client component's own JavaScript, minified, at most 0.5 kB.
check('budget', 'formsJsMinifiedUnderHalfAkB', results.size.formsJsMinGzip <= 512);
const all = Object.values(sheets).join('\n');
check('build', 'noImportant', !all.includes('!important'));
// The motion contract: nothing loops, and a transition paints or composites, never lays out (§14.44: the list and the press).
check('contract', 'nothingLoops', !/@keyframes|animation\s*:/.test(all));
const transitioned = [...all.matchAll(/transition:\s*([^;]+);/g)].flatMap((m) => m[1].split(',').map((t) => t.trim().split(/\s+/)[0]));
check('contract', 'transitionsNeverLayOut', transitioned.length > 0 && transitioned.every((p) => ['color', 'background-color', 'border-color', 'opacity', 'scale', 'rotate', 'overlay', 'display'].includes(p)));
check('contract', 'messagesUncoverWhatComesIn', /\.fx-field__messages\s*{\s*overflow:\s*clip;/.test(sheets.field));
check('build', 'everySheetInOne', ['fx-input', 'fx-select', 'fx-checkbox', 'fx-switch', 'fx-field'].every((c) => read('css/styles.css').includes(c)));
const imports = (file) => [...read(file).matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1]);
check('build', 'engineStaysLazy', ![...imports('dist/forms.js'), ...imports('dist/react.js')].some((i) => i === '@fluxus-ui/core' || i === '@fluxus-ui/core/cells' || i === '@fluxus-ui/react'));
check('build', 'formsHasNoClientDirective', !read('dist/forms.js').includes('use client') && read('dist/react.js').startsWith("'use client'"));
const pkg = JSON.parse(read('package.json'));
check('build', 'entries', ['./forms', ...SHEETS.map((s) => `./${s}.css`)].every((e) => e in pkg.exports));
// The page and the components draw the same marks: the tick and the chevron of @fluxus-ui/icons (SPEC §14.37).
const pageSource = readFileSync(join(root, 'build-forms-docs.mjs'), 'utf8');
check('build', 'thePageDrawsTheSameMarks', pageSource.includes('iconMarkup(tick') && pageSource.includes('iconMarkup(chevron)') && /from '@fluxus-ui\/icons'/.test(read('src/forms/attach.ts')) && /from '@fluxus-ui\/icons'/.test(read('src/react/forms.tsx')));

// Rendered on a server: the state is in the markup before any script.
{
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  const R = await import(pathToFileURL(join(ui, 'dist/react.js')).href);
  results.server = {
    field: html(h(R.Field, { label: 'Nombre', hint: 'Ayuda', required: true }, h(R.Input, { defaultValue: 'x' }))),
    invalid: html(h(R.Field, { label: 'Nombre', messages: [{ text: 'Falta' }, { text: 'Largo', tone: 'warning' }] }, h(R.Input))),
    warned: html(h(R.Field, { label: 'Nombre', messages: [{ text: 'Largo', tone: 'warning' }] }, h(R.Input))),
    select: html(h(R.Select, { defaultValue: 'b' }, h('option', { value: 'a' }, 'A'), h('option', { value: 'b' }, 'B'))),
    on: html(h(R.Checkbox, { defaultChecked: true }, 'Sí')),
    off: html(h(R.Checkbox, null, 'No')),
    mixed: html(h(R.Checkbox, { indeterminate: true }, 'Algunas')),
    switchOn: html(h(R.Switch, { defaultChecked: true, name: 'p', value: 'yes' }, 'Publicar')),
    switchOff: html(h(R.Switch, { name: 'p', 'aria-label': 'Publicar' })),
    group: html(h(R.Field, { label: 'Pasos', group: true, hint: 'h', required: true }, h(R.Checkbox, null, 'a'), h(R.Checkbox, null, 'b'))),
    ownId: html(h(R.Field, { label: 'Canal' }, h(R.Select, { id: 'canal' }, h('option', null, 'A')))),
  };
  const s = results.server;
  const id = s.field.match(/for="([^"]+)"/)?.[1];
  check('server', 'fieldWiresItsControl', id && s.field.includes(`<input id="${id}"`) && /aria-describedby="[^"]*hint"/.test(s.field) && !/aria-describedby="[^"]*messages"/.test(s.field) && s.field.includes('required=""') && !s.field.includes('aria-invalid'));
  check('server', 'anErrorMakesItInvalid', s.invalid.includes('aria-invalid="true"') && /aria-describedby="[^"]*messages"/.test(s.invalid) && s.invalid.includes('data-tone="danger">Falta') && s.invalid.includes('data-tone="warning">Largo'));
  check('server', 'aWarningDoesNot', !s.warned.includes('aria-invalid') && /aria-describedby="[^"]*messages"/.test(s.warned));
  check('server', 'selectWithItsChevron', s.select.startsWith('<span class="fx-select"><select class="fx-input" data-size="md">') && s.select.includes('class="fx-select__chevron" aria-hidden="true"'));
  const tickOf = (markup) => /<path data-p="v"[^>]*>/.exec(markup)?.[0] ?? '';
  check('server', 'checkboxMarkFromTheStart', s.on.includes('checked=""') && tickOf(s.on).includes('d="M3.5 8.5 L6.5 11.5 L12.5 4.5"') && !tickOf(s.on).includes('hidden') && s.off.includes('data-state="off"') && tickOf(s.off).includes('visibility="hidden"') && s.mixed.includes('data-indeterminate=""') && tickOf(s.mixed).includes('d="M4 8 L8 8 L12 8"'));
  check('server', 'switchStateAndFormValue', s.switchOn.includes('role="switch" aria-checked="true"') && s.switchOn.includes('<input type="hidden" name="p" value="yes"/>') && s.switchOff.includes('aria-checked="false"') && !s.switchOff.includes('type="hidden"'));
  check('server', 'aControlKeepsItsOwnId', s.ownId.includes('<label class="fx-field__label" for="canal">') && s.ownId.includes('<select id="canal"'));
  const groupIds = [...s.group.matchAll(/<input[^>]*?(?: id="([^"]*)")?[^>]*>/g)];
  check('server', 'groupIsAFieldset', s.group.startsWith('<fieldset class="fx-field" aria-describedby=') && s.group.includes('<legend class="fx-field__label">Pasos</legend>') && !s.group.includes('required') && groupIds.length === 2);
}

/* ---- In the browser ---- */

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const FRAME = 1000 / 60;
const helpers = () => {
  window.box = (el) => {
    const r = (typeof el === 'string' ? document.querySelector(el) : el).getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  };
  window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.sample = (fn, ms) =>
    new Promise((done) => {
      const frames = [];
      let start = 0;
      const tick = (now) => {
        start ||= now;
        frames.push({ at: now, v: fn() });
        if (now - start < ms) requestAnimationFrame(tick);
        else done(frames);
      };
      requestAnimationFrame(tick);
    });
  window.rgb = (color) => {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000';
    g.fillRect(0, 0, 1, 1);
    g.fillStyle = color;
    g.fillRect(0, 0, 1, 1);
    return Array.from(g.getImageData(0, 0, 1, 1).data).slice(0, 3);
  };
  window.contrast = (a, b) => {
    const lum = (c) => {
      const [r, g, bl] = c.map((v) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [x, y] = [lum(window.rgb(a)), lum(window.rgb(b))].sort((p, q) => q - p);
    return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
  };
  // The colour behind an element: the first ancestor that paints one.
  window.behind = (el) => {
    for (let at = el; at; at = at.parentElement) {
      const bg = getComputedStyle(at).backgroundColor;
      if (!/rgba\(.*,\s*0\)$/.test(bg) && bg !== 'transparent') return bg;
    }
    return getComputedStyle(document.body).backgroundColor;
  };
};
// The steps of a recording, per 1/60 s, leaving out the first sample after a frame that was not drawn (SPEC §14.18).
const paced = (frames, pick) => {
  const kept = frames.filter((f, i) => i === 0 || f.at - frames[i - 1].at <= 1.5 * FRAME);
  return Math.round(Math.max(0, ...kept.slice(1).map((f, i) => Math.abs(pick(f.v) - pick(kept[i].v)) / Math.min(4, Math.max(1, (f.at - kept[i].at) / FRAME)))) * 100) / 100;
};
const between = (frames, pick, from, to, by = 0.5) => frames.filter((f) => Math.abs(pick(f.v) - from) > by && Math.abs(pick(f.v) - to) > by).length;
// FX_CPU=4 runs every page on a processor four times slower, as verify-components.mjs does.
const throttle = async (page) => {
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
};
const open = async (url, options = {}) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, ...options });
  await throttle(page);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.addInitScript(helpers);
  await page.goto(url);
  await page.waitForTimeout(300);
  return page;
};
const DOCS = pathToFileURL(join(root, 'docs/forms.html')).href;

/* ---- A: before any script, what the server wrote is what stays ---- */
{
  const where = async (page) =>
    page.evaluate(() => ({
      thumb: window.box('#sw-on [data-fx-thumb]'),
      track: window.box('#sw-on'),
      offThumb: window.box('#sw [data-fx-thumb]'),
      mark: document.querySelector('#cb-on + .fx-checkbox__box svg [data-p="v"]')?.getAttribute('visibility') !== 'hidden',
      box: getComputedStyle(document.querySelector('#cb-on + .fx-checkbox__box')).backgroundColor,
    }));
  const bare = await browser.newPage({ viewport: { width: 1000, height: 900 }, javaScriptEnabled: false });
  await bare.goto(DOCS);
  results.noScript = await bare.locator('#sw-on [data-fx-thumb]').boundingBox().then(async (thumb) => ({
    thumb: [thumb.x, thumb.y, thumb.width, thumb.height].map((v) => Math.round(v * 10) / 10),
    track: await bare.locator('#sw-on').boundingBox().then((b) => [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 10) / 10)),
    offThumb: await bare.locator('#sw [data-fx-thumb]').boundingBox().then((b) => [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 10) / 10)),
    mark: (await bare.locator('#cb-on + .fx-checkbox__box svg [data-p="v"]:not([visibility="hidden"])').count()) === 1,
  }));
  await bare.close();
  const page = await open(DOCS);
  results.scripted = await where(page);
  await page.close();
  const a = results.noScript;
  const b = results.scripted;
  check('load', 'switchThumbWhereTheServerPutIt', a.thumb.join() === b.thumb.join() && a.offThumb.join() === b.offThumb.join() && a.thumb[0] > a.offThumb[0] + 10);
  check('load', 'checkboxMarkWithoutAScript', a.mark && b.mark);
  // On, the thumb ends where the track's padding starts: 2 px and the 1 px border.
  check('load', 'onThumbAtTheEnd', Math.abs(b.thumb[0] + b.thumb[2] - (b.track[0] + b.track[2] - 3)) <= 0.6);
}

/* ---- B: names, descriptions and roles ---- */
{
  const page = await open(DOCS);
  results.names = {
    byLabel: await Promise.all(['Clave', 'Nombre', 'Modelo', 'Prompt', 'Máximo de tokens (opcional)'].map((l) => page.getByLabel(l, { exact: true }).evaluate((el) => el.id))),
    checkboxes: await page.getByRole('checkbox').evaluateAll((els) => els.length),
    checkboxName: await page.getByRole('checkbox', { name: 'Búsqueda web', exact: true }).count(),
    switchLabelled: await page.getByRole('switch', { name: 'Normalización (loudnorm)' }).count(),
    switches: await page.getByRole('switch').count(),
    group: await page.getByRole('group', { name: 'Pasos de los que depende' }).getByRole('checkbox').count(),
    // Every id a description points to exists.
    described: await page.evaluate(() => Array.from(document.querySelectorAll('[aria-describedby]')).every((el) => el.getAttribute('aria-describedby').split(' ').every((id) => document.getElementById(id)))),
    invalid: await page.evaluate(() => [document.getElementById('bad').getAttribute('aria-invalid'), document.getElementById('bad').getAttribute('aria-describedby')]),
    disabled: await page.evaluate(() => ['off', 'channel', 'cb-off', 'sw-off'].map((id) => document.getElementById(id).disabled)),
    mixed: await page.evaluate(() => document.getElementById('cb-mixed').indeterminate),
    marksHidden: await page.locator('.fx-checkbox__box:not([aria-hidden="true"]), .fx-select__chevron:not([aria-hidden="true"])').count(),
  };
  const n = results.names;
  check('names', 'controlsByTheirLabel', n.byLabel.join() === 'key,name,model,prompt,tokens');
  check('names', 'checkboxesAreCheckboxes', n.checkboxes === 8 && n.checkboxName === 1 && n.mixed);
  check('names', 'switchNamedByItsLabel', n.switches === 5 && n.switchLabelled === 1);
  check('names', 'groupOfCheckboxes', n.group === 3);
  check('names', 'descriptionsPointToSomething', n.described && n.invalid.join() === 'true,bad-messages');
  check('names', 'disabledIsDisabledAndDrawingsAreHidden', n.disabled.every(Boolean) && n.marksHidden === 0);

  /* ---- C: contrast as painted, light and dark ---- */
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(400);
    results[`contrast-${scheme}`] = await page.evaluate(() => {
      const cs = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo);
      const box = (sel) => cs(`${sel} + .fx-checkbox__box`);
      return {
        text: window.contrast(cs('#key').color, cs('#key').backgroundColor),
        placeholder: window.contrast(cs('#name', '::placeholder').color, cs('#name').backgroundColor),
        border: window.contrast(cs('#key').borderTopColor, cs('#key').backgroundColor),
        borderOnPage: window.contrast(cs('#name').borderTopColor, window.behind(document.querySelector('#name').parentElement)),
        invalidBorder: window.contrast(cs('#bad').borderTopColor, cs('#bad').backgroundColor),
        readOnly: window.contrast(cs('#ro').color, cs('#ro').backgroundColor),
        select: window.contrast(cs('#model').color, cs('#model').backgroundColor),
        label: window.contrast(cs('label[for="key"]').color, window.behind(document.querySelector('label[for="key"]'))),
        hint: window.contrast(cs('#key-hint').color, window.behind(document.getElementById('key-hint'))),
        message: window.contrast(cs('#bad-messages .fx-field__message').color, window.behind(document.getElementById('bad-messages'))),
        mark: window.contrast(box('#cb-on').color, box('#cb-on').backgroundColor),
        boxEdge: window.contrast(box('#cb').borderTopColor, window.behind(document.getElementById('cb').parentElement)),
        thumbOn: window.contrast(cs('#sw-on [data-fx-thumb]').backgroundColor, cs('#sw-on').backgroundColor),
        thumbOff: window.contrast(cs('#sw [data-fx-thumb]').backgroundColor, cs('#sw').backgroundColor),
        trackOff: window.contrast(cs('#sw').borderTopColor, window.behind(document.getElementById('sw').parentElement)),
      };
    });
    const c = results[`contrast-${scheme}`];
    check('contrast', `${scheme}:text`, [c.text, c.placeholder, c.readOnly, c.select, c.label, c.hint, c.message, c.mark].every((v) => v >= 4.5));
    check('contrast', `${scheme}:nonText`, [c.border, c.borderOnPage, c.invalidBorder, c.boxEdge, c.thumbOn, c.thumbOff, c.trackOff].every((v) => v >= 3));
  }
  await page.emulateMedia({ colorScheme: 'light' });

  /* ---- D: what a finger can touch, each control alone ---- */
  results.targets = await page.evaluate(() =>
    [
      ['#cb', '.fx-checkbox', '.fx-checkbox__box'],
      ['#sw-sm', '.fx-switch', '.fx-switch'],
      ['#sw', '.fx-switch', '.fx-switch'],
    ].map(([id, own, drawn]) => {
      const source = document.querySelector(id).closest(own);
      const el = source.cloneNode(true);
      el.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      const place = document.createElement('div');
      place.style.cssText = 'position:fixed;left:400px;top:600px';
      place.append(el);
      document.body.append(place);
      const r = (el.matches(drawn) ? el : el.querySelector(drawn)).getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const hit = (px, py) => document.elementFromPoint(px, py)?.closest(own) === el;
      const out = { id, size: [Math.round(r.width), Math.round(r.height)], up: hit(x, y - 21.5), down: hit(x, y + 21.5), left: hit(x - 21.5, y), right: hit(x + 21.5, y), outside: hit(x, y - 24) || hit(x, y + 24) };
      place.remove();
      return out;
    }),
  );
  check('targets', 'checkboxAndSwitchAt44', results.targets.every((t) => t.up && t.down && t.left && t.right && !t.outside));
  check('targets', 'theDrawingsAreSmaller', results.targets.every((t) => t.size[1] < 44));

  /* ---- E: keyboard and labels ---- */
  const tabTo = async (id) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.mouse.click(5, 5);
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      if ((await page.evaluate(() => document.activeElement?.id)) === id) return true;
    }
    return false;
  };
  results.keys = {};
  results.keys.reachCheckbox = await tabTo('cb');
  results.keys.ring = await page.evaluate(() => getComputedStyle(document.querySelector('#cb + .fx-checkbox__box')).outlineStyle);
  await page.keyboard.press('Space');
  await page.waitForTimeout(400);
  results.keys.space = await page.evaluate(() => [document.getElementById('cb').checked, document.querySelector('#cb + .fx-checkbox__box svg [data-p="v"]')?.getAttribute('visibility') !== 'hidden']);
  results.keys.reachSwitch = await tabTo('sw');
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  results.keys.switch = await page.evaluate(() => document.getElementById('sw').getAttribute('aria-checked'));
  results.keys.reachSelect = await tabTo('model');
  // Typing picks an option on every system; an arrow does only off macOS, where it opens the list.
  await page.keyboard.type('claude-o');
  results.keys.select = await page.evaluate(() => document.getElementById('model').value);
  results.keys.skipsDisabled = !(await tabTo('off'));
  await page.click('label[for="key"]');
  results.keys.labelFocuses = await page.evaluate(() => document.activeElement.id);
  // A user clicks the text; the hit area of the label lies over it, so a test clicks the point.
  await page.getByText('Saltar entradas con episodio').scrollIntoViewIfNeeded();
  const text = await page.getByText('Saltar entradas con episodio').boundingBox();
  await page.mouse.click(text.x + text.width / 2, text.y + text.height / 2);
  await page.waitForTimeout(400);
  results.keys.labelToggles = await page.evaluate(() => [document.getElementById('cb-on').checked, !(document.querySelector('#cb-on + .fx-checkbox__box svg [data-p="v"]')?.getAttribute('visibility') !== 'hidden')]);
  await page.getByText('Normalización (loudnorm)').click();
  await page.waitForTimeout(500);
  results.keys.switchLabel = await page.evaluate(() => document.getElementById('sw-labelled').getAttribute('aria-checked'));
  await page.click('#sw-off', { force: true });
  results.keys.disabledSwitch = await page.evaluate(() => document.getElementById('sw-off').getAttribute('aria-checked'));
  const k = results.keys;
  check('keys', 'checkboxByTabWithItsRingAndSpace', k.reachCheckbox && k.ring === 'solid' && k.space.join() === 'true,true');
  check('keys', 'switchBySpace', k.reachSwitch && k.switch === 'true');
  check('keys', 'nativeSelectByTyping', k.reachSelect && k.select === 'claude-opus');
  check('keys', 'disabledIsSkipped', k.skipsDisabled);
  check('keys', 'labelsFocusAndToggle', k.labelFocuses === 'key' && k.labelToggles.join() === 'false,true' && k.switchLabel === 'true' && k.disabledSwitch === 'false');
  await page.close();
}

/* ---- F: the tick of a checkbox is written and unwritten (SPEC §14.37) ---- */
const markRun = async (options, control = false) => {
  const page = await open(DOCS, options);
  const out = await page.evaluate(async (control) => {
    const input = document.getElementById('cb');
    const v = input.nextElementSibling.querySelector('[data-p="v"]');
    const look = () => (v.getAttribute('visibility') === 'hidden' ? 0 : parseFloat(v.getAttribute('stroke-dasharray') ?? '1'));
    if (control) {
      // The same change without the engine: the tick is whole at once.
      input.checked = true;
      v.removeAttribute('visibility');
    } else input.click();
    const on = await window.sample(look, 500);
    input.click();
    const off = await window.sample(look, 500);
    return { on, off };
  }, control);
  await page.close();
  return {
    first: Math.round(out.on[0].v * 100) / 100,
    between: out.on.filter((f) => f.v > 0.05 && f.v < 0.95).length,
    end: out.on.at(-1).v,
    offBetween: out.off.filter((f) => f.v > 0.05 && f.v < 0.95).length,
    offEnd: out.off.at(-1).v,
  };
};
{
  results.mark = await markRun();
  results.markReduced = await markRun({ reducedMotion: 'reduce' });
  results.markControl = await markRun(undefined, true);
  const m = results.mark;
  check('mark', 'theTickIsWritten', m.first < 0.3 && m.between >= 5 && m.end === 1);
  check('mark', 'andUnwritten', m.offBetween >= 5 && m.offEnd === 0);
  check('mark', 'reducedMotionAtOnce', results.markReduced.end === 1 && results.markReduced.between === 0 && results.markReduced.offEnd === 0);
  check('mark', 'control_withoutTheEngineItIsThereAtOnce', results.markControl.first === 1 && results.markControl.between === 0);
}

/* ---- G: the messages of a field are a value ---- */
const messagesRun = async (options, control = false) => {
  const page = await open(DOCS, options);
  const out = await page.evaluate(async (control) => {
    const key = document.getElementById('key');
    const list = document.getElementById('key-messages');
    const look = () => ({ h: list.getBoundingClientRect().height, below: document.getElementById('below').getBoundingClientRect().top });
    const before = look();
    if (control) {
      list.querySelector('[data-fx-current]').innerHTML = '<div class="fx-field__message" data-tone="danger">Solo minúsculas, cifras y guiones</div>';
    } else {
      key.value = 'Guion';
      key.dispatchEvent(new Event('input'));
    }
    const one = await window.sample(look, 900);
    const after = { invalid: key.getAttribute('aria-invalid'), described: key.getAttribute('aria-describedby'), count: list.querySelectorAll('[data-fx-current] .fx-field__message').length };
    key.value = 'Guion-de-un-episodio-largo';
    key.dispatchEvent(new Event('input'));
    const two = await window.sample(look, 900);
    const twice = list.querySelectorAll('[data-fx-current] .fx-field__message').length;
    key.value = 'guion';
    key.dispatchEvent(new Event('input'));
    const none = await window.sample(look, 900);
    const clean = { invalid: key.hasAttribute('aria-invalid'), described: key.getAttribute('aria-describedby'), leaving: list.querySelectorAll('[data-fx-leaving]').length, style: list.getAttribute('style') ?? '' };
    return { before, one, after, two, twice, none, clean };
  }, control);
  await page.close();
  const summary = (frames, from) => ({
    first: Math.round(Math.abs(frames[0].v.h - from) * 10) / 10,
    between: between(frames, (v) => v.h, from, frames.at(-1).v.h),
    step: paced(frames, (v) => v.h),
    end: Math.round(frames.at(-1).v.h * 10) / 10,
    // What is below moves with the field: same distance, frame by frame.
    follows: frames.every((f) => Math.abs(f.v.below - frames[0].v.below - (f.v.h - frames[0].v.h)) <= 1),
  });
  return { one: summary(out.one, out.before.h), two: summary(out.two, out.one.at(-1).v.h), none: summary(out.none, out.two.at(-1).v.h), after: out.after, twice: out.twice, clean: out.clean, before: out.before.h };
};
{
  results.messages = await messagesRun();
  results.messagesReduced = await messagesRun({ reducedMotion: 'reduce' });
  results.messagesControl = await messagesRun(undefined, true);
  const g = results.messages;
  const grows = (s) => s.first <= Math.max(1.5, s.step) && s.between >= 5 && s.step < 6 && s.follows;
  check('messages', 'emptyTakesNoRoom', g.before === 0);
  check('messages', 'anErrorComesInAndTheFieldGrows', grows(g.one) && g.one.end > 14 && g.after.invalid === 'true' && g.after.described === 'key-hint key-messages' && g.after.count === 1);
  check('messages', 'aSecondOneToo', grows(g.two) && g.two.end > g.one.end + 10 && g.twice === 2);
  check('messages', 'allGoAndTheFieldShrinks', grows(g.none) && g.none.end === 0 && !g.clean.invalid && g.clean.described === 'key-hint' && g.clean.leaving === 0 && g.clean.style === 'position: relative;');
  check('messages', 'reducedMotionAtOnce', results.messagesReduced.one.between === 0 && results.messagesReduced.one.end === g.one.end);
  check('messages', 'control_withoutTheSwapItJumps', results.messagesControl.one.first === g.one.end && results.messagesControl.one.between === 0);
}

/* ---- H: inputs a finger can touch ---- */
{
  const page = await open(DOCS);
  const fine = await page.evaluate(() => [window.box('#tokens')[3], window.box('#key')[3], window.box('#quality')[3]]);
  await page.close();
  // A touch screen: Chromium then matches (pointer: coarse).
  const touch = await open(DOCS, { hasTouch: true });
  const coarse = await touch.evaluate(() => [matchMedia('(pointer: coarse)').matches, window.box('#tokens')[3], window.box('#key')[3], window.box('#quality')[3], window.box('#prompt')[3] >= 44]);
  await touch.close();
  results.inputTargets = { fine, coarse };
  check('targets', 'inputsAt44WithACoarsePointer', fine[0] < 44 && coarse[0] === true && coarse.slice(1, 4).every((h) => h >= 44) && coarse[4]);
}

/* ---- J: the list of a select, drawn by Fluxus where the browser lets it (SPEC §14.44) ---- */
{
  const page = await open(DOCS);
  await page.evaluate(() => document.getElementById('icon').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(200);
  const picker = () => {
    const s = document.getElementById('icon');
    const p = getComputedStyle(s, '::picker(select)');
    return [Number(p.opacity), p.backgroundColor, s.matches(':open'), getComputedStyle(s.parentElement.querySelector('.fx-select__chevron')).rotate];
  };
  await page.evaluate((f) => { window.picker = new Function(`return (${f})()`); }, picker.toString());
  const closed = await page.evaluate(() => [CSS.supports('appearance', 'base-select'), window.picker()]);
  const run = page.evaluate(() => window.sample(() => window.picker()[0], 400));
  await page.click('#icon');
  const opening = (await run).map((f) => f.v);
  await page.waitForTimeout(200);
  const opened = await page.evaluate(() => [window.picker(), getComputedStyle(document.querySelector('#icon option:checked'), '::checkmark').color]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const chosen = await page.evaluate(() => [document.getElementById('icon').value, window.picker()]);
  await page.click('#icon');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const escaped = await page.evaluate(() => [document.getElementById('icon').value, window.picker()]);
  results.select = { closed, opening: { steps: opening.filter((o) => o > 0.05 && o < 0.95).length, end: opening.at(-1) }, opened, chosen, escaped };
  const sl = results.select;
  const raised = await page.evaluate(() => {
    const probe = document.body.appendChild(Object.assign(document.createElement('div'), { style: 'background: var(--fx-surface-raised)' }));
    const bg = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return bg;
  });
  check('select', 'theListIsDrawnByFluxus', sl.closed[0] && sl.opened[0][2] && sl.opened[0][1] === raised && sl.opened[1] !== '');
  check('select', 'itGrowsWithoutAJump', sl.opening.steps >= 3 && sl.opening.end > 0.95);
  check('select', 'theChevronTurns', sl.closed[1][3] !== '180deg' && sl.opened[0][3] === '180deg' && sl.escaped[1][3] !== '180deg');
  check('select', 'keysChooseAndSkipTheDisabled', sl.chosen[0] === 'piramide' && !sl.chosen[1][2] && sl.escaped[0] === 'piramide' && !sl.escaped[1][2]);
  await page.close();
}

/* ---- K: the box of a checkbox sits on the first line, and answers the pointer (SPEC §14.44) ---- */
{
  const page = await open(DOCS);
  await page.evaluate(() => document.getElementById('checkboxes').scrollIntoView());
  const line = await page.evaluate(() => {
    const c = document.getElementById('cb-long').closest('.fx-checkbox');
    const box = c.querySelector('.fx-checkbox__box').getBoundingClientRect();
    const label = c.querySelector('.fx-checkbox__label').getBoundingClientRect();
    const input = document.getElementById('cb-long').getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(c).lineHeight);
    return { lines: Math.round(label.height / lh), box: box.top + box.height / 2 - label.top, first: lh / 2, input: input.top - box.top };
  });
  const border = () => page.evaluate(() => getComputedStyle(document.querySelector('#cb + .fx-checkbox__box')).borderColor);
  const rest = await border();
  // The label is what the pointer meets: the drawn box is under it.
  const box = await page.evaluate(() => window.box('#cb + .fx-checkbox__box'));
  await page.mouse.move(box[0] + box[2] / 2, box[1] + box[3] / 2);
  await page.waitForTimeout(300);
  const hover = await border();
  await page.mouse.down();
  await page.waitForTimeout(250);
  const pressed = await page.evaluate(() => getComputedStyle(document.querySelector('#cb + .fx-checkbox__box')).scale);
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => [getComputedStyle(document.querySelector('#cb + .fx-checkbox__box')).scale, document.getElementById('cb').checked]);
  results.checkboxPointer = { line, rest, hover, pressed, after };
  check('checkbox', 'theBoxSitsOnTheFirstLine', line.lines === 2 && Math.abs(line.box - line.first) <= 1 && Math.abs(line.input) <= 1);
  check('checkbox', 'itAnswersThePointer', rest !== hover && Number(pressed) < 1 && (after[0] === 'none' || Number(after[0]) === 1) && after[1] === true);
  await page.close();
}

/* ---- I: React 18 in StrictMode ---- */
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
  await throttle(page);
  page.on('pageerror', (e) => errors.push(`react pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`react console: ${m.text()}`);
  });
  // An app rule without a layer on paragraphs, as social-studio has (`.ui-card p`): it must not reach the field (SPEC §14.20).
  await page.setContent(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>${read('css/styles.css')}</style><style>form p{color:rgb(1,2,3);font-size:30px}</style></head><body><div id="root"></div></body></html>`);
  await page.evaluate(helpers);
  // FX_HARNESS: the same harness bundled with another React (the suite was run so with React 19).
  await page.addScriptTag({ content: process.env.FX_HARNESS ? readFileSync(process.env.FX_HARNESS, 'utf8') : read('dist-docs/harness.global.js') });
  await page.evaluate(() => {
    window.log = FluxusHarness.mountForms(document.getElementById('root'));
  });
  await page.waitForTimeout(400);
  results.react = await page.evaluate(() => {
    const at = (id) => document.getElementById(id);
    const name = at('r-name');
    return {
      label: document.querySelector(`label[for="${name.id}"]`)?.textContent,
      described: name.getAttribute('aria-describedby')?.split(' ').map((id) => at(id)?.className),
      required: name.required,
      prompt: [at('r-prompt').hasAttribute('data-mono'), window.log.includes('ref:TEXTAREA')],
      model: [at('r-model').getAttribute('aria-invalid'), at('r-model').parentElement.className],
      mixed: [at('r-mixed').indeterminate, at('r-mixed').nextElementSibling.querySelector('[data-p="v"]')?.getAttribute('d')],
      free: at('r-free').nextElementSibling.querySelector('svg') !== null,
      ids: new Set(['r-dep-1', 'r-dep-2'].map((id) => at(id).id)).size,
    };
  });
  results.react.groupName = await page.getByRole('group', { name: 'Pasos' }).getByRole('checkbox').count();
  results.react.switchName = await page.getByRole('switch', { name: 'Publicar al terminar' }).count();
  // Messages that React changes: through the swap, and the paragraph below follows.
  results.react.messagesRun = await page.evaluate(async () => {
    const list = document.querySelector('#r-name').parentElement.querySelector('.fx-field__messages');
    const look = () => ({ h: list.getBoundingClientRect().height, below: document.getElementById('r-below').getBoundingClientRect().top });
    const before = look();
    window.setMessages([{ text: 'Falta el nombre' }, { text: 'Se verá en la ficha', tone: 'info' }]);
    const frames = await window.sample(look, 900);
    const name = document.getElementById('r-name');
    const field = name.closest('.fx-field');
    const painted = [field.querySelector('.fx-field__message'), field.querySelector('.fx-field__hint')].map((el) => getComputedStyle(el).color);
    return { before, frames, painted, invalid: name.getAttribute('aria-invalid'), described: name.getAttribute('aria-describedby').split(' ').length };
  });
  const rm = results.react.messagesRun;
  results.react.painted = rm.painted;
  results.react.messages = { between: between(rm.frames, (v) => v.h, rm.before.h, rm.frames.at(-1).v.h), step: paced(rm.frames, (v) => v.h), end: rm.frames.at(-1).v.h, follows: rm.frames.every((f) => Math.abs(f.v.below - rm.frames[0].v.below - (f.v.h - rm.frames[0].v.h)) <= 1), invalid: rm.invalid, described: rm.described };
  delete results.react.messagesRun;
  // A controlled checkbox: a click asks, the app answers, the mark relays; the app takes it back.
  await page.click('#r-cb', { force: true });
  results.react.cbRun = await page.evaluate(async () => {
    const v = document.querySelector('#r-cb + .fx-checkbox__box [data-p="v"]');
    const look = () => (v.getAttribute('visibility') === 'hidden' ? 0 : parseFloat(v.getAttribute('stroke-dasharray') ?? '1'));
    const on = await window.sample(look, 400);
    const checked = document.getElementById('r-cb').checked;
    window.setChecked(false);
    await window.wait(450);
    return { between: on.filter((f) => f.v > 0.05 && f.v < 0.95).length, checked, back: [document.getElementById('r-cb').checked, v.getAttribute('visibility') === 'hidden'] };
  });
  await page.click('#r-free', { force: true });
  await page.waitForTimeout(450);
  results.react.freeOff = await page.evaluate(() => [document.getElementById('r-free').checked, !(document.querySelector('#r-free + .fx-checkbox__box svg [data-p="v"]')?.getAttribute('visibility') !== 'hidden')]);
  // Switches: controlled, and uncontrolled with a value in the form.
  await page.click('#r-sw');
  await page.waitForTimeout(500);
  results.react.sw = await page.evaluate(() => document.getElementById('r-sw').getAttribute('aria-checked'));
  const formValue = () => page.evaluate(() => new FormData(document.getElementById('r-form')).get('publish'));
  results.react.form = [await formValue()];
  await page.getByText('Normalización').click();
  await page.waitForTimeout(500);
  results.react.form.push(await formValue());
  await page.focus('#r-model');
  await page.keyboard.type('a');
  results.react.log = await page.evaluate(() => window.log.slice());
  await page.close();
  const r = results.react;
  check('react', 'fieldWiresItsInput', r.label === 'Nombre' && r.described.join() === 'fx-field__hint' && r.required);
  check('react', 'textareaForwardsItsRef', r.prompt.join() === 'true,true');
  check('react', 'selectInvalidFromItsError', r.model.join() === 'true,fx-select');
  check('react', 'checkboxes', r.mixed.join() === 'true,M4 8 L8 8 L12 8' && r.free && r.ids === 2 && r.groupName === 2);
  check('react', 'anAppRuleOnParagraphsDoesNotReachTheField', r.painted.every((c) => c !== 'rgb(1, 2, 3)'));
  check('react', 'messagesThroughTheSwap', r.messages.between >= 5 && r.messages.step < 6 && r.messages.end > 30 && r.messages.follows && r.messages.invalid === 'true' && r.messages.described === 2);
  check('react', 'controlledCheckboxMarkRelays', r.cbRun.checked && r.cbRun.between >= 5 && r.cbRun.back.join() === 'false,true' && r.log.includes('cb:true'));
  check('react', 'uncontrolledCheckbox', r.freeOff.join() === 'false,true');
  check('react', 'switches', r.switchName === 1 && r.sw === 'true' && r.log.includes('sw:true') && r.form.join() === ',yes');
  check('react', 'selectChange', r.log.includes('model:a'));
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
