// Headless check of v0.16 (SPEC §14.16): the navigation in its three shapes, tabs and breadcrumbs.
// Names and roles as a screen reader gets them, the keyboard with real keys, and every movement frame by frame.
// Run `node build-nav-docs.mjs` first (it builds the packages, the stylesheets, the bundles and the page).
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
const read = (file) => readFileSync(join(ui, file), 'utf8');
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
const built = Math.min(...['dist/nav.js', 'dist/react.js', 'dist-docs/ui.global.js', 'dist-docs/harness.global.js', 'css/styles.css'].map((f) => statSync(join(ui, f)).mtimeMs), statSync(join(root, 'docs/navigation.html')).mtimeMs);
if (built < Math.max(newest(join(ui, 'src')), newest(join(ui, 'scripts')), newest(join(root, 'packages/core/src')), ...['nav', 'tabs', 'breadcrumbs', 'layout'].map((f) => statSync(join(ui, `css/${f}.css`)).mtimeMs))) {
  console.error('What is built is older than its sources: run `node build-nav-docs.mjs` first.');
  process.exit(1);
}

const results = {};
const checks = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const gz = (text) => gzipSync(text, { level: 9 }).length;

/* ---- Without a browser: what is shipped ---- */

const sheets = { nav: read('css/nav.css'), tabs: read('css/tabs.css'), breadcrumbs: read('css/breadcrumbs.css') };
const all = read('css/styles.css');
const components = Object.values(sheets).join('\n');
results.size = {
  navCssGzip: gz(sheets.nav),
  tabsCssGzip: gz(sheets.tabs),
  breadcrumbsCssGzip: gz(sheets.breadcrumbs),
  stylesCssGzip: gz(all),
  navJsGzip: gz(read('dist/nav.js')),
  reactJsGzip: gz(read('dist/react.js')),
  markupJsGzip: gz(read('dist/markup.js')),
};
check('budget', 'componentCssUnder3_5kB', results.size.navCssGzip + results.size.tabsCssGzip + results.size.breadcrumbsCssGzip <= 3.5 * 1024);
check('budget', 'navJsUnder2kB', results.size.navJsGzip <= 2 * 1024);
check('build', 'noImportant', !components.includes('!important'));
// The motion contract: a component brings no animation of its own. A colour may ease between two states.
const transitions = [...components.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1]);
check('contract', 'noAnimationOfItsOwn', !/@keyframes|animation\s*:/.test(components) && transitions.every((t) => /^color /.test(t)));
// A shape asks the shell or the host, never a cell: the only query is the one of the host.
const queries = [...components.matchAll(/@container\s+([^{]+)\{/g)].map((m) => m[1].trim());
check('contract', 'noQueryOnACell', queries.every((q) => q.startsWith('fx-shell ')));
check('build', 'everySheetInOne', ['fx-nav-item', 'fx-tabs__list', 'fx-crumbs__list', 'fx-shell__main', '--fx-accent-9'].every((mark) => all.includes(mark)) && all.match(/@layer fx\.reset, fx\.tokens/g).length === 1);
const imports = (file) => [...read(file).matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1]);
// What the first paint loads never brings the cell engine with it.
const eager = [...imports('dist/nav.js'), ...imports('dist/react.js'), ...imports('dist/markup.js')];
check('build', 'engineStaysLazy', !eager.includes('@fluxus-ui/core') && !eager.includes('@fluxus-ui/react') && !eager.includes('@fluxus-ui/core/cells'));
check('build', 'clientDirectiveOnlyWhereNeeded', read('dist/react.js').startsWith("'use client'") && !read('dist/markup.js').includes('use client') && !read('dist/nav.js').includes('use client'));
const pkg = JSON.parse(read('package.json'));
check('build', 'entries', ['./nav', './styles.css', './nav.css', './tabs.css', './breadcrumbs.css'].every((entry) => entry in pkg.exports));

// Rendered on a server: markup only.
{
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup } = local('react-dom/server');
  const M = await import(pathToFileURL(join(ui, 'dist/markup.js')).href);
  const html = renderToStaticMarkup(
    h('ul', null, h(M.NavItem, { href: '/a', icon: h('svg'), current: true }, 'Uno'), h(M.NavItem, { href: '/b', icon: h('svg') }, 'Dos'), h(M.NavItem, { as: 'button' }, 'Tres')),
  );
  const parts = [...html.matchAll(/data-fx-part="([^"]+)"/g)].map((m) => m[1]);
  results.server = { html, crumbs: renderToStaticMarkup(h(M.Breadcrumbs, { label: 'Ruta', items: [{ label: 'Inicio', href: '/' }, { label: 'Sin enlace' }, { label: 'Aquí', href: '/aqui' }] })) };
  check('server', 'navItemIsALinkInAListItem', /^<ul><li><a class="fx-nav-item" aria-current="page" href="\/a">/.test(html) && html.includes('<span class="fx-nav-item__icon"') && /aria-hidden="true"><svg>/.test(html));
  check('server', 'onlyTheCurrentOneSaysSo', html.match(/aria-current/g).length === 1);
  check('server', 'partsHaveDifferentNames', parts.length === 5 && new Set(parts).size === 5);
  check('server', 'aButtonIsAButton', /<button class="fx-nav-item" type="button">/.test(html));
  const c = results.server.crumbs;
  check('server', 'breadcrumbs', c.startsWith('<nav class="fx-crumbs" aria-label="Ruta"><ol class="fx-crumbs__list"><li><a href="/">Inicio</a></li>') && c.includes('<li><span>Sin enlace</span></li>') && c.includes('<li><span aria-current="page">Aquí</span></li>') && !c.includes('href="/aqui"'));
}

/* ---- In the browser ---- */

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const helpers = () => {
  window.box = (el) => {
    const r = (typeof el === 'string' ? document.querySelector(el) : el).getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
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
      // From the first frame that is painted: before it, a change is written and nothing has taken it yet.
      requestAnimationFrame(tick);
    });
  window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  window.off = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  window.step = (frames) => Math.max(0, ...frames.slice(1).map((f, i) => window.off(f, frames[i])));
  // Frames that are neither where it started nor where it ended.
  window.between = (frames, from, to) => frames.filter((f) => window.off(f, from) > 2 && window.off(f, to) > 2).length;
  // The mark of a navigation as it is seen: its box, cut to the room its holder leaves it (what nav.css does with clip-path).
  window.markOf = (nav) => {
    const mark = nav.querySelector('.fx-nav__list > [data-fx-indicator]');
    const r = mark.getBoundingClientRect();
    let holder = nav.parentElement;
    while (holder && !getComputedStyle(holder).containerType.includes('inline-size')) holder = holder.parentElement;
    const inset = parseFloat(getComputedStyle(nav).paddingInlineStart) || 0;
    const room = (holder ? holder.clientWidth : innerWidth) - 2 * inset;
    const local = mark.offsetWidth || 1;
    // Cut by its own clip-path, in its own measure, and then by the cell around the bar.
    const far = holder ? holder.getBoundingClientRect().left + holder.clientLeft + holder.clientWidth : innerWidth;
    const cut = getComputedStyle(nav).getPropertyValue('--fx-nav-room').trim() === '100vmax' ? local : Math.min(local, Math.max(0, room));
    const seen = Math.max(0, Math.min(cut * (r.width / local), far - r.left));
    return { box: [r.left, r.top, seen, r.height].map((v) => Math.round(v * 10) / 10), whole: [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10), room, shown: getComputedStyle(mark).opacity !== '0' };
  };
  window.leftIn = (rootEl) =>
    Array.from(rootEl.querySelectorAll('[style]')).filter((el) => !el.hasAttribute('data-fx-indicator') && !/^(position: relative;)?$/.test(el.getAttribute('style') ?? '')).length +
    document.querySelectorAll('[data-fx-ghost],[data-fx-membrane],[data-fx-unclip]').length;
};
const open = async (url, viewport = { width: 1180, height: 760 }, options = {}) => {
  const page = await browser.newPage({ viewport, ...options });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.addInitScript(helpers);
  await page.goto(url);
  await page.waitForTimeout(350);
  return page;
};
const DOCS = pathToFileURL(join(root, 'docs/navigation.html')).href;
// The colour of a point of the page as painted.
const pixel = async (page, x, y) => {
  const shot = (await page.screenshot({ clip: { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 } })).toString('base64');
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3).join(',');
  }, shot);
};

/* ---- A: names and roles, as a screen reader gets them ---- */
{
  const page = await open(DOCS);
  const main = page.getByRole('navigation', { name: 'Principal' });
  const names = async () => main.getByRole('link').evaluateAll((els) => els.map((el) => el.textContent.trim()));
  const open5 = await names();
  results.names = {
    navs: await page.getByRole('navigation').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label'))),
    open: open5,
    current: await main.getByRole('link', { name: 'Episodios' }).getAttribute('aria-current'),
    currents: await main.locator('[aria-current]').count(),
    iconsHidden: await main.locator('.fx-nav-item__icon:not([aria-hidden="true"])').count(),
    fold: await main.getByRole('button', { name: 'Menú' }).getAttribute('aria-expanded'),
    listItems: await main.getByRole('listitem').count(),
    markRole: await main.locator('[data-fx-indicator]').evaluate((el) => [el.tagName, el.getAttribute('aria-hidden'), el.getAttribute('role')].join()),
  };
  await page.click('#fold');
  await page.waitForTimeout(900);
  // Folded: the same links by the same names, and the labels still there, cut off.
  results.names.folded = {
    links: await names(),
    byName: await main.getByRole('link', { name: 'Agenda', exact: true }).count(),
    fold: await main.getByRole('button', { name: 'Menú' }).getAttribute('aria-expanded'),
    ownIconTurned: await page.evaluate(() => getComputedStyle(document.querySelector('#fold .fx-nav-item__icon')).scale),
    labels: await page.evaluate(() => {
      const cell = document.querySelector('[data-fx-cell="fx-nav"]');
      const edge = cell.getBoundingClientRect().left + cell.clientLeft + cell.clientWidth;
      return Array.from(document.querySelectorAll('#nav .fx-nav-item__label')).map((el) => {
        const r = el.getBoundingClientRect();
        return { there: getComputedStyle(el).display !== 'none' && r.width > 0, cut: r.left >= edge - 0.5 };
      });
    }),
  };
  const n = results.names;
  check('names', 'everyNavigationHasItsOwnName', n.navs.length === 5 && new Set(n.navs).size === 5 && n.navs.every(Boolean));
  check('names', 'linksByTheirLabel', JSON.stringify(n.open) === JSON.stringify(['Bandeja', 'Episodios', 'Agenda', 'Kit', 'Cuentas']) && n.iconsHidden === 0);
  check('names', 'oneCurrentPage', n.current === 'page' && n.currents === 1);
  check('names', 'theMarkIsNotAnItem', n.listItems === 5 && n.markRole === 'SPAN,true,');
  check('names', 'foldedKeepsTheNames', JSON.stringify(n.folded.links) === JSON.stringify(n.open) && n.folded.byName === 1);
  check('names', 'foldedCutsTheLabelsOff', n.folded.labels.length === 6 && n.folded.labels.every((l) => l.there && l.cut));
  check('names', 'theButtonSaysItsState', n.fold === 'true' && n.folded.fold === 'false');
  check('names', 'anOwnIconThatIsNotLiveIsTurnedRound', n.folded.ownIconTurned === '-1 1');
  // Breadcrumbs.
  const crumbs = page.getByRole('navigation', { name: 'Ruta' });
  results.crumbs = {
    items: await crumbs.getByRole('listitem').count(),
    links: await crumbs.getByRole('link').evaluateAll((els) => els.map((el) => el.textContent)),
    current: await crumbs.locator('[aria-current="page"]').evaluate((el) => [el.tagName, el.textContent].join()),
    text: await crumbs.evaluate((el) => el.textContent),
    drawn: await crumbs.locator('li').nth(1).evaluate((el) => getComputedStyle(el, '::before').content),
  };
  check('crumbs', 'aListThatEndsWhereTheUserIs', results.crumbs.items === 3 && results.crumbs.links.length === 2 && results.crumbs.current === 'SPAN,Navegación');
  check('crumbs', 'theSeparatorIsDrawnNotWritten', !results.crumbs.text.includes('/') && results.crumbs.drawn.includes('/'));
  await page.close();
}

/* ---- B: the keyboard, with real keys ---- */
{
  const page = await open(DOCS);
  const active = () => page.evaluate(() => {
    const el = document.activeElement;
    return { id: el.id, cls: el.className, text: el.textContent.trim().slice(0, 30), box: window.box(el) };
  });
  const hidden = await page.evaluate(() => window.box('.fx-skip'));
  await page.keyboard.press('Tab');
  const skip = await active();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(50);
  const landed = await active();
  // From the content, back to the top: the stops of the navigation in the order they are read.
  await page.evaluate(() => document.querySelector('.fx-skip').focus());
  const stops = [];
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press('Tab');
    stops.push((await active()).text);
  }
  // Enter on a link follows it: here, it becomes the current one.
  await page.focus('#nav .fx-nav__list li:nth-of-type(4) .fx-nav-item');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  const chosen = await page.evaluate(() => document.querySelector('#nav [aria-current]').textContent.trim());
  // The ring of the focus, open and folded: around what is seen of the item.
  const ring = () =>
    page.evaluate(() => {
      const item = document.activeElement;
      const cs = getComputedStyle(item, '::after');
      return { w: parseFloat(cs.width), outline: parseFloat(cs.outlineWidth), style: cs.outlineStyle, item: item.getBoundingClientRect().width, visible: item.matches(':focus-visible') };
    });
  const ringOpen = await ring();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const onFold = await active();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  const afterFold = await active();
  await page.keyboard.press('Shift+Tab');
  const ringFolded = await ring();
  results.keyboard = { hidden, skip, landed, stops, chosen, ringOpen, onFold, afterFold, ringFolded };
  const k = results.keyboard;
  check('keyboard', 'skipLinkIsTheFirstStop', k.skip.cls === 'fx-skip' && k.hidden[2] <= 1 && k.skip.box[2] > 40 && k.skip.box[3] >= 24 && k.skip.box[0] >= 0);
  check('keyboard', 'skipLinkLandsOnTheContent', k.landed.id === 'fx-main');
  check('keyboard', 'tabGoesThroughTheBarInOrder', JSON.stringify(k.stops) === JSON.stringify(['Bandeja', 'Episodios', 'Agenda', 'Kit', 'Cuentas', 'Menú', 'Fluxus']));
  check('keyboard', 'enterFollowsALink', k.chosen === 'Kit');
  check('keyboard', 'focusRingOpen', k.ringOpen.visible && k.ringOpen.outline >= 2 && k.ringOpen.style === 'solid' && Math.abs(k.ringOpen.w - k.ringOpen.item) <= 1.5);
  check('keyboard', 'enterFoldsTheRailAndKeepsTheFocus', k.onFold.id === 'fold' && k.afterFold.id === 'fold');
  // Folded, the item is as wide as before and only 44 px of it are seen: the ring goes around those.
  check('keyboard', 'focusRingFoldedGoesAroundWhatIsSeen', k.ringFolded.visible && k.ringFolded.outline >= 2 && k.ringFolded.w >= 43 && k.ringFolded.w <= 45 && k.ringFolded.item > 200);
  await page.close();
}

/* ---- C: the size of what a finger touches, in every shape ---- */
{
  const page = await open(DOCS);
  const targets = () =>
    page.evaluate(() => {
      const cell = document.querySelector('[data-fx-cell="fx-nav"]').getBoundingClientRect();
      return Array.from(document.querySelectorAll('#nav .fx-nav-item'))
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => {
          const r = el.getBoundingClientRect();
          // What is seen of it: the cell cuts the rest off.
          return [Math.min(r.right, cell.right) - Math.max(r.left, cell.left), Math.min(r.bottom, cell.bottom) - Math.max(r.top, cell.top)].map((v) => Math.round(v * 10) / 10);
        });
    });
  results.targets = {};
  for (const shell of ['rail', 'rail-compact', 'top', 'dock']) {
    await page.evaluate((s) => window.navDocs.go(s), shell);
    await page.waitForTimeout(200);
    results.targets[shell] = await targets();
  }
  await page.setViewportSize({ width: 400, height: 760 });
  await page.waitForTimeout(900);
  results.targets.narrow = await targets();
  results.narrow = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('#nav .fx-nav__list .fx-nav-item'));
    const cell = window.box('[data-fx-cell="fx-nav"]');
    return {
      cell,
      atBottom: cell[1] + cell[3] >= innerHeight - 1 && cell[2] >= innerWidth - 1,
      oneRow: new Set(items.map((el) => Math.round(el.getBoundingClientRect().top))).size === 1,
      widths: items.map((el) => Math.round(el.getBoundingClientRect().width)),
      iconOverLabel: items.every((el) => el.querySelector('.fx-nav-item__label').getBoundingClientRect().top >= el.querySelector('.fx-nav-item__icon').getBoundingClientRect().bottom - 0.5),
      extras: document.querySelectorAll('#nav .fx-nav__start, #nav .fx-nav__end').length,
      extrasShown: Array.from(document.querySelectorAll('#nav .fx-nav__start, #nav .fx-nav__end')).filter((el) => el.getClientRects().length > 0).length,
      labelsFit: items.every((el) => el.scrollWidth <= el.clientWidth + 1),
      scrolls: document.documentElement.scrollWidth > innerWidth,
    };
  });
  const big = (list, count) => list.length === count && list.every(([w, h]) => w >= 44 && h >= 44);
  check('targets', 'rail', big(results.targets.rail, 6));
  check('targets', 'folded', big(results.targets['rail-compact'], 6));
  check('targets', 'header', big(results.targets.top, 5));
  check('targets', 'bottom', big(results.targets.dock, 5));
  check('targets', 'narrow', big(results.targets.narrow, 5));
  const nw = results.narrow;
  check('shape', 'narrowGoesToTheBottomAsABar', nw.atBottom && nw.oneRow && nw.iconOverLabel && Math.max(...nw.widths) - Math.min(...nw.widths) <= 1 && nw.labelsFit && !nw.scrolls);
  check('shape', 'nothingElseInABottomBar', nw.extras === 2 && nw.extrasShown === 0);
  await page.close();
}

/* ---- D: the shapes on their own, outside a shell ---- */
{
  const page = await open(DOCS);
  results.alone = await page.evaluate(async () => {
    const rows = (id) => new Set(Array.from(document.querySelectorAll(`#${id} .fx-nav-item`)).map((el) => Math.round(el.getBoundingClientRect().top))).size;
    const over = (id) => {
      const item = document.querySelector(`#${id} .fx-nav-item`);
      return item.querySelector('.fx-nav-item__label').getBoundingClientRect().top >= item.querySelector('.fx-nav-item__icon').getBoundingClientRect().bottom - 0.5;
    };
    const on = (id) => {
      const nav = document.getElementById(id);
      const mark = window.markOf(nav);
      const item = window.box(nav.querySelector('[aria-current]'));
      // As wide as its item, or as what its holder shows of it.
      return mark.shown && window.off(mark.box, [item[0], item[1], Math.min(item[2], mark.room), item[3]]) <= 1.5;
    };
    const first = { rail: rows('bar-rail'), top: rows('bar-top'), bottom: rows('bar-bottom'), topOver: over('bar-top'), bottomOver: over('bar-bottom'), marks: ['bar-rail', 'bar-top', 'bar-bottom'].map(on) };
    // The page changes the shell: a bar with a shape of its own keeps it.
    await window.navDocs.go('dock');
    await window.wait(150);
    return { first, afterDock: { rail: rows('bar-rail'), top: rows('bar-top'), topOver: over('bar-top') } };
  });
  const a = results.alone;
  check('shape', 'aloneRailTopBottom', a.first.rail === 5 && a.first.top === 1 && a.first.bottom === 1 && !a.first.topOver && a.first.bottomOver);
  check('shape', 'aloneMarksAreOnTheirItems', a.first.marks.every(Boolean));
  check('shape', 'aShapeOfItsOwnIgnoresTheShell', a.afterDock.rail === 5 && a.afterDock.top === 1 && !a.afterDock.topOver);
  await page.close();
}

/* ---- E: the mark slides to the item that becomes current ---- */
const slide = async (page) =>
  page.evaluate(async () => {
    const nav = document.getElementById('nav');
    const before = window.markOf(nav).box;
    const target = nav.querySelector('.fx-nav__list li:nth-of-type(5) .fx-nav-item');
    target.click();
    const frames = await window.sample(() => window.markOf(nav).box, 900);
    const to = window.box(target);
    return { before, to, end: frames.at(-1), first: window.off(frames[0], before), between: window.between(frames, before, frames.at(-1)), step: window.step(frames), travel: window.off(before, to), stretch: Math.max(...frames.map((f) => f[3])) - to[3] };
  });
{
  const page = await open(DOCS);
  results.slide = await slide(page);
  await page.close();
  // Control: with reduced motion the same click is a jump, and this suite sees it as one.
  const still = await open(DOCS, undefined, { reducedMotion: 'reduce' });
  results.slideReduced = await slide(still);
  await still.close();
  const s = results.slide;
  check('mark', 'slidesToTheNewItem', s.first <= 1 && s.between >= 5 && s.step < s.travel * 0.5 && window_off(s.end, s.to) <= 1.5);
  // The edge that goes ahead leaves first: on the way it is taller than an item.
  check('mark', 'stretchesOnTheWay', s.stretch > 8);
  check('mark', 'control_reducedMotionJumps', results.slideReduced.between === 0 && window_off(results.slideReduced.end, results.slideReduced.to) <= 1.5);
}
function window_off(a, b) {
  return Math.max(...a.map((v, i) => Math.abs(v - b[i])));
}

/* ---- F: folding and changing shape, frame by frame ---- */
const travel = (page, to, { control = false } = {}) =>
  page.evaluate(
    async ({ to, control }) => {
      const nav = document.getElementById('nav');
      const cell = document.querySelector('[data-fx-cell="fx-nav"]');
      const item = nav.querySelector('[aria-current]');
      const icon = item.querySelector('.fx-nav-item__icon');
      const label = item.querySelector('.fx-nav-item__label');
      // Control: a mark the layout does not know about, as it was before it became a named part.
      if (control) nav.querySelector('[data-fx-indicator]').removeAttribute('data-fx-part');
      const read = () => {
        const mark = window.markOf(nav);
        const c = cell.getBoundingClientRect();
        const i = icon.getBoundingClientRect();
        return {
          mark: mark.box,
          whole: mark.whole,
          icon: window.box(icon),
          label: window.box(label),
          cell: window.box(cell),
          // The mark never sticks out of what its cell shows, and the icon of its item is on it.
          pokes: Math.max(0, mark.box[0] + mark.box[2] - (c.left + cell.clientLeft + cell.clientWidth)),
          holds: i.left + i.width / 2 >= mark.box[0] - 1 && i.left + i.width / 2 <= mark.box[0] + mark.box[2] + 1 && i.top + i.height / 2 >= mark.box[1] - 1 && i.top + i.height / 2 <= mark.box[1] + mark.box[3] + 1,
          labels: nav.querySelectorAll('.fx-nav-item__label').length,
          gone: Array.from(nav.querySelectorAll('.fx-nav-item__label')).filter((el) => getComputedStyle(el).display === 'none').length,
        };
      };
      const before = read();
      const done = window.navDocs.go(to);
      const frames = await window.sample(read, 1100);
      await done;
      await window.wait(60);
      const end = read();
      const of = (key) => {
        const list = frames.map((f) => f[key]);
        return { first: window.off(list[0], before[key]), between: window.between(list, before[key], end[key]), step: window.step(list), moved: window.off(before[key], end[key]), last: window.off(list.at(-1), end[key]) };
      };
      return {
        mark: of('mark'),
        whole: of('whole'),
        icon: of('icon'),
        label: of('label'),
        cell: of('cell'),
        pokes: Math.max(...frames.map((f) => f.pokes)),
        holds: frames.filter((f) => !f.holds).length,
        labels: [Math.min(...frames.map((f) => f.labels)), Math.max(...frames.map((f) => f.gone))],
        onItem: window.off(end.mark, [...window.box(item).slice(0, 2), Math.min(window.box(item)[2], end.mark[2]), window.box(item)[3]]),
        endMark: end.mark,
        clean: window.leftIn(document.getElementById('shell')),
        frames: frames.length,
      };
    },
    { to, control },
  );
{
  results.travel = {};
  const pairs = [
    ['rail', 'rail-compact'],
    ['rail-compact', 'rail'],
    ['rail', 'top'],
    ['top', 'rail'],
    ['rail', 'dock'],
    ['dock', 'rail'],
    ['top', 'dock'],
    ['dock', 'top'],
    ['top', 'rail-compact'],
    ['dock', 'rail-compact'],
    ['rail-compact', 'top'],
    ['rail-compact', 'dock'],
  ];
  for (const [from, to] of pairs) {
    const page = await open(DOCS);
    if (from !== 'rail') {
      await page.evaluate((s) => window.navDocs.go(s), from);
      await page.waitForTimeout(150);
    }
    results.travel[`${from}>${to}`] = await travel(page, to);
    await page.close();
  }
  const t = results.travel;
  // Folding and opening: nothing inside moves, the cell cuts the labels off and the mark stays inside it.
  for (const key of ['rail>rail-compact', 'rail-compact>rail']) {
    const r = t[key];
    const name = key === 'rail>rail-compact' ? 'fold' : 'unfold';
    check(name, 'theCellTravels', r.cell.first <= 1 && r.cell.between >= 8 && r.cell.step < Math.max(60, r.cell.moved * 0.25));
    check(name, 'iconAndLabelStayWhereTheyAre', r.icon.moved === 0 && r.icon.step === 0 && r.label.moved === 0 && r.label.step === 0);
    check(name, 'labelsAreNeverRemoved', r.labels[0] === 6 && r.labels[1] === 0);
    check(name, 'theMarkFollowsTheCell', r.mark.first <= 1 && r.mark.between >= 8 && r.mark.step < Math.max(60, r.mark.moved * 0.25) && r.pokes <= 0.5 && r.holds === 0);
    check(name, 'endsCleanOnItsItem', r.onItem <= 1.5 && r.clean === 0 && (key === 'rail>rail-compact' ? r.endMark[2] >= 43 && r.endMark[2] <= 45 : r.endMark[2] > 200));
  }
  // Changing shape: icon, label and mark start where they were and travel together to where they end.
  const smooth = (m, slack = 1) => m.first <= slack && m.between >= 5 && m.step < Math.max(60, m.moved * 0.25) && m.last <= 1.5;
  for (const key of ['rail>top', 'top>rail', 'rail>dock', 'dock>rail', 'top>dock', 'dock>top', 'top>rail-compact', 'dock>rail-compact']) {
    const r = t[key];
    check('reshape', `${key}:iconAndLabelTravel`, smooth(r.icon) && smooth(r.label) && r.labels[0] >= 5 && r.labels[1] === 0);
    check('reshape', `${key}:theMarkTravelsWithItsItem`, smooth(r.mark, 1.5) && r.holds === 0);
    check('reshape', `${key}:endsCleanOnItsItem`, r.onItem <= 1.5 && r.clean === 0);
  }
  // From a folded rail the mark loses its margin to the edge of the cell in the first frame (SPEC §14.16, limit 1).
  for (const key of ['rail-compact>top', 'rail-compact>dock']) {
    const r = t[key];
    check('reshape', `${key}:iconAndLabelTravel`, smooth(r.icon) && smooth(r.label));
    // Its box travels like the rest; what is seen of it grows as fast as the cell that uncovers it.
    check('reshape', `${key}:theMarkTravelsWithItsItem`, smooth(r.whole) && r.mark.first <= 8 && r.mark.between >= 5 && r.mark.last <= 1.5 && r.holds === 0);
    check('reshape', `${key}:endsCleanOnItsItem`, r.onItem <= 1.5 && r.clean === 0);
  }
  // Control: a mark the layout does not carry is at its new place in the first frame, and the suite sees the jump.
  const page = await open(DOCS);
  results.travelControl = await travel(page, 'top', { control: true });
  await page.close();
  check('reshape', 'control_aMarkNotCarriedJumps', results.travelControl.mark.first > 40 && results.travelControl.holds > 0);
  // With reduced motion a change of shape is at once.
  const still = await open(DOCS, undefined, { reducedMotion: 'reduce' });
  results.travelReduced = await travel(still, 'top');
  await still.close();
  check('reshape', 'reducedMotionChangesAtOnce', results.travelReduced.icon.between === 0 && results.travelReduced.mark.between === 0 && results.travelReduced.onItem <= 1.5 && results.travelReduced.clean === 0);
}

/* ---- G: as painted — a folded rail shows a whole mark, with its four corners ---- */
{
  const page = await open(DOCS);
  await page.evaluate(() => window.navDocs.go('rail-compact'));
  await page.waitForTimeout(200);
  const item = await page.evaluate(() => window.box('#nav [aria-current]'));
  const cell = await page.evaluate(() => window.box('[data-fx-cell="fx-nav"]'));
  const y = item[1] + item[3] / 2;
  results.painted = {
    cell,
    ground: await pixel(page, cell[0] + 2, y),
    inside: await pixel(page, item[0] + 6, y),
    lastInside: await pixel(page, item[0] + 41, y),
    after: await pixel(page, item[0] + 46, y),
    corner: await pixel(page, item[0] + 43.2, item[1] + 0.8),
  };
  const p = results.painted;
  check('painted', 'foldedMarkIsASquareWithRoundCorners', p.inside !== p.ground && p.lastInside === p.inside && p.after === p.ground && p.corner === p.ground);
  await page.close();
}

/* ---- H: tabs — roles, real keys, the line and the panel ---- */
{
  const page = await open(DOCS);
  const state = () =>
    page.evaluate(() => ({
      focus: document.activeElement.id,
      selected: Array.from(document.querySelectorAll('#tabs [role="tab"]')).filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.id),
      stops: Array.from(document.querySelectorAll('#tabs [role="tab"]')).filter((t) => t.tabIndex === 0).map((t) => t.id),
      shown: Array.from(document.querySelectorAll('#tabs [role="tabpanel"]')).filter((p) => p.getClientRects().length > 0).map((p) => p.id),
    }));
  results.tabs = {
    list: await page.getByRole('tablist', { name: 'Episodio' }).count(),
    tabs: await page.getByRole('tab').evaluateAll((els) => els.map((el) => el.textContent)),
    panel: await page.getByRole('tabpanel', { name: 'Resumen' }).count(),
    start: await state(),
  };
  await page.focus('#tab-resumen');
  const keys = {};
  for (const key of ['ArrowRight', 'End', 'ArrowRight', 'ArrowLeft', 'Home']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(650);
    keys[`${Object.keys(keys).length}${key}`] = await state();
  }
  await page.keyboard.press('Tab');
  const intoPanel = await state();
  await page.keyboard.press('Shift+Tab');
  const backToTab = await state();
  results.tabs.keys = keys;
  results.tabs.intoPanel = intoPanel;
  results.tabs.backToTab = backToTab;
  const one = (s, id) => s.focus === `tab-${id}` && s.selected.join() === `tab-${id}` && s.stops.join() === `tab-${id}` && s.shown.join() === `panel-${id}`;
  check('tabs', 'roles', results.tabs.list === 1 && results.tabs.tabs.join() === 'Resumen,Guion,Publicación' && results.tabs.panel === 1 && results.tabs.start.shown.join() === 'panel-resumen' && results.tabs.start.stops.join() === 'tab-resumen');
  check('tabs', 'arrowsHomeAndEnd', one(keys['0ArrowRight'], 'guion') && one(keys['1End'], 'publicacion') && one(keys['2ArrowRight'], 'resumen') && one(keys['3ArrowLeft'], 'publicacion') && one(keys['4Home'], 'resumen'));
  check('tabs', 'oneTabStopThenThePanel', intoPanel.focus === 'panel-resumen' && backToTab.focus === 'tab-resumen');
  await page.close();

  // The movement: the line slides, the panel takes its new height and what is under it goes down with it.
  const motion = (target) =>
    target.evaluate(async () => {
      const list = document.querySelector('#tabs [role="tablist"]');
      const panels = document.querySelector('#tabs .fx-tabs__panels');
      const line = () => window.box(list.querySelector('[data-fx-indicator]'));
      const read = () => ({ line: line(), h: [panels.getBoundingClientRect().height], after: window.box('#after') });
      const before = read();
      document.getElementById('tab-guion').click();
      const frames = await window.sample(read, 1000);
      await window.wait(900);
      const end = read();
      const of = (key) => {
        const all = frames.map((f) => f[key]);
        return { first: window.off(all[0], before[key]), between: window.between(all, before[key], end[key]), step: window.step(all), moved: window.off(before[key], end[key]) };
      };
      const tab = window.box('#tab-guion');
      return { line: of('line'), h: of('h'), after: of('after'), under: Math.abs(end.line[0] - tab[0]) + Math.abs(end.line[2] - tab[2]), lineH: end.line[3], lineBottom: Math.abs(end.line[1] + end.line[3] - (window.box(list)[1] + window.box(list)[3])), style: panels.getAttribute('style') ?? '', overlays: panels.querySelectorAll('[aria-hidden="true"]').length };
    });
  const moving = await open(DOCS);
  results.tabsMotion = await motion(moving);
  await moving.close();
  const still = await open(DOCS, undefined, { reducedMotion: 'reduce' });
  results.tabsReduced = await motion(still);
  await still.close();
  const m = results.tabsMotion;
  check('tabs', 'theLineSlidesUnderTheTab', m.line.first <= 1 && m.line.between >= 5 && m.line.step < m.line.moved * 0.5 && m.under <= 1.5 && m.lineH === 2 && m.lineBottom <= 1);
  check('tabs', 'thePanelTakesItsNewHeight', m.h.moved > 20 && m.h.first <= 1 && m.h.between >= 5 && m.h.step < m.h.moved * 0.4);
  check('tabs', 'whatIsUnderGoesDownWithIt', m.after.moved > 20 && m.after.between >= 5 && m.after.step < m.after.moved * 0.4);
  check('tabs', 'leavesNothingBehind', m.style === '' && m.overlays === 0);
  check('tabs', 'control_reducedMotionJumps', results.tabsReduced.h.between === 0 && results.tabsReduced.line.between === 0 && results.tabsReduced.h.moved > 20);
}

/* ---- I: React 18 in StrictMode ---- */
{
  const page = await browser.newPage({ viewport: { width: 1180, height: 760 } });
  page.on('pageerror', (e) => errors.push(`react pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`react console: ${m.text()}`);
  });
  await page.setContent(`<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>${all}</style><style>*{box-sizing:border-box}body{margin:0;font:14px/1.4 system-ui}.fx-shell__nav{background:var(--fx-surface-sunken)}p{margin:0}.brands{display:grid;inline-size:220px;padding:4px;background:rgb(255,0,0)}.brands button{block-size:32px;border:0;background:none;text-align:start}</style></head><body><div id="root"></div></body></html>`);
  await page.evaluate(helpers);
  await page.addScriptTag({ content: read('dist-docs/harness.global.js') });
  await page.evaluate(() => {
    window.out = FluxusHarness.mountNav(document.getElementById('root'), { shell: 'rail', detail: 'page' });
  });
  await page.waitForTimeout(400);
  const nav = page.getByRole('navigation', { name: 'Principal' });
  results.react = {
    marks: await page.locator('.fx-nav [data-fx-indicator]').count(),
    links: await nav.getByRole('link').evaluateAll((els) => els.map((el) => el.textContent)),
    router: await nav.locator('a[data-router]').evaluateAll((els) => els.map((el) => el.textContent)),
    current: await nav.locator('[aria-current="page"]').evaluateAll((els) => els.map((el) => el.textContent)),
    skip: await page.evaluate(() => {
      const first = document.querySelector('.fx-shell-host').firstElementChild;
      const main = document.getElementById('fx-main');
      return [first.className, first.getAttribute('href'), main.tagName, main.tabIndex, main.getAttribute('data-fx-cell'), document.querySelector('.fx-shell__header').tagName, document.querySelectorAll('main').length].join();
    }),
    crumbs: await page.getByRole('navigation', { name: 'Ruta' }).locator('a[data-router]').count(),
    parts: await page.evaluate(() => {
      const names = Array.from(document.querySelectorAll('.fx-nav [data-fx-part]')).map((el) => el.getAttribute('data-fx-part'));
      return [names.length, new Set(names).size];
    }),
  };
  // A click on another item: React renders the shell again in the same commit, and the mark still slides.
  results.react.slide = await page.evaluate(async () => {
    const navEl = document.querySelector('.fx-nav');
    const before = window.markOf(navEl).box;
    const target = navEl.querySelector('li:nth-of-type(4) .fx-nav-item');
    target.click();
    const frames = await window.sample(() => window.markOf(navEl).box, 900);
    return { first: window.off(frames[0], before), between: window.between(frames, before, frames.at(-1)), end: window.off(frames.at(-1), window.box(target)), current: navEl.querySelector('[aria-current]').textContent };
  });
  // The button folds the rail: a layout transition, saved with the rest.
  const fold = page.getByRole('button', { name: 'Menú' });
  const expanded = await fold.getAttribute('aria-expanded');
  results.react.fold = await page.evaluate(async () => {
    const cell = document.querySelector('[data-fx-cell="fx-nav"]');
    const navEl = document.querySelector('.fx-nav');
    const before = window.box(cell);
    const mark0 = window.markOf(navEl).box;
    document.querySelector('.fx-nav__end .fx-nav-item').click();
    const frames = await window.sample(() => ({ cell: window.box(cell), mark: window.markOf(navEl).box, pokes: window.markOf(navEl).box[0] + window.markOf(navEl).box[2] - cell.getBoundingClientRect().right }), 1100);
    const end = window.box(cell);
    return {
      first: window.off(frames[0].cell, before),
      between: window.between(frames.map((f) => f.cell), before, end),
      step: window.step(frames.map((f) => f.cell)),
      moved: window.off(before, end),
      markBetween: window.between(frames.map((f) => f.mark), mark0, window.markOf(navEl).box),
      pokes: Math.max(...frames.map((f) => f.pokes)),
      endMark: window.markOf(navEl).box[2],
      shell: document.getElementById('shell').getAttribute('data-fx-shell'),
      saved: window.out.saved.map((c) => c.shell),
      labels: document.querySelectorAll('.fx-nav .fx-nav-item__label').length,
      clean: window.leftIn(document.getElementById('shell')),
    };
  });
  results.react.foldState = [expanded, await fold.getAttribute('aria-expanded')];
  // A menu inside the folded bar (SPEC §14.17): the bar clips its labels, and the menu is whole over the content.
  await page.evaluate(() => document.getElementById('brand').click());
  await page.waitForTimeout(900);
  const brands = await page.evaluate(() => {
    const panel = document.getElementById('brands');
    const b = window.box(panel);
    const flipped = (el) => getComputedStyle(el.querySelector('.fx-nav-item__icon')).scale;
    return { flip: { menuTrigger: flipped(document.getElementById('brand')), foldedCollapse: flipped(document.querySelector('.fx-nav-collapse')), live: document.querySelector('.fx-nav-collapse svg[data-fx-icon]')?.dataset.fxIcon, folded: !document.querySelector('.fx-nav-collapse [data-p="bar"]')?.hasAttribute('transform') }, box: b, cell: window.box('[data-fx-cell="fx-nav"]'), open: panel.matches(':popover-open'), over: document.elementFromPoint(b[0] + b[2] - 6, b[1] + 6)?.closest('.brands')?.id, expanded: document.getElementById('brand').getAttribute('aria-expanded') };
  });
  const corners = [];
  for (const [x, y] of [[brands.box[0] + 2, brands.box[1] + 2], [brands.box[0] + brands.box[2] - 3, brands.box[1] + 2], [brands.box[0] + 2, brands.box[1] + brands.box[3] - 3], [brands.box[0] + brands.box[2] - 3, brands.box[1] + brands.box[3] - 3]]) corners.push(await pixel(page, x, y));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  results.react.menu = { ...brands, corners, shut: await page.evaluate(() => [document.getElementById('brands').matches(':popover-open'), document.getElementById('brands').hidden, document.activeElement.id]) };
  // To a header: the button has no rail to fold and is gone; icon and mark travel.
  results.react.toTop = await page.evaluate(async () => {
    const navEl = document.querySelector('.fx-nav');
    const icon = navEl.querySelector('[aria-current] .fx-nav-item__icon');
    const before = { icon: window.box(icon), mark: window.markOf(navEl).box };
    const done = window.setLayout({ shell: 'top' });
    const frames = await window.sample(() => ({ icon: window.box(icon), mark: window.markOf(navEl).box }), 1100);
    await done;
    const end = { icon: window.box(icon), mark: window.markOf(navEl).box };
    return {
      iconFirst: window.off(frames[0].icon, before.icon),
      iconBetween: window.between(frames.map((f) => f.icon), before.icon, end.icon),
      markBetween: window.between(frames.map((f) => f.mark), before.mark, end.mark),
      onItem: window.off(end.mark, window.box(navEl.querySelector('[aria-current]'))),
      button: document.querySelectorAll('.fx-nav__end .fx-nav-item').length,
      rows: new Set(Array.from(navEl.querySelectorAll('.fx-nav__list .fx-nav-item')).map((el) => Math.round(el.getBoundingClientRect().top))).size,
      clean: window.leftIn(document.getElementById('shell')),
    };
  });
  const r = results.react;
  check('react', 'strictModeLeavesOneMark', r.marks === 1);
  check('react', 'itemsAreLinksOfTheRouterWhenAsked', r.links.join() === 'Bandeja,Episodios,Agenda,Kit' && r.router.join() === 'Bandeja' && r.current.join() === 'Episodios' && r.parts[0] === r.parts[1] && r.parts[0] === 11);
  check('react', 'shellStartsWithASkipLinkToItsMain', r.skip === 'fx-skip,#fx-main,MAIN,-1,fx-main,HEADER,1');
  check('react', 'breadcrumbsUseTheLinkGiven', r.crumbs === 2);
  check('react', 'theMarkSlidesThoughTheShellRendersAgain', r.slide.first <= 1 && r.slide.between >= 5 && r.slide.end <= 1.5 && r.slide.current === 'Kit');
  check('react', 'theButtonFoldsTheRail', r.fold.first <= 1 && r.fold.between >= 8 && r.fold.step < Math.max(60, r.fold.moved * 0.25) && r.fold.shell === 'rail-compact' && r.fold.labels === 6 && r.fold.clean === 0);
  check('react', 'foldedIsSavedAsLayout', r.fold.saved.join() === 'rail-compact' && r.foldState.join() === 'true,false');
  check('react', 'theMarkFollowsTheFold', r.fold.markBetween >= 8 && r.fold.pokes <= 0.5 && r.fold.endMark >= 43 && r.fold.endMark <= 45);
  check('react', 'toAHeaderEverythingTravels', r.toTop.iconFirst <= 1 && r.toTop.iconBetween >= 5 && r.toTop.markBetween >= 5 && r.toTop.onItem <= 1.5 && r.toTop.rows === 1 && r.toTop.clean === 0);
  check('react', 'noRailNoButton', r.toTop.button === 0);
  check('react', 'aMenuInTheFoldedBarIsNotCut', r.menu.open && r.menu.expanded === 'true' && r.menu.corners.every((c) => c === '255,0,0') && r.menu.box[0] + r.menu.box[2] > r.menu.cell[0] + r.menu.cell[2] + 100 && r.menu.over === 'brands');
  // The live sidebar says it is folded and is not turned round; neither is the icon of a menu trigger (SPEC §14.37).
  check('react', 'theLiveSidebarSaysFoldedUnturned', r.menu.flip.menuTrigger === 'none' && r.menu.flip.foldedCollapse === 'none' && r.menu.flip.live === 'sidebar' && r.menu.flip.folded);
  check('react', 'thatMenuClosesBackToItsTrigger', r.menu.shut.join() === 'false,true,brand');

  // Tabs: on their own and held by the parent.
  const tabState = (id) =>
    page.evaluate((id) => {
      const rootEl = document.getElementById(id);
      const tabs = Array.from(rootEl.querySelectorAll('[role="tab"]'));
      const panels = Array.from(rootEl.querySelectorAll('[role="tabpanel"]'));
      return {
        focus: document.activeElement.textContent,
        selected: tabs.filter((t) => t.getAttribute('aria-selected') === 'true').map((t) => t.textContent).join(),
        stops: tabs.filter((t) => t.tabIndex === 0).map((t) => t.textContent).join(),
        shown: panels.filter((p) => !p.hidden).map((p) => document.getElementById(p.getAttribute('aria-labelledby')).textContent).join(),
        mounted: panels.filter((p) => p.children.length > 0).length,
        wired: tabs.every((t) => document.getElementById(t.getAttribute('aria-controls'))?.getAttribute('aria-labelledby') === t.id),
      };
    }, id);
  const free = page.getByRole('tablist', { name: 'Libres' });
  const start = await tabState('free');
  results.react.tabs = { start };
  results.react.tabs.motion = await page.evaluate(async () => {
    const rootEl = document.getElementById('free');
    const panels = rootEl.querySelector('.fx-tabs__panels');
    const before = [panels.getBoundingClientRect().height];
    const under = window.box('#after');
    rootEl.querySelectorAll('[role="tab"]')[1].click();
    const frames = await window.sample(() => ({ h: [panels.getBoundingClientRect().height], after: window.box('#after') }), 1000);
    await window.wait(900);
    const end = [panels.getBoundingClientRect().height];
    return { moved: end[0] - before[0], first: window.off(frames[0].h, before), between: window.between(frames.map((f) => f.h), before, end), afterBetween: window.between(frames.map((f) => f.after), under, window.box('#after')), style: panels.getAttribute('style') ?? '' };
  });
  results.react.tabs.clicked = await tabState('free');
  await free.getByRole('tab', { name: 'Larga' }).focus();
  // The next one is disabled: the arrow goes over it.
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(650);
  results.react.tabs.overDisabled = await tabState('free');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(650);
  results.react.tabs.wrapped = await tabState('free');
  await page.getByRole('tablist', { name: 'Controladas' }).getByRole('tab', { name: 'Dos' }).click();
  await page.waitForTimeout(650);
  results.react.tabs.held = await tabState('held');
  results.react.tabs.changes = await page.evaluate(() => window.out.changes);
  results.react.tabs.disabled = await free.getByRole('tab', { name: 'Apagada' }).isDisabled();
  const tb = results.react.tabs;
  check('react', 'tabsStart', tb.start.selected === 'Corta' && tb.start.stops === 'Corta' && tb.start.shown === 'Corta' && tb.start.mounted === 1 && tb.start.wired);
  check('react', 'tabsMorphThePanel', tb.motion.moved > 40 && tb.motion.first <= 1 && tb.motion.between >= 5 && tb.motion.afterBetween >= 5 && tb.motion.style === '');
  check('react', 'tabsShowOnePanelAndMountOnlyThatOne', tb.clicked.selected === 'Larga' && tb.clicked.shown === 'Larga' && tb.clicked.mounted === 1);
  check('react', 'tabsArrowsGoOverADisabledOne', tb.disabled && tb.overDisabled.selected === 'Media' && tb.overDisabled.focus === 'Media' && tb.wrapped.selected === 'Corta' && tb.wrapped.focus === 'Corta' && tb.wrapped.stops === 'Corta');
  check('react', 'tabsHeldByTheParent', tb.held.selected === 'Dos' && tb.held.shown === 'Dos');
  check('react', 'onChangeOncePerChange', tb.changes.join() === 'free:b,free:d,free:a,held:dos');
  await page.close();
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
