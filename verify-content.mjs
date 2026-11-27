// Headless check of the content pieces of v0.18 (SPEC §14.26): card, link card, data list with its rows, and empty state.
// Markup, names, contrast as painted, the keyboard, the size a finger can touch, and the motion frame by frame.
// Run `node build-content-docs.mjs` first (it builds the packages, the bundles and the page).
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
const SHEETS = ['card', 'data-list', 'empty', 'segmented'];
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
const built = Math.min(...['dist/markup.js', 'dist/react.js', 'dist-docs/ui.global.js', 'dist-docs/harness.global.js', 'css/styles.css'].map((f) => statSync(join(ui, f)).mtimeMs), statSync(join(root, 'docs/content.html')).mtimeMs);
if (built < Math.max(newest(join(ui, 'src')), newest(join(ui, 'scripts')), newest(join(root, 'packages/core/src')), statSync(join(root, 'build-content-docs.mjs')).mtimeMs, ...SHEETS.map((f) => statSync(join(ui, `css/${f}.css`)).mtimeMs))) {
  console.error('What is built is older than its sources: run `node build-content-docs.mjs` first.');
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
const own = esbuild.buildSync({
  entryPoints: [join(ui, 'src/react/content.tsx')],
  bundle: true,
  minify: true,
  format: 'esm',
  write: false,
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', '@fluxus-ui/core', '@fluxus-ui/core/*', '@fluxus-ui/react', '@fluxus-ui/react/*'],
}).outputFiles[0].text;
results.size = {
  ...Object.fromEntries(SHEETS.map((name) => [`${name}CssGzip`, gz(sheets[name])])),
  contentJsMinGzip: gz(own),
  markupJsGzip: gz(read('dist/markup.js')),
  reactJsGzip: gz(read('dist/react.js')),
  stylesCssGzip: gz(read('css/styles.css')),
};
check('budget', 'everySheetUnder1kB', SHEETS.every((name) => results.size[`${name}CssGzip`] <= 1024));
check('budget', 'linkCardAndDataListUnderHalfAkB', results.size.contentJsMinGzip <= 512);
// One component at a time, as the budget of SPEC §14.6 is read.
const piece = (name) =>
  gzipSync(
    esbuild.buildSync({ entryPoints: [join(ui, `src/react/${name}.tsx`)], bundle: true, minify: true, format: 'esm', write: false, jsx: 'automatic', external: ['react', 'react/jsx-runtime', '@fluxus-ui/core', '@fluxus-ui/core/*', '@fluxus-ui/react', '@fluxus-ui/react/*'] }).outputFiles[0].text,
    { level: 9 },
  ).length;
results.size.segmentedJsMinGzip = piece('segmented');
results.size.morphPanelJsMinGzip = piece('morph-panel');
check('budget', 'segmentedAndMorphPanelUnderHalfAkBEach', results.size.segmentedJsMinGzip <= 512 && results.size.morphPanelJsMinGzip <= 512);
const all = Object.values(sheets).join('\n');
check('contract', 'nothingLoopsAndTransitionsOnlyPaint', !/@keyframes|animation\s*:/.test(all) && [...all.matchAll(/transition:\s*([^;]+);/g)].flatMap((m) => m[1].split(',').map((t) => t.trim().split(/\s+/)[0])).every((p) => ['color', 'background-color', 'border-color'].includes(p)));
check('contract', 'noRowSelectsByPosition', !/:first-child|:last-child|:nth-child|:only-child/.test(all));
check('build', 'noImportantAndInOneSheet', !all.includes('!important') && ['fx-card', 'fx-data-list', 'fx-row', 'fx-empty'].every((c) => read('css/styles.css').includes(c)));
const imports = (file) => [...read(file).matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1]);
check('build', 'engineStaysLazyAndMarkupHasNoDirective', !imports('dist/react.js').some((i) => i === '@fluxus-ui/core' || i === '@fluxus-ui/core/cells' || i === '@fluxus-ui/react') && !read('dist/markup.js').includes('use client'));
const pkg = JSON.parse(read('package.json'));
check('build', 'entries', SHEETS.every((s) => `./${s}.css` in pkg.exports));

// The three pairs the list needs are in the contract, and both themes pass them.
{
  const theme = await import(pathToFileURL(join(ui, 'dist/theme.js')).href);
  const tokens = (file) => JSON.parse(read(`tokens/${file}`));
  const base = tokens('base.tokens.json');
  const oaf = tokens('themes/oaf.tokens.json');
  const pairs = theme.CONTRAST.map(([a, b]) => `${a}/${b}`);
  const reports = [theme.validateTheme(base), theme.validateTheme(base, oaf)];
  results.contract = { pairs: ['text.muted/surface.hover', 'text.default/card.bg', 'text.muted/card.bg'].map((p) => pairs.includes(p)), ok: reports.map((r) => r.ok && r.warnings.length === 0) };
  check('contract', 'newPairsCheckedAndBothThemesPass', results.contract.pairs.every(Boolean) && results.contract.ok.every(Boolean));
}

// Rendered on a server: what the pieces are before any script.
{
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  const M = await import(pathToFileURL(join(ui, 'dist/markup.js')).href);
  const R = await import(pathToFileURL(join(ui, 'dist/react.js')).href);
  const { Cell } = await import(pathToFileURL(realpathSync(join(ui, 'node_modules/@fluxus-ui/react/dist/markup.js'))).href);
  results.server = {
    card: html(h(M.Card, { id: 'k' }, 'x')),
    falsy: html(h(M.DataRow, { id: 'ep-3', title: 'Tres', lead: false, meta: false, actions: false })),
    falsyList: html(h(R.DataList, { label: 'Vacía', empty: false })),
    cell: html(h(Cell, { as: M.Card, id: 'c1' }, 'x')),
    empty: html(h(M.EmptyState, { title: 'Nada', icon: h('svg'), action: h('button', null, 'Crear') }, 'Explica')),
    row: html(h(M.DataRow, { id: 'ep-1', title: 'Uno', href: '/ep/1', meta: 'Revisar', current: true, actions: h('button', null, 'A') })),
    plain: html(h(M.DataRow, { id: 'ep-2', title: 'Dos', muted: true })),
    list: html(h(R.DataList, { label: 'Lista' }, h(M.DataRow, { id: 'ep-1', title: 'Uno', href: '/1' }))),
    none: html(h(R.DataList, { label: 'Lista', empty: h(M.EmptyState, { title: 'Nada' }) })),
    link: html(h(R.LinkCard, { href: '/s', current: true, pending: true }, 'S')),
    seg: html(h(R.Segmented, { label: 'Estado', 'data-fx-cell': 'f', items: [{ href: '/a', label: 'A', current: true }, { href: '/b', label: 'B', count: 3 }] })),
    morph: html(h(R.MorphPanel, { initial: 'one', as: 'section', className: 'k', render: (v) => h('p', null, v) })),
  };
  const s = results.server;
  check('server', 'cardIsASurfaceAndACellByComposition', s.card === '<div class="fx-card" id="k">x</div>' && s.cell === '<div class="fx-card" data-fx-cell="c1">x</div>');
  check('server', 'emptyState', s.empty.startsWith('<div class="fx-empty"><span class="fx-empty__icon" aria-hidden="true">') && s.empty.includes('<h3 class="fx-empty__title">Nada</h3>') && s.empty.includes('<div class="fx-empty__body">Explica</div>') && s.empty.includes('<div class="fx-empty__action"><button>Crear</button></div>'));
  check('server', 'rowIsACellWhoseTitleIsItsLink', s.row.startsWith('<li class="fx-row" data-fx-cell="ep-1">') && s.row.includes('<a href="/ep/1" class="fx-row__title fx-row__link" data-fx-part="title" aria-current="true">Uno</a>') && s.row.includes('<span class="fx-row__meta">Revisar</span><span class="fx-row__actions"><button>A</button></span></li>'));
  // `cond && <x/>` gives false: nothing, like React, not an empty slot (SPEC §14.34)
  check('server', 'falseIsNothing', s.falsy === '<li class="fx-row" data-fx-cell="ep-3"><span class="fx-row__title" data-fx-part="title">Tres</span></li>' && !s.falsyList.includes('<li'));
  check('server', 'rowWithoutALink', s.plain === '<li class="fx-row" data-fx-cell="ep-2" data-muted=""><span class="fx-row__title" data-fx-part="title">Dos</span></li>');
  check('server', 'listAndItsEmptyCell', /^<ul role="list" aria-label="Lista" class="fx-data-list"[^>]*><li class="fx-row"/.test(s.list) && /<li class="fx-data-list__empty" data-fx-cell="fx-empty[^"]+"><div class="fx-empty">/.test(s.none));
  check('server', 'segmentedIsANavOfLinks', s.seg === '<nav class="fx-segmented" aria-label="Estado" data-fx-cell="f"><ul class="fx-segmented__list" role="list"><li><a href="/a" class="fx-segmented__link" aria-current="page">A</a></li><li><a href="/b" class="fx-segmented__link">B<span class="fx-segmented__count">3</span></a></li></ul></nav>');
  check('server', 'morphPanelShowsItsFirstView', s.morph === '<section class="k"><p>one</p></section>');
  check('server', 'linkCard', /^<a href="\/s" class="fx-card" data-link="" aria-current="true" data-pending="" aria-busy="true">S<\/a>$/.test(s.link));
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
const open = async (url, options = {}) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 }, ...options });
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
const DOCS = pathToFileURL(join(root, 'docs/content.html')).href;

/* ---- A: names, the pointer and the keyboard ---- */
{
  const page = await open(DOCS);
  const waiting = page.getByRole('list', { name: 'Esperan de ti' });
  results.names = {
    lists: [await waiting.count(), await page.getByRole('list', { name: 'Listos' }).count()],
    items: await waiting.getByRole('listitem').count(),
    link: await waiting.getByRole('link', { name: 'Qué es un agujero negro', exact: true }).count(),
    buttons: await waiting.getByRole('button', { name: 'Aprobar' }).count(),
    cardLink: await page.getByRole('link', { name: /^Ciencia para curiosos/ }).getAttribute('aria-current'),
    emptyIcon: await page.evaluate(() => document.querySelector('#empty-card .fx-empty__icon').getAttribute('aria-hidden')),
  };
  const n = results.names;
  check('names', 'listsRowsAndTheirLinksNamedByTitle', n.lists.join() === '1,1' && n.items === 3 && n.link === 1 && n.buttons === 3);
  check('names', 'currentCardAndDecorativeIcon', n.cardLink === 'true' && n.emptyIcon === 'true');

  // The pointer: the link covers the row, the action is above it.
  results.pointer = await page.evaluate(() => {
    const row = window.cell('ep-1');
    const r = row.getBoundingClientRect();
    const meta = row.querySelector('.fx-row__meta').getBoundingClientRect();
    const action = row.querySelector('[data-approve]').getBoundingClientRect();
    const at = (x, y) => document.elementFromPoint(x, y);
    return {
      height: r.height,
      onMeta: at(meta.left + 4, meta.top + meta.height / 2).closest('a')?.textContent ?? null,
      onEdge: at(r.left + 4, r.top + r.height / 2).closest('a')?.textContent ?? null,
      onAction: at(action.left + action.width / 2, action.top + action.height / 2).closest('button')?.dataset.approve ?? null,
    };
  });
  const p = results.pointer;
  check('pointer', 'theLinkCoversTheRowAndTheActionIsAbove', p.height >= 44 && p.onMeta === 'Qué es un agujero negro' && p.onEdge === 'Qué es un agujero negro' && p.onAction === 'ep-1');

  // The keyboard: the link of a row, then its action; the ring goes round the row.
  await page.focus('#clear');
  await page.keyboard.press('Tab');
  const onLink = await page.evaluate(() => {
    const a = document.activeElement;
    const li = a.closest('.fx-row');
    return [a.textContent, getComputedStyle(li).outlineStyle, Math.round(parseFloat(getComputedStyle(li).outlineWidth))];
  });
  await page.keyboard.press('Enter');
  const followed = await page.evaluate(() => window.cell('ep-1').querySelector('a').getAttribute('aria-current'));
  await page.keyboard.press('Tab');
  const onAction = await page.evaluate(() => document.activeElement.dataset.approve ?? null);
  results.keys = { onLink, followed, onAction };
  check('keys', 'rowLinkWithItsRingThenItsAction', onLink[0] === 'Qué es un agujero negro' && onLink[1] === 'solid' && onLink[2] >= 2 && followed === 'true' && onAction === 'ep-1');

  /* ---- B: contrast as painted, light and dark ---- */
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.mouse.move(5, 5);
    await page.waitForTimeout(300);
    const still = await page.evaluate(() => {
      const cs = (el) => getComputedStyle(el);
      const list = document.getElementById('waiting');
      const row = window.cell('ep-3');
      const card = document.getElementById('card');
      const empty = document.querySelector('#done .fx-empty') ?? document.querySelector('#empty-card .fx-empty');
      const emptyBg = empty.closest('.fx-data-list, .fx-card');
      return {
        cardTitle: window.contrast(cs(card.querySelector('.fx-card__title')).color, cs(card).backgroundColor),
        cardBody: window.contrast(cs(card.querySelector('.fx-card__body')).color, cs(card).backgroundColor),
        rowTitle: window.contrast(cs(row.querySelector('.fx-row__title')).color, cs(list).backgroundColor),
        rowMeta: window.contrast(cs(row.querySelector('.fx-row__meta')).color, cs(list).backgroundColor),
        emptyTitle: window.contrast(cs(empty.querySelector('.fx-empty__title')).color, cs(emptyBg).backgroundColor),
        emptyBody: window.contrast(cs(empty.querySelector('.fx-empty__body')).color, cs(emptyBg).backgroundColor),
      };
    });
    const at = await page.evaluate(() => window.box(window.cell('ep-3').querySelector('.fx-row__meta')));
    await page.mouse.move(at[0] + 4, at[1] + at[3] / 2);
    await page.waitForTimeout(300);
    const hover = await page.evaluate(() => {
      const row = window.cell('ep-3');
      const cs = (el) => getComputedStyle(el);
      return { hoverTitle: window.contrast(cs(row.querySelector('.fx-row__title')).color, cs(row).backgroundColor), hoverMeta: window.contrast(cs(row.querySelector('.fx-row__meta')).color, cs(row).backgroundColor), painted: cs(row).backgroundColor };
    });
    results[`contrast-${scheme}`] = { ...still, ...hover };
    const c = results[`contrast-${scheme}`];
    check('contrast', scheme, Object.entries(c).every(([k, v]) => k === 'painted' || v >= 4.5) && c.painted !== 'rgba(0, 0, 0, 0)');
  }
  await page.emulateMedia({ colorScheme: 'light' });

  // The link card sinks under the finger and comes back.
  const press = await page.evaluate(async () => {
    const card = document.getElementById('lc-2');
    const r = card.getBoundingClientRect();
    const scale = () => new DOMMatrix(getComputedStyle(card).transform).a;
    card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 20, clientY: r.top + 20, pointerId: 1, isPrimary: true, button: 0 }));
    const down = await window.sample(scale, 300);
    card.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + 20, clientY: r.top + 20, pointerId: 1, isPrimary: true, button: 0 }));
    const up = await window.sample(scale, 700);
    return { least: Math.min(...down.map((f) => f.v)), end: up.at(-1).v };
  });
  results.press = press;
  check('linkCard', 'sinksAndComesBack', press.least < 0.99 && press.least >= 0.975 && Math.abs(press.end - 1) < 0.002);
  await page.close();
}

/* ---- C: a row goes to the other list; the empty state leaves, then comes ---- */
const travel = async (options, control = false) => {
  const page = await open(DOCS, options);
  const out = await page.evaluate(async (control) => {
    const look = () => ({ row: window.box(window.cell('ep-2')), done: window.box('#done'), empty: window.cell('done-empty') ? Number(getComputedStyle(window.cell('done-empty')).opacity) : null });
    const before = look();
    if (control) {
      window.cell('ep-2').remove();
      document.getElementById('done').querySelector('.fx-data-list__empty').remove();
      document.getElementById('done').prepend(document.createRange().createContextualFragment(window.cell('ep-1').outerHTML.replaceAll('ep-1', 'ep-2')).firstElementChild);
    } else document.querySelector('[data-approve="ep-2"]').click();
    const frames = await window.sample(look, 1100);
    const styled = Array.from(document.querySelectorAll('#lists .fx-row, #lists .fx-data-list__empty')).filter((el) => el.getAttribute('style')).length;
    return { before, frames, styled };
  }, control);
  if (control) {
    await page.close();
    return out;
  }
  // Then «Listos» is emptied: its empty state comes as a cell.
  out.clear = await page.evaluate(async () => {
    const look = () => ({ done: window.box('#done'), empty: window.cell('done-empty') ? Number(getComputedStyle(window.cell('done-empty')).opacity) : null });
    const before = look();
    document.getElementById('clear').click();
    const frames = await window.sample(look, 1100);
    return { before, frames, styled: Array.from(document.querySelectorAll('#lists .fx-row, #lists .fx-data-list__empty')).filter((el) => el.getAttribute('style')).length };
  });
  await page.close();
  return out;
};
{
  const sum = (t) => {
    const f = t.frames;
    const end = f.at(-1).v.row;
    const distance = Math.hypot(end[0] - t.before.row[0], end[1] - t.before.row[1]);
    const left = paced(f, (v) => v.row[0]);
    const top = paced(f, (v) => v.row[1]);
    return {
      distance: Math.round(distance),
      first: Math.round(Math.hypot(f[0].v.row[0] - t.before.row[0], f[0].v.row[1] - t.before.row[1]) * 10) / 10,
      between: between(f, (v) => v.row[0], t.before.row[0], end[0]),
      step: Math.max(left, top),
      doneHeights: between(f, (v) => v.done[3], t.before.done[3], f.at(-1).v.done[3]),
      styled: t.styled,
    };
  };
  const run = await travel();
  const reduced = await travel({ reducedMotion: 'reduce' });
  const control = await travel(undefined, true);
  results.travel = sum(run);
  results.travelReduced = sum(reduced);
  results.travelControl = sum(control);
  const t = results.travel;
  check('travel', 'theRowStartsWhereItWasAndTravelsToTheOtherList', t.distance > 200 && t.first <= Math.max(4, t.step * 1.5) && t.between >= 5 && t.step < t.distance * 0.1);
  check('travel', 'theOtherListChangesHeightOnASpringAndNothingStays', t.doneHeights >= 5 && t.styled === 0 && run.frames.at(-1).v.empty === null);
  check('travel', 'reducedMotionAtOnce', results.travelReduced.between === 0 && results.travelReduced.first > 200);
  check('travel', 'control_movedWithoutTheEngineItJumps', results.travelControl.first > 200 && results.travelControl.between === 0);
  const c = run.clear;
  const opacities = c.frames.map((fr) => fr.v.empty).filter((v) => v !== null);
  results.empty = { firstOpacity: opacities[0], fading: opacities.filter((v) => v > 0.02 && v < 0.98).length, last: opacities.at(-1), heights: between(c.frames, (v) => v.done[3], c.before.done[3], c.frames.at(-1).v.done[3]), styled: c.styled };
  const e = results.empty;
  check('empty', 'comesAsACellWhenTheLastRowLeaves', e.firstOpacity < 0.5 && e.fading >= 3 && e.last === 1 && e.heights >= 5 && e.styled === 0);
}

/* ---- E: segmented and the morph panel ---- */
{
  const page = await open(DOCS);
  results.segmented = await page.evaluate(async () => {
    const list = document.querySelector('#seg .fx-segmented__list');
    const mark = list.querySelector('[data-fx-indicator]');
    const box = (el) => el.getBoundingClientRect();
    const start = box(mark);
    const onCurrent = Math.abs(start.left - box(list.querySelector('[aria-current="page"]')).left) < 1;
    const target = list.querySelectorAll('a')[3];
    target.click();
    const frames = await window.sample(() => [box(mark).left, box(mark).width], 900);
    return { part: mark.getAttribute('data-fx-part'), hidden: mark.getAttribute('aria-hidden'), onCurrent, startLeft: start.left, endTarget: box(target).left, frames, current: target.getAttribute('aria-current'), height: box(list.querySelector('a')).height };
  });
  results.segmentedNames = { nav: await page.getByRole('navigation', { name: 'Estado' }).count(), links: await page.getByRole('navigation', { name: 'Estado' }).getByRole('link').count() };
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(200);
    results[`segmentedContrast-${scheme}`] = await page.evaluate(() => {
      const cs = (el) => getComputedStyle(el);
      const list = document.querySelector('#seg .fx-segmented__list');
      const mark = list.querySelector('[data-fx-indicator]');
      const current = list.querySelector('[aria-current="page"]');
      const other = list.querySelector('a:not([aria-current])');
      const page = cs(document.body).backgroundColor;
      return [window.contrast(cs(current).color, cs(mark).backgroundColor), window.contrast(cs(current.querySelector('.fx-segmented__count') ?? other.querySelector('.fx-segmented__count')).color, cs(mark).backgroundColor), window.contrast(cs(other).color, page)];
    });
  }
  await page.emulateMedia({ colorScheme: 'light' });
  results.morphPanel = await page.evaluate(async () => {
    const panel = document.getElementById('mp');
    const look = () => ({ h: panel.getBoundingClientRect().height, below: document.getElementById('mp-below').getBoundingClientRect().top });
    const before = look();
    panel.querySelector('[data-go="edit"]').click();
    const frames = await window.sample(look, 1000);
    await new Promise((r) => setTimeout(r, 800));
    return { before, frames, style: panel.getAttribute('style') ?? '', view: panel.querySelector('[data-view]').dataset.view };
  });
  await page.close();
  const g = results.segmented;
  const lefts = g.frames.map((f) => f.v[0]);
  g.between = lefts.filter((x) => Math.abs(x - g.startLeft) > 0.5 && Math.abs(x - g.endTarget) > 0.5).length;
  g.first = Math.round(Math.abs(lefts[0] - g.startLeft) * 10) / 10;
  g.stretched = Math.max(...g.frames.map((f) => f.v[1])) > g.frames[0].v[1] + 4;
  g.lands = Math.abs(lefts.at(-1) - g.endTarget) < 1;
  delete g.frames;
  check('segmented', 'aNamedMarkOnTheCurrentLink', g.part?.startsWith('seg-mark') && g.hidden === 'true' && g.onCurrent && results.segmentedNames.nav === 1 && results.segmentedNames.links === 4 && g.height >= 32);
  check('segmented', 'theMarkSlidesAndStretches', g.first <= 30 && g.between >= 5 && g.stretched && g.lands && g.current === 'page');
  check('segmented', 'contrast', [...results['segmentedContrast-light'], ...results['segmentedContrast-dark']].every((v) => v >= 4.5));
  const m = results.morphPanel;
  const hs = m.frames.map((f) => f.v.h);
  m.between = hs.filter((x) => Math.abs(x - m.before.h) > 0.5 && Math.abs(x - hs.at(-1)) > 0.5).length;
  m.follows = m.frames.every((f) => Math.abs(f.v.below - m.before.below - (f.v.h - m.before.h)) <= 1);
  m.grew = hs.at(-1) - m.before.h;
  delete m.frames;
  check('morphPanel', 'takesTheSizeOfTheNewViewOnASpring', m.between >= 5 && m.follows && m.grew > 40 && m.style === '' && m.view === 'edit');
}

/* ---- D: React 18 in StrictMode ---- */
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  await throttle(page);
  page.on('pageerror', (e) => errors.push(`react pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`react console: ${m.text()}`);
  });
  await page.setContent(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>${read('css/styles.css')}</style></head><body><div id="root"></div><div id="views"></div></body></html>`);
  await page.evaluate(helpers);
  // FX_HARNESS: the same harness bundled with another React (the suite was run so with React 19).
  await page.addScriptTag({ content: process.env.FX_HARNESS ? readFileSync(process.env.FX_HARNESS, 'utf8') : read('dist-docs/harness.global.js') });
  await page.evaluate(() => {
    window.log = FluxusHarness.mountContent(document.getElementById('root'));
  });
  await page.waitForTimeout(600);
  results.react = await page.evaluate(() => ({
    cell: document.querySelector('.r-card').getAttribute('data-fx-cell'),
    router: [document.getElementById('r-router-card').hasAttribute('data-router'), document.getElementById('r-router-card').getAttribute('aria-current')],
    rows: document.querySelectorAll('#r-waiting > .fx-row').length,
    empty: document.querySelectorAll('#r-done > .fx-data-list__empty').length,
  }));
  results.react.press = await page.evaluate(async () => {
    const card = document.querySelector('.r-card');
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 10, clientY: r.top + 10, pointerId: 1, isPrimary: true, button: 0 }));
    const down = await window.sample(() => new DOMMatrix(getComputedStyle(card).transform).a, 250);
    card.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + 10, clientY: r.top + 10, pointerId: 1, isPrimary: true, button: 0 }));
    await new Promise((d) => setTimeout(d, 700));
    return Math.min(...down.map((f) => f.v));
  });
  results.react.move = await page.evaluate(async () => {
    const before = window.box(window.cell('r-b'));
    document.getElementById('r-approve-b').click();
    const frames = await window.sample(() => window.box(window.cell('r-b')), 1100);
    return { before, first: frames[0].v, frames: frames.map((f) => ({ at: f.at, v: f.v })), between: frames.filter((f) => Math.abs(f.v[0] - before[0]) > 0.5 && Math.abs(f.v[0] - frames.at(-1).v[0]) > 0.5).length, end: frames.at(-1).v, inDone: !!document.querySelector('#r-done > [data-fx-cell="r-b"]'), emptyGone: !document.querySelector('#r-done > .fx-data-list__empty:not([data-fx-ghost])') };
  });
  // The last rows leave: the empty state comes.
  await page.click('#r-approve-a');
  await page.waitForTimeout(900);
  results.react.last = await page.evaluate(async () => {
    document.getElementById('r-approve-c').click();
    const frames = await window.sample(() => {
      const e = document.querySelector('#r-waiting > .fx-data-list__empty:not([data-fx-ghost])');
      return e ? Number(getComputedStyle(e).opacity) : null;
    }, 1000);
    const seen = frames.map((f) => f.v).filter((v) => v !== null);
    return { first: seen[0], fading: seen.filter((v) => v > 0.02 && v < 0.98).length, last: seen.at(-1) };
  });
  results.react.log = await page.evaluate(() => window.log.slice());
  // Segmented and the morph panel.
  await page.evaluate(() => {
    window.viewsLog = FluxusHarness.mountViews(document.getElementById('views'));
  });
  await page.waitForTimeout(500);
  results.react.views = await page.evaluate(async () => {
    const list = document.querySelector('#r-seg .fx-segmented__list');
    const marks = list.querySelectorAll('[data-fx-indicator]').length;
    const router = list.querySelector('a').hasAttribute('data-router');
    const mark = list.querySelector('[data-fx-indicator]');
    const from = mark.getBoundingClientRect().left;
    document.getElementById('r-seg-c').click();
    const frames = await window.sample(() => mark.getBoundingClientRect().left, 800);
    const to = list.querySelectorAll('a')[2].getBoundingClientRect().left;
    const between = frames.filter((f) => Math.abs(f.v - from) > 0.5 && Math.abs(f.v - to) > 0.5).length;
    const grow = async (id, go) => {
      const el = document.getElementById(id);
      const before = el.getBoundingClientRect().height;
      document.getElementById(go).click();
      const hs = await window.sample(() => el.getBoundingClientRect().height, 900);
      return { before, between: hs.filter((f) => Math.abs(f.v - before) > 0.5 && Math.abs(f.v - hs.at(-1).v) > 0.5).length, end: hs.at(-1).v, tag: el.tagName };
    };
    return { marks, router, cell: document.getElementById('r-seg').getAttribute('data-fx-cell'), between, free: await grow('r-free', 'r-free-go'), ctl: await grow('r-ctl', 'r-ctl-go'), log: window.viewsLog.slice() };
  });
  await page.close();
  const r = results.react;
  const v = r.views;
  check('react', 'segmentedOneMarkThatSlides', v.marks === 1 && v.router && v.cell === 'r-seg-cell' && v.between >= 5);
  check('react', 'morphPanelFreeAndControlled', v.free.between >= 5 && v.free.end > 110 && v.ctl.between >= 5 && v.ctl.tag === 'SECTION' && v.log.join() === 'view:two');
  r.move.step = Math.max(paced(r.move.frames, (v) => v[0]), paced(r.move.frames, (v) => v[1]));
  delete r.move.frames;
  check('react', 'cardAsACellAndARouterLink', r.cell === 'r-card' && r.router.join() === 'true,true' && r.rows === 3 && r.empty === 1 && r.press < 0.99);
  check('react', 'aRowTravelsToTheOtherList', r.move.inDone && r.move.emptyGone && Math.hypot(r.move.first[0] - r.move.before[0], r.move.first[1] - r.move.before[1]) <= Math.max(4, r.move.step * 1.5) && r.move.between >= 5 && Math.abs(r.move.end[0] - r.move.before[0]) > 200);
  check('react', 'theEmptyStateComesWhenTheLastRowLeaves', r.last.first < 0.5 && r.last.fading >= 3 && r.last.last === 1 && r.log.join() === 'approve:b,approve:a,approve:c');
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
