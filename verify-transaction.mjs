// Headless check of the core side of v0.15 (SPEC §14.4): a change that reaches several layouts at once.
// Run `node build-playground.mjs` first (it builds the IIFE bundle this page uses).
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('@playwright/test'));
}

const root = dirname(fileURLToPath(import.meta.url));
const iife = join(root, 'packages/core/dist-iife/index.global.js');
const src = join(root, 'packages/core/src');
const newest = Math.max(...readdirSync(src).map((f) => statSync(join(src, f)).mtimeMs));
if (statSync(iife).mtimeMs < newest) {
  console.error('dist-iife is older than packages/core/src: run `node build-playground.mjs` first.');
  process.exit(1);
}
const bundle = readFileSync(iife, 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box} body{margin:0;font:14px system-ui;background:#111;color:#eee}
#shell{display:grid;grid-template-columns:232px 1fr;gap:12px;width:1000px;padding:10px;align-items:start}
.compact #shell{grid-template-columns:56px 1fr}
.nav{background:#1c1c1c;border-radius:10px;height:400px}
.main{background:#1c1c1c;border-radius:10px;padding:12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px}
.card{background:#333;border-radius:10px;height:80px;padding:8px}
.dense .card{height:48px}
.list{display:grid;gap:4px}
.row{background:#444;border-radius:4px;height:14px}
.dense .row{height:8px}
#page{width:600px;padding:0 10px}
#bar{position:sticky;top:0;height:50px;background:#225;border-radius:8px}
.tall #bar{height:90px}
.block{background:#1c1c1c;border-radius:10px;height:300px;margin-top:12px}
#dock{position:fixed;left:0;bottom:0;align-self:end;width:400px;height:56px;background:#252;border-radius:8px}
.tall #dock{height:96px}
#tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;width:600px;padding:10px}
.tile{background:#2a2a2a;border:1px solid #555;border-radius:10px;height:90px}
</style></head><body><div id="app"></div><script>${bundle}</script></body></html>`;

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`);
});

const results = {};
const checks = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};

await page.setContent(html);
await page.evaluate(() => {
  window.box = (sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10);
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
  // How far a box is from another, and the biggest step it takes between two frames in a row.
  window.off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  window.step = (frames) => Math.max(0, ...frames.slice(1).map((f, i) => window.off(f, frames[i])));
  window.leftovers = (sel) =>
    Array.from(document.querySelectorAll(`${sel} [style], ${sel}[style]`)).filter((el) => el.getAttribute('style') !== 'position: relative;').length +
    document.querySelectorAll('[data-fx-ghost],[data-fx-membrane],[data-fx-unclip]').length;
  // A shell whose main cell holds a grid of cards: folding the nav gives the grid a fourth column.
  window.shell = (wrapped) => {
    document.body.className = '';
    const cards = [1, 2, 3, 4, 5, 6, 7].map((i) => `<div class="card" data-fx-cell="c${i}"></div>`).join('');
    const grid = `<div class="grid" id="grid">${cards}</div>`;
    document.getElementById('app').innerHTML = `<div id="shell"><div class="nav" data-fx-cell="nav"></div><div class="main" data-fx-cell="main">${wrapped ? `<div class="wrap">${grid}</div>` : grid}</div></div>`;
  };
  window.watch = () => ({ c4: window.box('[data-fx-cell="c4"]'), c7: window.box('[data-fx-cell="c7"]'), main: window.box('[data-fx-cell="main"]'), nav: window.box('[data-fx-cell="nav"]') });
  // Runs a way of folding the nav and reports what every frame showed.
  window.fold = async (how, wrapped = false) => {
    window.shell(wrapped);
    const options = { scheme: 'standard', budding: false };
    const outer = Fluxus.createCellLayout(document.getElementById('shell'), options);
    let inner = how === 'late' ? null : Fluxus.createCellLayout(document.getElementById('grid'), options);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const before = window.watch();
    const mutate = () => document.body.classList.add('compact');
    if (how === 'outer') void outer.to(mutate);
    if (how === 'transaction') void Fluxus.layoutTransaction(mutate);
    if (how === 'react') {
      // What React does: every boundary records before the commit, then the inner one plays first.
      inner.snapshot();
      outer.snapshot();
      mutate();
      void inner.play();
      void outer.play();
    }
    if (how === 'late') {
      // Control: a region that could not record where its cells were has nothing to animate from.
      outer.snapshot();
      inner = Fluxus.createCellLayout(document.getElementById('grid'), { ...options, followWidth: false });
      mutate();
      void outer.play();
    }
    await Promise.resolve();
    const frames = await window.sample(window.watch, 1500);
    const clean = window.leftovers('#shell');
    const settled = window.watch();
    outer.destroy();
    inner.destroy();
    const natural = window.watch();
    const keys = ['c4', 'c7', 'main', 'nav'];
    const inside = frames.every((f) => f.c4[0] >= f.main[0] - 1 && f.c4[0] + f.c4[2] <= f.main[0] + f.main[2] + 1 && f.c7[0] >= f.main[0] - 1);
    return {
      first: Math.max(...keys.map((k) => window.off(frames[0][k], before[k]))),
      step: Object.fromEntries(keys.map((k) => [k, window.step(frames.map((f) => f[k]))])),
      travel: window.off(before.c4, natural.c4),
      end: Math.max(...keys.map((k) => window.off(settled[k], natural[k]))),
      mid: frames.some((f) => window.off(f.c4, before.c4) > 20 && window.off(f.c4, natural.c4) > 20),
      inside,
      clean,
    };
  };
});

/* ---- A: a cell that changes width with a region inside ---- */
for (const how of ['outer', 'react', 'transaction']) {
  results[how] = await page.evaluate((how) => window.fold(how), how);
  const r = results[how];
  check(how, 'startsWhereItWas', r.first <= 1);
  // A card crosses half the grid: its biggest step is a fraction of that, not the whole of it.
  check(how, 'cardsTravel', r.mid && r.travel > 300 && r.step.c4 < r.travel * 0.2 && r.step.c7 < r.travel * 0.2);
  check(how, 'shellIsSmooth', r.step.main < 40 && r.step.nav < 40);
  check(how, 'regionStaysInItsCell', r.inside);
  check(how, 'endsInPlace', r.end <= 1);
  check(how, 'clean', r.clean === 0);
}
results.wrapped = await page.evaluate(() => window.fold('transaction', true));
check('transaction', 'regionInsideAWrapper', results.wrapped.first <= 1 && results.wrapped.mid && results.wrapped.step.c4 < results.wrapped.travel * 0.2 && results.wrapped.end <= 1 && results.wrapped.clean === 0);
// Control: without a record of where they were the cards jump, and these measures see it.
results.late = await page.evaluate(() => window.fold('late'));
check('control', 'unrecordedRegionJumps', results.late.step.c4 > results.late.travel * 0.6 && results.late.end <= 1);

/* ---- B: a change that moves no container, only what is inside (a density) ---- */
results.dense = await page.evaluate(async () => {
  window.shell(false);
  const lists = [1, 2, 3, 4, 5, 6, 7].map((i) => {
    const card = document.querySelector(`[data-fx-cell="c${i}"]`);
    card.innerHTML = `<div class="list" id="l${i}"><div class="row" data-fx-cell="r${i}a"></div><div class="row" data-fx-cell="r${i}b"></div></div>`;
    return Fluxus.createCellLayout(document.getElementById(`l${i}`), { scheme: 'standard', budding: false });
  });
  const outer = Fluxus.createCellLayout(document.getElementById('shell'), { scheme: 'standard', budding: false });
  const inner = Fluxus.createCellLayout(document.getElementById('grid'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const read = () => ({ card: window.box('[data-fx-cell="c5"]'), row: window.box('[data-fx-cell="r5b"]'), main: window.box('[data-fx-cell="main"]') });
  const before = read();
  const done = Fluxus.layoutTransaction(() => document.body.classList.add('dense'));
  await Promise.resolve();
  const frames = await window.sample(read, 1300);
  await done;
  const clean = window.leftovers('#shell');
  const settled = read();
  for (const one of [outer, inner, ...lists]) one.destroy();
  const natural = read();
  const heights = (k) => new Set(frames.map((f) => Math.round(f[k][3]))).size;
  return {
    first: Math.max(window.off(frames[0].card, before.card), window.off(frames[0].row, before.row), window.off(frames[0].main, before.main)),
    heights: { card: heights('card'), row: heights('row'), main: heights('main') },
    step: { card: window.step(frames.map((f) => f.card)), row: window.step(frames.map((f) => f.row)), main: window.step(frames.map((f) => f.main)) },
    end: Math.max(window.off(settled.card, natural.card), window.off(settled.row, natural.row), window.off(settled.main, natural.main)),
    changed: [before.card[3], natural.card[3], before.row[3], natural.row[3], before.main[3], natural.main[3]],
    clean,
  };
});
check('density', 'startsWhereItWas', results.dense.first <= 1);
// Three levels deep, every box goes through sizes in between.
check('density', 'everyLevelAnimates', results.dense.heights.card >= 5 && results.dense.heights.row >= 3 && results.dense.heights.main >= 5);
check('density', 'noJump', results.dense.step.card < 30 && results.dense.step.row < 30 && results.dense.step.main < 30);
check('density', 'endsInPlace', results.dense.end <= 1 && results.dense.clean === 0);

/* ---- C: sent back half way ---- */
results.back = await page.evaluate(async () => {
  window.shell(false);
  const outer = Fluxus.createCellLayout(document.getElementById('shell'), { scheme: 'standard', budding: false });
  const inner = Fluxus.createCellLayout(document.getElementById('grid'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const before = window.watch();
  void Fluxus.layoutTransaction(() => document.body.classList.add('compact'));
  await Promise.resolve();
  const out = await window.sample(window.watch, 140);
  const done = Fluxus.layoutTransaction(() => document.body.classList.remove('compact'));
  await Promise.resolve();
  const home = await window.sample(window.watch, 1500);
  await done;
  const frames = [...out, ...home];
  const clean = window.leftovers('#shell');
  const settled = window.watch();
  outer.destroy();
  inner.destroy();
  return {
    left: window.off(out[out.length - 1].c4, before.c4),
    step: { c4: window.step(frames.map((f) => f.c4)), main: window.step(frames.map((f) => f.main)) },
    end: Math.max(window.off(settled.c4, before.c4), window.off(settled.main, before.main), window.off(settled.nav, before.nav)),
    clean,
  };
});
check('interrupted', 'hadLeft', results.back.left > 20);
check('interrupted', 'turnsBackWithoutJump', results.back.step.c4 < 80 && results.back.step.main < 40);
check('interrupted', 'endsWhereItStarted', results.back.end <= 1 && results.back.clean === 0);

/* ---- D: the scheme of one transition ---- */
results.scheme = await page.evaluate(async () => {
  const run = async (override) => {
    document.body.className = '';
    document.getElementById('app').innerHTML = `<div id="tiles"><div class="tile" data-fx-cell="a"></div><div class="tile" data-fx-cell="b"></div></div>`;
    let snapped = 0;
    const tiles = document.getElementById('tiles');
    // The layout is expressive: its own divisions take the slow neck.
    const layout = Fluxus.createCellLayout(tiles, { onSnap: () => (snapped = performance.now()) });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const start = performance.now();
    const mutate = () => {
      const born = document.createElement('div');
      born.className = 'tile';
      born.setAttribute('data-fx-cell', 'c');
      born.setAttribute('data-fx-from', 'b');
      tiles.appendChild(born);
    };
    await layout.to(mutate, override);
    layout.destroy();
    return Math.round(snapped - start);
  };
  return { own: await run(undefined), standard: await run({ scheme: 'standard' }), ownAgain: await run(undefined) };
});
// 380 ms against 220 ms (cells.ts PINCH_MS, PINCH_QUICK_MS), with room for a slow frame.
check('scheme', 'layoutsOwnIsExpressive', results.scheme.own > 330 && results.scheme.own < 520);
check('scheme', 'oneTransitionCanBeStandard', results.scheme.standard > 180 && results.scheme.standard < 320);
check('scheme', 'itDoesNotStick', results.scheme.ownAgain > 330);

/* ---- E: cells that are sticky or fixed. The fixed one is pinned to the bottom and aligned to the end: placed by its far edge. ---- */
results.pinned = await page.evaluate(async () => {
  document.body.className = '';
  document.getElementById('app').innerHTML = `<div id="page"><div id="bar" data-fx-cell="bar"></div><div class="block" data-fx-cell="one"></div><div class="block" data-fx-cell="two"></div><div class="block" data-fx-cell="three"></div><div id="dock" data-fx-cell="dock"></div></div>`;
  const layout = Fluxus.createCellLayout(document.getElementById('page'), { scheme: 'standard', budding: false, liquid: false });
  window.scrollTo(0, 260);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const read = () => ({ bar: window.box('#bar'), dock: window.box('#dock'), one: window.box('[data-fx-cell="one"]') });
  const before = read();
  void layout.to(() => document.body.classList.add('tall'));
  await Promise.resolve();
  const frames = await window.sample(read, 1300);
  const settled = read();
  const position = [getComputedStyle(document.getElementById('bar')).position, getComputedStyle(document.getElementById('dock')).position];
  const clean = window.leftovers('#page');
  layout.destroy();
  const natural = read();
  window.scrollTo(0, 0);
  return {
    before,
    natural,
    first: { bar: window.off(frames[0].bar, before.bar), dock: window.off(frames[0].dock, before.dock), one: window.off(frames[0].one, before.one) },
    step: { bar: window.step(frames.map((f) => f.bar)), dock: window.step(frames.map((f) => f.dock)), one: window.step(frames.map((f) => f.one)) },
    sizes: { bar: new Set(frames.map((f) => Math.round(f.bar[3]))).size, dock: new Set(frames.map((f) => Math.round(f.dock[3]))).size },
    end: { bar: window.off(settled.bar, natural.bar), dock: window.off(settled.dock, natural.dock), one: window.off(settled.one, natural.one) },
    position,
    clean,
  };
});
check('pinned', 'stickyStartsWhereItWas', results.pinned.first.bar <= 1);
check('pinned', 'fixedStartsWhereItWas', results.pinned.first.dock <= 1);
check('pinned', 'bothGrowWithoutJump', results.pinned.sizes.bar >= 5 && results.pinned.sizes.dock >= 5 && results.pinned.step.bar < 20 && results.pinned.step.dock < 20);
check('pinned', 'endInPlaceAndPinnedAgain', results.pinned.end.bar <= 1 && results.pinned.end.dock <= 1 && results.pinned.position.join() === 'sticky,fixed' && results.pinned.clean === 0);

/* ---- F: reduced motion, and a layout that goes away with the change ---- */
await page.emulateMedia({ reducedMotion: 'reduce' });
results.reduced = await page.evaluate(async () => {
  window.shell(false);
  const outer = Fluxus.createCellLayout(document.getElementById('shell'), { scheme: 'standard', budding: false });
  const inner = Fluxus.createCellLayout(document.getElementById('grid'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const done = Fluxus.layoutTransaction(() => document.body.classList.add('compact'));
  await Promise.resolve();
  const frames = await window.sample(() => window.box('[data-fx-cell="c4"]'), 300);
  await done;
  const clean = window.leftovers('#shell');
  outer.destroy();
  inner.destroy();
  return { distinct: new Set(frames.map((f) => f.join())).size, clean };
});
check('reduced', 'changesAtOnce', results.reduced.distinct === 1 && results.reduced.clean === 0);
await page.emulateMedia({ reducedMotion: 'no-preference' });
results.gone = await page.evaluate(async () => {
  window.shell(false);
  const outer = Fluxus.createCellLayout(document.getElementById('shell'), { scheme: 'standard', budding: false });
  const inner = Fluxus.createCellLayout(document.getElementById('grid'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // The change takes the region away: its layout is left out, the rest goes on.
  await Fluxus.layoutTransaction(() => {
    document.getElementById('grid').remove();
    document.body.classList.add('compact');
  });
  const clean = window.leftovers('#shell');
  const nav = window.box('[data-fx-cell="nav"]');
  outer.destroy();
  inner.destroy();
  return { clean, nav };
});
check('transaction', 'aRegionThatGoesAway', results.gone.clean === 0 && results.gone.nav[2] === 56);

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
