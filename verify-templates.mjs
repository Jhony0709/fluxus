// Headless check of the end of v0.18 (SPEC §14.28): the toasts, and the templates ListDetail and ThreePanel of @fluxus-ui/ui.
// Run `node build-templates-docs.mjs` first (it builds the packages, the bundles and the page).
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
const SHEETS = ['toast', 'templates'];
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
const built = Math.min(...['dist/toast.js', 'dist/react.js', 'dist-docs/ui.global.js', 'dist-docs/harness.global.js', 'css/styles.css'].map((f) => statSync(join(ui, f)).mtimeMs), statSync(join(root, 'docs/templates.html')).mtimeMs);
if (built < Math.max(newest(join(ui, 'src')), newest(join(ui, 'scripts')), newest(join(root, 'packages/core/src')), statSync(join(root, 'build-templates-docs.mjs')).mtimeMs, ...SHEETS.map((f) => statSync(join(ui, `css/${f}.css`)).mtimeMs))) {
  console.error('What is built is older than its sources: run `node build-templates-docs.mjs` first.');
  process.exit(1);
}

const results = {};
const checks = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const gz = (text) => gzipSync(text, { level: 9 }).length;

/* ---- Without a browser ---- */

const sheets = Object.fromEntries(SHEETS.map((name) => [name, read(`css/${name}.css`)]));
const esbuild = createRequire(realpathSync(join(ui, 'node_modules/tsup/package.json')))('esbuild');
const own = (file) =>
  gz(
    esbuild.buildSync({
      entryPoints: [join(ui, file)],
      bundle: true,
      minify: true,
      format: 'esm',
      write: false,
      jsx: 'automatic',
      external: ['react', 'react/jsx-runtime', '@fluxus-ui/core', '@fluxus-ui/core/*', '@fluxus-ui/icons', '@fluxus-ui/icons/*', '@fluxus-ui/react', '@fluxus-ui/react/*', '../toast/toaster'],
    }).outputFiles[0].text,
  );
results.size = {
  ...Object.fromEntries(SHEETS.map((name) => [`${name}CssGzip`, gz(sheets[name])])),
  toasterJsMinGzip: own('src/toast/toaster.ts'),
  useToastJsMinGzip: own('src/react/toast.tsx'),
  templatesJsMinGzip: own('src/react/templates.tsx'),
  reactJsGzip: gz(read('dist/react.js')),
  stylesCssGzip: gz(read('css/styles.css')),
};
check('budget', 'everySheetUnder1kB', SHEETS.every((name) => results.size[`${name}CssGzip`] <= 1024));
check('budget', 'templatesAndUseToastUnderHalfAkB', results.size.templatesJsMinGzip <= 512 && results.size.useToastJsMinGzip <= 512);
// The toaster is over the half kB of SPEC §14.6: it brings its own DOM, its clocks and its live regions. §14.28 says how much and asks.
check('budget', 'toasterUnderItsOwnBudget', results.size.toasterJsMinGzip <= 1400);
const all = Object.values(sheets).join('\n');
check('contract', 'nothingLoopsNothingTransitionsNoImportant', !/@keyframes|animation\s*:|transition\s*:|!important/.test(all));
check('contract', 'noZoneSelectsByPosition', !/:first-child|:last-child|:nth-child|:only-child/.test(all));
const imports = (file) => [...read(file).matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1]);
check('build', 'engineOnlyOnTheFirstToast', !imports('dist/toast.js').some((i) => i.startsWith('@fluxus-ui/core')) && /import\(\s*["']@fluxus-ui\/core\/cells["']\s*\)/.test(read('dist/toast.js')) && !imports('dist/react.js').some((i) => i === '@fluxus-ui/core' || i === '@fluxus-ui/core/cells' || i === '@fluxus-ui/react'));
const pkg = JSON.parse(read('package.json'));
check('build', 'entries', ['./toast', './toast.css', './templates.css'].every((e) => e in pkg.exports) && read('css/styles.css').includes('fx-toast') && read('css/styles.css').includes('fx-three'));

// Rendered on a server.
{
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  const R = await import(pathToFileURL(join(ui, 'dist/react.js')).href);
  results.server = {
    alone: html(h(R.ListDetail, { list: 'L' })),
    both: html(h(R.ListDetail, { list: 'L', detail: 'D', from: 'row-1', version: 'row-1', label: 'Detalle' })),
    three: html(h(R.ThreePanel, { header: 'H', start: 'S', end: 'E', startLabel: 'Pasos', endLabel: 'Props', version: 'guion' }, 'W')),
    falsy: html(h(R.ListDetail, { list: 'L', detail: false })),
    threeFalsy: html(h(R.ThreePanel, { header: false, start: false, end: false }, 'W')),
  };
  const s = results.server;
  check('server', 'listAlone', s.alone === '<div class="fx-template"><div class="fx-list-detail"><div class="fx-list-detail__list" data-fx-cell="fx-list">L</div></div></div>');
  check('server', 'detailFirstBornFromItsRow', s.both.includes('<div class="fx-list-detail"><aside aria-label="Detalle" class="fx-list-detail__detail" data-fx-cell="fx-detail" data-fx-from="row-1" data-fx-version="row-1">D</aside><div class="fx-list-detail__list" data-fx-cell="fx-list">'));
  // `cond && <x/>` gives false: no zone (SPEC §14.34)
  check('server', 'falseIsNoZone', s.falsy === s.alone && !/fx-three-(header|start|end)/.test(s.threeFalsy));
  const order = [...s.three.matchAll(/data-fx-cell="fx-three-(\w+)"/g)].map((m) => m[1]).join();
  check('server', 'threePanelInReadingOrder', order === 'header,main,start,end' && s.three.includes('data-fx-version="guion"') && s.three.includes('<aside aria-label="Pasos" class="fx-three__start" data-fx-cell="fx-three-start">') && s.three.includes('aria-label="Props"'));
}

/* ---- In the browser ---- */

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const FRAME = 1000 / 60;
const helpers = () => {
  window.box = (el) => {
    const node = typeof el === 'string' ? document.querySelector(el) : el;
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  };
  window.cell = (id) => document.querySelector(`[data-fx-cell="${id}"]:not([data-fx-ghost])`);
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
};
const paced = (frames, pick) => {
  const kept = frames.filter((f, i) => i === 0 || f.at - frames[i - 1].at <= 1.5 * FRAME);
  return Math.round(Math.max(0, ...kept.slice(1).map((f, i) => Math.abs(pick(f.v) - pick(kept[i].v)) / Math.min(4, Math.max(1, (f.at - kept[i].at) / FRAME)))) * 100) / 100;
};
const between = (frames, pick, from, to) => frames.filter((f) => Math.abs(pick(f.v) - from) > 0.5 && Math.abs(pick(f.v) - to) > 0.5).length;
const throttle = async (page) => {
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
};
const open = async (options = {}) => {
  const page = await browser.newPage({ viewport: { width: 1300, height: 1000 }, ...options });
  await throttle(page);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.addInitScript(helpers);
  await page.goto(pathToFileURL(join(root, 'docs/templates.html')).href);
  await page.waitForTimeout(300);
  return page;
};

/* ---- A: toasts ---- */
const toastRun = async (options) => {
  const page = await open(options);
  const out = await page.evaluate(async () => {
    const T = window.templatesDocs.toaster;
    const list = () => Array.from(document.querySelectorAll('.fx-toasts__list > .fx-toast:not([data-fx-ghost])'));
    const membrane = () => !!document.querySelector('.fx-toasts__list > [data-fx-membrane]');
    // The first one, then a second that buds from it.
    T.show({ title: 'Guardado', body: 'A salvo.', tone: 'success', duration: 0 });
    const first = await window.sample(() => ({ m: membrane(), n: list().length, o: list()[0] ? Number(getComputedStyle(list()[0]).opacity) : null }), 700);
    T.show({ title: 'Segundo', duration: 0 });
    const second = await window.sample(() => ({ m: membrane(), n: list().length }), 900);
    await window.wait(100);
    const voices = Array.from(document.querySelectorAll('[role="status"].fx-visually-hidden, [role="alert"].fx-visually-hidden')).map((v) => [v.getAttribute('role'), v.textContent]);
    const region = document.querySelector('.fx-toasts');
    return { first, second, voices, lifted: region.matches(':popover-open'), position: getComputedStyle(region).position };
  });
  await page.close();
  return out;
};
{
  const run = await toastRun();
  const reduced = await toastRun({ reducedMotion: 'reduce' });
  results.toast = {
    firstMembrane: run.first.filter((f) => f.v.m).length,
    firstFading: run.first.filter((f) => f.v.o !== null && f.v.o > 0.02 && f.v.o < 0.98).length,
    secondMembrane: run.second.filter((f) => f.v.m).length,
    voices: run.voices,
    lifted: run.lifted,
    reducedMembrane: reduced.second.filter((f) => f.v.m).length,
  };
  const t = results.toast;
  check('toast', 'theFirstComesInItsPlaceInTheTopLayer', t.firstMembrane === 0 && t.firstFading >= 3 && t.lifted && run.position === 'fixed');
  check('toast', 'theSecondBudsFromTheOneBefore', t.secondMembrane >= 5);
  check('toast', 'saidInAHiddenLiveRegion', JSON.stringify(t.voices) === JSON.stringify([['status', 'Segundo'], ['alert', '']]));
  check('toast', 'control_reducedMotionNoBud', t.reducedMembrane === 0);
}
{
  const page = await open();
  const out = await page.evaluate(async () => {
    const T = window.templatesDocs.toaster;
    const ids = () => Array.from(document.querySelectorAll('.fx-toasts__list > .fx-toast:not([data-fx-ghost])')).map((t) => t.querySelector('.fx-toast__title').textContent);
    // By itself after its time; danger and an action stay.
    T.show({ title: 'Breve', duration: 400 });
    T.show({ title: 'Peligro', tone: 'danger', duration: 400 });
    T.show({ title: 'Con acción', duration: 400, action: { label: 'Deshacer', onAction: () => (window.undone = true) } });
    await window.wait(1500);
    const afterTime = ids();
    const alert = document.querySelector('[role="alert"].fx-visually-hidden').textContent;
    // The action runs and closes its toast; close closes the other.
    document.querySelector('.fx-toast:not([data-fx-ghost]) .fx-button[data-variant="secondary"]').click();
    await window.wait(900);
    const afterAction = [ids(), window.undone === true];
    document.querySelector('.fx-toast:not([data-fx-ghost]) [aria-label="Cerrar"]').click();
    await window.wait(1200);
    const empty = [ids().length, document.querySelector('.fx-toasts').matches(':popover-open')];
    // No more than three: a fourth makes the oldest go.
    for (const n of ['1', '2', '3', '4']) T.show({ title: n, duration: 0 });
    await window.wait(1200);
    const four = ids();
    return { afterTime, alert, afterAction, empty, four };
  });
  results.toastTime = out;
  check('toast', 'goesByItselfButNotDangerNorAnAction', out.afterTime.join() === 'Peligro,Con acción' && out.alert === 'Peligro');
  check('toast', 'theActionRunsAndCloseCloses', out.afterAction[0].join() === 'Peligro' && out.afterAction[1] && out.empty.join() === '0,false');
  check('toast', 'noMoreThanThree', out.four.join() === '2,3,4');
  await page.close();
}
{
  // The clock stops with the pointer on the stack and starts again when it leaves.
  const page = await open();
  const held = await page.evaluate(async () => {
    window.templatesDocs.toaster.show({ title: 'Quieto', duration: 900 });
    await window.wait(300);
    return window.box(document.querySelector('.fx-toast:not([data-fx-ghost])'));
  });
  await page.mouse.move(held[0] + 20, held[1] + held[3] / 2);
  await page.waitForTimeout(1200);
  const stays = await page.evaluate(() => document.querySelectorAll('.fx-toast:not([data-fx-ghost])').length);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(2200);
  const goes = await page.evaluate(() => document.querySelectorAll('.fx-toast:not([data-fx-ghost])').length);
  results.toastHold = { stays, goes };
  check('toast', 'theClockStopsUnderThePointer', stays === 1 && goes === 0);
  // Names and contrast, light and dark.
  await page.evaluate(() => window.templatesDocs.toaster.show({ title: 'Guardado', body: 'Los cambios están a salvo.', tone: 'success', duration: 0 }));
  await page.waitForTimeout(900);
  results.toastNames = { region: await page.getByRole('region', { name: 'Avisos' }).count(), close: await page.getByRole('button', { name: 'Cerrar' }).count() };
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(200);
    results[`toastContrast-${scheme}`] = await page.evaluate(() => {
      const t = Array.from(document.querySelectorAll('.fx-toast:not([data-fx-ghost])')).at(-1);
      const cs = (el) => getComputedStyle(el);
      return [window.contrast(cs(t.querySelector('.fx-toast__title')).color, cs(t).backgroundColor), window.contrast(cs(t.querySelector('.fx-toast__body')).color, cs(t).backgroundColor)];
    });
  }
  check('toast', 'namesAndContrast', results.toastNames.region === 1 && results.toastNames.close === 1 && [...results['toastContrast-light'], ...results['toastContrast-dark']].every((v) => v >= 4.5));
  await page.close();
}

/* ---- B: list and detail ---- */
const detailRun = async (options) => {
  const page = await open(options);
  const out = await page.evaluate(async () => {
    const look = () => ({ detail: window.box(window.cell('detalle')), list: window.box(window.cell('fx-list')) });
    const row = window.box(window.cell('ref-2'));
    const listBefore = window.box(window.cell('fx-list'));
    window.cell('ref-2').querySelector('.fx-row__link').click();
    const opening = await window.sample(look, 1100);
    const current = window.cell('ref-2').querySelector('.fx-row__link').getAttribute('aria-current');
    // Another row: the detail stays and hands its content over.
    window.cell('ref-3').querySelector('.fx-row__link').click();
    const other = await window.sample(() => ({ detail: window.box(window.cell('detalle')), ghost: !!document.querySelector('.fx-list-detail > [data-fx-ghost]') }), 1000);
    // Closed: the list takes the width back.
    document.querySelector('[data-close]').click();
    const closing = await window.sample(look, 1100);
    const styled = Array.from(document.querySelectorAll('.fx-list-detail > *, .fx-data-list > *')).filter((el) => el.getAttribute('style')).length;
    return { row, listBefore, opening, current, other, closing, styled };
  });
  await page.close();
  return out;
};
{
  const run = await detailRun();
  const reduced = await detailRun({ reducedMotion: 'reduce' });
  const sum = (r) => {
    const f = r.opening.filter((x) => x.v.detail);
    const first = f[0].v.detail;
    const end = f.at(-1).v;
    return {
      firstFromRow: Math.round(Math.abs(first[1] - r.row[1]) * 10) / 10,
      firstHeight: first[3],
      rowHeight: r.row[3],
      between: between(f, (v) => v.detail[1], first[1], end.detail[1]),
      listBetween: between(r.opening, (v) => v.list[2], r.listBefore[2], end.list[2]),
      side: end.detail[0] > end.list[0] + end.list[2] - 1,
      share: Math.round((end.list[2] / r.listBefore[2]) * 100) / 100,
      otherSteady: Math.max(...r.other.map((x) => Math.abs(x.v.detail[0] - r.other[0].v.detail[0]))),
      otherGhost: r.other.filter((x) => x.v.ghost).length,
      closeBetween: between(r.closing, (v) => v.list[2], end.list[2], r.closing.at(-1).v.list[2]),
      closedWidth: r.closing.at(-1).v.list[2] === r.listBefore[2],
      current: r.current,
      styled: r.styled,
    };
  };
  results.detail = sum(run);
  results.detailReduced = sum(reduced);
  const d = results.detail;
  check('detail', 'bornFromItsRow', d.firstFromRow <= 8 && d.firstHeight <= d.rowHeight + 8 && d.between >= 5 && d.current === 'true');
  check('detail', 'besideTheListWhichNarrowsOnASpring', d.side && d.listBetween >= 5 && d.share > 0.55 && d.share < 0.62);
  check('detail', 'anotherRowHandsTheContentOver', d.otherSteady <= 1 && d.otherGhost >= 3);
  check('detail', 'closedTheListTakesItsWidthBack', d.closeBetween >= 5 && d.closedWidth && d.styled === 0);
  check('detail', 'control_reducedMotionAtOnce', results.detailReduced.between === 0 && results.detailReduced.listBetween === 0);
}

/* ---- C: the width changes without a render; three panels ---- */
{
  const page = await open();
  results.width = await page.evaluate(async () => {
    const zones = () => Object.fromEntries(['header', 'main', 'start', 'end'].map((z) => [z, window.box(window.cell(`fx-three-${z}`))]));
    const sticky = () => ['start', 'end'].map((z) => getComputedStyle(window.cell(`fx-three-${z}`)).position);
    const wide = zones();
    const wideSticky = sticky();
    document.querySelector('[data-for="tp-host"][data-width="1000px"]').click();
    const going = await window.sample(() => window.box(window.cell('fx-three-end')), 1100);
    const mid = zones();
    document.querySelector('[data-for="tp-host"][data-width="600px"]').click();
    await window.wait(1100);
    const narrow = zones();
    return { wide, wideSticky, going, mid, narrow, narrowSticky: sticky(), names: [window.cell('fx-three-start').getAttribute('aria-label'), window.cell('fx-three-end').getAttribute('aria-label')] };
  });
  // The detail above the list when there is no room beside it.
  const above = await page.evaluate(async () => {
    window.cell('ref-1').querySelector('.fx-row__link').click();
    // A change of width during a transition jumps at its end (§13.4, 4): it is let finish.
    await window.wait(1600);
    document.querySelector('[data-for="ld-host"][data-width="600px"]').click();
    const frames = await window.sample(() => window.box(window.cell('fx-list')), 1100);
    return { frames: frames.map((f) => f.v[1]), detail: window.box(window.cell('detalle')), list: window.box(window.cell('fx-list')) };
  });
  await page.close();
  const w = results.width;
  const z = (s) => s;
  check('three', 'wide_stepsWorkProperties', z(w.wide).start[0] < w.wide.main[0] && w.wide.main[0] + w.wide.main[2] < w.wide.end[0] && w.wide.header[1] < w.wide.main[1] && w.wideSticky.join() === 'sticky,sticky' && w.names.join() === 'Pasos,Propiedades');
  check('three', 'narrower_propertiesUnderTheWork', w.mid.end[1] > w.mid.main[1] + w.mid.main[3] - 1 && Math.abs(w.mid.end[0] - w.mid.main[0]) <= 1);
  check('three', 'narrow_inReadingOrder', w.narrow.header[1] < w.narrow.main[1] && w.narrow.main[1] < w.narrow.start[1] && w.narrow.start[1] < w.narrow.end[1] && w.narrowSticky.join() === 'static,static');
  const endFrames = w.going;
  results.widthTravel = { between: between(endFrames, (v) => v[1], endFrames[0].v[1], endFrames.at(-1).v[1]), step: paced(endFrames, (v) => v[1]) };
  check('three', 'theZonesTravelWhenTheWidthChanges', results.widthTravel.between >= 5);
  results.above = { between: above.frames.filter((y) => Math.abs(y - above.frames[0]) > 0.5 && Math.abs(y - above.frames.at(-1)) > 0.5).length, detailFirst: above.detail[1] < above.list[1] };
  check('detail', 'aboveTheListWhenNarrowAndItTravelsThere', results.above.detailFirst && results.above.between >= 5);
}

/* ---- D: React 18 in StrictMode ---- */
{
  const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
  await throttle(page);
  page.on('pageerror', (e) => errors.push(`react pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`react console: ${m.text()}`);
  });
  await page.setContent(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>${read('css/styles.css')}</style></head><body><div id="root"></div></body></html>`);
  await page.evaluate(helpers);
  await page.addScriptTag({ content: process.env.FX_HARNESS ? readFileSync(process.env.FX_HARNESS, 'utf8') : read('dist-docs/harness.global.js') });
  await page.evaluate(() => {
    window.log = FluxusHarness.mountTemplates(document.getElementById('root'));
  });
  await page.waitForTimeout(500);
  results.react = await page.evaluate(async () => {
    document.getElementById('r-toast').click();
    await window.wait(900);
    const toasts = [document.querySelectorAll('.fx-toasts').length, document.querySelectorAll('.fx-toast:not([data-fx-ghost])').length];
    const row = window.box(window.cell('r-2'));
    document.getElementById('r-pick-r-2').click();
    const frames = await window.sample(() => window.box(window.cell('fx-detail')), 1000);
    const shown = frames.filter((f) => f.v);
    document.getElementById('r-tab').click();
    const tab = await window.sample(() => !!document.querySelector('.fx-three > [data-fx-ghost]'), 800);
    return { toasts, row, first: shown[0]?.v, between: shown.filter((f) => Math.abs(f.v[1] - shown[0].v[1]) > 0.5 && Math.abs(f.v[1] - shown.at(-1).v[1]) > 0.5).length, tabGhost: tab.filter((f) => f.v).length, work: document.querySelector('.r-work').textContent };
  });
  results.react.log = await page.evaluate(() => window.log.slice());
  await page.close();
  const r = results.react;
  check('react', 'oneStackOneToastInStrictMode', r.toasts.join() === '1,1' && /^fx-toast-\d+$/.test(r.log[0]));
  check('react', 'theDetailIsBornFromItsRow', r.first && Math.abs(r.first[1] - r.row[1]) <= 8 && r.between >= 5);
  check('react', 'anotherTabHandsTheWorkOver', r.tabGhost >= 3 && r.work === 'Trabajo: voz');
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
