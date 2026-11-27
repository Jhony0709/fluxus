// Headless check of the first half of v0.18 (SPEC §14.24): tooltip, menu, dialog and disclosure of @fluxus-ui/ui.
// Markup, names, contrast as painted, the keyboard, the size a finger can touch, and the motion frame by frame.
// Run `node build-overlays-docs.mjs` first (it builds the packages, the bundles and the page).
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
const SHEETS = ['tooltip', 'menu', 'dialog', 'disclosure'];
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
const built = Math.min(...['dist/disclosure.js', 'dist/react.js', 'dist-docs/ui.global.js', 'dist-docs/harness.global.js', 'css/styles.css'].map((f) => statSync(join(ui, f)).mtimeMs), statSync(join(root, 'docs/overlays.html')).mtimeMs);
if (built < Math.max(newest(join(ui, 'src')), newest(join(ui, 'scripts')), newest(join(root, 'packages/core/src')), statSync(join(root, 'build-overlays-docs.mjs')).mtimeMs, ...SHEETS.map((f) => statSync(join(ui, `css/${f}.css`)).mtimeMs))) {
  console.error('What is built is older than its sources: run `node build-overlays-docs.mjs` first.');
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
const { transformSync } = createRequire(realpathSync(join(ui, 'node_modules/tsup/package.json')))('esbuild');
results.size = {
  ...Object.fromEntries(SHEETS.map((name) => [`${name}CssGzip`, gz(sheets[name])])),
  disclosureJsMinGzip: gz(transformSync(read('dist/disclosure.js'), { minify: true, format: 'esm' }).code),
  reactJsGzip: gz(read('dist/react.js')),
  stylesCssGzip: gz(read('css/styles.css')),
};
check('budget', 'everySheetUnder1kB', SHEETS.every((name) => results.size[`${name}CssGzip`] <= 1024));
check('budget', 'disclosureJsMinifiedUnderHalfAkB', results.size.disclosureJsMinGzip <= 512);
const all = Object.values(sheets).join('\n');
check('contract', 'nothingLoopsAndTransitionsOnlyPaint', !/@keyframes|animation\s*:/.test(all) && [...all.matchAll(/transition:\s*([^;]+);/g)].flatMap((m) => m[1].split(',').map((t) => t.trim().split(/\s+/)[0])).every((p) => ['color', 'background-color', 'border-color'].includes(p)));
check('build', 'noImportantAndInOneSheet', !all.includes('!important') && ['fx-tooltip', 'fx-menu', 'fx-dialog', 'fx-disclosure'].every((c) => read('css/styles.css').includes(c)));
const imports = (file) => [...read(file).matchAll(/from\s*["']([^"']+)["']/g)].map((m) => m[1]);
check('build', 'engineStaysLazy', ![...imports('dist/disclosure.js'), ...imports('dist/react.js')].some((i) => i === '@fluxus-ui/core' || i === '@fluxus-ui/core/cells' || i === '@fluxus-ui/react'));
const pkg = JSON.parse(read('package.json'));
check('build', 'entries', ['./disclosure', ...SHEETS.map((s) => `./${s}.css`)].every((e) => e in pkg.exports));
const paths = (text) => [...text.matchAll(/CHEVRON_(?:DOWN|UP) = '([^']+)'/g)].map((m) => m[1]).join();
check('build', 'thePageDrawsTheSameChevrons', paths(read('src/disclosure/attach.ts')) === paths(readFileSync(join(root, 'build-overlays-docs.mjs'), 'utf8')));

// Rendered on a server: closed, and nothing that jumps when the scripts come.
{
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  const R = await import(pathToFileURL(join(ui, 'dist/react.js')).href);
  results.server = {
    tooltip: html(h(R.Tooltip, { content: 'Ayuda' }, h('button', null, 'B'))),
    menu: html(h(R.Menu, { trigger: h('button', null, 'Opciones'), label: 'Opciones' }, h(R.MenuItem, null, 'Uno'), h(R.MenuSeparator), h(R.MenuItem, { disabled: true }, 'Dos'), h(R.MenuItem, { as: 'a', href: '/x' }, 'Tres'))),
    dialog: html(h(R.Dialog, { trigger: h('button', null, 'Abrir'), title: 'Título', actions: h('button', { 'data-fx-close': '' }, 'Cerrar') }, 'Cuerpo')),
    closed: html(h(R.Disclosure, { summary: 'Más' }, 'Dentro')),
    open: html(h(R.Disclosure, { summary: 'Más', defaultOpen: true }, 'Dentro')),
  };
  const s = results.server;
  check('server', 'tooltipHiddenWithItsRole', s.tooltip === '<span class="fx-anchor"><button>B</button></span><div class="fx-tooltip" role="tooltip" hidden="">Ayuda</div>');
  check('server', 'menuHiddenWithItsItems', s.menu.includes('<div role="menu" aria-label="Opciones" class="fx-menu" hidden="">') && (s.menu.match(/role="menuitem" tabindex="-1"/g) ?? []).length === 3 && s.menu.includes('disabled="" role="menuitem"') && s.menu.includes('<a href="/x" role="menuitem"') && s.menu.includes('role="separator"'));
  const id = s.dialog.match(/aria-labelledby="([^"]+)"/)?.[1];
  check('server', 'dialogClosedAndNamedByItsTitle', id && s.dialog.includes(`<h2 class="fx-dialog__title" id="${id}">Título</h2>`) && !s.dialog.includes(' open'));
  const region = s.closed.match(/aria-controls="([^"]+)"/)?.[1];
  check('server', 'disclosureState', region && s.closed.includes('aria-expanded="false"') && s.closed.includes(`<div id="${region}" hidden="">`) && s.open.includes('aria-expanded="true"') && !/<div id="[^"]+" hidden/.test(s.open));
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
const DOCS = pathToFileURL(join(root, 'docs/overlays.html')).href;

/* ---- A: closed, nothing takes room; the wrapper of a trigger has no box ---- */
{
  const page = await open(DOCS);
  results.closed = await page.evaluate(() => ({
    hidden: ['tip-copy', 'menu', 'submenu', 'dlg', 'dis-region'].map((id) => document.getElementById(id).getClientRects().length),
    anchors: Array.from(document.querySelectorAll('.fx-anchor')).map((el) => [getComputedStyle(el).display, el.getClientRects().length]),
  }));
  check('closed', 'nothingTakesRoom', results.closed.hidden.every((n) => n === 0));
  check('closed', 'theWrapperHasNoBox', results.closed.anchors.every(([d, n]) => d === 'contents' && n === 0));

  /* ---- B: names ---- */
  await page.hover('#tt-copy');
  await page.waitForTimeout(900);
  results.names = {
    tooltip: await page.evaluate(() => [document.getElementById('tt-copy').getAttribute('aria-describedby'), document.getElementById('tip-copy').matches(':popover-open')]),
  };
  await page.mouse.move(5, 5);
  await page.waitForTimeout(1100);
  await page.click('#menu-trigger');
  await page.waitForTimeout(700);
  results.names.menu = { name: await page.getByRole('menu', { name: 'Opciones del episodio' }).count(), items: await page.getByRole('menu', { name: 'Opciones del episodio' }).getByRole('menuitem').count(), expanded: await page.getAttribute('#menu-trigger', 'aria-expanded') };
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  const triggerBox = await page.evaluate(() => window.box('#dlg-trigger'));
  // The trigger becomes the dialog (SPEC §14.25): where it starts, read in the same task as the click, is the trigger's box,
  // and the trigger is gone from its place. (Read after a frame, a slow machine has already moved it on.)
  const firstFrame = await page.evaluate(() => {
    document.getElementById('dlg-trigger').click();
    return [window.box('#dlg'), getComputedStyle(document.getElementById('dlg-trigger')).visibility];
  });
  await page.waitForTimeout(900);
  results.names.dialog = await page.getByRole('dialog', { name: '¿Archivar «Qué es un agujero negro»?' }).count();
  await page.click('#dlg-cancel');
  await page.waitForTimeout(1200);
  results.names.grow = { triggerBox, firstFrame, after: await page.evaluate(() => [document.getElementById('dlg').open, getComputedStyle(document.getElementById('dlg-trigger')).visibility]) };
  const n = results.names;
  check('names', 'tooltipDescribesItsTrigger', n.tooltip.join() === 'tip-copy,true');
  check('names', 'menuWithItsItems', n.menu.name === 1 && n.menu.items >= 3 && n.menu.expanded === 'true');
  check('names', 'dialogNamedByItsTitle', n.dialog === 1);
  const g = n.grow;
  check('dialog', 'theTriggerBecomesTheDialogAndBack', Math.max(...g.firstFrame[0].map((v, i) => Math.abs(v - g.triggerBox[i]))) <= 1 && g.firstFrame[1] === 'hidden' && g.after.join() === 'false,visible');

  /* ---- C: contrast as painted, light and dark ---- */
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(300);
    results[`contrast-${scheme}`] = await page.evaluate(async () => {
      const cs = (el) => getComputedStyle(el);
      const pair = (el, bg = el) => window.contrast(cs(el).color, cs(bg).backgroundColor);
      const tip = document.getElementById('tip-copy');
      const menu = document.getElementById('menu');
      const dlg = document.getElementById('dlg');
      // Their colours, open or not, are those of their rules: read them shown, out of the way.
      for (const el of [tip, menu]) {
        el.hidden = false;
        el.style.position = 'fixed';
        el.style.left = '-2000px';
      }
      const out = {
        tooltip: pair(tip),
        menuItem: pair(menu.querySelector('.fx-menu__item'), menu),
        dialogTitle: pair(dlg.querySelector('.fx-dialog__title'), dlg),
        dialogBody: pair(dlg.querySelector('.fx-dialog__body'), dlg),
        disclosure: window.contrast(cs(document.getElementById('dis')).color, cs(document.querySelector('.o-card')).backgroundColor),
      };
      for (const el of [tip, menu]) {
        el.hidden = true;
        el.style.position = el.style.left = '';
      }
      return out;
    });
    check('contrast', scheme, Object.values(results[`contrast-${scheme}`]).every((v) => v >= 4.5));
  }
  await page.emulateMedia({ colorScheme: 'light' });

  /* ---- D: keyboard ---- */
  await page.focus('#menu-trigger');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(400);
  const first = await page.evaluate(() => document.activeElement.id);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  const sub = await page.evaluate(() => [document.getElementById('submenu').matches(':popover-open'), document.activeElement.id]);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  const chosen = await page.evaluate(() => [document.getElementById('chosen').textContent, document.getElementById('menu').matches(':popover-open'), document.activeElement.id]);
  // A disabled item: no click, the menu stays.
  await page.click('#menu-trigger');
  await page.waitForTimeout(700);
  await page.click('#menu-off', { force: true });
  await page.waitForTimeout(300);
  const disabled = await page.evaluate(() => [document.getElementById('menu').matches(':popover-open'), document.getElementById('chosen').textContent]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  // The disclosure: Tab, Enter, Space.
  await page.focus('#dis');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  const enter = await page.evaluate(() => [document.getElementById('dis').getAttribute('aria-expanded'), document.getElementById('dis-region').hidden]);
  await page.keyboard.press('Space');
  await page.waitForTimeout(900);
  const space = await page.evaluate(() => [document.getElementById('dis').getAttribute('aria-expanded'), document.getElementById('dis-region').hidden]);
  results.keys = { first, sub, chosen, disabled, enter, space };
  check('keys', 'menuByArrowsIntoTheSubmenu', first === 'menu-dup' && sub.join() === 'true,sub-1');
  check('keys', 'choosingClosesBoth', chosen.join() === 'Misterios,false,menu-trigger');
  check('keys', 'aDisabledItemDoesNothing', disabled.join() === 'true,Misterios');
  check('keys', 'disclosureByEnterAndSpace', enter.join() === 'true,false' && space.join() === 'false,true');

  /* ---- E: the size a finger can touch ---- */
  results.targets = await page.evaluate(() => ({ disclosure: window.box('#dis')[3], item: (() => {
    const menu = document.getElementById('menu');
    menu.hidden = false;
    const h = window.box('#menu-dup')[3];
    menu.hidden = true;
    return h;
  })() }));
  await page.close();
  const touch = await open(DOCS, { hasTouch: true });
  results.targets.coarseItem = await touch.evaluate(() => {
    const menu = document.getElementById('menu');
    menu.hidden = false;
    return window.box('#menu-dup')[3];
  });
  await touch.close();
  check('targets', 'disclosureAndItems', results.targets.disclosure >= 44 && results.targets.item >= 36 && results.targets.coarseItem >= 44);
}

/* ---- F: the disclosure, frame by frame ---- */
const disclosureRun = async (options, control = false) => {
  const page = await open(DOCS, options);
  const out = await page.evaluate(async (control) => {
    const body = document.getElementById('dis-body');
    const look = () => ({ h: body.getBoundingClientRect().height, below: document.getElementById('below').getBoundingClientRect().top });
    const before = look();
    if (control) document.getElementById('dis-region').hidden = false;
    else document.getElementById('dis').click();
    const opening = await window.sample(look, 1000);
    const icon = document.querySelector('#dis .fx-disclosure__icon [data-p="v"]')?.getAttribute('transform');
    document.getElementById('dis').click();
    const closing = await window.sample(look, 1000);
    const shut = document.querySelector('#dis .fx-disclosure__icon [data-p="v"]')?.hasAttribute('transform');
    return { before, opening, closing, icon, shut, style: body.getAttribute('style') ?? '', region: document.getElementById('dis-region').hidden };
  }, control);
  await page.close();
  const sum = (frames, from) => ({
    first: Math.round(Math.abs(frames[0].v.h - from) * 10) / 10,
    between: between(frames, (v) => v.h, from, frames.at(-1).v.h),
    step: paced(frames, (v) => v.h),
    end: Math.round(frames.at(-1).v.h * 10) / 10,
    follows: frames.every((f) => Math.abs(f.v.below - frames[0].v.below - (f.v.h - frames[0].v.h)) <= 1),
  });
  return { before: out.before.h, open: sum(out.opening, out.before.h), close: sum(out.closing, out.opening.at(-1).v.h), icon: out.icon, shut: out.shut, style: out.style, region: out.region };
};
{
  results.disclosure = await disclosureRun();
  results.disclosureReduced = await disclosureRun({ reducedMotion: 'reduce' });
  results.disclosureControl = await disclosureRun(undefined, true);
  const d = results.disclosure;
  const springs = (s) => s.first <= Math.max(1.5, s.step) && s.between >= 5 && s.step < 12 && s.follows;
  check('disclosure', 'closedTakesNoRoom', d.before === 0);
  check('disclosure', 'opensOnASpringAndWhatIsBelowFollows', springs(d.open) && d.open.end > 60 && d.icon === 'rotate(-180 8 8)' && d.shut === false);
  check('disclosure', 'closesTheSameWay', springs(d.close) && d.close.end === 0 && d.region && d.style === '');
  check('disclosure', 'reducedMotionAtOnce', results.disclosureReduced.open.between === 0 && results.disclosureReduced.open.end === d.open.end);
  check('disclosure', 'control_withoutTheMorphItJumps', results.disclosureControl.open.first === d.open.end && results.disclosureControl.open.between === 0);
}

/* ---- G: React 18 in StrictMode ---- */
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
    window.log = FluxusHarness.mountOverlays(document.getElementById('root'));
  });
  await page.waitForTimeout(400);
  results.react = { tooltips: await page.evaluate(() => [document.querySelectorAll('[role="tooltip"]').length, document.getElementById('r-tip-trigger').getAttribute('aria-describedby')]) };
  await page.focus('#r-tip-trigger');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(100);
  results.react.tipOpen = await page.evaluate(() => document.getElementById('r-tip').matches(':popover-open'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  // The menu and its submenu, attached though the submenu's effect runs before its parent's.
  await page.click('#r-menu-trigger');
  await page.waitForTimeout(700);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  results.react.submenu = await page.evaluate(() => [document.activeElement.id, document.getElementById('r-sub').closest('[role="menu"]').matches(':popover-open')]);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  await page.click('#r-dlg-trigger');
  await page.waitForTimeout(900);
  results.react.dialog = await page.evaluate(() => document.querySelector('.fx-dialog').open);
  await page.click('#r-dlg-close');
  await page.waitForTimeout(900);
  // Disclosures: free and controlled, through the morph though React renders.
  results.react.free = await page.evaluate(async () => {
    const body = document.querySelector('.r-free .fx-disclosure__body');
    const before = body.getBoundingClientRect().height;
    document.querySelector('.r-free .fx-disclosure__button').click();
    const frames = await window.sample(() => body.getBoundingClientRect().height, 1000);
    return { before, between: frames.filter((f) => f.v > before + 0.5 && f.v < frames.at(-1).v - 0.5).length, end: frames.at(-1).v };
  });
  results.react.controlled = await page.evaluate(async () => {
    const body = document.querySelector('.r-ctl .fx-disclosure__body');
    document.querySelector('.r-ctl .fx-disclosure__button').click();
    const frames = await window.sample(() => body.getBoundingClientRect().height, 1000);
    return { between: frames.filter((f) => f.v > 0.5 && f.v < frames.at(-1).v - 0.5).length, end: frames.at(-1).v, expanded: document.querySelector('.r-ctl .fx-disclosure__button').getAttribute('aria-expanded') };
  });
  results.react.log = await page.evaluate(() => window.log.slice());
  await page.close();
  const r = results.react;
  check('react', 'oneTooltipInStrictMode', r.tooltips.join() === '1,r-tip' && r.tipOpen);
  check('react', 'submenuAttachedAndChosen', r.submenu.join() === 'r-sub,true' && r.log.includes('sub') && r.log.filter((x) => x === 'menu:true').length === 1);
  check('react', 'dialogOpensAndCloses', r.dialog && r.log.join().includes('dialog:true,dialog:false'));
  check('react', 'disclosuresOnASpring', r.free.before === 0 && r.free.between >= 5 && r.free.end > 70 && r.controlled.between >= 5 && r.controlled.end > 50 && r.controlled.expanded === 'true' && r.log.filter((x) => x === 'dis:true').length === 1);
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
