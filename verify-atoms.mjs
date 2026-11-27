// Headless check of the first half of v0.17 (SPEC §14.19): buttons, icon buttons, icons, badges, spinners, progress.
// Names and roles as a screen reader gets them, contrast as painted, the size a finger can touch, and every movement
// frame by frame. Run `node build-atoms-docs.mjs` first (it builds the packages, the stylesheets, the bundles and the page).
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
const SHEETS = ['icon', 'button', 'badge', 'spinner', 'progress'];
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
const built = Math.min(...['dist/atoms.js', 'dist/react.js', 'dist/markup.js', 'dist-docs/ui.global.js', 'dist-docs/harness.global.js', 'css/styles.css'].map((f) => statSync(join(ui, f)).mtimeMs), statSync(join(root, 'docs/atoms.html')).mtimeMs);
if (built < Math.max(newest(join(ui, 'src')), newest(join(ui, 'scripts')), newest(join(root, 'packages/core/src')), ...SHEETS.map((f) => statSync(join(ui, `css/${f}.css`)).mtimeMs))) {
  console.error('What is built is older than its sources: run `node build-atoms-docs.mjs` first.');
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
results.size = Object.fromEntries([...SHEETS.map((name) => [`${name}CssGzip`, gz(sheets[name])]), ['atomsJsGzip', gz(read('dist/atoms.js'))], ['reactJsGzip', gz(read('dist/react.js'))], ['markupJsGzip', gz(read('dist/markup.js'))]]);
check('budget', 'everySheetUnder1kB', SHEETS.every((name) => results.size[`${name}CssGzip`] <= 1024));
// §14.6: a client component's own JavaScript, minified, at most 0.5 kB.
const { transformSync } = createRequire(realpathSync(join(ui, 'node_modules/tsup/package.json')))('esbuild');
results.size.atomsJsMinGzip = gz(transformSync(read('dist/atoms.js'), { minify: true, format: 'esm' }).code);
check('budget', 'atomsJsMinifiedUnderHalfAkB', results.size.atomsJsMinGzip <= 512);
const all = Object.values(sheets).join('\n');
check('build', 'noImportant', !all.includes('!important'));
// The motion contract: the only loop is the spinner's, and a transition only paints.
check('contract', 'onlyTheSpinnerLoops', Object.entries(sheets).every(([name, css]) => (name === 'spinner') === /@keyframes|animation\s*:/.test(css)));
const transitioned = [...all.matchAll(/transition:\s*([^;]+);/g)].flatMap((m) => m[1].split(',').map((t) => t.trim().split(/\s+/)[0]));
check('contract', 'transitionsOnlyPaint', transitioned.length > 0 && transitioned.every((p) => ['color', 'background-color', 'border-color', 'box-shadow'].includes(p)));
check('build', 'everySheetInOne', ['fx-button', 'fx-badge', 'fx-spinner', 'fx-progress', 'fx-icon'].every((c) => read('css/styles.css').includes(c)));
const imports = (file) => [...read(file).matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1]);
check('build', 'engineStaysLazy', ![...imports('dist/atoms.js'), ...imports('dist/react.js')].some((i) => i === '@fluxus-ui/core' || i === '@fluxus-ui/core/cells' || i === '@fluxus-ui/react'));
check('build', 'markupHasNoClientDirective', !read('dist/markup.js').includes('use client') && !read('dist/atoms.js').includes('use client'));
const pkg = JSON.parse(read('package.json'));
check('build', 'entries', ['./atoms', ...SHEETS.map((s) => `./${s}.css`)].every((e) => e in pkg.exports));

// Rendered on a server: markup only.
{
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  const M = await import(pathToFileURL(join(ui, 'dist/markup.js')).href);
  const Named = M.createIcons({ dot: h('svg', { id: 'dot' }) });
  results.server = {
    icon: html(h(M.Icon, null, h('svg'))),
    labelled: html(h(M.Icon, { label: 'Aviso', size: 'sm' }, h('svg'))),
    named: html(h(Named, { name: 'dot' })),
    badge: html(h(M.Badge, { tone: 'success', dot: true }, 'Hecho')),
    plain: html(h(M.Badge, null, 'Borrador')),
    dotLook: html(h(M.Badge, { tone: 'danger', look: 'dot' }, 'Fallido')),
    spinner: html(h(M.Spinner)),
    status: html(h(M.Spinner, { label: 'Cargando', size: 'lg' })),
  };
  const s = results.server;
  check('server', 'iconHiddenUnlessLabelled', s.icon === '<span class="fx-icon" aria-hidden="true"><svg></svg></span>' && s.labelled === '<span class="fx-icon" data-size="sm" role="img" aria-label="Aviso"><svg></svg></span>');
  check('server', 'createIconsNamesTheSvg', s.named === '<span class="fx-icon" aria-hidden="true"><svg id="dot"></svg></span>');
  check('server', 'badge', s.badge === '<span class="fx-badge" data-tone="success" data-dot="">Hecho</span>' && s.plain === '<span class="fx-badge" data-tone="neutral">Borrador</span>');
  check('server', 'badgeDotLook', s.dotLook === '<span class="fx-badge" data-tone="danger" data-look="dot">Fallido</span>');
  check('server', 'spinnerIsAStatusOnlyWithALabel', s.spinner === '<span class="fx-spinner" aria-hidden="true"></span>' && s.status === '<span class="fx-spinner" data-size="lg" role="status" aria-label="Cargando"></span>');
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
  // One sample per frame, with the time of the frame.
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
  // An sRGB colour as painted, from any CSS colour.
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
};
// The steps of a recording, per 1/60 s, leaving out the first sample after a frame that was not drawn (SPEC §14.18).
const paced = (frames, pick) => {
  const kept = frames.filter((f, i) => i === 0 || f.at - frames[i - 1].at <= 1.5 * FRAME);
  return Math.round(Math.max(0, ...kept.slice(1).map((f, i) => Math.abs(pick(f.v) - pick(kept[i].v)) / Math.min(4, Math.max(1, (f.at - kept[i].at) / FRAME)))) * 100) / 100;
};
const between = (frames, pick, from, to) => frames.filter((f) => Math.abs(pick(f.v) - from) > 0.5 && Math.abs(pick(f.v) - to) > 0.5).length;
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
const DOCS = pathToFileURL(join(root, 'docs/atoms.html')).href;

/* ---- A: names and roles ---- */
{
  const page = await open(DOCS);
  results.names = {
    buttons: await page.getByRole('button').evaluateAll((els) => els.map((el) => el.textContent.trim() || el.getAttribute('aria-label'))),
    icons: await Promise.all(['Bandeja', 'Agenda', 'Cuentas'].map(async (name) => page.getByRole('button', { name, exact: true }).count())),
    titles: await page.locator('[data-icon-only]').evaluateAll((els) => els.map((el) => el.title)),
    link: await page.getByRole('link', { name: 'Un enlace' }).count(),
    disabled: await page.getByRole('button', { name: 'Desactivado' }).isDisabled(),
    status: await page.getByRole('status', { name: 'Cargando episodios' }).count(),
    hiddenSpinners: await page.locator('.fx-spinner[aria-hidden="true"]').count(),
    iconsHidden: await page.locator('.fx-button__icon:not([aria-hidden="true"])').count(),
  };
  const n = results.names;
  check('names', 'buttonsByTheirText', ['Publicar', 'Guardar borrador', 'Cancelar', 'Eliminar', 'Guardar'].every((b) => n.buttons.includes(b)) && n.iconsHidden === 0);
  check('names', 'iconButtonsByTheirLabel', n.icons.every((c) => c === 1) && n.titles.join() === 'Bandeja,Agenda,Cuentas');
  check('names', 'aLinkIsALink', n.link === 1);
  check('names', 'disabledIsDisabled', n.disabled);
  check('names', 'spinnerIsAStatusOnlyWithALabel', n.status === 1 && n.hiddenSpinners === 2);

  /* ---- B: contrast as painted, light and dark ---- */
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    // The colours of a button ease for --fx-duration-fast: read them once they are there.
    await page.waitForTimeout(400);
    results[`contrast-${scheme}`] = await page.evaluate(() => {
      const pair = (el) => {
        const cs = getComputedStyle(el);
        let bg = cs.backgroundColor;
        // A transparent button is read against what is under it.
        if (window.rgb(bg).join() === '0,0,0' && bg.includes('0)')) bg = getComputedStyle(document.body).backgroundColor;
        return window.contrast(cs.color, bg);
      };
      return {
        buttons: Array.from(document.querySelectorAll('#buttons .fx-button:not(:disabled)')).map((el) => [el.textContent.trim() || el.getAttribute('aria-label'), pair(el)]),
        badges: Array.from(document.querySelectorAll('#badges .fx-badge')).map((el) => [el.dataset.tone, pair(el)]),
      };
    });
    const c = results[`contrast-${scheme}`];
    check('contrast', `${scheme}:buttons`, c.buttons.every(([, v]) => v >= 4.5));
    check('contrast', `${scheme}:badges`, c.badges.every(([, v]) => v >= 4.5));
  }
  await page.emulateMedia({ colorScheme: 'light' });

  /* ---- B2: the dot look: the colour of the tone in the dot, the label neutral ---- */
  results.dotLook = await page.evaluate(() => {
    const dots = Array.from(document.querySelectorAll('#dots .fx-badge'));
    const tinted = Object.fromEntries(Array.from(document.querySelectorAll('#badges > .a-row:first-of-type .fx-badge[data-dot]')).map((el) => [el.dataset.tone, getComputedStyle(el, '::before').backgroundColor]));
    return dots.map((el) => ({ tone: el.dataset.tone, dot: getComputedStyle(el, '::before').backgroundColor, same: getComputedStyle(el, '::before').backgroundColor === tinted[el.dataset.tone], label: getComputedStyle(el).color, bg: getComputedStyle(el).backgroundColor }));
  });
  {
    const d = results.dotLook;
    const labels = new Set(d.filter((x) => x.tone !== 'neutral').map((x) => x.label));
    check('badge', 'dotLookColoursOnlyTheDot', d.length === 6 && d.every((x) => x.same) && labels.size === 1 && new Set(d.map((x) => x.bg)).size === 1 && new Set(d.map((x) => x.dot)).size === 6);
  }

  /* ---- C: what a finger can touch, each button alone (next to another, the two share it: limit in §14.19) ---- */
  results.targets = await page.evaluate(() =>
    ['#small', '#icon-small', '#primary'].map((id) => {
      const el = document.querySelector(id).cloneNode(true);
      const place = document.createElement('div');
      place.style.cssText = 'position:fixed;left:400px;top:600px';
      place.append(el);
      document.body.append(place);
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      // 22 px from the middle, up and down: inside a target of 44 px.
      const hit = (px, py) => document.elementFromPoint(px, py)?.closest('.fx-button') === el;
      const out = { id, height: Math.round(r.height), up: hit(x, y - 21.5), down: hit(x, y + 21.5), left: hit(r.left + 1, y), outside: hit(x, y - 24) || hit(x, y + 24) };
      place.remove();
      return out;
    }),
  );
  check('targets', 'atLeast44EvenWhenSmaller', results.targets.every((t) => t.up && t.down && t.left && !t.outside));
  check('targets', 'smallOnesAreSmaller', results.targets[0].height < 44 && results.targets[1].height < 44);

  /* ---- D: keyboard and focus ---- */
  await page.evaluate(() => {
    window.clicks = 0;
    document.getElementById('primary').addEventListener('click', () => window.clicks++);
  });
  await page.keyboard.press('Tab');
  const first = await page.evaluate(() => [document.activeElement.id, getComputedStyle(document.activeElement).outlineStyle, parseFloat(getComputedStyle(document.activeElement).outlineWidth)]);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  results.keys = { first, clicks: await page.evaluate(() => window.clicks) };
  check('keys', 'focusRingAndEnterAndSpace', first[0] === 'primary' && first[1] === 'solid' && first[2] >= 2 && results.keys.clicks === 2);

  /* ---- E: the press ---- */
  const b = await page.evaluate(() => window.box('#primary'));
  await page.mouse.move(b[0] + 20, b[1] + b[3] / 2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  const pressed = await page.evaluate(() => getComputedStyle(document.getElementById('primary')).transform);
  await page.mouse.up();
  await page.waitForTimeout(700);
  const released = await page.evaluate(() => getComputedStyle(document.getElementById('primary')).transform);
  const scaleOf = (t) => (t === 'none' ? 1 : Number(t.match(/matrix\(([-\d.]+)/)?.[1] ?? 1));
  results.press = { pressed: scaleOf(pressed), released: scaleOf(released) };
  check('press', 'sinksAndComesBack', results.press.pressed < 0.99 && Math.abs(results.press.released - 1) < 0.002);

  /* ---- F: busy — the label hands over to a spinner and the button takes its new width ---- */
  await page.focus('#save');
  const before = await page.evaluate(() => window.box('#save')[2]);
  await page.keyboard.press('Enter');
  const busy = await page.evaluate(() => window.sample(() => window.box('#save')[2], 900));
  results.busy = {
    before,
    end: busy.at(-1).v,
    first: Math.abs(busy[0].v - before),
    between: between(busy, (v) => v, before, busy.at(-1).v),
    step: paced(busy, (v) => v),
    attrs: await page.evaluate(() => [document.getElementById('save').getAttribute('aria-busy'), document.getElementById('save').getAttribute('aria-disabled')]),
    name: await page.getByRole('button', { name: 'Guardar', exact: true }).count(),
    focus: await page.evaluate(() => document.activeElement.id),
  };
  await page.keyboard.press('Enter');
  await page.click('#save', { force: true });
  results.busy.saves = await page.evaluate(() => document.getElementById('saves').textContent);
  await page.waitForTimeout(3200);
  results.busy.back = await page.evaluate(() => [window.box('#save')[2], document.getElementById('save').hasAttribute('aria-busy'), document.querySelectorAll('#save [data-fx-leaving]').length]);
  const u = results.busy;
  check('busy', 'widthTravels', u.first <= Math.max(1.5, u.step) && u.between >= 5 && u.step < 12 && Math.abs(u.end - u.before) > 4);
  check('busy', 'keepsItsNameAndFocus', u.attrs.join() === 'true,true' && u.name === 1 && u.focus === 'save');
  check('busy', 'ignoresTheClick', u.saves === '1');
  check('busy', 'comesBackClean', Math.abs(u.back[0] - u.before) <= 1 && !u.back[1] && u.back[2] === 0);

  /* ---- G: a badge whose value changes ---- */
  const badgeBefore = await page.evaluate(() => window.box('#live')[2]);
  await page.click('#next');
  const badge = await page.evaluate(() => window.sample(() => window.box('#live')[2], 900));
  results.badge = { before: badgeBefore, end: badge.at(-1).v, between: between(badge, (v) => v, badgeBefore, badge.at(-1).v), step: paced(badge, (v) => v), first: Math.abs(badge[0].v - badgeBefore) };
  check('badge', 'valueHandsOverAndWidthTravels', results.badge.first <= Math.max(1.5, results.badge.step) && results.badge.end > results.badge.before + 10 && results.badge.between >= 5 && results.badge.step < 12);

  /* ---- H: the spinner turns, and slower with reduced motion ---- */
  results.spinner = await page.evaluate(() => Array.from(document.querySelectorAll('.fx-spinner')).map((el) => [el.getAnimations().length, el.getAnimations()[0]?.playState, getComputedStyle(el).animationDuration]));
  check('spinner', 'turns', results.spinner.every(([n, state, d]) => n === 1 && state === 'running' && d === '0.8s'));
  await page.close();
}

/* ---- I: progress, frame by frame ---- */
const progressRun = async (options, control = false) => {
  const page = await open(DOCS, options);
  const out = await page.evaluate(async (control) => {
    const bar = document.getElementById('bar');
    const fill = () => bar.querySelector('.fx-progress__bar').getBoundingClientRect().width / bar.getBoundingClientRect().width;
    const before = fill();
    // Control: the value written without the spring.
    if (control) bar.style.setProperty('--fx-progress', '1');
    else bar.setAttribute('aria-valuenow', '100');
    const up = await window.sample(fill, 900);
    bar.setAttribute('aria-valuenow', '80');
    await window.wait(80);
    bar.setAttribute('aria-valuenow', '10');
    const turn = await window.sample(fill, 1100);
    return { before, up, turn, now: bar.getAttribute('aria-valuenow'), end: fill() };
  }, control);
  await page.close();
  const r = (v) => Math.round(v * 1000) / 1000;
  return {
    before: r(out.before),
    upEnd: r(out.up.at(-1).v),
    upFirst: r(Math.abs(out.up[0].v - out.before)),
    upBetween: out.up.filter((f) => f.v > out.before + 0.01 && f.v < 0.99).length,
    upStep: paced(out.up, (v) => v * 100),
    turnStep: paced(out.turn, (v) => v * 100),
    turnEnd: r(out.end),
  };
};
{
  results.progress = await progressRun();
  results.progressReduced = await progressRun({ reducedMotion: 'reduce' });
  results.progressControl = await progressRun(undefined, true);
  const p = results.progress;
  check('progress', 'startsAtTheValueTheServerWrote', p.before === 0.25);
  check('progress', 'aNewValueOnASpring', p.upFirst <= 0.02 && p.upBetween >= 5 && p.upStep < 15 && Math.abs(p.upEnd - 1) < 0.002);
  check('progress', 'turnsWithoutAJump', p.turnStep < 15 && Math.abs(p.turnEnd - 0.1) < 0.002);
  check('progress', 'reducedMotionAtOnce', results.progressReduced.upBetween === 0 && Math.abs(results.progressReduced.upEnd - 1) < 0.002);
  // The same change without the spring is there in the first frame, and the measure sees it.
  check('progress', 'control_withoutTheSpringItJumps', results.progressControl.upFirst > 0.5 && results.progressControl.upBetween === 0);
}

/* ---- J: React 18 in StrictMode ---- */
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  await throttle(page);
  page.on('pageerror', (e) => errors.push(`react pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`react console: ${m.text()}`);
  });
  await page.setContent(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>${read('css/styles.css')}</style></head><body><div id="root"></div></body></html>`);
  await page.evaluate(helpers);
  // FX_HARNESS: the same harness bundled with another React (the suite was run so with React 19).
  await page.addScriptTag({ content: process.env.FX_HARNESS ? readFileSync(process.env.FX_HARNESS, 'utf8') : read('dist-docs/harness.global.js') });
  await page.evaluate(() => {
    window.log = FluxusHarness.mountAtoms(document.getElementById('root'));
  });
  await page.waitForTimeout(400);
  results.react = await page.evaluate(() => {
    const save = document.getElementById('r-save');
    const link = document.getElementById('r-link');
    const icon = document.getElementById('r-icon');
    return {
      save: [save.tagName, save.getAttribute('type'), save.dataset.variant, save.dataset.size],
      link: [link.tagName, link.getAttribute('type'), link.getAttribute('href')],
      icon: [icon.getAttribute('aria-label'), icon.title, icon.hasAttribute('data-icon-only')],
      progress: [document.getElementById('r-progress').style.getPropertyValue('--fx-progress'), document.getElementById('r-progress').getAttribute('aria-valuenow')],
      named: [document.getElementById('r-named').getAttribute('role'), document.getElementById('r-named').getAttribute('aria-label')],
    };
  });
  // One press, though StrictMode runs the effect twice.
  const rb = await page.evaluate(() => window.box('#r-save'));
  await page.mouse.click(rb[0] + 10, rb[1] + rb[3] / 2);
  results.react.ripples = await page.evaluate(() => document.querySelectorAll('#r-save > span[aria-hidden="true"]').length);
  results.react.clicked = await page.evaluate(() => window.log.length);
  await page.waitForTimeout(600);
  // Busy from React state.
  results.react.busy = await page.evaluate(async () => {
    const before = window.box('#r-save')[2];
    window.setBusy(true);
    const frames = await window.sample(() => window.box('#r-save')[2], 900);
    return { before, frames, attrs: [document.getElementById('r-save').getAttribute('aria-busy'), document.getElementById('r-save').getAttribute('aria-disabled')] };
  });
  results.react.busyName = await page.getByRole('button', { name: 'Guardar', exact: true }).count();
  await page.click('#r-save', { force: true });
  results.react.clickedWhileBusy = await page.evaluate(() => window.log.length);
  const rbusy = results.react.busy;
  results.react.busyMeasure = { first: Math.abs(rbusy.frames[0].v - rbusy.before), between: between(rbusy.frames, (v) => v, rbusy.before, rbusy.frames.at(-1).v), step: paced(rbusy.frames, (v) => v), end: rbusy.frames.at(-1).v };
  delete results.react.busy.frames;
  // Progress from React state: a spring, though React renders again.
  results.react.progressRun = await page.evaluate(async () => {
    const bar = document.getElementById('r-progress');
    const fill = () => bar.querySelector('.fx-progress__bar').getBoundingClientRect().width / bar.getBoundingClientRect().width;
    const before = fill();
    window.setValue(80);
    const frames = await window.sample(fill, 1000);
    return { before, frames, end: fill() };
  });
  const rp = results.react.progressRun;
  results.react.progressMeasure = { before: Math.round(rp.before * 1000) / 1000, between: rp.frames.filter((f) => f.v > rp.before + 0.01 && f.v < 0.79).length, step: paced(rp.frames, (v) => v * 100), end: Math.round(rp.end * 1000) / 1000 };
  delete results.react.progressRun;
  // A badge whose value React changes, through <Swap>.
  results.react.badgeRun = await page.evaluate(async () => {
    const before = window.box('#r-badge')[2];
    window.setBadge('Esperando a una persona');
    const frames = await window.sample(() => window.box('#r-badge')[2], 900);
    return { before, frames };
  });
  const rbd = results.react.badgeRun;
  results.react.badgeMeasure = { first: Math.abs(rbd.frames[0].v - rbd.before), between: between(rbd.frames, (v) => v, rbd.before, rbd.frames.at(-1).v), step: paced(rbd.frames, (v) => v), end: rbd.frames.at(-1).v - rbd.before };
  delete results.react.badgeRun;
  await page.close();
  const r = results.react;
  check('react', 'buttonIsAButtonOfItsVariant', r.save.join() === 'BUTTON,button,primary,md');
  check('react', 'asALinkHasNoType', r.link.join() === 'A,,#x');
  check('react', 'iconButtonNamedByItsLabel', r.icon.join() === 'Ajustes,Ajustes,true');
  check('react', 'onePressInStrictMode', r.ripples === 1 && r.clicked === 1);
  check('react', 'busyWidthTravels', r.busyMeasure.first <= Math.max(1.5, r.busyMeasure.step) && r.busyMeasure.between >= 5 && r.busyMeasure.step < 12);
  check('react', 'busyKeepsItsNameAndIgnoresTheClick', r.busy.attrs.join() === 'true,true' && r.busyName === 1 && r.clickedWhileBusy === 1);
  check('react', 'progressStartsAtItsValue', Number(r.progress[0]) === 0.2 && r.progress[1] === '20' && r.progressMeasure.before === 0.2);
  check('react', 'progressOnASpringThoughReactRendersAgain', r.progressMeasure.between >= 5 && r.progressMeasure.step < 15 && Math.abs(r.progressMeasure.end - 0.8) < 0.002);
  check('react', 'badgeValueThroughSwap', r.badgeMeasure.first <= Math.max(1.5, r.badgeMeasure.step) && r.badgeMeasure.between >= 5 && r.badgeMeasure.step < 12 && r.badgeMeasure.end > 20);
  check('react', 'namedIconWithALabel', r.named.join() === 'img,Punto');
}

/* ---- L: the pointer over a surface that is a gradient: the colour of over is laid on it, never put in its place ---- */
{
  const page = await open(DOCS);
  const hoverRun = async (control) => {
    await page.mouse.move(5, 5);
    await page.evaluate((control) => {
      const b = document.getElementById('primary');
      b.style.setProperty('--fx-button-bg', 'linear-gradient(135deg, #ff9f1c, #ffbf69)');
      // Control: what button.css did before, the background put in place of the surface.
      document.getElementById('l-ctl')?.remove();
      if (control) document.head.insertAdjacentHTML('beforeend', '<style id="l-ctl">#primary{transition:background-color var(--fx-duration-fast) var(--fx-ease-standard)!important}#primary:hover{background:var(--fx-button-over)!important;box-shadow:none!important}</style>');
    }, control);
    await page.waitForTimeout(300);
    const box = await page.locator('#primary').boundingBox();
    // How much of the button is painted: its gradient, its colour, or the colour laid over it.
    const run = page.evaluate(() => {
      const b = document.getElementById('primary');
      const alpha = (c) => (c === 'transparent' ? 0 : Number(/rgba?\([^)]*?,\s*([\d.]+)\)$/.exec(c)?.[1] ?? (/^(rgb|oklch|oklab|color)\(/.test(c) && !c.includes('/') ? 1 : /\/\s*([\d.]+)\)/.exec(c)?.[1] ?? 1)));
      const painted = () => {
        const cs = getComputedStyle(b);
        const veil = /(rgba?\([^)]*\)|oklch\([^)]*\)|oklab\([^)]*\)|transparent)/.exec(cs.boxShadow)?.[1] ?? 'transparent';
        return Math.max(cs.backgroundImage !== 'none' ? 1 : 0, alpha(cs.backgroundColor), alpha(veil));
      };
      return window.sample(painted, 500);
    });
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const enter = (await run).map((f) => f.v);
    const cs = await page.evaluate(() => [getComputedStyle(document.getElementById('primary')).backgroundImage.startsWith('linear-gradient'), getComputedStyle(document.getElementById('primary')).boxShadow]);
    return { min: Math.min(...enter), end: enter.at(-1), gradient: cs[0], veil: cs[1] };
  };
  results.overGradient = await hoverRun(false);
  results.overGradientControl = await hoverRun(true);
  await page.close();
  check('over', 'aGradientIsNeverLeftWithoutPaint', results.overGradient.min >= 0.99 && results.overGradient.end >= 0.99);
  check('over', 'theColourOfOverIsLaidOnTheGradient', results.overGradient.gradient === true && /inset/.test(results.overGradient.veil) && !/^(none|.*transparent)/.test(results.overGradient.veil));
  check('over', 'control_puttingItInPlaceLeavesItBare', results.overGradientControl.min < 0.5);
}

/* ---- K: reduced motion ---- */
{
  const page = await open(DOCS, { reducedMotion: 'reduce' });
  results.reduced = await page.evaluate(() => getComputedStyle(document.querySelector('.fx-spinner')).animationDuration);
  check('reduced', 'spinnerTurnsSlower', results.reduced === '2.4s');
  await page.close();
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
