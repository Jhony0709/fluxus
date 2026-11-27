// Headless check of v0.13 (SPEC §13): regions, scroll of an ancestor, width, version.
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
#stage{display:grid;grid-template-columns:repeat(12,1fr);gap:12px;padding:16px;width:900px}
#stage>*{grid-column:1/-1}
.block{background:#1c1c1c;border-radius:10px;padding:8px}
.half{grid-column:span 6 !important}
.region{display:grid;gap:6px}
.row{background:#2a2a2a;border-radius:6px;padding:10px;height:40px}
.card{background:#333;border-radius:10px;padding:16px;height:120px}
#scroller{height:300px;overflow:auto;margin-top:8px}
#wide{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;width:800px;padding:10px}
#wide>div{height:60px;background:#2a2a2a;border-radius:8px}
</style></head><body><div id="app"></div><script>${bundle}</script></body></html>`;

const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);
const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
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

// Samples a function of the page on every frame for `ms`.
await page.setContent(html);
await page.evaluate(() => {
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
  window.box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  };
  window.make = (tag, attrs, html) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (html) el.innerHTML = html;
    return el;
  };
  window.clean = (root) =>
    [...root.querySelectorAll('[data-fx-cell]')].filter((c) => c.style.position || c.style.left || c.style.width).length +
    root.querySelectorAll('[data-fx-ghost]').length;
});

const near = (a, b, tol = 3) => a && b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= tol);

/* ---- A: a row leaves a region and becomes a block of the stage ---- */
results.nestedToTop = await page.evaluate(async () => {
  const app = document.getElementById('app');
  app.innerHTML = `<div id="stage">
    <div class="block" data-fx-cell="lista"><div class="region" id="lista">
      <div class="row" data-fx-cell="r1"><b data-fx-part="title">Uno</b></div>
      <div class="row" data-fx-cell="r2"><b data-fx-part="title">Dos</b></div>
      <div class="row" data-fx-cell="r3"><b data-fx-part="title">Tres</b></div>
    </div></div></div>`;
  const stage = Fluxus.createCellLayout(document.getElementById('stage'), { scheme: 'standard', budding: false });
  const region = Fluxus.createCellLayout(document.getElementById('lista'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(r));
  const was = box(document.querySelector('[data-fx-cell="r2"]'));
  // React's order: every snapshot before the DOM changes, the child plays before its parent.
  stage.snapshot();
  region.snapshot();
  document.querySelector('[data-fx-cell="r2"]').remove();
  document.getElementById('stage').appendChild(make('div', { class: 'card', 'data-fx-cell': 'r2' }, '<h2 data-fx-part="title">Dos</h2><p>Ficha</p>'));
  void region.play();
  void stage.play();
  const regionGhostsNow = document.querySelectorAll('#lista > [data-fx-ghost]').length;
  await Promise.resolve();
  await Promise.resolve();
  const regionGhostsAfterSweep = document.querySelectorAll('#lista > [data-fx-ghost][data-fx-was="r2"]').length;
  const frames = await sample(() => ({
    r2: box(document.querySelector('#stage > [data-fx-cell="r2"]')),
    ghosts: document.querySelectorAll('[data-fx-ghost]').length,
  }), 1300);
  const end = box(document.querySelector('#stage > [data-fx-cell="r2"]'));
  const out = { was, first: frames[0].r2, mid: frames[Math.floor(frames.length / 4)].r2, end, regionGhostsNow, regionGhostsAfterSweep, clean: clean(document.getElementById('stage')) };
  stage.destroy();
  region.destroy();
  return out;
});
check('regions', 'nestedStartsWhereItWas', near(results.nestedToTop.first, results.nestedToTop.was));
check('regions', 'nestedTravels', results.nestedToTop.mid && !near(results.nestedToTop.mid, results.nestedToTop.end) && !near(results.nestedToTop.mid, results.nestedToTop.was));
check('regions', 'sourceDoesNotSayGoodbye', results.nestedToTop.regionGhostsAfterSweep === 0);
check('regions', 'nestedCleanAtEnd', results.nestedToTop.clean === 0);

/* ---- B: a block of the stage goes into a region that appears with the change ---- */
results.topToNested = await page.evaluate(async () => {
  const app = document.getElementById('app');
  app.innerHTML = `<div id="stage">
    <div class="block" data-fx-cell="cabecera" style="height:60px">Cabecera</div>
    <div class="card" data-fx-cell="r2"><h2 data-fx-part="title">Dos</h2></div>
    </div>`;
  const stage = Fluxus.createCellLayout(document.getElementById('stage'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(r));
  const was = box(document.querySelector('[data-fx-cell="r2"]'));
  stage.snapshot();
  document.querySelector('[data-fx-cell="r2"]').remove();
  const col = make('div', { class: 'block half', 'data-fx-cell': 'columna' },
    '<div class="region" id="col"><div class="row" data-fx-cell="r1">Uno</div><div class="row" data-fx-cell="r2"><b data-fx-part="title">Dos</b></div></div>');
  document.getElementById('stage').appendChild(col);
  // The region is new: it adopts before its parent plays, as a mount effect does.
  const region = Fluxus.createCellLayout(document.getElementById('col'), { scheme: 'standard', budding: false });
  void region.adopt();
  void stage.play();
  await Promise.resolve();
  await Promise.resolve();
  const r2 = () => document.querySelector('#col > [data-fx-cell="r2"]');
  const opacityChain = (el) => {
    let o = 1;
    for (let n = el; n; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
    return o;
  };
  const frames = await sample(() => ({ r2: box(r2()), opacity: opacityChain(r2()) }), 1300);
  const end = box(r2());
  const out = {
    was,
    first: frames[0].r2,
    mid: frames[Math.floor(frames.length / 4)].r2,
    end,
    minOpacity: Math.min(...frames.map((f) => f.opacity)),
    r1Faded: document.querySelector('#col > [data-fx-cell="r1"]') !== null,
    stageGhostR2: document.querySelectorAll('#stage > [data-fx-ghost][data-fx-was="r2"]').length,
    clean: clean(document.getElementById('stage')),
  };
  stage.destroy();
  region.destroy();
  return out;
});
check('regions', 'adoptStartsWhereItWas', near(results.topToNested.first, results.topToNested.was));
check('regions', 'adoptTravels', results.topToNested.mid && !near(results.topToNested.mid, results.topToNested.end) && !near(results.topToNested.mid, results.topToNested.was));
check('regions', 'arrivalNotHiddenByEnteringBlock', results.topToNested.minOpacity > 0.99);
check('regions', 'adoptCleanAtEnd', results.topToNested.clean === 0 && results.topToNested.stageGhostR2 === 0);

/* ---- C: a block that leaves carries a cell that stays on screen elsewhere ---- */
results.leavingBlock = await page.evaluate(async () => {
  const app = document.getElementById('app');
  app.innerHTML = `<div id="stage">
    <div class="block" data-fx-cell="lista"><div class="region">
      <div class="row" data-fx-cell="r1">Uno</div><div class="row" data-fx-cell="r3">Tres</div>
    </div></div></div>`;
  const stage = Fluxus.createCellLayout(document.getElementById('stage'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(r));
  const was = box(document.querySelector('[data-fx-cell="r3"]'));
  stage.snapshot();
  document.querySelector('[data-fx-cell="lista"]').remove();
  document.getElementById('stage').appendChild(make('div', { class: 'card', 'data-fx-cell': 'r3' }, '<h2>Tres</h2>'));
  void stage.play();
  await Promise.resolve();
  await Promise.resolve();
  const ghost = document.querySelector('#stage > [data-fx-ghost][data-fx-was="lista"]');
  const out = {
    was,
    first: box(document.querySelector('#stage > [data-fx-cell="r3"]')),
    ghost: !!ghost,
    copyHidden: ghost ? getComputedStyle(ghost.querySelector('[data-fx-cell="r3"]')).visibility === 'hidden' : null,
    copyOtherShown: ghost ? getComputedStyle(ghost.querySelector('[data-fx-cell="r1"]')).visibility !== 'hidden' : null,
  };
  await sample(() => 0, 1200);
  out.clean = clean(document.getElementById('stage'));
  stage.destroy();
  return out;
});
check('regions', 'leavingBlockStillLeaves', results.leavingBlock.ghost && results.leavingBlock.copyOtherShown);
check('regions', 'copyHidesWhatStays', results.leavingBlock.copyHidden === true);
check('regions', 'fromInsideLeavingBlock', near(results.leavingBlock.first, results.leavingBlock.was));

/* ---- D: an ancestor with its own scroll is reset by the change ---- */
results.scroll = await page.evaluate(async () => {
  const app = document.getElementById('app');
  const rows = Array.from({ length: 12 }, (_, i) => `<div class="row" data-fx-cell="s${i}">Fila ${i}</div>`).join('');
  app.innerHTML = `<div id="scroller"><div class="region" id="list">${rows}</div></div>`;
  const list = Fluxus.createCellLayout(document.getElementById('list'), { scheme: 'standard', budding: false });
  const scroller = document.getElementById('scroller');
  scroller.scrollTop = 200;
  await new Promise((r) => requestAnimationFrame(r));
  const was = box(document.querySelector('[data-fx-cell="s6"]'));
  list.snapshot();
  // Like a navigation: the content changes and the scroll goes back to the top.
  const l = document.getElementById('list');
  l.insertBefore(l.querySelector('[data-fx-cell="s6"]'), l.firstChild);
  scroller.scrollTop = 0;
  void list.play();
  const frames = await sample(() => box(document.querySelector('[data-fx-cell="s6"]')), 1200);
  const out = { was, first: frames[0], end: frames[frames.length - 1], clean: clean(l) };
  list.destroy();
  return out;
});
check('scroll', 'startsWhereItWasOnScreen', near(results.scroll.first, results.scroll.was));
check('scroll', 'endsInPlace', results.scroll.end && results.scroll.end.y < results.scroll.was.y);
check('scroll', 'cleanAtEnd', results.scroll.clean === 0);

/* ---- E: the container changes width with no render ---- */
results.width = await page.evaluate(async () => {
  const app = document.getElementById('app');
  app.innerHTML = `<div id="wide">${Array.from({ length: 8 }, (_, i) => `<div data-fx-cell="w${i}"></div>`).join('')}</div>`;
  const wide = document.getElementById('wide');
  const layout = Fluxus.createCellLayout(wide, { scheme: 'standard', budding: false });
  await new Promise((r) => setTimeout(r, 100));
  const was = box(wide.querySelector('[data-fx-cell="w4"]'));
  wide.style.width = '420px';
  const frames = await sample(() => ({ w4: box(wide.querySelector('[data-fx-cell="w4"]')), staged: wide.querySelector('[data-fx-cell="w4"]').style.position === 'absolute' }), 1300);
  const settled = box(wide.querySelector('[data-fx-cell="w4"]'));
  // And back, a second time: the layout at rest was remembered again after the first.
  wide.style.width = '800px';
  const back = await sample(() => wide.querySelector('[data-fx-cell="w4"]').style.position === 'absolute', 1300);
  const out = {
    was,
    first: frames.find((f) => f.staged)?.w4 ?? null,
    stagedFrames: frames.filter((f) => f.staged).length,
    settled,
    backStaged: back.filter(Boolean).length,
    clean: clean(wide),
  };
  layout.destroy();
  return out;
});
check('width', 'animates', results.width.stagedFrames > 5);
check('width', 'startsWhereItWas', near(results.width.first, results.width.was, 20));
check('width', 'animatesAgain', results.width.backStaged > 5);
check('width', 'cleanAtEnd', results.width.clean === 0);

/* ---- F: same node, another version ---- */
const versionRun = (bump) =>
  page.evaluate(async (bump) => {
    const app = document.getElementById('app');
    app.innerHTML = `<div id="stage"><div class="card" data-fx-cell="detalle" data-fx-version="a"><h2 data-fx-part="title">Alfa</h2><p>Uno</p></div></div>`;
    const stage = Fluxus.createCellLayout(document.getElementById('stage'), { scheme: 'standard', budding: false });
    await new Promise((r) => requestAnimationFrame(r));
    const cell = document.querySelector('[data-fx-cell="detalle"]');
    stage.snapshot();
    cell.innerHTML = '<h2 data-fx-part="title">Beta</h2><p>Dos</p>';
    if (bump) cell.setAttribute('data-fx-version', 'b');
    void stage.play();
    const frames = await sample(() => ({
      ghosts: document.querySelectorAll('#stage > [data-fx-ghost]').length,
      ghostText: document.querySelector('#stage > [data-fx-ghost]')?.textContent ?? '',
      faded: cell.querySelector('p').getAnimations().length,
    }), 1400);
    const out = {
      ghostFrames: frames.filter((f) => f.ghosts > 0).length,
      ghostText: frames.find((f) => f.ghosts > 0)?.ghostText ?? '',
      fadedIn: frames.some((f) => f.faded > 0),
      clean: clean(document.getElementById('stage')),
    };
    stage.destroy();
    return out;
  }, bump);
results.version = await versionRun(true);
results.versionControl = await versionRun(false);
check('version', 'oldContentDissolves', results.version.ghostFrames > 3 && results.version.ghostText.includes('Uno'));
check('version', 'newContentCondenses', results.version.fadedIn);
check('version', 'cleanAtEnd', results.version.clean === 0);
check('version', 'withoutVersionUnchanged', results.versionControl.ghostFrames === 0);

/* ---- G: a new block is born from a cell nested in another block ---- */
results.bornFar = await page.evaluate(async () => {
  const app = document.getElementById('app');
  app.innerHTML = `<div id="stage">
    <div class="block" data-fx-cell="lista"><div class="region">
      <div class="row" data-fx-cell="r1">Uno</div><div class="row" data-fx-cell="r2">Dos</div>
    </div></div></div>`;
  const stage = Fluxus.createCellLayout(document.getElementById('stage'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(r));
  const row = box(document.querySelector('[data-fx-cell="r2"]'));
  stage.snapshot();
  document.querySelector('[data-fx-cell="lista"]').classList.add('half');
  document.getElementById('stage').appendChild(make('div', { class: 'card half', 'data-fx-cell': 'detalle', 'data-fx-from': 'r2' }, '<h2>Dos</h2><p>Detalle</p>'));
  void stage.play();
  const frames = await sample(() => ({
    d: box(document.querySelector('[data-fx-cell="detalle"]')),
    fading: [...document.querySelectorAll('[data-fx-cell="detalle"] > *')].some((k) => k.getAnimations().length > 0),
  }), 1300);
  const out = { row, first: frames[0].d, end: frames[frames.length - 1].d, condenses: frames.some((f) => f.fading), clean: clean(document.getElementById('stage')) };
  stage.destroy();
  return out;
});
check('regions', 'bornFromNestedCell', results.bornFar.first && Math.abs(results.bornFar.first.y - results.bornFar.row.y) <= 3 && Math.abs(results.bornFar.first.h - results.bornFar.row.h) <= 34);
check('regions', 'bornContentCondenses', results.bornFar.condenses);
check('regions', 'bornCleanAtEnd', results.bornFar.clean === 0);

/* ---- H: the region it arrives in is inside a block that is itself moving ---- */
results.movingRegion = await page.evaluate(async () => {
  const app = document.getElementById('app');
  app.innerHTML = `<div id="stage">
    <div class="block" data-fx-cell="cabecera" style="height:60px">Cabecera</div>
    <div class="card" data-fx-cell="r2"><h2>Dos</h2></div>
    </div>`;
  const stage = Fluxus.createCellLayout(document.getElementById('stage'), { scheme: 'standard', budding: false, liquid: false });
  await new Promise((r) => requestAnimationFrame(r));
  const was = box(document.querySelector('[data-fx-cell="r2"]'));
  stage.snapshot();
  document.querySelector('[data-fx-cell="r2"]').remove();
  // The new block is born from the header: on its first frame it is where the header is, not where it ends
  const col = make('div', { class: 'block half', 'data-fx-cell': 'columna', 'data-fx-from': 'cabecera', style: 'margin-left:auto' },
    '<div class="region" id="col"><div class="row" data-fx-cell="r1">Uno</div><div class="row" data-fx-cell="r2">Dos</div></div>');
  col.style.gridColumn = '7 / span 6';
  document.getElementById('stage').appendChild(col);
  const region = Fluxus.createCellLayout(document.getElementById('col'), { scheme: 'standard', budding: false });
  void region.adopt();
  void stage.play();
  // What the first painted frame shows
  // After the first paint: a task queued from the frame runs once the frame is on screen
  const first = await new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(box(document.querySelector('#col > [data-fx-cell="r2"]'))), 0)));
  await sample(() => 0, 1300);
  const out = { was, first, clean: clean(document.getElementById('stage')) };
  stage.destroy();
  region.destroy();
  return out;
});
// One spring tick may have run before the first paint: position close, size on its way
check('regions', 'movingRegionFirstFrame', results.movingRegion.first && Math.abs(results.movingRegion.first.x - results.movingRegion.was.x) <= 6 && Math.abs(results.movingRegion.first.y - results.movingRegion.was.y) <= 6);
check('regions', 'movingRegionClean', results.movingRegion.clean === 0);

/* ---- I: a region renders again on its own while the cell around it is still in flight (SPEC §14.31) ---- */
const inFlight = (alone) =>
  page.evaluate(async (alone) => {
    const app = document.getElementById('app');
    const rows = [1, 2].map((n) => `<div class="row" data-fx-cell="ep-${n}">Episodio ${n}</div>`).join('');
    app.innerHTML = `<div id="stage" style="grid-template-columns:repeat(4,1fr)"><div class="block" data-fx-cell="lista" style="grid-column:1/-1"><div id="carriles">
      <div class="block" data-fx-cell="carril-a"><b>Carril</b><div class="region" id="filas">${rows}</div></div></div></div></div>`;
    const opts = { scheme: 'standard', budding: false };
    const stage = Fluxus.createCellLayout(document.getElementById('stage'), opts);
    const lanes = Fluxus.createCellLayout(document.getElementById('carriles'), opts);
    const list = Fluxus.createCellLayout(document.getElementById('filas'), opts);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const was = box(document.querySelector('[data-fx-cell="ep-1"]'));
    stage.snapshot();
    lanes.snapshot();
    list.snapshot();
    document.getElementById('stage').innerHTML = `<div class="block" data-fx-cell="carril-a" style="grid-column:auto"><b>Carril</b><div class="region" id="col">${[1, 2]
      .map((n) => `<div class="card" data-fx-cell="ep-${n}">Episodio ${n}</div>`)
      .join('')}</div></div>`;
    list.destroy();
    lanes.destroy();
    const region = Fluxus.createCellLayout(document.getElementById('col'), opts);
    void region.adopt();
    void stage.play();
    // One frame later something inside renders again: only the region, or the whole page.
    await new Promise((r) => requestAnimationFrame(r));
    if (!alone) stage.snapshot();
    region.snapshot();
    void region.play();
    if (!alone) void stage.play();
    const frames = await sample(() => box(document.querySelector('#col > [data-fx-cell="ep-1"]')).w, 1500);
    const end = box(document.querySelector('#col > [data-fx-cell="ep-1"]'));
    const out = { was, end, frames, clean: clean(document.getElementById('stage')) };
    region.destroy();
    stage.destroy();
    return out;
  }, alone);
results.inFlight = await inFlight(true);
results.inFlightAll = await inFlight(false);
for (const [name, run] of [['inFlightAlone', results.inFlight], ['inFlightAll', results.inFlightAll]]) {
  const steps = run.frames.slice(1).map((w, i) => Math.abs(w - run.frames[i]));
  // It narrows the whole way to where it ends: never wider than it was, never a jump at the end.
  check('regions', `${name}NarrowsToTheEnd`, run.frames.every((w, i) => i === 0 || w <= run.frames[i - 1] + 3) && Math.abs(run.frames.at(-1) - run.end.w) <= 2);
  check('regions', `${name}NoJump`, Math.max(...steps) < 200);
  // Halfway it is already closer to where it ends than to where it was.
  check('regions', `${name}HeadsForTheEnd`, run.frames[Math.floor(run.frames.length / 3)] < (run.was.w + run.end.w) / 2);
  check('regions', `${name}Clean`, run.clean === 0);
}

/* ---- J: a mark that slides inside a cell in transition keeps the width it slid to (SPEC §14.32) ---- */
results.markWidth = await page.evaluate(async () => {
  const app = document.getElementById('app');
  app.innerHTML = `<div id="stage"><div class="block" data-fx-cell="filtros" style="display:flex;gap:24px">
    <div id="estado" style="width:300px">Estado</div>
    <ul id="vista" style="display:flex;gap:4px;list-style:none;margin:0;padding:0">
      <li><a href="#" id="corto" aria-current="page" style="display:inline-block;padding:8px 12px">Lista</a></li>
      <li><a href="#" id="largo" style="display:inline-block;padding:8px 12px">Tablero de todo</a></li>
    </ul></div></div>`;
  const ul = document.getElementById('vista');
  const mark = make('span', { 'data-fx-indicator': '', 'data-fx-part': 'marca' });
  ul.prepend(mark);
  const indicator = Fluxus.attachIndicator(ul, { indicator: mark });
  const stage = Fluxus.createCellLayout(document.getElementById('stage'), { scheme: 'standard', budding: false });
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // One render: the other filter goes and the current link changes.
  stage.snapshot();
  document.getElementById('estado').remove();
  document.getElementById('corto').removeAttribute('aria-current');
  document.getElementById('largo').setAttribute('aria-current', 'page');
  void stage.play();
  await sample(() => 0, 1600);
  const out = { mark: box(mark), link: box(document.getElementById('largo')), clean: clean(document.getElementById('stage')) };
  indicator.destroy();
  stage.destroy();
  return out;
});
check('regions', 'markEndsOnTheNewLink', Math.abs(results.markWidth.mark.w - results.markWidth.link.w) <= 1 && Math.abs(results.markWidth.mark.x - results.markWidth.link.x) <= 1);
check('regions', 'markClean', results.markWidth.clean === 0);

/* ---- K: the active item changes size on its own (a font arrives): the mark follows it (SPEC §14.33) ---- */
results.markGrows = await page.evaluate(async () => {
  const app = document.getElementById('app');
  app.innerHTML = `<ul id="vista" style="display:flex;gap:4px;list-style:none;margin:0;padding:16px">
      <li><a href="#" id="uno" aria-current="page" style="display:inline-block;padding:8px 12px">Lista</a></li>
      <li><a href="#" style="display:inline-block;padding:8px 12px">Tablero</a></li></ul>`;
  const ul = document.getElementById('vista');
  const indicator = Fluxus.attachIndicator(ul, {});
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const link = document.getElementById('uno');
  link.style.letterSpacing = '6px';
  await new Promise((r) => setTimeout(r, 400));
  const mark = ul.querySelector('[data-fx-indicator]');
  const out = { mark: box(mark), link: box(link) };
  indicator.destroy();
  return out;
});
check('indicator', 'followsItsItemSize', Math.abs(results.markGrows.mark.w - results.markGrows.link.w) <= 1);

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
