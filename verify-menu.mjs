// Headless check of the menu in the top layer (SPEC §14.17): nothing around the panel cuts it off, it looks
// as it did, it stays beside its trigger, and it still grows out of it and goes back.
// Run `node build-docs.mjs` first (it bundles the core this page loads).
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
const core = join(root, 'packages/core');
const newest = (dir) => Math.max(...readdirSync(dir, { recursive: true }).map((f) => statSync(join(dir, String(f))).mtimeMs));
if (statSync(join(core, 'dist-docs/index.global.js')).mtimeMs < newest(join(core, 'src'))) {
  console.error('packages/core/dist-docs is older than its sources: run `node build-docs.mjs` first.');
  process.exit(1);
}
const bundle = readFileSync(join(core, 'dist-docs/index.global.js'), 'utf8');
const styles = readFileSync(join(root, 'packages/ui/css/styles.css'), 'utf8');

const results = {};
const checks = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const RED = '255,0,0';
const panelHtml = (id, extra = '') =>
  `<div id="${id}" class="panel" role="menu" hidden${extra}><button role="menuitem">Uno</button><button role="menuitem">Dos</button><button role="menuitem">Tres</button></div>`;
const page0 = (body, css = '') => `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><style>${styles}</style><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.4 system-ui;color:rgb(10,20,30)}
.panel{inline-size:260px;background:rgb(${RED});display:grid}
.panel button{block-size:32px;border:0;background:none;text-align:start;font:inherit;color:inherit}
${css}</style></head><body>${body}</body></html>`;
const open = async (html, viewport = { width: 900, height: 600 }, options = {}) => {
  const page = await browser.newPage({ viewport, ...options });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.setContent(html);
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
        const start = performance.now();
        const tick = () => {
          frames.push(fn());
          if (performance.now() - start < ms) requestAnimationFrame(tick);
          else done(frames);
        };
        requestAnimationFrame(tick);
      });
    window.state = (id) => {
      const panel = document.getElementById(id);
      const cs = getComputedStyle(panel);
      return { open: panel.matches(':popover-open'), hidden: panel.hidden, position: cs.position, popover: panel.getAttribute('popover'), top: panel.hasAttribute('data-fx-top'), style: panel.getAttribute('style') ?? '', box: window.box(panel) };
    };
  });
  return page;
};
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
// Is the whole panel painted? Its four corners and its middle are its colour.
const whole = async (page, id) => {
  const [x, y, w, h] = await page.evaluate((id) => window.box(`#${id}`), id);
  const points = [[x + 3, y + 3], [x + w - 4, y + 3], [x + 3, y + h - 4], [x + w - 4, y + h - 4], [x + w / 2, y + h / 2]];
  const seen = [];
  for (const [px, py] of points) seen.push(await pixel(page, px, py));
  // The middle is under the text of an item on some rows: the corners decide.
  return { box: [x, y, w, h], corners: seen.slice(0, 4).filter((c) => c === RED).length };
};

/* ---- A: inside the navigation cell, open and folded (the case of SPEC §14.16, limit 3) ---- */
for (const shell of ['rail', 'rail-compact']) {
  const page = await open(
    page0(
      `<div class="fx-shell-host"><div class="fx-shell" data-fx-shell="${shell}"><div class="fx-shell__nav" data-fx-cell="fx-nav"><nav class="fx-nav" aria-label="Principal"><div class="fx-nav__start"><button id="t" class="fx-nav-item">Marca</button>${panelHtml('p')}</div><ul class="fx-nav__list" role="list"></ul></nav></div><main class="fx-shell__main" data-fx-cell="fx-main"><p>Contenido</p></main></div></div>`,
    ),
  );
  await page.evaluate(() => {
    window.menu = Fluxus.attachMenu(document.getElementById('t'), document.getElementById('p'));
    window.menu.open();
  });
  await page.waitForTimeout(900);
  const seen = await whole(page, 'p');
  const s = await page.evaluate(() => ({ ...window.state('p'), trigger: window.box('#t'), cell: window.box('.fx-shell__nav'), over: document.elementFromPoint(window.box('#p')[0] + 200, window.box('#p')[1] + 10)?.closest('.panel')?.id }));
  results[`nav:${shell}`] = { seen, s };
  check('nav', `${shell}:wholePanelIsPainted`, seen.corners === 4 && seen.box[2] === 260 && seen.box[0] + seen.box[2] > s.cell[0] + s.cell[2] + 20);
  check('nav', `${shell}:inTheTopLayerBesideItsTrigger`, s.open && s.position === 'fixed' && Math.abs(s.box[0] - s.trigger[0]) <= 1 && Math.abs(s.box[1] - (s.trigger[1] + s.trigger[3] + 6)) <= 1);
  // Past the edge of the cell it is the panel that takes the pointer, not the content under it.
  check('nav', `${shell}:takesThePointerPastTheCell`, s.over === 'p');
  await page.close();
}

/* ---- B: inside a box that clips and inside one that scrolls; it follows its trigger ---- */
{
  const page = await open(
    page0(
      `<div id="clip"><button id="t1">Abrir</button>${panelHtml('p1')}</div>
       <div id="scroll"><div style="block-size:160px"></div><button id="t2">Abrir</button>${panelHtml('p2')}<div style="block-size:900px"></div></div>
       <div style="block-size:1400px"></div>`,
      `#clip{position:relative;inline-size:120px;block-size:60px;overflow:hidden;margin:20px;contain:paint}
       #scroll{position:relative;inline-size:200px;block-size:240px;overflow:auto;margin:20px;transform:translateZ(0)}`,
    ),
  );
  await page.evaluate(() => {
    window.m1 = Fluxus.attachMenu(document.getElementById('t1'), document.getElementById('p1'));
    window.m2 = Fluxus.attachMenu(document.getElementById('t2'), document.getElementById('p2'));
    window.m1.open();
  });
  await page.waitForTimeout(900);
  const clipped = await whole(page, 'p1');
  await page.evaluate(() => {
    window.m1.close();
    window.m2.open();
  });
  await page.waitForTimeout(900);
  const scrolled = await whole(page, 'p2');
  const beside = () =>
    page.evaluate(() => {
      const t = window.box('#t2');
      const p = window.box('#p2');
      return [Math.round((p[0] - t[0]) * 10) / 10, Math.round((p[1] - (t[1] + t[3] + 6)) * 10) / 10];
    });
  const before = await beside();
  const was = await page.evaluate(() => window.box('#t2')[1]);
  // What scrolls is its own box, then the page: each time the panel is beside its trigger on the next frame.
  await page.evaluate(() => (document.getElementById('scroll').scrollTop = 70));
  await page.waitForTimeout(80);
  const afterBox = await beside();
  const moved = await page.evaluate(() => window.box('#t2')[1]);
  await page.evaluate(() => window.scrollTo(0, 90));
  await page.waitForTimeout(80);
  const afterPage = await beside();
  await page.setViewportSize({ width: 700, height: 500 });
  await page.waitForTimeout(80);
  const afterResize = await beside();
  results.clip = { clipped, scrolled, before, afterBox, afterPage, afterResize, was, moved };
  check('clip', 'aBoxThatClipsDoesNotCutIt', clipped.corners === 4 && clipped.box[2] === 260);
  // A transform on an ancestor makes it the containing block of what is fixed inside it: not of what is in the top layer.
  check('clip', 'aBoxThatScrollsDoesNotCutIt', scrolled.corners === 4);
  const at = (p) => Math.abs(p[0]) <= 1 && Math.abs(p[1]) <= 1;
  check('follow', 'besideItsTriggerWhenItOpens', at(before));
  check('follow', 'afterItsBoxScrolls', at(afterBox) && was - moved === 70);
  check('follow', 'afterThePageScrolls', at(afterPage));
  check('follow', 'afterTheWindowChangesSize', at(afterResize));
  await page.close();
}

/* ---- C: the panel looks as it did ---- */
{
  const page = await open(
    page0(
      `<div id="host"><button id="ta">A</button><div id="bare" role="menu" hidden><button role="menuitem">Uno</button></div>
       <button id="tb">B</button>${panelHtml('own', ' data-own')}
       <button id="tc">C</button><div id="layered" class="in-layer" role="menu" hidden><button role="menuitem">Uno</button></div>
       <button id="td">D</button>${panelHtml('old')}</div>`,
      `@layer app{.in-layer{padding:9px;border:2px solid rgb(0,128,0);background:rgb(1,2,3)}}
       #host{color:rgb(200,30,90)}
       [data-own]{padding:5px 7px;border:1px solid rgb(0,0,255);color:rgb(9,9,9);overflow:hidden}`,
    ),
  );
  results.look = await page.evaluate(async () => {
    for (const [t, p, options] of [['ta', 'bare'], ['tb', 'own'], ['tc', 'layered'], ['td', 'old', { topLayer: false }]]) {
      Fluxus.attachMenu(document.getElementById(t), document.getElementById(p), options).open();
    }
    await window.wait(900);
    const look = (id) => {
      const cs = getComputedStyle(document.getElementById(id));
      return { border: cs.borderTopWidth, borderColor: cs.borderTopColor, padding: cs.padding, color: cs.color, background: cs.backgroundColor, overflow: cs.overflow, open: document.getElementById(id).matches(':popover-open') };
    };
    const rules = Array.from(document.querySelectorAll('style')).filter((s) => s.textContent.includes('data-fx-top'));
    return { bare: look('bare'), own: look('own'), layered: look('layered'), old: look('old'), rules: rules.length, first: document.head.firstElementChild === rules[0], host: getComputedStyle(document.getElementById('host')).color };
  });
  const l = results.look;
  // With no rule of its own it has no border or padding and takes the colour of where it is, as before.
  check('look', 'nothingOfTheBrowsersPopover', l.bare.open && l.bare.border === '0px' && l.bare.padding === '0px' && l.bare.color === l.host && l.bare.background === 'rgba(0, 0, 0, 0)' && l.bare.overflow === 'visible');
  check('look', 'aRuleOfTheApplicationWins', l.own.border === '1px' && l.own.borderColor === 'rgb(0, 0, 255)' && l.own.padding === '5px 7px' && l.own.color === 'rgb(9, 9, 9)' && l.own.overflow === 'hidden' && l.own.background === 'rgb(255, 0, 0)');
  check('look', 'alsoOneInALayer', l.layered.padding === '9px' && l.layered.border === '2px' && l.layered.background === 'rgb(1, 2, 3)');
  check('look', 'sameAsOutOfTheTopLayer', l.old.border === '0px' && l.old.padding === '0px' && l.old.color === l.host && !l.old.open);
  check('look', 'oneRuleFirstInTheDocument', l.rules === 1 && l.first);
  await page.close();
}

/* ---- D: it still grows out of its trigger and goes back; keyboard; outside; choosing ---- */
const motion = async (options) => {
  const page = await open(page0(`<div style="padding:120px 200px"><button id="t" style="inline-size:90px;block-size:30px">Abrir</button>${panelHtml('p')}<button id="other">Otro</button></div>`), undefined, options);
  const out = await page.evaluate(async () => {
    const t = document.getElementById('t');
    const p = document.getElementById('p');
    window.menu = Fluxus.attachMenu(t, p);
    // What is seen of the panel: its box cut by its clip-path.
    const seen = () => {
      const m = /inset\(([-\d.]+)px ([-\d.]+)px ([-\d.]+)px ([-\d.]+)px/.exec(p.style.clipPath);
      const r = p.getBoundingClientRect();
      if (!m) return p.hidden ? [0, 0, 0, 0] : [r.left, r.top, r.width, r.height];
      const [top, right, bottom, left] = m.slice(1).map(Number);
      return [r.left + left, r.top + top, r.width - left - right, r.height - top - bottom];
    };
    window.menu.open();
    const opening = await window.sample(() => ({ seen: seen(), open: p.matches(':popover-open') }), 900);
    const full = window.box(p);
    const trigger = window.box(t);
    const openState = window.state('p');
    window.menu.close();
    const closing = await window.sample(() => ({ seen: seen(), open: p.matches(':popover-open') }), 900);
    const area = (b) => Math.max(0, b[2]) * Math.max(0, b[3]);
    return {
      trigger,
      full,
      first: opening[0].seen,
      firstOpen: opening[0].open,
      growing: opening.filter((f) => area(f.seen) > area(trigger) * 1.2 && area(f.seen) < area(full) * 0.95).length,
      shrinking: closing.filter((f) => f.open && area(f.seen) > area(trigger) * 1.2 && area(f.seen) < area(full) * 0.95).length,
      lastSeen: closing.filter((f) => f.open).at(-1)?.seen ?? null,
      openState,
      shut: window.state('p'),
    };
  });
  await page.close();
  return out;
};
{
  results.motion = await motion();
  results.motionReduced = await motion({ reducedMotion: 'reduce' });
  const m = results.motion;
  const near = (a, b, slack) => a.every((v, i) => Math.abs(v - b[i]) <= slack);
  check('motion', 'startsAsTheBoxOfItsTrigger', m.firstOpen && near(m.first, m.trigger, 12));
  check('motion', 'opensThroughSizesInBetween', m.growing >= 5);
  check('motion', 'goesBackThroughSizesInBetween', m.shrinking >= 5 && m.lastSeen && m.lastSeen[2] < m.full[2] * 0.7);
  check('motion', 'openIsPlaced', m.openState.open && m.openState.position === 'fixed' && !m.openState.hidden);
  check('motion', 'shutLeavesNothing', !m.shut.open && m.shut.hidden && m.shut.style === '' && m.shut.popover === 'manual');
  check('motion', 'reducedMotionOpensAtOnceInTheTopLayer', results.motionReduced.growing === 0 && results.motionReduced.openState.open && !results.motionReduced.shut.open);
}
{
  const page = await open(page0(`<div style="padding:120px 200px"><button id="t">Abrir</button>${panelHtml('p')}<button id="other">Otro</button></div>`));
  await page.evaluate(() => {
    window.changes = [];
    window.menu = Fluxus.attachMenu(document.getElementById('t'), document.getElementById('p'), { onOpenChange: (open) => window.changes.push(open) });
  });
  const focus = () => page.evaluate(() => document.activeElement.textContent || document.activeElement.id);
  await page.focus('#t');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(500);
  const first = await focus();
  await page.keyboard.press('ArrowDown');
  const second = await focus();
  await page.keyboard.press('End');
  const last = await focus();
  await page.keyboard.press('d');
  const typed = await focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  const escaped = { focus: await focus(), ...(await page.evaluate(() => window.state('p'))) };
  await page.click('#t');
  await page.waitForTimeout(600);
  await page.click('#other');
  await page.waitForTimeout(1000);
  const outside = await page.evaluate(() => window.state('p'));
  await page.click('#t');
  await page.waitForTimeout(600);
  await page.click('#p [role="menuitem"]:nth-of-type(2)');
  await page.waitForTimeout(1000);
  const chosen = await page.evaluate(() => ({ ...window.state('p'), changes: window.changes, expanded: document.getElementById('t').getAttribute('aria-expanded') }));
  results.keys = { first, second, last, typed, escaped, outside, chosen };
  check('keys', 'arrowsHomeEndAndTyping', first === 'Uno' && second === 'Dos' && last === 'Tres' && typed === 'Dos');
  check('keys', 'escapeGoesBackToTheTrigger', escaped.focus === 'Abrir' && !escaped.open && escaped.hidden);
  check('keys', 'aClickOutsideCloses', !outside.open && outside.hidden);
  check('keys', 'choosingCloses', !chosen.open && chosen.hidden && chosen.expanded === 'false' && chosen.changes.join() === 'true,false,true,false,true,false');
  await page.close();
}

/* ---- E: a submenu is over its parent; inside a modal dialog the menu is over the dialog ---- */
{
  const page = await open(
    page0(
      `<div id="clip"><button id="t">Abrir</button><div id="p" class="panel" role="menu" hidden><button role="menuitem">Uno</button><button role="menuitem" id="st">Más</button><div id="sp" class="panel sub" role="menu" hidden><button role="menuitem">A</button><button role="menuitem">B</button></div></div></div>
       <dialog id="d"><button id="dt">En el diálogo</button>${panelHtml('dp')}</dialog>`,
      `#clip{inline-size:100px;block-size:40px;overflow:hidden;margin:60px}.sub{background:rgb(0,0,255);inline-size:160px}dialog{inline-size:200px;block-size:120px;overflow:hidden}`,
    ),
  );
  results.family = await page.evaluate(async () => {
    const parent = Fluxus.attachMenu(document.getElementById('t'), document.getElementById('p'));
    const child = Fluxus.attachMenu(document.getElementById('st'), document.getElementById('sp'), { parent });
    parent.open();
    await window.wait(700);
    child.open();
    await window.wait(800);
    const p = window.box('#p');
    const s = window.box('#sp');
    const item = window.box('#st');
    const over = document.elementFromPoint(s[0] + s[2] / 2, s[1] + s[3] / 2)?.closest('.panel')?.id;
    const both = [document.getElementById('p').matches(':popover-open'), document.getElementById('sp').matches(':popover-open')];
    document.querySelector('#sp [role="menuitem"]').click();
    await window.wait(800);
    const after = [window.state('p').open, window.state('sp').open, window.state('p').hidden, window.state('sp').hidden];
    document.getElementById('d').showModal();
    const inDialog = Fluxus.attachMenu(document.getElementById('dt'), document.getElementById('dp'));
    inDialog.open();
    await window.wait(800);
    const dp = window.box('#dp');
    const dialog = window.box('#d');
    const overDialog = document.elementFromPoint(dp[0] + dp[2] - 5, dp[1] + dp[3] - 5)?.closest('.panel')?.id;
    return { p, s, item, over, both, after, dp, dialog, overDialog };
  });
  const f = results.family;
  const dialogMenu = await whole(page, 'dp');
  results.family.dialogMenu = dialogMenu;
  check('family', 'aSubmenuOpensBesideItsItemOverItsParent', f.both.every(Boolean) && Math.abs(f.s[0] - (f.item[0] + f.item[2] + 6)) <= 1 && Math.abs(f.s[1] - f.item[1]) <= 1 && f.over === 'sp');
  check('family', 'choosingInItClosesBoth', f.after.join() === 'false,false,true,true');
  check('family', 'overAModalDialogAndNotCutByIt', dialogMenu.corners === 4 && f.overDialog === 'dp' && f.dp[1] + f.dp[3] > f.dialog[1] + f.dialog[3]);
  await page.close();
}

/* ---- F: without the top layer it is as it was; and that is cut (control) ---- */
{
  const html = page0(`<div id="clip"><button id="t">Abrir</button>${panelHtml('p')}</div>`, `#clip{position:relative;inline-size:120px;block-size:60px;overflow:hidden;margin:20px}`);
  const off = await open(html);
  await off.evaluate(() => Fluxus.attachMenu(document.getElementById('t'), document.getElementById('p'), { topLayer: false }).open());
  await off.waitForTimeout(900);
  const cut = await whole(off, 'p');
  const offState = await off.evaluate(() => window.state('p'));
  await off.close();
  const none = await open(html);
  await none.evaluate(() => {
    // A browser without the Popover API.
    delete HTMLElement.prototype.showPopover;
    Fluxus.attachMenu(document.getElementById('t'), document.getElementById('p')).open();
  });
  await none.waitForTimeout(900);
  const noneState = await none.evaluate(() => ({ ...window.state('p'), rule: Array.from(document.querySelectorAll('style')).some((s) => s.textContent.includes('data-fx-top')) }));
  await none.close();
  const own = await open(html);
  await own.evaluate(() => Fluxus.attachMenu(document.getElementById('t'), document.getElementById('p'), { position: false }).open());
  await own.waitForTimeout(900);
  const ownState = await own.evaluate(() => window.state('p'));
  await own.close();
  results.fallback = { cut, offState, noneState, ownState };
  check('fallback', 'control_withoutTheTopLayerItIsCut', cut.corners < 4 && offState.position === 'absolute' && offState.popover === null && !offState.top && !offState.hidden);
  check('fallback', 'aBrowserWithoutPopoversGetsThePanelOfBefore', noneState.position === 'absolute' && noneState.popover === null && !noneState.hidden && !noneState.rule);
  check('fallback', 'aPanelTheApplicationPlacesStaysInFlow', ownState.popover === null && ownState.position === 'static' && !ownState.hidden);
}

/* ---- G: destroy gives the panel back as it was; a panel that leaves the document while open does not throw ---- */
{
  const page = await open(page0(`<button id="t">Abrir</button>${panelHtml('p')}<button id="t2">Otro</button><div id="p2" class="panel" role="menu" popover="auto" hidden><button role="menuitem">Uno</button></div>`));
  results.destroy = await page.evaluate(async () => {
    const menu = Fluxus.attachMenu(document.getElementById('t'), document.getElementById('p'));
    const kept = Fluxus.attachMenu(document.getElementById('t2'), document.getElementById('p2'));
    menu.open();
    await window.wait(300);
    menu.destroy();
    kept.destroy();
    const a = window.state('p');
    const b = window.state('p2');
    const gone = Fluxus.attachMenu(document.getElementById('t'), document.getElementById('p'));
    gone.open();
    await window.wait(100);
    document.getElementById('p').remove();
    gone.close();
    await window.wait(700);
    gone.destroy();
    return { a, b };
  });
  check('destroy', 'givesThePanelBack', !results.destroy.a.open && results.destroy.a.popover === null && !results.destroy.a.top && !/position|left|top/.test(results.destroy.a.style));
  check('destroy', 'keepsAPopoverAttributeThatWasThere', results.destroy.b.popover === 'auto' && !results.destroy.b.top);
  await page.close();
}

check('page', 'noErrors', errors.length === 0);

console.log(JSON.stringify({ results, errors }, null, 2));
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(`\n${total - failed.length}/${total} checks passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
await browser.close();
process.exit(failed.length ? 1 : 0);
