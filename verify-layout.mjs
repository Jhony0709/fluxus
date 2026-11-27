// Headless check of v0.15 (SPEC §14.4): the layout as data, the shells and grids, and a change of layout as one transition.
// Run `node build-layout-docs.mjs` first (it builds the packages, the stylesheets and the bundles this page uses).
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
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
const built = Math.min(...['dist/layout.js', 'dist-docs/ui.global.js', 'dist-docs/harness.global.js'].map((f) => statSync(join(ui, f)).mtimeMs));
if (built < Math.max(newest(join(ui, 'src')), newest(join(ui, 'scripts')), newest(join(root, 'packages/core/src')))) {
  console.error('packages/ui/dist is older than its sources: run `node build-layout-docs.mjs` first.');
  process.exit(1);
}
const L = await import(pathToFileURL(join(ui, 'dist/layout.js')).href);
const tokens = readFileSync(join(ui, 'css/tokens.css'), 'utf8');
const layout = readFileSync(join(ui, 'css/layout.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');
const harness = readFileSync(join(ui, 'dist-docs/harness.global.js'), 'utf8');

const results = {};
const checks = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---- Without a browser: the configuration ---- */

const D = L.DEFAULT_LAYOUT;
check('config', 'nothingGivesTheDefault', same(L.parseLayoutConfig(undefined), D) && same(L.parseLayoutConfig('x'), D) && same(L.parseLayoutConfig([]), D));
const messy = L.parseLayoutConfig({ version: 7, shell: 'top', grid: 'spiral', density: 3, gridMin: 900, extra: true, screens: { episodios: { grid: 'board', nope: 1 }, vacia: { grid: 'x' } } });
check('config', 'unknownIsDropped', messy.shell === 'top' && messy.grid === D.grid && messy.density === D.density && !('extra' in messy) && messy.version === 1);
check('config', 'outOfRangeIsCut', messy.gridMin === 40 && L.parseLayoutConfig({ gridMin: 1 }).gridMin === 8);
check('config', 'screensKeepWhatIsValid', same(messy.screens, { episodios: { grid: 'board' } }));
check('config', 'tenantBaseUnderIt', L.parseLayoutConfig({ grid: 'list' }, { ...D, shell: 'dock' }).shell === 'dock');
// A combination with no room to exist becomes the nearest one that has it.
check('config', 'narrowHasNoSideDetail', L.parseLayoutConfig({ content: 'narrow', detail: 'side' }).detail === 'page');
check('config', 'boardIsNotNarrow', L.parseLayoutConfig({ grid: 'board', content: 'narrow' }).content === 'fluid');
const layered = L.resolveLayout([{ shell: 'top', density: 'compact', screens: { agenda: { grid: 'board' } } }, { density: 'spacious', screens: { agenda: { density: 'compact' } } }], 'agenda');
check('config', 'layersFromLeastToMostSpecific', layered.shell === 'top' && layered.grid === 'board' && layered.density === 'compact');
check('config', 'aScreenOnlyForItself', L.resolveLayout([{ screens: { agenda: { grid: 'board' } } }], 'kit').grid === D.grid);
check('config', 'attributes', same(L.layoutAttrs(L.resolveLayout([])), { 'data-fx-shell': 'rail', 'data-fx-content': 'fixed', 'data-fx-grid': 'auto', 'data-fx-detail': 'side', 'data-fx-density': 'comfortable' }));
results.size = { layoutCssGzip: gzipSync(layout, { level: 9 }).length, layoutCssRaw: layout.length };
check('budget', 'layoutCssUnder2kB', results.size.layoutCssGzip <= 2 * 1024);
check('build', 'noImportant', !layout.includes('!important'));

/* ---- In the browser ---- */

const cards = [6, 3, 3, 4, 4, 4, 3, 6, 3].map((span, i) => `<article class="card" data-fx-cell="p${i + 1}" style="--fx-span:${span}"${i === 0 ? ' data-fx-size="big"' : ''}><h3 data-fx-part="title">Pieza ${i + 1}</h3></article>`).join('');
const shellHtml = (attrs, extra = '') => `<div class="fx-shell-host"><div class="fx-shell" id="shell" ${attrs}>
<nav class="fx-shell__nav" data-fx-cell="fx-nav"><a class="item" href="#">Uno</a><a class="item" href="#">Dos</a></nav>
<header class="fx-shell__header" data-fx-cell="fx-header">Cabecera</header>
<main class="fx-shell__main" data-fx-cell="fx-main"><div class="fx-grid" id="grid">${cards}</div>${extra}</main>
</div></div>`;
const attrsOf = (settings) => Object.entries(L.layoutAttrs(settings)).map(([k, v]) => `${k}="${v}"`).join(' ');
const page0 = (body, scripts = `<script>${bundle}</script>`) => `<!doctype html><html data-fx-theme="base"><head><meta charset="utf-8"><style>${tokens}</style><style>${layout}</style><style>
*{box-sizing:border-box} body{margin:0;font:14px system-ui;background:var(--fx-surface-page);color:var(--fx-text)}
.fx-shell__nav{background:var(--fx-surface-sunken)} .fx-shell__header{padding:12px 16px;background:var(--fx-surface-base)}
.item{display:inline-flex;align-items:center;min-height:var(--fx-target-min);padding:0 12px}
.card{min-height:calc(var(--fx-control-h-lg)*2);padding:var(--fx-card-pad);background:var(--fx-card-bg);border:1px solid var(--fx-card-border);border-radius:var(--fx-card-radius)}
.card h3{margin:0;font-size:14px}
.filler{height:1400px}
</style></head><body>${body}${scripts}</body></html>`;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const open = async (html, viewport = { width: 1280, height: 720 }) => {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.setContent(html);
  await page.evaluate(() => {
    window.box = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
    };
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
    // The same, read once each frame is on screen: what was painted, not what a callback of that frame is about to change.
    window.painted = (fn, ms) =>
      new Promise((done) => {
        const frames = [];
        const start = performance.now();
        const tick = () =>
          requestAnimationFrame(() =>
            setTimeout(() => {
              frames.push(fn());
              if (performance.now() - start < ms) tick();
              else done(frames);
            }, 0),
          );
        tick();
      });
    window.off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    window.step = (frames) => Math.max(0, ...frames.slice(1).map((f, i) => window.off(f, frames[i])));
    window.leftovers = () =>
      Array.from(document.querySelectorAll('#shell [style], #shell[style]')).filter((el) => !/^(position: relative;|--fx-span:\s*\d+;?)$/.test(el.getAttribute('style') ?? '')).length +
      document.querySelectorAll('[data-fx-ghost],[data-fx-membrane],[data-fx-unclip]').length;
    window.watch = () => ({ nav: window.box('[data-fx-cell="fx-nav"]'), main: window.box('[data-fx-cell="fx-main"]'), head: window.box('[data-fx-cell="fx-header"]'), card: window.box('[data-fx-cell="p5"]'), last: window.box('[data-fx-cell="p9"]') });
    window.KEYS = ['nav', 'main', 'head', 'card', 'last'];
    window.start = () => {
      const options = { scheme: 'standard', budding: false };
      window.engines = [FluxusUI.createCellLayout(document.getElementById('shell'), options), FluxusUI.createCellLayout(document.getElementById('grid'), options)];
    };
    // Goes from one layout to another and reports what every frame showed.
    // Written without the engine, a layout still moves what follows a width on its own: wait for that to end.
    window.rest = async () => {
      do await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      while (window.engines.some((engine) => engine.animating));
    };
    window.go = async (from, to, ms = 1300) => {
      const shell = document.getElementById('shell');
      // Where everything ends, seen at rest.
      FluxusUI.writeLayout(shell, to);
      await window.rest();
      const natural = window.watch();
      FluxusUI.writeLayout(shell, from);
      await window.rest();
      const before = window.watch();
      const done = FluxusUI.applyLayout(shell, to);
      // Sampled from the same task: the first sample is before anything moved, so a jump at the start is a step.
      const frames = await window.sample(window.watch, ms);
      await done;
      const settled = window.watch();
      const travel = Math.max(...window.KEYS.map((k) => window.off(before[k], natural[k])));
      return {
        first: Math.max(...window.KEYS.map((k) => window.off(frames[0][k], before[k]))),
        step: Math.max(...window.KEYS.map((k) => window.step(frames.map((f) => f[k])))),
        end: Math.max(...window.KEYS.map((k) => window.off(settled[k], natural[k]))),
        between: frames.filter((f) => window.KEYS.some((k) => window.off(f[k], before[k]) > 3 && window.off(f[k], natural[k]) > 3)).length,
        travel,
        clean: window.leftovers(),
      };
    };
  });
  return page;
};

/* ---- A: every admitted combination, at three widths ---- */
const combos = [];
for (const shell of L.SHELLS) for (const content of L.CONTENTS) for (const grid of L.GRIDS) for (const density of L.DENSITIES) combos.push(L.admit({ shell, content, grid, density, detail: 'page' }));
results.structure = {};
for (const width of [1280, 900, 400]) {
  const page = await open(page0(shellHtml(attrsOf(L.resolveLayout([])))), { width, height: 720 });
  results.structure[width] = await page.evaluate((combos) => {
    const shell = document.getElementById('shell');
    const bad = [];
    for (const settings of combos) {
      FluxusUI.writeLayout(shell, settings);
      const nav = window.box('[data-fx-cell="fx-nav"]');
      const main = window.box('[data-fx-cell="fx-main"]');
      const name = [settings.shell, settings.content, settings.grid, settings.density].join('/');
      const cardsOut = Array.from(document.querySelectorAll('.card')).some((card) => {
        const r = card.getBoundingClientRect();
        return settings.grid !== 'board' && (r.left < main[0] - 0.5 || r.right > main[0] + main[2] + 0.5);
      });
      const overlap = settings.shell !== 'focus' && nav[0] < main[0] + main[2] - 0.5 && nav[0] + nav[2] > main[0] + 0.5 && nav[1] < main[1] + main[3] - 0.5 && nav[1] + nav[3] > main[1] + 0.5 && getComputedStyle(document.querySelector('.fx-shell__nav')).position !== 'sticky';
      const atBottom = nav[1] + nav[3] >= innerHeight - 1 && nav[2] >= innerWidth - 1;
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(`${name}: page scrolls sideways`);
      if (cardsOut) bad.push(`${name}: a card is outside the content`);
      if (overlap) bad.push(`${name}: nav over main`);
      if (main[2] < 200) bad.push(`${name}: main is ${main[2]} wide`);
      if (settings.shell === 'focus' ? nav[2] > 0.5 : nav[2] < 44 || nav[3] < 44) bad.push(`${name}: nav is ${nav[2]}x${nav[3]}`);
      if ((settings.shell === 'dock' || innerWidth <= 768) && settings.shell !== 'focus' && !atBottom) bad.push(`${name}: nav is not at the bottom (${nav})`);
      if (settings.shell === 'focus' !== document.querySelector('.fx-shell__nav').hasAttribute('inert')) bad.push(`${name}: inert`);
    }
    return { combos: combos.length, bad };
  }, combos);
  check('structure', `everyCombinationAt${width}`, results.structure[width].combos === 225 && results.structure[width].bad.length === 0);
  await page.close();
}

/* ---- B: a saved configuration is there before any script ---- */
const savedSettings = L.resolveLayout([{ shell: 'rail-compact', grid: 'bento', density: 'compact', content: 'fluid' }]);
{
  const page = await open(page0(shellHtml(attrsOf(savedSettings)), ''));
  const before = await page.evaluate(() => window.watch());
  await page.addScriptTag({ content: bundle });
  results.saved = await page.evaluate(async (before) => {
    window.start();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const after = window.watch();
    return { shift: Math.max(...window.KEYS.map((k) => window.off(before[k], after[k]))), nav: after.nav[2] };
  }, before);
  check('saved', 'noShiftWhenScriptsArrive', results.saved.shift === 0 && results.saved.nav === 56);
  await page.close();
}

/* ---- C: a change of layout is one transition ---- */
const page = await open(page0(shellHtml(attrsOf(L.resolveLayout([])))));
await page.evaluate(() => window.start());
const base = L.resolveLayout([{ detail: 'page' }]);
const run = async (from, to) => page.evaluate(([from, to]) => window.go(from, to), [{ ...base, ...from }, { ...base, ...to }]);
const judge = (r) => r.first <= 1 && r.end <= 1 && r.clean === 0 && r.between >= 5 && r.step < Math.max(60, r.travel * 0.25);
results.shells = {};
for (const from of L.SHELLS) {
  for (const to of L.SHELLS) {
    if (from === to) continue;
    const r = await run({ shell: from }, { shell: to });
    results.shells[`${from}>${to}`] = r;
    check('shells', `${from}>${to}`, judge(r));
  }
}
results.density = {};
for (const from of L.DENSITIES) {
  for (const to of L.DENSITIES) {
    if (from === to) continue;
    const r = await run({ density: from, grid: 'list' }, { density: to, grid: 'list' });
    results.density[`${from}>${to}`] = r;
    check('density', `${from}>${to}`, judge(r));
  }
}
results.grids = {};
for (const [from, to] of [['auto', 'list'], ['list', 'columns'], ['columns', 'bento'], ['bento', 'auto'], ['auto', 'board'], ['board', 'list']]) {
  const r = await run({ grid: from }, { grid: to });
  results.grids[`${from}>${to}`] = r;
  check('grids', `${from}>${to}`, judge(r));
}
results.content = {};
for (const [from, to] of [['fixed', 'narrow'], ['narrow', 'fluid'], ['fluid', 'fixed']]) {
  const r = await run({ content: from, shell: 'top' }, { content: to, shell: 'top' });
  results.content[`${from}>${to}`] = r;
  check('content', `${from}>${to}`, judge(r));
}
// Control: the same change written without the engine jumps, and these measures see it.
results.dry = await page.evaluate(async ([from, to]) => {
  const shell = document.getElementById('shell');
  FluxusUI.writeLayout(shell, from);
  await window.rest();
  const before = window.watch();
  const done = FluxusUI.applyLayout(shell, to, { animate: false });
  const frames = await window.sample(() => window.watch().nav, 300);
  await done;
  await window.rest();
  return { distinct: new Set(frames.map((f) => f.join())).size, moved: window.off(before.nav, frames[0]) };
}, [{ ...base, shell: 'rail' }, { ...base, shell: 'rail-compact' }]);
check('control', 'withoutTheEngineItJumps', results.dry.distinct === 1 && results.dry.moved > 100);

/* ---- D: sent back half way, and reduced motion ---- */
results.back = await page.evaluate(async ([a, b]) => {
  const shell = document.getElementById('shell');
  FluxusUI.writeLayout(shell, a);
  await window.rest();
  const before = window.watch();
  void FluxusUI.applyLayout(shell, b);
  const out = await window.sample(window.watch, 140);
  const done = FluxusUI.applyLayout(shell, a);
  const home = await window.sample(window.watch, 1400);
  await done;
  const settled = window.watch();
  const frames = [...out, ...home];
  return {
    left: window.off(out[out.length - 1].main, before.main),
    step: Math.max(...window.KEYS.map((k) => window.step(frames.map((f) => f[k])))),
    end: Math.max(...window.KEYS.map((k) => window.off(settled[k], before[k]))),
    clean: window.leftovers(),
  };
}, [{ ...base, shell: 'rail' }, { ...base, shell: 'top', grid: 'list' }]);
check('interrupted', 'turnsBackWithoutJump', results.back.left > 10 && results.back.step < 90 && results.back.end <= 1 && results.back.clean === 0);
await page.emulateMedia({ reducedMotion: 'reduce' });
results.reduced = await page.evaluate(async ([a, b]) => {
  const shell = document.getElementById('shell');
  FluxusUI.writeLayout(shell, a);
  await window.rest();
  const done = FluxusUI.applyLayout(shell, b);
  await new Promise((r) => setTimeout(r, 0));
  const frames = await window.sample(window.watch, 300);
  await done;
  return { distinct: new Set(frames.map((f) => JSON.stringify(f))).size, clean: window.leftovers() };
}, [{ ...base, shell: 'rail' }, { ...base, shell: 'dock' }]);
check('reduced', 'changesAtOnce', results.reduced.distinct === 1 && results.reduced.clean === 0);
await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.close();

/* ---- E: the bar at the bottom stays on screen, with a page longer than the window ---- */
{
  const long = await open(page0(shellHtml(attrsOf({ ...base, shell: 'dock' }), '<div class="filler"></div>')));
  results.dock = await long.evaluate(async ([a, b]) => {
    window.start();
    window.scrollTo(0, 300);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const shell = document.getElementById('shell');
    const before = window.box('[data-fx-cell="fx-nav"]');
    const done = FluxusUI.applyLayout(shell, b);
    const frames = await window.sample(() => window.box('[data-fx-cell="fx-nav"]'), 1200);
    await done;
    const settled = window.box('[data-fx-cell="fx-nav"]');
    return { before, worst: Math.max(...frames.map((f) => window.off(f, before))), settled, position: getComputedStyle(document.querySelector('.fx-shell__nav')).position, vh: innerHeight };
  }, [{ ...base, shell: 'dock' }, { ...base, shell: 'dock', density: 'spacious', grid: 'list' }]);
  // The change is in the content: the bar does not move from the bottom of the window in any frame.
  check('dock', 'staysAtTheBottomInFlight', results.dock.before[1] + results.dock.before[3] >= results.dock.vh - 1 && results.dock.worst <= 1 && results.dock.position === 'sticky');
  await long.close();
}

/* ---- F: the window narrows and the navigation goes to the bottom on its own ---- */
{
  const narrow = await open(page0(shellHtml(attrsOf(base))), { width: 1100, height: 720 });
  await narrow.evaluate(() => window.start());
  await narrow.waitForTimeout(100);
  const before = await narrow.evaluate(() => window.watch());
  await narrow.setViewportSize({ width: 600, height: 720 });
  // The browser tells of the new width after the frame's own callbacks: only what is on screen counts.
  const frames = await narrow.evaluate(() => window.painted(window.watch, 1300));
  const settled = await narrow.evaluate(() => ({ now: window.watch(), clean: window.leftovers() }));
  results.autoDock = {
    before: before.nav,
    settled: settled.now.nav,
    first: Math.max(...frames[0].nav.map((v, j) => Math.abs(v - before.nav[j]))),
    distinct: new Set(frames.map((f) => f.nav.join())).size,
    step: Math.max(0, ...frames.slice(1).map((f, i) => Math.max(...f.nav.map((v, j) => Math.abs(v - frames[i].nav[j]))))),
    clean: settled.clean,
  };
  check('autoDock', 'navEndsAtTheBottom', results.autoDock.settled[1] + results.autoDock.settled[3] >= 719 && results.autoDock.settled[2] >= 599 && results.autoDock.clean === 0);
  check('autoDock', 'itTravelsThere', results.autoDock.distinct >= 5 && results.autoDock.first <= 40 && results.autoDock.step < 120);
  await narrow.close();
}

/* ---- G: React. The provider changes the layout; content React never renders again travels too ---- */
{
  const react = await open(page0('<div id="root"></div>', ''));
  await react.addScriptTag({ content: harness });
  results.react = await react.evaluate(async () => {
    const saved = FluxusHarness.mount(document.getElementById('root'), { shell: 'rail', grid: 'auto', detail: 'page' });
    await new Promise((r) => setTimeout(r, 300));
    const watch = () => ({ nav: window.box('[data-fx-cell="fx-nav"]'), main: window.box('[data-fx-cell="fx-main"]'), card: window.box('[data-fx-cell="c4"]'), last: window.box('[data-fx-cell="c7"]') });
    const keys = ['nav', 'main', 'card', 'last'];
    const change = async (patch, options) => {
      const before = watch();
      const done = window.setLayout(patch, options);
      await new Promise((r) => setTimeout(r, 0));
      const frames = await window.sample(watch, 1300);
      await done;
      const settled = watch();
      return {
        first: Math.max(...keys.map((k) => window.off(frames[0][k], before[k]))),
        step: Math.max(...keys.map((k) => window.step(frames.map((f) => f[k])))),
        moved: Math.max(...keys.map((k) => window.off(before[k], settled[k]))),
        between: frames.filter((f) => keys.some((k) => window.off(f[k], before[k]) > 3 && window.off(f[k], settled[k]) > 3)).length,
        cardMoved: window.off(before.card, settled.card),
        cardBetween: frames.filter((f) => window.off(f.card, before.card) > 3 && window.off(f.card, settled.card) > 3).length,
        clean: window.leftovers(),
      };
    };
    const fold = await change({ shell: 'rail-compact', grid: 'list' });
    const attrs = document.getElementById('shell').getAttribute('data-fx-shell');
    const dense = await change({ density: 'compact' });
    const own = await change({ grid: 'bento' }, { screen: 'agenda' });
    const kept = saved.map((c) => [c.shell, c.grid, c.density, JSON.stringify(c.screens ?? null)]);
    const settings = window.layoutSettings;
    // Without navigation the bar is inert, as React writes it (React 19 drops `inert=""`, React 18 a boolean).
    await window.setLayout({ shell: 'focus' });
    const inert = document.querySelector('.fx-shell__nav').getAttribute('inert');
    await window.setLayout({ shell: 'rail' });
    const backInert = document.querySelector('.fx-shell__nav').hasAttribute('inert');
    return { fold, dense, own, attrs, inert, backInert, saved: kept, settings, strict: document.querySelectorAll('#shell').length };
  });
  const r = results.react;
  check('react', 'providerWritesTheAttributes', r.attrs === 'rail-compact' && r.strict === 1);
  check('react', 'shellTravels', r.fold.first <= 1 && r.fold.between >= 5 && r.fold.step < Math.max(60, r.fold.moved * 0.25) && r.fold.clean === 0);
  // The grid is an element React did not render again: its cards travel all the same.
  check('react', 'contentNotRenderedAgainTravels', r.fold.cardMoved > 50 && r.fold.cardBetween >= 5);
  check('react', 'densityTravels', r.dense.first <= 1 && r.dense.between >= 3 && r.dense.clean === 0);
  check('react', 'onChangeGetsEachConfiguration', r.saved.length === 3 && same(r.saved[1].slice(0, 3), ['rail-compact', 'list', 'compact']) && r.saved[2][3] === '{"agenda":{"grid":"bento"}}');
  // What a screen sets for itself does not reach the others: this shell shows no screen, so nothing moves.
  check('react', 'focusMakesTheBarInert', r.inert === '' && r.backInert === false);
  check('react', 'aScreensOwnStaysThere', r.own.moved <= 1 && r.settings.grid === 'list');
  await react.close();
}

/* ---- H: the page of docs ---- */
{
  const docs = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  docs.on('pageerror', (e) => errors.push(`docs pageerror: ${e.message}`));
  docs.on('console', (m) => {
    if (m.type() === 'error') errors.push(`docs console: ${m.text()}`);
  });
  await docs.goto(pathToFileURL(join(root, 'docs/layout.html')).href);
  results.docs = await docs.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    document.querySelector('[data-axis="content"] [data-value="narrow"]').click();
    await wait(1200);
    const pressed = (axis) => document.querySelector(`[data-axis="${axis}"] [aria-pressed="true"]`).dataset.value;
    const narrow = { detail: pressed('detail'), aside: !!document.querySelector('.fx-shell__detail') };
    document.querySelector('[data-axis="content"] [data-value="fixed"]').click();
    document.querySelector('[data-axis="detail"] [data-value="side"]').click();
    await wait(1300);
    return { narrow, back: { aside: !!document.querySelector('.fx-shell__detail'), left: document.querySelectorAll('[data-fx-ghost],[data-fx-membrane]').length } };
  });
  check('docs', 'theControlsShowWhatWasAdmitted', results.docs.narrow.detail === 'page' && !results.docs.narrow.aside);
  check('docs', 'theDetailComesBack', results.docs.back.aside && results.docs.back.left === 0);
  await docs.close();
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
