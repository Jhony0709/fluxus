// Headless check of the wait that starts at the finger (SPEC §14.35), on docs/pending.html.
// Run `node build-pending-docs.mjs` first.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('@playwright/test'));
}

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, 'packages/core/src');
const doc = join(root, 'docs/pending.html');
const newest = Math.max(...readdirSync(src).map((f) => statSync(join(src, f)).mtimeMs));
if (statSync(doc).mtimeMs < newest) {
  console.error('docs/pending.html is older than packages/core/src: run `node build-pending-docs.mjs` first.');
  process.exit(1);
}

const checks = {};
const results = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};

// Weight of the primitive alone, as §10.4 measures.
{
  const out = execFileSync('npx', ['esbuild', '--bundle', '--minify', '--format=esm', `--define:process.env.NODE_ENV="production"`], {
    cwd: root,
    input: `export { attachPending } from './packages/core/src/pending.ts';`,
  });
  const gz = execFileSync('gzip', ['-9c'], { input: out }).length;
  results.weight = gz;
  check('weight', 'attachPendingUnderTwoKilobytes', gz <= 2048);
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const run = async (reduced) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(pathToFileURL(doc).href);
  if (process.env.FX_CPU) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  }
  await page.evaluate(() => {
    // The fill of an element on every frame: whether it is there, where it starts and how far it reaches.
    window.fillOf = (el) => {
      const bg = el.style.backgroundImage;
      if (!bg.includes('radial-gradient')) return null;
      const m = /circle at ([\d.]+)px ([\d.]+)px, .*? ([\d.]+)px, transparent ([\d.]+)px/.exec(bg);
      const o = /([\d.]+)%, transparent\)/.exec(bg);
      return m ? { x: +m[1], y: +m[2], r: +m[3], o: o ? +o[1] / 100 : 1, kids: el.childElementCount } : { x: 0, y: 0, r: 0, o: 1, kids: el.childElementCount };
    };
    window.sample = (fn, ms) =>
      new Promise((done) => {
        const frames = [];
        const t0 = performance.now();
        const tick = () => {
          frames.push({ t: performance.now() - t0, ...fn() });
          if (performance.now() - t0 < ms) requestAnimationFrame(tick);
          else done(frames);
        };
        tick();
      });
    window.setMs = (ms) => (document.querySelector(`[name=ms][value="${ms}"]`).checked = true);
  });
  return { page, errors };
};

/* ---- A: what is pressed fills from where it was touched ---- */
{
  const { page, errors } = await run(false);
  const card = page.locator('.o-card').first();
  const box = await card.boundingBox();

  // Shorter than the delay: nothing shows.
  await page.evaluate(() => setMs(100));
  const quickRun = page.evaluate(() => sample(() => ({ f: !!fillOf(document.querySelector('.o-card')) }), 700));
  await page.mouse.click(box.x + 40, box.y + 20);
  results.quick = await quickRun;
  check('wait', 'aShortWaitShowsNothing', results.quick.every((f) => !f.f));

  // 1.8 s: after the delay it starts where the finger was and grows, never all the way, then fills and goes.
  await page.evaluate(() => setMs(1800));
  const slowRun = page.evaluate(() => sample(() => ({ f: fillOf(document.querySelector('.o-card')), p: document.querySelector('.o-card').hasAttribute('data-pending') }), 2600));
  await page.mouse.click(box.x + 40, box.y + 20);
  const frames = await slowRun;
  results.wait = frames;
  const shown = frames.filter((f) => f.f);
  const during = shown.filter((f) => f.p);
  const first = shown[0];
  const card0 = await page.evaluate(() => {
    const el = document.querySelector('.o-card');
    return { w: el.offsetWidth, h: el.offsetHeight };
  });
  const far = Math.hypot(Math.max(40, card0.w - 40), Math.max(20, card0.h - 20));
  check('wait', 'notBeforeTheDelay', first && first.t >= 120 && first.t <= 320);
  check('wait', 'startsAtTheFinger', first && Math.abs(first.f.x - 40) <= 2 && Math.abs(first.f.y - 20) <= 2);
  check('wait', 'growsWhileItWaits', during.length > 20 && during.every((f, i) => i === 0 || f.f.r >= during[i - 1].f.r - 0.01) && during.at(-1).f.r > during[0].f.r + 20);
  check('wait', 'neverReachesTheEdgeOnItsOwn', during.every((f) => f.f.r <= 0.9 * far + 0.5));
  // No node is added: a rule on its last child (the panel hides one) still sees the same child.
  check('wait', 'addsNoNodes', shown.length > 0 && shown.every((f) => f.f.kids === shown[0].f.kids) && shown[0].f.kids === (await page.evaluate(() => document.querySelector('.o-card').childElementCount)));
  const after = shown.filter((f) => !f.p);
  check('wait', 'fillsThenGoesWhenItEnds', after.length > 2 && after.some((f) => f.f.r > 0.9 * far) && after.at(-1).f.o < 0.5 && !frames.at(-1).f);
  const clean = await page.evaluate(() => {
    const el = document.querySelector('.o-card');
    return { style: el.getAttribute('style'), slow: el.hasAttribute('data-fx-slow') };
  });
  check('wait', 'cleanAtEnd', clean.style === null && !clean.slow);

  // A wait just past the delay still shows for at least 400 ms.
  await page.evaluate(() => {
    const el = document.querySelectorAll('.o-card')[1];
    el.setAttribute('data-pending', '');
    setTimeout(() => el.removeAttribute('data-pending'), 220);
  });
  const brief = await page.evaluate(() => sample(() => ({ f: !!fillOf(document.querySelectorAll('.o-card')[1]) }), 900));
  const on = brief.filter((f) => f.f);
  check('wait', 'onceShownStaysAWhile', on.length > 0 && on.at(-1).t - on[0].t >= 380);

  // It failed: it drains back to its point.
  await page.evaluate(() => {
    setMs(1800);
    document.getElementById('fail').checked = true;
  });
  const failRun = page.evaluate(() => sample(() => ({ f: fillOf(document.querySelector('.o-card')), p: document.querySelector('.o-card').hasAttribute('data-pending') }), 2600));
  await page.mouse.click(box.x + 40, box.y + 20);
  const fail = await failRun;
  const drain = fail.filter((f) => f.f && !f.p);
  check('fail', 'drainsBackToItsPoint', drain.length > 2 && drain.every((f, i) => i === 0 || f.f.r <= drain[i - 1].f.r + 0.01) && drain.at(-1).f.r < 10 && !fail.at(-1).f);
  await page.evaluate(() => (document.getElementById('fail').checked = false));

  // Slow: the element says so after 2.5 s, and not after.
  await page.evaluate(() => setMs(4000));
  await page.mouse.click(box.x + 40, box.y + 20);
  await page.waitForTimeout(1500);
  const early = await page.evaluate(() => document.querySelector('.o-card').hasAttribute('data-fx-slow'));
  await page.waitForTimeout(1300);
  const late = await page.evaluate(() => document.querySelector('.o-card').hasAttribute('data-fx-slow'));
  const text = await page.evaluate(() => getComputedStyle(document.querySelector('.o-card .o-slow')).display);
  await page.waitForTimeout(2200);
  const gone = await page.evaluate(() => document.querySelector('.o-card').hasAttribute('data-fx-slow'));
  check('slow', 'saysSoAfterTwoAndAHalfSeconds', !early && late && text === 'block' && !gone);

  // From the keyboard: from the middle.
  await page.evaluate(() => setMs(1800));
  await page.locator('.o-card').nth(1).focus();
  const keyRun = page.evaluate(() => sample(() => ({ f: fillOf(document.querySelectorAll('.o-card')[1]) }), 600));
  await page.keyboard.press('Enter');
  const keyed = (await keyRun).find((f) => f.f);
  const mid = await page.evaluate(() => {
    const el = document.querySelectorAll('.o-card')[1];
    return { x: el.offsetWidth / 2, y: el.offsetHeight / 2 };
  });
  check('wait', 'fromTheKeyboardFromTheMiddle', keyed && Math.abs(keyed.f.x - mid.x) <= 1 && Math.abs(keyed.f.y - mid.y) <= 1);
  await page.waitForTimeout(2600);

  // A region that loads (aria-busy) is not filled.
  const busy = await page.evaluate(async () => {
    const el = document.querySelector('.o-cards');
    el.setAttribute('aria-busy', 'true');
    await new Promise((r) => setTimeout(r, 500));
    const filled = !!fillOf(el);
    el.removeAttribute('aria-busy');
    return filled;
  });
  check('wait', 'aBusyRegionIsNotFilled', !busy);

  // Tabs: the mark goes to the tab that waits at once, and back if the wait ends without it.
  const tabs = page.locator('[data-tab]');
  const tb = await tabs.nth(2).boundingBox();
  const tabRun = page.evaluate(() =>
    sample(() => {
      const mark = document.querySelector('#tabs [data-fx-indicator]').getBoundingClientRect();
      const tab = document.querySelectorAll('[data-tab]')[2].getBoundingClientRect();
      return { on: Math.abs(mark.left - tab.left) < 1 && Math.abs(mark.width - tab.width) < 1, current: document.querySelectorAll('[data-tab]')[2].getAttribute('aria-current') };
    }, 1500),
  );
  await page.mouse.click(tb.x + 10, tb.y + 10);
  const tab = await tabRun;
  const onAt = tab.find((f) => f.on);
  check('tabs', 'theMarkGoesToTheTabThatWaitsAtOnce', onAt && onAt.t < 700 && onAt.current === null);
  await page.waitForTimeout(800);
  const settled = await page.evaluate(() => document.querySelectorAll('[data-tab]')[2].getAttribute('aria-current'));
  check('tabs', 'andStaysWhenItArrives', settled === 'page');
  await page.evaluate(() => {
    setMs(1800);
    document.getElementById('fail').checked = true;
  });
  const t3 = await tabs.nth(3).boundingBox();
  await page.mouse.click(t3.x + 10, t3.y + 10);
  await page.waitForTimeout(2600);
  const back = await page.evaluate(() => {
    const mark = document.querySelector('#tabs [data-fx-indicator]').getBoundingClientRect();
    const tab = document.querySelectorAll('[data-tab]')[2].getBoundingClientRect();
    return Math.abs(mark.left - tab.left) < 1;
  });
  check('tabs', 'backToTheCurrentWhenItFails', back);

  // destroy takes everything back.
  const destroyed = await page.evaluate(async () => {
    setMs(1800);
    document.getElementById('fail').checked = false;
    const el = document.querySelector('.o-card');
    el.setAttribute('data-pending', '');
    await new Promise((r) => setTimeout(r, 300));
    window.pendingDocs.pending.destroy();
    const out = { style: el.getAttribute('style') };
    el.removeAttribute('data-pending');
    return out;
  });
  check('wait', 'destroyTakesItBack', destroyed.style === null);
  results.errorsA = errors;
  check('page', 'noErrors', errors.length === 0);
  await page.close();
}

/* ---- B: with reduced motion, a fixed tint ---- */
{
  const { page, errors } = await run(true);
  await page.evaluate(() => setMs(1800));
  const card = page.locator('.o-card').first();
  const box = await card.boundingBox();
  const r = page.evaluate(() => sample(() => ({ f: fillOf(document.querySelector('.o-card')), p: document.querySelector('.o-card').hasAttribute('data-pending') }), 1500));
  await page.mouse.click(box.x + 40, box.y + 20);
  const frames = (await r).filter((f) => f.f && f.p);
  check('reduced', 'aFixedTint', frames.length > 5 && new Set(frames.map((f) => f.f.r)).size === 1);
  await page.waitForTimeout(1500);
  check('reduced', 'noErrors', errors.length === 0);
  await page.close();
}

await browser.close();
const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
const total = Object.keys(checks).length;
console.log(JSON.stringify({ weight: results.weight, errors: results.errorsA }, null, 2));
console.log(failed.length ? `${total - failed.length}/${total} checks passed; failed: ${failed.join(', ')}` : `${total}/${total} checks passed`);
process.exit(failed.length ? 1 : 0);
