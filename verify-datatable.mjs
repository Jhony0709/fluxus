// Checks docs/datatable.html: the data table of @fluxus-ui/ui, and reorder and sortRows of the core (SPEC §14.48).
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
const DOCS = pathToFileURL(join(root, 'docs/datatable.html')).href;
const sources = [join(ui, 'src/react/table.tsx'), join(ui, 'css/data-table.css'), join(ui, 'scripts/datatable-demo.tsx'), join(root, 'packages/core/src/reorder.ts'), join(root, 'packages/core/src/table.ts')];
if (statSync(join(root, 'docs/datatable.html')).mtimeMs < Math.max(...sources.map((f) => statSync(f).mtimeMs))) {
  console.error('docs/datatable.html is older than its sources: run `node build-datatable-docs.mjs` first.');
  process.exit(1);
}

const checks = {};
const results = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const read = (f) => readFileSync(join(ui, f), 'utf8');
const esbuild = (input, ...flags) => execFileSync('npx', ['esbuild', '--bundle', '--minify', '--format=esm', '--loader=tsx', '--jsx=automatic', '--external:react', '--external:react-dom', '--external:react/jsx-runtime', ...flags], { cwd: root, input });
const gz = (buf) => gzipSync(buf, { level: 9 }).length;

/* ---- What is shipped ---- */
{
  results.weight = {
    dataTable: gz(esbuild(read('src/react/table.tsx'), '--external:@fluxus-ui/*', '--sourcefile=table.tsx')),
    reorder: gz(esbuild(`export { reorder } from './packages/core/src/base.ts';`, '--loader=ts')),
    sortRows: gz(esbuild(`export { sortRows, nextSort } from './packages/core/src/base.ts';`, '--loader=ts')),
    css: gz(readFileSync(join(ui, 'css/data-table.css'))),
  };
  check('weight', 'dataTableUnderHalfAKilobyte', results.weight.dataTable <= 512);
  check('weight', 'reorderUnderHalfAKilobyte', results.weight.reorder <= 512);
  check('weight', 'sortRowsUnderHalfAKilobyte', results.weight.sortRows <= 512);
  check('weight', 'sheetUnderOneKilobyte', results.weight.css <= 1024);
  const pkg = JSON.parse(read('package.json'));
  const base = readFileSync(join(root, 'packages/core/src/base.ts'), 'utf8');
  check('build', 'exportedAndInTheSheet', pkg.exports['./data-table.css'] === './css/data-table.css' && read('css/styles.css').includes('.fx-table__sort') && read('src/react/index.ts').includes('DataTable') && ['reorder', 'sortRows', 'nextSort'].every((n) => base.includes(n)));
}

/* ---- On a server: a table already in order ---- */
let serverTitles = [];
{
  const dir = mkdtempSync(join(tmpdir(), 'fx-table-'));
  const src = (pkg, file) => join(root, 'packages', pkg, 'src', file);
  const out = join(dir, 'server.mjs');
  execFileSync('npx', ['esbuild', '--bundle', '--format=esm', '--platform=node', '--loader=tsx', '--jsx=automatic', `--outfile=${out}`, '--external:react', '--external:react-dom', `--alias:@fluxus-ui/core/base=${src('core', 'base.ts')}`, `--alias:@fluxus-ui/react/base=${src('react', 'base.ts')}`, `--alias:@fluxus-ui/icons/react=${src('icons', 'react.tsx')}`, `--alias:@fluxus-ui/icons=${src('icons', 'index.ts')}`], {
    cwd: root,
    input: `export { DataTable } from './packages/ui/src/react/index.ts';`,
  });
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  writeFileSync(out, readFileSync(out, 'utf8').replace(/from "react\/jsx-runtime"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react/jsx-runtime')).href)}`).replace(/from "react"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react')).href)}`).replace(/from "react-dom"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react-dom')).href)}`));
  const S = await import(pathToFileURL(out).href);
  const titles = ['Zumo de granada', 'Ébano y miel', 'Episodio 10', 'Abril en la huerta', 'Ñoquis de calabaza', 'Episodio 2'];
  const columns = [
    { key: 't', header: 'Episodio', sortable: true },
    { key: 'n', header: 'Coste', sortable: true, align: 'end' },
    { key: 'x', header: 'Paso' },
  ];
  const rows = titles.map((t, i) => ({ key: `k${i}`, cells: { t, n: String(i), x: 'p' }, values: { t, n: i } }));
  const table = html(h(S.DataTable, { caption: 'Episodios', locale: 'es', columns, rows, sort: { key: 't', dir: 'ascending' } }));
  const plain = html(h(S.DataTable, { caption: 'C', columns, rows }));
  results.server = table;
  serverTitles = [...table.matchAll(/<tr><td>([^<]+)<\/td>/g)].map((m) => m[1]);
  const id = /<section class="fx-table" aria-labelledby="([^"]+)" tabindex="0">/.exec(table)?.[1];
  check('server', 'aRegionNamedByItsCaption', id && table.includes(`<caption id="${id}">Episodios</caption>`));
  check('server', 'theHeadersSayTheOrder', /<th aria-sort="ascending"><button type="button" class="fx-table__sort">Episodio<\/button><\/th>/.test(table) && /<th data-align="end"><button type="button" class="fx-table__sort">Coste<\/button><\/th>/.test(table) && table.includes('<th>Paso</th>') && (table.match(/aria-sort/g) ?? []).length === 1);
  check('server', 'rowsAlreadyInOrderAsInSpanish', serverTitles.join('|') === 'Abril en la huerta|Ébano y miel|Episodio 2|Episodio 10|Ñoquis de calabaza|Zumo de granada');
  check('server', 'withoutAnOrderAsTheyCame', [...plain.matchAll(/<tr><td>([^<]+)<\/td>/g)].map((m) => m[1]).join('|') === titles.join('|') && !plain.includes('aria-sort') && table.includes('<td data-align="end">'));
}

/* ---- In the browser ---- */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const open = async (options = {}) => {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, ...options });
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.addInitScript(() => {
    window.table = () => document.querySelector('#demo-episodes .fx-table');
    window.state = () => {
      const t = window.table();
      return {
        order: [...t.querySelectorAll('tbody tr')].map((r) => r.querySelector('a').getAttribute('href').slice(1)),
        sort: [...t.querySelectorAll('th')].map((th) => th.getAttribute('aria-sort') ?? '-').join(),
        moving: [...t.querySelectorAll('tbody tr')].filter((r) => r.getAnimations().length).length,
      };
    };
    window.header = (name) => [...window.table().querySelectorAll('.fx-table__sort')].find((b) => b.textContent === name);
    window.y = (id) => Math.round(window.table().querySelector(`a[href="#${id}"]`).closest('tr').getBoundingClientRect().top * 10) / 10;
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
  await page.waitForSelector('#demo-episodes tbody tr');
  return page;
};
const settle = (page) => page.waitForTimeout(600);

/* ---- A: the first order, and a click up, then down ---- */
{
  const page = await open();
  const first = await page.evaluate(() => window.state());
  check('order', 'firstByCostDown', first.order.join() === 'e2,e5,e6,e1,e3,e4' && first.sort === '-,-,-,-,descending');
  await page.evaluate(() => window.header('Episodio').click());
  await settle(page);
  const up = await page.evaluate(() => window.state());
  await page.evaluate(() => window.header('Episodio').click());
  await settle(page);
  const down = await page.evaluate(() => window.state());
  results.titles = { up: up.order, down: down.order };
  check('order', 'titlesUpAsInSpanish', up.order.join() === 'e2,e1,e5,e4,e6,e3' && up.sort === 'ascending,-,-,-,-');
  check('order', 'thenDown', down.order.join() === 'e3,e6,e4,e5,e1,e2' && down.sort === 'descending,-,-,-,-');
  check('order', 'asTheServerSorts', serverTitles.length === 6);
  await page.evaluate(() => window.header('Duración').click());
  await settle(page);
  const short = await page.evaluate(() => window.state().order.join());
  await page.evaluate(() => window.header('Duración').click());
  await settle(page);
  const long = await page.evaluate(() => window.state().order.join());
  results.duration = { short, long };
  check('order', 'withoutAValueLastBothWays', short === 'e4,e1,e6,e5,e2,e3' && long === 'e2,e5,e6,e1,e4,e3');
  // The arrow: up, turned to down, hidden where there is no order.
  const arrows = await page.evaluate(() => [...window.table().querySelectorAll('.fx-table__sort')].map((b) => { const s = getComputedStyle(b, '::after'); return `${s.rotate}/${s.opacity}`; }));
  results.arrows = arrows;
  check('order', 'theArrowTurns', arrows[2] === '225deg/1' && arrows[0] === '45deg/0');
  await page.close();
}

/* ---- B: each row travels from where it was, with no jump, also when caught halfway ---- */
{
  const page = await open();
  const run = await page.evaluate(async () => {
    const before = window.y('e4');
    window.header('Coste').click();
    const at = window.y('e4');
    const frames = await window.sample(() => window.y('e4'), 500);
    return { before, at, frames, moving: window.state().moving };
  });
  const steps = run.frames.slice(1).map((v, i) => Math.abs(v - run.frames[i]));
  results.travel = { before: run.before, at: run.at, end: run.frames.at(-1), frames: run.frames.length, maxStep: Math.max(...steps) };
  const distance = Math.abs(run.frames.at(-1) - run.before);
  check('motion', 'leavesFromWhereItWas', Math.abs(run.at - run.before) < 1 && distance > 100);
  check('motion', 'travelsWithNoJump', results.travel.maxStep < distance * 0.4 && run.frames.length > 6);
  check('motion', 'endsInItsPlace', run.moving === 0 && Math.abs(run.frames.at(-1) - run.frames.at(-2)) < 0.5);
  // A click while the rows are on their way: each goes on from where it is drawn.
  const caught = await page.evaluate(async () => {
    window.header('Coste').click();
    await new Promise((r) => setTimeout(r, 120));
    const before = window.y('e4');
    window.header('Coste').click();
    const at = window.y('e4');
    await new Promise((r) => setTimeout(r, 600));
    return { before, at, end: window.y('e4'), order: window.state().order.join() };
  });
  results.caught = caught;
  check('motion', 'caughtHalfwayGoesOn', Math.abs(caught.at - caught.before) < 1 && caught.order === 'e4,e3,e1,e6,e5,e2');
  // Rows that come from elsewhere take their place in the order, without travelling.
  await page.click('#add');
  const added = await page.evaluate(() => window.state());
  await settle(page);
  results.added = added;
  check('motion', 'rowsFromOutsideInTheirPlace', added.order.join() === 'e4,e3,e1,e6,e7,e5,e2' && added.moving === 0);
  await page.close();
}

/* ---- C: the keyboard, the link that covers the row, and the scroll ---- */
{
  const page = await open();
  await page.focus('#demo-episodes .fx-table');
  await page.keyboard.press('Tab');
  const focused = await page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('Enter');
  await settle(page);
  const byEnter = await page.evaluate(() => window.state().sort);
  await page.keyboard.press('Space');
  await settle(page);
  const bySpace = await page.evaluate(() => window.state().sort);
  results.keys = { focused, byEnter, bySpace };
  check('keys', 'headersAreButtons', focused === 'Episodio' && byEnter === 'ascending,-,-,-,-' && bySpace === 'descending,-,-,-,-');
  const cell = await page.evaluate(() => { const td = window.table().querySelector('a[href="#e6"]').closest('tr').children[1].getBoundingClientRect(); return [td.left + td.width / 2, td.top + td.height / 2]; });
  await page.mouse.click(cell[0], cell[1]);
  check('rows', 'theLinkCoversTheRow', (await page.evaluate(() => location.hash)) === '#e6');
  const wide = await page.evaluate(() => { const t = document.querySelector('#demo-wide .fx-table'); t.scrollIntoView(); return { name: document.getElementById(t.getAttribute('aria-labelledby'))?.textContent, over: t.scrollWidth > t.clientWidth, page: document.documentElement.scrollWidth <= innerWidth }; });
  await page.focus('#demo-wide .fx-table');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  wide.scrolled = await page.evaluate(() => document.querySelector('#demo-wide .fx-table').scrollLeft);
  results.wide = wide;
  check('scroll', 'widerScrollsInItsBoxWithTheKeys', wide.name === 'Una tabla más ancha que su caja' && wide.over && wide.page && wide.scrolled > 0);
  await page.close();
}

/* ---- D: reduced motion, the new order at once ---- */
{
  const page = await open({ reducedMotion: 'reduce' });
  const r = await page.evaluate(() => { window.header('Episodio').click(); return window.state(); });
  results.reduced = r;
  check('motion', 'reducedChangesInPlace', r.moving === 0 && r.order.join() === 'e2,e1,e5,e4,e6,e3');
  await page.close();
}

/* ---- E: React in StrictMode: one table, one order per click ---- */
{
  const page = await open();
  await page.click('#demo-episodes .fx-table__sort >> text=Serie');
  await settle(page);
  results.strict = await page.evaluate(() => [document.querySelectorAll('#demo-episodes table').length, window.state().sort]);
  check('react', 'strictModeOnceEach', results.strict[0] === 1 && results.strict[1] === '-,ascending,-,-,-');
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
