// Headless check of the live icons (SPEC §14.36), on docs/icons.html.
// Run `node build-icons-docs.mjs` first.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('@playwright/test'));
}

const root = dirname(fileURLToPath(import.meta.url));
const pkg = join(root, 'packages/icons');
const doc = join(root, 'docs/icons.html');
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const newest = Math.max(...walk(join(pkg, 'src')).map((f) => statSync(f).mtimeMs));
if (statSync(doc).mtimeMs < newest) {
  console.error('docs/icons.html is older than packages/icons/src: run `node build-icons-docs.mjs` first.');
  process.exit(1);
}

const checks = {};
const results = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const I = await import(pathToFileURL(join(pkg, 'dist/index.js')).href);
const defs = Object.values(I).filter((v) => v && typeof v === 'object' && Array.isArray(v.parts));
const statesOf = (def) => ['rest', ...new Set(def.parts.flatMap((p) => Object.keys(p.on ?? {})))];

/* ---- Weight ---- */
const esbuild = (code, ...flags) => execFileSync('npx', ['esbuild', '--bundle', '--minify', '--format=esm', ...flags], { cwd: root, input: code });
const gz = (buf) => execFileSync('gzip', ['-9c'], { input: buf }).length;
{
  const own = gz(esbuild(`export { attachIcon } from './packages/icons/src/attach.ts';`, '--external:@fluxus-ui/core'));
  const whole = gz(esbuild(`export { attachIcon } from './packages/icons/src/attach.ts';`, '--alias:@fluxus-ui/core/base=./packages/core/src/base.ts'));
  const markup = gz(esbuild(`export { iconMarkup } from './packages/icons/src/pose.ts';`));
  const each = Object.fromEntries(defs.map((d) => [d.name, gz(esbuild(`export * from './packages/icons/src/icons/${d.name}.ts';`))]));
  results.weight = { own, whole, markup, heaviest: Object.entries(each).sort((a, b) => b[1] - a[1])[0], mean: Math.round(Object.values(each).reduce((a, b) => a + b, 0) / defs.length) };
  check('weight', 'engineAloneUnderTwoKilobytes', own <= 2048);
  check('weight', 'markupUnderOneKilobyte', markup <= 1024);
  check('weight', 'everyIconUnder400Bytes', Object.values(each).every((b) => b <= 400));
}

/* ---- The PNG for a native tab bar (SPEC §15.13) ---- */
{
  const { writeIconPngs } = await import(pathToFileURL(join(root, 'packages/icons/bin/icons-png.mjs')).href);
  const out = mkdtempSync(join(tmpdir(), 'fluxus-png-'));
  const files = await writeIconPngs({ out, size: 24, names: ['chat', 'lock'] });
  // Width, height and colour type from the IHDR of each PNG: 6 is RGBA, which a template tints by its alpha.
  const ihdr = (f) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20), b[25]]; };
  results.png = files.map((f) => [basename(f), ...ihdr(f)]);
  check('png', 'threeDensitiesWithAlpha', files.length === 6 && results.png.every(([name, w, h, type]) => w === h && w === 24 * (name.includes('@3x') ? 3 : name.includes('@2x') ? 2 : 1) && type === 6));
  rmSync(out, { recursive: true, force: true });
}

/* ---- Drawing rules ---- */
{
  check('rules', 'fiftyTwoIconsAndAllFollowThem', defs.length === 52 && defs.every((d) => I.validateIcon(d).length === 0));
  const part = (over) => ({ name: 'x', parts: [{ id: 'a', d: 'M3 4.5 L13 4.5', ...over }] });
  const rejected = (def) => I.validateIcon(def).length > 0;
  check('rules', 'aMorphWithOtherCommandsIsRejected', rejected(part({ on: { on: { d: 'M4 4 H12' } } })));
  check('rules', 'relativeOrCompactOutlinesAreRejected', rejected(part({ d: 'm3 4.5 l10 0' })) && rejected(part({ d: 'M3,4.5L13,4.5' })));
  check('rules', 'arcFlagsMustMatch', rejected(part({ d: 'M2 8 A6 6 0 0 1 14 8', on: { on: { d: 'M2 8 A6 6 0 1 1 14 8' } } })));
  check('rules', 'idsAndKicksAreChecked', rejected({ name: 'x', parts: [{ id: 'a', d: 'M1 1 L2 2' }, { id: 'a', d: 'M1 1 L2 2' }] }) && rejected({ ...part({}), kicks: { hover: [{ p: 'nope', k: 'r' }] } }));
  check('rules', 'aGoodOnePasses', !rejected(part({ on: { on: { d: 'M4 4 L12 12' } } })));
}

/* ---- Markup ---- */
{
  const rest = I.iconMarkup(I.menu);
  const named = I.iconMarkup(I.copy, { state: 'done', label: 'Copiado', className: 'mine' });
  check('markup', 'decorationByDefault', rest.includes('aria-hidden="true"') && !rest.includes('role=') && rest.includes('viewBox="0 0 16 16"') && rest.includes('width="1em"') && rest.includes('stroke="currentColor"'));
  check('markup', 'namedWhenLabelled', named.includes('role="img" aria-label="Copiado"') && !named.includes('aria-hidden') && named.includes('class="fx-i mine"') && named.includes('data-state="done"'));
  check('markup', 'atRestOnlyTheOutline', /<path data-p="top" d="M3 4.5 L13 4.5"\/>/.test(rest));
  check('markup', 'whatIsNotDrawnIsHidden', /data-p="tick" pathLength="1" d="[^"]+" visibility="hidden"/.test(I.iconMarkup(I.copy)) && /data-p="back"[^>]* visibility="hidden"/.test(named));
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const open = async (options = {}) => {
  const context = await browser.newContext({ viewport: { width: 1100, height: 900 }, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(pathToFileURL(doc).href);
  if (process.env.FX_CPU && options.javaScriptEnabled !== false) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  }
  if (options.javaScriptEnabled !== false) {
    await page.evaluate(() => {
      window.sample = (fn, ms) =>
        new Promise((done) => {
          const frames = [];
          const t0 = performance.now();
          const tick = () => {
            frames.push({ t: performance.now() - t0, v: fn() });
            if (performance.now() - t0 < ms) requestAnimationFrame(tick);
            else done(frames);
          };
          tick();
        });
      window.part = (icon, id) => document.querySelector(`button[data-icon="${icon}"] [data-p="${id}"]`);
      window.nums = (s) => (s ?? '').match(/-?[\d.]+/g)?.map(Number) ?? [];
      window.rot = (el) => Number(/rotate\((-?[\d.]+)/.exec(el.getAttribute('transform') ?? '')?.[1] ?? 0);
    });
  }
  return { page, errors, context };
};
const maxStep = (frames) => Math.max(0, ...frames.slice(1).map((f, i) => Math.max(...f.v.map((n, k) => Math.abs(n - frames[i].v[k])))));

{
  const { page, errors } = await open();

  /* ---- Every state at rest is the markup, and stays on the grid ---- */
  const table = defs.map((d) => ({ name: d.name, states: statesOf(d) }));
  results.rest = await page.evaluate(async (table) => {
    const { attachIcon, iconMarkup, partsMarkup } = FluxusIcons;
    const byName = window.iconsDocs.byName;
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:0;top:0;font-size:160px;line-height:0';
    document.body.append(box);
    const rows = [];
    for (const { name, states } of table) {
      for (const state of states) {
        const holder = document.createElement('span');
        holder.innerHTML = iconMarkup(byName[name]);
        box.append(holder);
        const svg = holder.firstElementChild;
        const handle = attachIcon(svg, byName[name]);
        rows.push({ name, state, svg, handle });
      }
    }
    await new Promise((r) => requestAnimationFrame(r));
    for (const row of rows) {
      if (row.name === 'upload') row.svg.dataset.progress = '0.5';
      if (row.state !== 'rest') row.svg.dataset.state = row.state;
    }
    await new Promise((r) => setTimeout(r, 1400));
    // Does this browser count the stroke in the box of a shape?
    const probe = document.createElement('span');
    probe.innerHTML = '<svg viewBox="0 0 16 16" width="1em" height="1em" stroke="currentColor" stroke-width="1.5"><path d="M2 8 H14"/></svg>';
    box.append(probe);
    const stroked = probe.querySelector('path').getBoundingClientRect().height > 1;
    const outsideOf = (svg) => {
      const frame = svg.getBoundingClientRect();
      let worst = 0;
      for (const el of svg.querySelectorAll('[data-p]')) {
        if (el.getAttribute('visibility') === 'hidden') continue;
        const r = el.getBoundingClientRect();
        const pad = stroked ? 0 : 7.5;
        worst = Math.max(worst, frame.left - (r.left - pad), frame.top - (r.top - pad), r.right + pad - frame.right, r.bottom + pad - frame.bottom);
      }
      return +(worst / 10).toFixed(2);
    };
    // Control: a line that reaches the edge sticks out by half its stroke less the half pixel it keeps.
    const ctl = document.createElement('span');
    ctl.innerHTML = iconMarkup({ name: 'ctl', parts: [{ id: 'a', d: 'M0.5 8 H15.5' }] });
    box.append(ctl);
    const control = outsideOf(ctl.firstElementChild);
    const out = [];
    for (const { name, state, svg, handle } of rows) {
      const want = document.createElement('span');
      want.innerHTML = `<svg>${partsMarkup(byName[name], state === 'rest' ? undefined : state, name === 'upload' ? 0.5 : 0)}</svg>`;
      const got = document.createElement('span');
      got.innerHTML = `<svg>${svg.innerHTML}</svg>`;
      out.push({ name, state, same: got.isEqualNode(want), outside: outsideOf(svg) });
      handle.destroy();
    }
    box.remove();
    return { out, control };
  }, table);
  results.gridControl = results.rest.control;
  results.rest = results.rest.out;
  check('rest', 'aLineToTheEdgeIsSeenLeaving', Math.abs(results.gridControl - 0.25) < 0.02);
  check('rest', 'everyStateAtRestIsItsMarkup', results.rest.length === 77 && results.rest.every((r) => r.same));
  check('rest', 'nothingLeavesTheGrid', results.rest.every((r) => r.outside <= 0.01));
  results.restFailed = results.rest.filter((r) => !r.same || r.outside > 0.01);

  /* ---- Morph: menu reads its button and crosses its lines ---- */
  const menu = page.locator('button[data-icon="menu"]');
  let run = page.evaluate(() => sample(() => nums(part('menu', 'top').getAttribute('d')), 1000));
  await menu.click();
  let frames = await run;
  const distinct = (fs) => new Set(fs.map((f) => f.v.join())).size;
  results.morph = { distinct: distinct(frames), step: maxStep(frames), first: frames[0].v, last: frames.at(-1).v };
  check('morph', 'startsAtRestAndPassesThroughShapes', frames[0].v.join() === '3,4.5,13,4.5' && distinct(frames) >= 8 && maxStep(frames) < 4);
  check('morph', 'endsAsTheOtherState', (await page.evaluate(() => part('menu', 'top').getAttribute('d'))) === 'M4 4 L12 12');
  check('morph', 'itReadTheButtonNotAnAttributeOfItsOwn', await page.evaluate(() => !document.querySelector('button[data-icon="menu"] svg').hasAttribute('data-state') && document.querySelector('button[data-icon="menu"]').getAttribute('aria-expanded') === 'true'));
  // Sent back half way: it turns round, it does not jump.
  await menu.click();
  await page.waitForTimeout(900);
  run = page.evaluate(() => sample(() => nums(part('menu', 'top').getAttribute('d')), 1200));
  await menu.click();
  await page.waitForTimeout(70);
  await menu.click();
  frames = await run;
  results.turn = { step: maxStep(frames), far: Math.max(...frames.map((f) => f.v[3])), end: frames.at(-1).v };
  check('morph', 'sentBackItTurnsRoundWithoutAJump', maxStep(frames) < 4 && results.turn.far > 4.6 && results.turn.far < 11.9 && frames.at(-1).v.join() === '3,4.5,13,4.5');

  /* ---- Draw and replace: copy ---- */
  run = page.evaluate(() =>
    sample(() => {
      const of = (id) => {
        const el = part('copy', id);
        return el.getAttribute('visibility') === 'hidden' ? 0 : el.hasAttribute('stroke-dasharray') ? parseFloat(el.getAttribute('stroke-dasharray')) : 1;
      };
      return [of('back'), of('tick'), nums(part('copy', 'front').getAttribute('d')).length];
    }, 900),
  );
  await page.locator('button[data-icon="copy"]').click();
  frames = await run;
  const back = frames.map((f) => f.v[0]);
  const tick = frames.map((f) => f.v[1]);
  results.draw = { back: new Set(back).size, tick: new Set(tick).size };
  check('draw', 'theSheetBehindIsUndrawn', back[0] === 1 && back.at(-1) === 0 && new Set(back).size >= 6 && back.every((v, i) => i === 0 || v <= back[i - 1] + 0.001));
  check('draw', 'theTickIsWrittenAfterIt', tick[0] === 0 && tick.at(-1) === 1 && new Set(tick).size >= 6 && tick.every((v, i) => i === 0 || v >= tick[i - 1] - 0.03) && frames.find((f) => f.v[1] > 0).t > frames.find((f) => f.v[0] < 1).t);
  await page.waitForTimeout(2600);
  check('draw', 'andItComesBack', await page.evaluate(() => part('copy', 'tick').getAttribute('visibility') === 'hidden' && !part('copy', 'back').hasAttribute('stroke-dasharray') && !part('copy', 'back').hasAttribute('visibility')));

  /* ---- A push: the bell rings with the pointer and comes back ---- */
  const bell = await page.locator('button[data-icon="bell"]').boundingBox();
  await page.mouse.move(5, 5);
  run = page.evaluate(() => sample(() => [rot(part('bell', 'body')), rot(part('bell', 'clapper'))], 1600));
  await page.mouse.move(bell.x + bell.width / 2, bell.y + bell.height / 2);
  frames = await run;
  const body = frames.map((f) => f.v[0]);
  results.kick = { peak: Math.max(...body.map(Math.abs)), distinct: new Set(body).size, step: maxStep(frames) };
  check('kick', 'itSwingsAndComesBack', results.kick.peak > 4 && results.kick.peak < 30 && new Set(body).size >= 10 && body.at(-1) === 0);
  check('kick', 'theClapperFollowsLater', frames.find((f) => f.v[1] !== 0).t > frames.find((f) => f.v[0] !== 0).t);
  check('kick', 'itLeavesNothing', await page.evaluate(() => !part('bell', 'body').hasAttribute('transform') && !part('bell', 'clapper').hasAttribute('transform')));
  await page.mouse.move(5, 5);
  const touched = await page.evaluate(async () => {
    document.querySelector('button[data-icon="bell"]').dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    await new Promise((r) => setTimeout(r, 200));
    return part('bell', 'body').hasAttribute('transform');
  });
  check('kick', 'aFingerIsNotAHover', !touched);

  /* ---- A whole turn: refresh ---- */
  run = page.evaluate(() => sample(() => [rot(part('refresh', 'arc'))], 2500));
  await page.locator('button[data-icon="refresh"]').click();
  frames = await run;
  const turn = frames.map((f) => f.v[0]);
  results.fullTurn = { max: Math.max(...turn), end: turn.at(-1) };
  check('kick', 'aWholeTurnEndsWhereItBegan', Math.max(...turn) > 330 && turn.at(-1) === 0 && (await page.evaluate(() => !part('refresh', 'arc').hasAttribute('transform'))));

  /* ---- Second batch: a nudge where it points, a quarter turn, a press that shrinks ---- */
  const nudge = async (name, read) => {
    const b = await page.locator(`button[data-icon="${name}"]`).boundingBox();
    await page.mouse.move(5, 5);
    const run = page.evaluate((read) => sample(() => [new Function('el', read)(document.querySelector(`button[data-icon="${'NAME'}"] [data-p]`.replace('NAME', window.nudgeName)))], 900), read);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    const v = (await run).map((f) => f.v[0]);
    await page.mouse.move(5, 5);
    return { peak: Math.max(...v.map(Math.abs)), sign: Math.sign(v.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)), distinct: new Set(v).size, end: v.at(-1) };
  };
  const tx = "return Number(/translate\\((-?[\\d.]+) (-?[\\d.]+)/.exec(el.getAttribute('transform') ?? '')?.[1] ?? 0)";
  const ty = "return Number(/translate\\((-?[\\d.]+) (-?[\\d.]+)/.exec(el.getAttribute('transform') ?? '')?.[2] ?? 0)";
  results.nudge = {};
  for (const [name, read, sign] of [['arrow-right', tx, 1], ['arrow-left', tx, -1], ['arrow-up', ty, -1], ['arrow-down', ty, 1]]) {
    await page.evaluate((n) => (window.nudgeName = n), name);
    results.nudge[name] = await nudge(name, read);
    results.nudge[name].want = sign;
  }
  check('kick2', 'eachArrowIsPushedWhereItPoints', Object.values(results.nudge).every((r) => r.sign === r.want && r.peak > 0.6 && r.peak < 3 && r.distinct >= 8 && r.end === 0));
  run = page.evaluate(() => sample(() => [rot(part('plus', 'cross'))], 1800));
  await page.locator('button[data-icon="plus"]').click();
  const quarter = (await run).map((f) => f.v[0]);
  results.quarter = { max: Math.max(...quarter), end: quarter.at(-1) };
  check('kick2', 'aQuarterTurnEndsAsItBegan', results.quarter.max > 80 && results.quarter.max < 100 && results.quarter.end === 0 && (await page.evaluate(() => !part('plus', 'cross').hasAttribute('transform'))));
  run = page.evaluate(() => sample(() => [Number(/scale\(([\d.]+)\)/.exec(part('close', 'x').getAttribute('transform') ?? '')?.[1] ?? 1)], 900));
  await page.locator('button[data-icon="close"]').click();
  const shrink = (await run).map((f) => f.v[0]);
  results.shrink = { min: Math.min(...shrink), end: shrink.at(-1) };
  check('kick2', 'aPressedCrossShrinksAndComesBack', results.shrink.min < 0.95 && results.shrink.min > 0.6 && results.shrink.end === 1);

  /* ---- The tick: written from nothing, then bent into a dash ---- */
  const dash = () => sample(() => [part('tick', 'v').getAttribute('visibility') === 'hidden' ? 0 : parseFloat(part('tick', 'v').getAttribute('stroke-dasharray') ?? '1'), nums(part('tick', 'v').getAttribute('d')).join()], 700);
  run = page.evaluate(dash);
  await page.locator('button[data-icon="tick"]').click();
  frames = await run;
  const written = frames.map((f) => f.v[0]);
  check('tick', 'writtenFromNothing', written[0] === 0 && written.at(-1) === 1 && new Set(written).size >= 6);
  run = page.evaluate(dash);
  await page.locator('button[data-icon="tick"]').click();
  frames = await run;
  check('tick', 'thenBentIntoADash', new Set(frames.map((f) => f.v[1])).size >= 6 && frames.at(-1).v[1] === '4,8,8,8,12,8' && frames.every((f) => f.v[0] === 1));
  await page.locator('button[data-icon="tick"]').click();
  await page.waitForTimeout(700);
  check('tick', 'andBackToNothing', await page.evaluate(() => part('tick', 'v').getAttribute('visibility') === 'hidden'));

  /* ---- Progress: the tray fills, then the arrow gives way to a tick ---- */
  await page.locator('button[data-icon="upload"]').click();
  await page.waitForTimeout(1250);
  const half = await page.evaluate(() => ({ progress: Number(document.querySelector('button[data-icon="upload"] svg').dataset.progress), dash: parseFloat(part('upload', 'fill').getAttribute('stroke-dasharray') ?? '1'), tray: Number(part('upload', 'tray').getAttribute('opacity')) }));
  results.progress = half;
  check('progress', 'theFillFollowsTheProgress', half.progress > 0.3 && half.progress < 0.9 && Math.abs(half.dash - half.progress) < 0.2 && half.tray > 0.3 && half.tray < 0.4);
  await page.waitForTimeout(1900);
  check('progress', 'thenATick', await page.evaluate(() => part('upload', 'stem').getAttribute('visibility') === 'hidden' && !part('upload', 'tick').hasAttribute('visibility') && !part('upload', 'tick').hasAttribute('stroke-dasharray')));
  await page.waitForTimeout(2600);
  check('progress', 'andBackToTheArrow', await page.evaluate(() => !part('upload', 'stem').hasAttribute('visibility') && part('upload', 'tick').getAttribute('visibility') === 'hidden' && part('upload', 'fill').getAttribute('visibility') === 'hidden'));

  /* ---- Drawn as it appears: the tick in its circle ---- */
  run = page.evaluate(() =>
    sample(() => {
      const of = (id) => {
        const el = part('check', id);
        return el.getAttribute('visibility') === 'hidden' ? 0 : el.hasAttribute('stroke-dasharray') ? parseFloat(el.getAttribute('stroke-dasharray')) : 1;
      };
      return [of('ring'), of('tick')];
    }, 1200),
  );
  await page.locator('button[data-icon="check"]').click();
  frames = await run;
  check('draw', 'theCircleThenTheTick', frames[0].v.join() === '0,0' && frames.at(-1).v.join() === '1,1' && frames.find((f) => f.v[1] > 0).t > frames.find((f) => f.v[0] > 0).t);

  /* ---- Thirty at once ---- */
  run = page.evaluate(() => sample(() => 0, 700));
  await page.locator('#stress').click();
  frames = await run;
  const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t).sort((a, b) => a - b);
  results.thirty = { frames: frames.length, p95: +gaps[Math.floor(gaps.length * 0.95)].toFixed(1), worst: +gaps.at(-1).toFixed(1) };
  check('load', 'thirtyAtOnceKeepTheFrameRate', process.env.FX_CPU ? true : results.thirty.p95 <= 34);
  check('load', 'andAllArrive', await page.evaluate(() => [...document.querySelectorAll('#thirty svg[data-fx-icon="menu"] [data-p="top"]')].every((el) => el.getAttribute('d') === 'M4 4 L12 12')));

  /* ---- Attached to a control already on: it shows that state at once ---- */
  results.late = await page.evaluate(() => {
    const b = document.createElement('button');
    b.setAttribute('aria-expanded', 'true');
    b.innerHTML = FluxusIcons.iconMarkup(FluxusIcons.sidebar);
    document.body.append(b);
    const handle = FluxusIcons.attachIcon(b.firstElementChild, FluxusIcons.sidebar);
    const out = { bar: b.querySelector('[data-p="bar"]').getAttribute('transform'), arrow: b.querySelector('[data-p="arrow"]').getAttribute('d') };
    handle.destroy();
    b.remove();
    return out;
  });
  check('state', 'attachedToAnOpenControlItLooksOpen', results.late.bar === 'translate(1.5 0)' && results.late.arrow === 'M10.75 6.25 L9 8 L10.75 9.75');

  /* ---- React, under StrictMode ---- */
  const harness = execFileSync('npx', ['esbuild', 'packages/icons/scripts/harness.tsx', '--bundle', '--minify', '--format=iife', '--alias:@fluxus-ui/core/base=./packages/core/src/base.ts', '--define:process.env.NODE_ENV="production"', '--jsx=automatic'], { cwd: root, maxBuffer: 1 << 26 });
  await page.addScriptTag({ content: harness.toString() });
  results.react = await page.evaluate(async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const unmount = mountIcons(host);
    await new Promise((r) => setTimeout(r, 100));
    const a = document.createElement('div');
    a.innerHTML = serverIcon();
    const b = document.createElement('div');
    b.innerHTML = staticIcon();
    const top = () => host.querySelector('#r-menu [data-p="top"]');
    const run = sample(() => nums(top().getAttribute('d')), 900);
    host.querySelector('#r-menu').click();
    const frames = await run;
    const tick = () => host.querySelector('#r-copy [data-p="tick"]');
    host.querySelector('#r-copy').click();
    await new Promise((r) => setTimeout(r, 120));
    const midway = tick().getAttribute('stroke-dasharray');
    await new Promise((r) => setTimeout(r, 900));
    const out = { server: a.firstElementChild.isEqualNode(b.firstElementChild), parts: host.querySelectorAll('#r-menu [data-p]').length, distinct: new Set(frames.map((f) => f.v.join())).size, end: top().getAttribute('d'), midway, done: !tick().hasAttribute('visibility') && !tick().hasAttribute('stroke-dasharray') };
    unmount();
    host.remove();
    return out;
  });
  check('react', 'theServerPaintsTheSameMarkup', results.react.server);
  check('react', 'oneEngineUnderStrictMode', results.react.parts === 3 && results.react.distinct >= 8 && results.react.end === 'M4 4 L12 12');
  check('react', 'aStatePropIsAnimatedNotRepainted', results.react.midway !== null && results.react.done);

  results.errors = errors;
  check('page', 'noErrors', errors.length === 0);
  await page.context().close();
}

/* ---- Reduced motion: states change at once, nothing swings ---- */
{
  const { page, errors } = await open({ reducedMotion: 'reduce' });
  const run = page.evaluate(() => sample(() => nums(part('menu', 'top').getAttribute('d')), 500));
  await page.locator('button[data-icon="menu"]').click();
  const frames = await run;
  check('reduced', 'aStateChangesAtOnce', new Set(frames.map((f) => f.v.join())).size <= 2 && frames.at(-1).v.join() === '4,4,12,12');
  const bell = await page.locator('button[data-icon="bell"]').boundingBox();
  const swing = page.evaluate(() => sample(() => [rot(part('bell', 'body'))], 400));
  await page.mouse.move(bell.x + 10, bell.y + 10);
  check('reduced', 'nothingSwings', (await swing).every((f) => f.v[0] === 0));
  check('reduced', 'noErrors', errors.length === 0);
  await page.context().close();
}

/* ---- Without JavaScript: the same icons, standing still ---- */
{
  const { page } = await open({ javaScriptEnabled: false });
  const paths = await page.locator('button[data-icon="menu"] svg path').count();
  const hidden = await page.locator('button[data-icon="check"] svg path[visibility="hidden"]').count();
  const size = await page.locator('button[data-icon="menu"] svg').boundingBox();
  check('static', 'withoutScriptsTheIconsAreThere', paths === 3 && hidden === 2 && Math.round(size.width) === 18);
  await page.context().close();
}

await browser.close();
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
const { rest, ...shown } = results;
console.log(JSON.stringify(shown, null, 1));
console.log(failed.length ? `${total - failed.length}/${total} checks passed; failed: ${failed.join(', ')}` : `${total}/${total} checks passed`);
process.exit(failed.length ? 1 : 0);
