// Headless check of the tooltip of the core (SPEC §14.23): the ARIA tooltip pattern, WCAG 1.4.13, when it opens and
// closes, where it goes, the top layer, and its motion out of its trigger and back, frame by frame.
// Run `node build-docs.mjs` first (it bundles the core this suite loads).
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('@playwright/test'));
}

const root = dirname(fileURLToPath(import.meta.url));
const core = join(root, 'packages/core');
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
if (statSync(join(core, 'dist-docs/index.global.js')).mtimeMs < newest(join(core, 'src'))) {
  console.error('packages/core/dist-docs is older than its sources: run `node build-docs.mjs` first.');
  process.exit(1);
}
const bundle = readFileSync(join(core, 'dist-docs/index.global.js'), 'utf8');

const results = {};
const checks = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};

/* ---- Without a browser: what it weighs ---- */
{
  const local = createRequire(join(core, 'package.json'));
  const { buildSync } = createRequire(local.resolve('tsup'))('esbuild');
  const size = (code) =>
    gzipSync(buildSync({ stdin: { contents: code, resolveDir: join(core, 'src'), loader: 'ts' }, bundle: true, minify: true, format: 'esm', write: false }).outputFiles[0].text, { level: 9 }).length;
  results.size = { attachTooltip: size("export { attachTooltip } from './tooltip';"), withBud: size("export { attachTooltip } from './tooltip'; export { budEffect } from './bud';"), attachMenu: size("export { attachMenu } from './menu';"), both: size("export { attachTooltip } from './tooltip'; export { attachMenu } from './menu';") };
  // The bud is the default since 2026-11-21 (SPEC §14.27): it comes with the tooltip, and the reveal does not.
  check('size', 'theBudIsTheDefault', results.size.attachTooltip <= 5600 && Math.abs(results.size.withBud - results.size.attachTooltip) <= 40);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const FRAME = 1000 / 60;
const html = (body, css = '') => `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.4 system-ui;color:rgb(10,20,30)}
button{inline-size:40px;block-size:32px}
.tip{inline-size:180px;padding:6px 10px;background:rgb(255,0,0);color:#fff;border-radius:6px}
${css}</style></head><body>${body}</body></html>`;
const open = async (body, { css = '', viewport = { width: 900, height: 600 }, ...options } = {}) => {
  const page = await browser.newPage({ viewport, ...options });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  await page.setContent(html(body, css));
  await page.addScriptTag({ content: bundle });
  await page.evaluate(() => {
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
    // The part of the tooltip its clip lets through, as a share of its box.
    window.seen = (id) => {
      const tip = document.getElementById(id);
      if (tip.hidden) return 0;
      const clip = tip.style.clipPath;
      const r = tip.getBoundingClientRect();
      if (!clip) return Number(getComputedStyle(tip).opacity);
      // Serialized as the inset shorthand: one to four values, and no radius when it is 0.
      const v = clip.replace(/round.*$/, '').match(/-?[\d.]+px/g).map(parseFloat);
      const [t, ri, b, l] = [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]];
      const w = Math.max(0, Math.min(r.width, r.width - Math.max(0, ri)) - Math.max(0, l));
      const h = Math.max(0, Math.min(r.height, r.height - Math.max(0, b)) - Math.max(0, t));
      return Math.round(((w * h) / (r.width * r.height)) * 1000) / 1000;
    };
    window.isOpen = (id) => document.getElementById(id).matches(':popover-open');
  });
  return page;
};
const ONE = '<div style="padding:200px 300px"><button id="t" aria-label="Duplicar">D</button><div class="tip" id="tip">Duplica el episodio</div><button id="u" aria-label="Archivar">A</button><div class="tip" id="tip2">Lo archiva</div></div>';

/* ---- A: ARIA ---- */
{
  const page = await open(ONE);
  results.aria = await page.evaluate(() => {
    const t = document.getElementById('t');
    const tip = document.getElementById('tip');
    t.setAttribute('aria-describedby', 'otro');
    const h = Fluxus.attachTooltip(t, tip);
    const on = { role: tip.getAttribute('role'), described: t.getAttribute('aria-describedby'), hidden: tip.hidden, popover: tip.getAttribute('popover'), focusable: tip.tabIndex };
    h.destroy();
    const off = { role: tip.getAttribute('role'), described: t.getAttribute('aria-describedby'), popover: tip.getAttribute('popover') };
    const u = document.getElementById('u');
    const tip2 = document.getElementById('tip2');
    Fluxus.attachTooltip(u, tip2, { describes: false });
    return { on, off, echo: { described: u.getAttribute('aria-describedby'), hidden: tip2.getAttribute('aria-hidden') } };
  });
  const a = results.aria;
  check('aria', 'tooltipDescribesItsTrigger', a.on.role === 'tooltip' && a.on.described === 'otro tip' && a.on.hidden && a.on.popover === 'manual' && a.on.focusable === -1);
  check('aria', 'destroyGivesItBack', a.off.role === null && a.off.described === 'otro' && a.off.popover === null);
  check('aria', 'anEchoIsHidden', a.echo.described === null && a.echo.hidden === 'true');
  await page.close();
}
{
  // The accessible description, as Chromium computes it.
  const page = await open(ONE);
  await page.evaluate(() => Fluxus.attachTooltip(document.getElementById('t'), document.getElementById('tip')));
  const cdp = await page.context().newCDPSession(page);
  const { root: doc } = await cdp.send('DOM.getDocument');
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: doc.nodeId, selector: '#t' });
  const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
  results.aria.computed = { name: nodes[0]?.name?.value, description: nodes[0]?.description?.value };
  check('aria', 'aScreenReaderGetsTheDescription', results.aria.computed.name === 'Duplicar' && results.aria.computed.description === 'Duplica el episodio');
  await page.close();
}

/* ---- B: under the pointer: after the delay; the pointer can go onto it; it goes when the pointer goes ---- */
{
  const page = await open(ONE);
  await page.evaluate(() => {
    window.tt = Fluxus.attachTooltip(document.getElementById('t'), document.getElementById('tip'));
    window.tu = Fluxus.attachTooltip(document.getElementById('u'), document.getElementById('tip2'));
  });
  const t = await page.evaluate(() => window.box('#t'));
  await page.mouse.move(t[0] + 20, t[1] + 16);
  await page.waitForTimeout(250);
  const early = await page.evaluate(() => window.isOpen('tip'));
  await page.waitForTimeout(300);
  const late = await page.evaluate(() => window.isOpen('tip'));
  await page.waitForTimeout(500);
  // Onto the tooltip, through the gap.
  const tip = await page.evaluate(() => window.box('#tip'));
  await page.mouse.move(tip[0] + tip[2] / 2, tip[1] + tip[3] / 2, { steps: 4 });
  await page.waitForTimeout(500);
  const onTip = await page.evaluate(() => window.tt.isOpen);
  // Away from both.
  await page.mouse.move(5, 5);
  await page.waitForTimeout(60);
  const inGrace = await page.evaluate(() => window.tt.isOpen);
  await page.waitForTimeout(1100);
  const gone = await page.evaluate(() => [window.tt.isOpen, window.isOpen('tip'), document.getElementById('tip').hidden]);
  // Warm: another one right after opens without the delay.
  await page.evaluate(() => window.tt.open());
  await page.waitForTimeout(500);
  await page.evaluate(() => window.tt.close());
  const u = await page.evaluate(() => window.box('#u'));
  await page.mouse.move(u[0] + 20, u[1] + 16);
  await page.waitForTimeout(60);
  const warm = await page.evaluate(() => window.tu.isOpen);
  results.hover = { early, late, onTip, inGrace, gone, warm };
  check('hover', 'opensAfterTheDelay', !early && late);
  check('hover', 'thePointerCanGoOntoIt', onTip && inGrace);
  check('hover', 'goesWhenThePointerGoes', gone.join() === 'false,false,true');
  check('hover', 'theNextOneDoesNotWait', warm);
  await page.close();
}

/* ---- C: keyboard, Escape, a click, touch ---- */
{
  const page = await open(ONE);
  await page.evaluate(() => {
    window.changes = [];
    window.tt = Fluxus.attachTooltip(document.getElementById('t'), document.getElementById('tip'), { onOpenChange: (o) => window.changes.push(o) });
  });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(30);
  const byTab = await page.evaluate(() => [document.activeElement.id, window.tt.isOpen]);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1100);
  const esc = await page.evaluate(() => [document.activeElement.id, window.tt.isOpen, document.getElementById('tip').hidden]);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(30);
  const back = await page.evaluate(() => window.tt.isOpen);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(30);
  const blur = await page.evaluate(() => window.tt.isOpen);
  // A click focuses it, but a click is not the keyboard: no tooltip. And a press closes an open one.
  await page.mouse.click(5, 5);
  await page.evaluate(() => document.activeElement.blur());
  const t = await page.evaluate(() => window.box('#t'));
  await page.mouse.move(t[0] + 20, t[1] + 16);
  await page.waitForTimeout(550);
  const hovered = await page.evaluate(() => window.tt.isOpen);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(30);
  const pressed = await page.evaluate(() => [window.tt.isOpen, document.activeElement.id]);
  await page.mouse.move(5, 5);
  await page.waitForTimeout(700);
  // Touch: no pointer over it, no tooltip.
  const touched = await page.evaluate(async () => {
    const t = document.getElementById('t');
    t.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    await window.wait(600);
    return window.tt.isOpen;
  });
  results.keys = { byTab, esc, back, blur, hovered, pressed, touched, changes: await page.evaluate(() => window.changes.length) };
  check('keys', 'keyboardFocusOpensAtOnce', byTab.join() === 't,true' && back);
  check('keys', 'escapeDismissesWithoutMovingTheFocus', esc.join() === 't,false,true');
  check('keys', 'blurCloses', !blur);
  check('keys', 'aPressCloses', hovered && pressed.join() === 'false,t');
  check('keys', 'notOnTouch', !touched);
  await page.close();
}

/* ---- D: where it goes ---- */
{
  const page = await open(
    `<button id="mid" style="position:fixed;left:430px;top:280px">M</button><div class="tip" id="tip-mid">Arriba</div>
     <button id="top" style="position:fixed;left:430px;top:4px">T</button><div class="tip" id="tip-top">Se da la vuelta</div>
     <button id="edge" style="position:fixed;left:2px;top:280px">E</button><div class="tip" id="tip-edge">Sin salirse</div>
     <button id="side" style="position:fixed;left:430px;top:420px">S</button><div class="tip" id="tip-side">A la derecha</div>`,
  );
  results.place = await page.evaluate(async () => {
    const at = (id, opts) => {
      const h = Fluxus.attachTooltip(document.getElementById(id), document.getElementById(`tip-${id}`), opts);
      h.open();
      return h;
    };
    at('mid');
    at('top');
    at('edge');
    at('side', { placement: 'right' });
    await window.wait(700);
    const get = (id) => ({ t: window.box(`#${id}`), p: window.box(`#tip-${id}`), side: document.getElementById(`tip-${id}`).dataset.fxSide });
    return { mid: get('mid'), top: get('top'), edge: get('edge'), side: get('side') };
  });
  const p = results.place;
  const centre = (r) => r[0] + r[2] / 2;
  const middle = (r) => r[1] + r[3] / 2;
  check('place', 'aboveCentredAtItsGap', p.mid.side === 'top' && Math.abs(centre(p.mid.p) - centre(p.mid.t)) <= 1 && Math.abs(p.mid.p[1] + p.mid.p[3] + 10 - p.mid.t[1]) <= 1);
  check('place', 'flipsWhenItDoesNotFit', p.top.side === 'bottom' && Math.abs(p.top.p[1] - (p.top.t[1] + p.top.t[3] + 10)) <= 1);
  check('place', 'staysInsideTheWindow', Math.abs(p.edge.p[0] - 8) <= 1);
  check('place', 'besideWhenAsked', p.side.side === 'right' && Math.abs(p.side.p[0] - (p.side.t[0] + p.side.t[2] + 10)) <= 1 && Math.abs(middle(p.side.p) - middle(p.side.t)) <= 1);
  await page.close();
}

/* ---- E: the top layer: nothing cuts it, and it follows its trigger ---- */
{
  const page = await open(
    `<div id="box" style="position:fixed;left:300px;top:250px;inline-size:120px;block-size:60px;overflow:hidden;contain:paint;transform:translateZ(0)"><div id="scroller" style="block-size:60px;overflow:auto"><div style="block-size:400px;padding-top:20px"><button id="t">T</button><div class="tip" id="tip">Fuera de la caja</div></div></div></div>`,
  );
  results.top = await page.evaluate(async () => {
    Fluxus.attachTooltip(document.getElementById('t'), document.getElementById('tip')).open();
    await window.wait(700);
    const tip = window.box('#tip');
    const box = window.box('#box');
    const hit = document.elementFromPoint(tip[0] + tip[2] / 2, tip[1] + tip[3] / 2)?.id;
    document.getElementById('scroller').scrollTop = 10;
    await window.wait(100);
    return { open: window.isOpen('tip'), outside: tip[1] < box[1], hit, after: window.box('#tip'), trigger: window.box('#t'), position: getComputedStyle(document.getElementById('tip')).position };
  });
  const r = results.top;
  check('top', 'nothingAroundCutsIt', r.open && r.outside && r.hit === 'tip' && r.position === 'fixed');
  check('top', 'followsItsTrigger', Math.abs(r.after[1] + r.after[3] + 10 - r.trigger[1]) <= 1);
  await page.close();
}

/* ---- F: born from its trigger and back, frame by frame ---- */
const motion = async (options) => {
  const page = await open(ONE, options);
  const out = await page.evaluate(async () => {
    // The box it opens from: revealEffect (SPEC §14.23); the default is the bud, in H.
    window.tt = Fluxus.attachTooltip(document.getElementById('t'), document.getElementById('tip'), { effect: Fluxus.revealEffect });
    window.tt.open();
    const look = () => ({ s: window.seen('tip'), c: document.getElementById('tip').style.clipPath !== '' });
    const opening = await window.sample(look, 1000);
    const style = document.getElementById('tip').style.clipPath;
    window.tt.close();
    const closing = await window.sample(look, 1000);
    // Turned back halfway.
    window.tt.open();
    await window.wait(90);
    const half = window.seen('tip');
    window.tt.close();
    const turn = await window.sample(look, 1000);
    return { opening, style, closing, half, turn, hidden: document.getElementById('tip').hidden };
  });
  await page.close();
  const steps = (frames) => Math.max(...frames.slice(1).map((f, i) => Math.abs(f.v.s - frames[i].v.s) / Math.max(1, (f.at - frames[i].at) / FRAME)));
  return {
    first: out.opening[0].v.s,
    between: out.opening.filter((f) => f.v.s > 0.03 && f.v.s < 0.97).length,
    clipped: out.opening.filter((f) => f.v.c).length,
    end: out.opening.at(-1).v.s,
    cleared: out.style === '',
    closeBetween: out.closing.filter((f) => f.v.s > 0.03 && f.v.s < 0.97).length,
    closed: out.closing.at(-1).v.s,
    half: out.half,
    turnStep: Math.round(steps(out.turn) * 1000) / 1000,
    hidden: out.hidden,
  };
};
{
  results.motion = await motion();
  results.reduced = await motion({ reducedMotion: 'reduce' });
  const m = results.motion;
  check('motion', 'startsAsTheTriggersBox', m.first <= 0.2);
  check('motion', 'opensOnASpring', m.between >= 5 && m.end === 1 && m.cleared);
  check('motion', 'goesBackIntoItsTrigger', m.closeBetween >= 3 && m.closed === 0 && m.hidden);
  check('motion', 'turnsBackWithoutAJump', m.half > 0.05 && m.half < 0.95 && m.turnStep < 0.3);
  // Control: with reduced motion there is no growing out of anything.
  check('motion', 'control_reducedMotionOnlyFades', results.reduced.clipped === 0 && results.reduced.end === 1 && m.clipped >= 5);
}

/* ---- H: the bud (SPEC §14.27): it swells out of the trigger's edge and stays tied to it ---- */
const budRun = async (options, body = ONE) => {
  const page = await open(body, options);
  const out = await page.evaluate(async () => {
    const tip = document.getElementById('tip');
    const t = document.getElementById('t');
    window.tt = Fluxus.attachTooltip(t, tip);
    // The shape, in the window's coordinates, and how it stands to the tooltip and its trigger.
    const look = () => {
      const path = tip.querySelector('svg[data-fx-bud] path');
      const d = path?.getAttribute('d');
      if (tip.hidden || !d) return null;
      const r = tip.getBoundingClientRect();
      const b = path.getBBox();
      const tr = t.getBoundingClientRect();
      return { area: (b.width * b.height) / (r.width * r.height), x: r.left + b.x, y: r.top + b.y, w: b.width, h: b.height, bottom: r.top + b.y + b.height, tipBottom: r.bottom, triggerTop: tr.top, clip: tip.style.clipPath.startsWith('path('), mid: tr.left + tr.width / 2 };
    };
    window.tt.open();
    const opening = await window.sample(look, 1000);
    const rest = look();
    const aria = [tip.querySelector('svg[data-fx-bud]').getAttribute('aria-hidden'), t.getAttribute('aria-describedby'), getComputedStyle(tip).backgroundColor];
    window.tt.close();
    const closing = await window.sample(look, 1000);
    return { opening, rest, aria, closing, after: [tip.hidden, !!tip.querySelector('svg'), tip.getAttribute('style')] };
  });
  await page.close();
  const shown = out.opening.filter((f) => f.v);
  const first = shown[0].v;
  return {
    first: { area: Math.round(first.area * 1000) / 1000, fromEdge: Math.round(Math.abs(first.bottom - first.triggerTop) * 10) / 10, fromMid: Math.round(Math.abs(first.x + first.w / 2 - first.mid) * 10) / 10 },
    between: out.rest ? shown.filter((f) => f.v.area > 0.05 * out.rest.area && f.v.area < 0.95 * out.rest.area).length : 0,
    tied: shown.every((f) => f.v.bottom >= f.v.triggerTop - 1 && f.v.bottom <= f.v.triggerTop + 10),
    clipped: shown.every((f) => f.v.clip),
    rest: out.rest && { neck: Math.round((out.rest.bottom - out.rest.tipBottom) * 10) / 10, gap: Math.round((out.rest.triggerTop - out.rest.tipBottom) * 10) / 10, area: Math.round(out.rest.area * 100) / 100 },
    aria: out.aria,
    closeBetween: out.closing.filter((f) => f.v && f.v.area > 0.05 && f.v.area < 0.95).length,
    after: out.after,
  };
};
{
  results.bud = await budRun();
  results.budReduced = await budRun({ reducedMotion: 'reduce' });
  const b = results.bud;
  check('bud', 'startsAsADropOnTheTriggersEdge', b.first.area <= 0.05 && b.first.fromEdge <= 12 && b.first.fromMid <= 6);
  check('bud', 'swellsOnASpringClippingItsContent', b.between >= 5 && b.clipped && b.rest.area >= 1);
  check('bud', 'alwaysTiedToItsTriggerAndAtRestByANeck', b.tied && b.rest.gap === 10 && b.rest.neck >= 8);
  check('bud', 'goesBackAndGivesTheTooltipBack', b.closeBetween >= 3 && b.after.join() === 'true,false,' && b.aria[0] === 'true' && b.aria[1] === 'tip' && b.aria[2] === 'rgba(0, 0, 0, 0)');
  // Control: with reduced motion it is drawn whole at once and only fades.
  check('bud', 'control_reducedMotionWhole', results.budReduced.between === 0 && results.budReduced.first.area >= 1 && results.budReduced.tied);
  // The tooltip follows its trigger: so does the neck.
  const page = await open(`<div id="scroller" style="position:fixed;left:300px;top:200px;inline-size:120px;block-size:80px;overflow:auto"><div style="block-size:400px;padding-top:40px"><button id="t">T</button><div class="tip" id="tip">Con cuello</div></div></div>`);
  results.budScroll = await page.evaluate(async () => {
    const tip = document.getElementById('tip');
    Fluxus.attachTooltip(document.getElementById('t'), tip).open();
    await window.wait(800);
    document.getElementById('scroller').scrollTop = 15;
    await window.wait(100);
    const r = tip.getBoundingClientRect();
    const b = tip.querySelector('svg[data-fx-bud] path').getBBox();
    return Math.round((r.top + b.y + b.height - document.getElementById('t').getBoundingClientRect().top) * 10) / 10;
  });
  check('bud', 'theNeckFollowsItsTrigger', results.budScroll >= -1 && results.budScroll <= 10);
  await page.close();
}

/* ---- G: useTooltip, React 18 in StrictMode ---- */
{
  const harness = join(root, 'packages/ui/dist-docs/harness.global.js');
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  page.on('pageerror', (e) => errors.push(`react pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`react console: ${m.text()}`);
  });
  await page.setContent('<!DOCTYPE html><html lang="es"><body><div id="root"></div></body></html>');
  await page.addScriptTag({ content: process.env.FX_HARNESS ? readFileSync(process.env.FX_HARNESS, 'utf8') : readFileSync(harness, 'utf8') });
  await page.evaluate(() => {
    window.log = FluxusHarness.mountTooltip(document.getElementById('root'));
  });
  await page.waitForTimeout(300);
  const before = await page.evaluate(() => [document.getElementById('r-tip-trigger').getAttribute('aria-describedby'), document.getElementById('r-tip').getAttribute('role'), document.querySelectorAll('[role="tooltip"]').length]);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(50);
  const focused = await page.evaluate(() => document.getElementById('r-tip').matches(':popover-open'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1100);
  const log = await page.evaluate(() => window.log.slice());
  await page.evaluate(() => window.setShown(false));
  await page.waitForTimeout(100);
  const gone = await page.evaluate(() => document.querySelectorAll('[popover]').length);
  await page.close();
  results.react = { before, focused, log, gone };
  // StrictMode runs the effect twice: one tooltip, one id in the description.
  check('react', 'oneTooltipInStrictMode', before[0] === 'r-tip' && before[1] === 'tooltip' && before[2] === 1);
  check('react', 'opensAndClosesOnce', focused && log.join() === 'open:true,open:false' && gone === 0);
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
