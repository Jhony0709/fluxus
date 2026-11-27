// Headless check of the value vocabulary and the basic components, on the documentation page.
// Run `node build-docs.mjs` first. Set PW_CHROMIUM to use a specific browser binary.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, platform, release } from 'node:os';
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
const url = pathToFileURL(join(root, 'docs/index.html')).href;
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const results = {};
const errors = [];

const open = async (options = {}) => {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  // FX_CPU=4 runs every page on a processor four times slower: which checks depend on a machine that keeps up.
  if (Number(process.env.FX_CPU) > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  }
  await page.goto(url);
  await page.waitForTimeout(500);
  return page;
};
/** Record `sample()` (source of a function evaluated in the page) on every frame. */
const record = (page, sample) =>
  page.evaluate((source) => {
    cancelAnimationFrame(window.__raf);
    window.__log = [];
    const take = new Function(`return (${source})`)();
    const loop = (now) => {
      const frame = take();
      // When it was drawn: a spring moves by the time that passed (see `paced`).
      Object.defineProperty(frame, 'at', { value: now, enumerable: true });
      window.__log.push(frame);
      window.__raf = requestAnimationFrame(loop);
    };
    window.__raf = requestAnimationFrame(loop);
  }, sample.toString());
const frames = (page) => page.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__log; });
const FRAME = 1000 / 60;
/**
 * The samples a step can be measured between. The recorder reads during the frame, before the spring
 * of that frame has moved, so every sample shows the state of the frame before. After a frame the
 * browser did not draw (the machine was busy), the spring catches up all the time that passed in one
 * tick, and the first sample after that gap still shows where it was: it is left out, and the step is
 * measured across the gap. Seen on Jhonny's Mac, three runs (SPEC §14.18).
 */
const steady = (log, keep = () => true) => {
  const kept = log.filter(keep);
  return kept.filter((f, i) => i === 0 || f.at - kept[i - 1].at <= 1.5 * FRAME);
};
/**
 * The largest change between frames, counted per 1/60 s. A spring moves by the time that passed, so
 * a frame that lasts twice as long moves twice as far without being a jump; the core counts one tick
 * as four frames at most (spring.ts:53), so neither does this. On a machine that keeps up it is `step`.
 */
const paced = (log, pick, keep = () => true) => {
  const kept = steady(log, keep);
  return Math.max(0, ...kept.slice(1).map((f, i) => Math.abs(pick(f) - pick(kept[i])) / Math.min(4, Math.max(1, (f.at - kept[i].at) / FRAME))));
};
/** Where `paced` found its largest change, to see why a check failed on another machine. */
const worst = (log, pick, keep = () => true) => {
  const all = log.filter(keep);
  const kept = steady(log, keep);
  const gaps = all.slice(1).map((f, i) => f.at - all[i].at).sort((a, b) => a - b);
  let at = -1;
  let best = 0;
  kept.slice(1).forEach((f, i) => {
    const v = Math.abs(pick(f) - pick(kept[i])) / Math.min(4, Math.max(1, (f.at - kept[i].at) / FRAME));
    if (v > best) [best, at] = [v, i + 1];
  });
  const r = (v) => Math.round(v * 10) / 10;
  const from = at < 0 ? -1 : all.indexOf(kept[at]);
  return {
    paced: r(best),
    frames: all.length,
    leftOut: all.length - kept.length,
    medianMs: r(gaps[Math.floor(gaps.length / 2)] ?? 0),
    longestMs: r(gaps.at(-1) ?? 0),
    // [ms, value, left out]
    around: from < 0 ? [] : all.slice(Math.max(0, from - 4), from + 3).map((f) => [r(f.at - all[0].at), r(pick(f)), !kept.includes(f)]),
  };
};
/** How long the longest frame of a recording lasted, in ms. */
const longest = (log) => Math.round(Math.max(0, ...log.slice(1).map((f, i) => f.at - log[i].at)) * 10) / 10;
const step = (values) => Math.max(0, ...values.slice(1).map((v, i) => Math.abs(v - values[i])));
const rising = (values, slack = 0.6) => values.every((v, i) => i === 0 || v >= values[i - 1] - slack);
const falling = (values, slack = 0.6) => values.every((v, i) => i === 0 || v <= values[i - 1] + slack);

/* ---- 1. Swap: one value hands over to the next ---- */
{
  const page = await open();
  await page.locator('#swap').scrollIntoViewIfNeeded();
  const sample = () => {
    const el = document.getElementById('swap-status');
    const now = el.querySelector('[data-fx-current]');
    const old = [...el.querySelectorAll('[data-fx-leaving]')];
    const box = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
    return {
      width: Math.round(el.getBoundingClientRect().width * 10) / 10,
      inline: el.style.width,
      text: now.textContent,
      now: box(now),
      opacity: Number(getComputedStyle(now).opacity),
      leaving: old.map((n) => ({ text: n.textContent, at: box(n), hidden: n.getAttribute('aria-hidden'), opacity: Number(getComputedStyle(n).opacity) })),
    };
  };
  await record(page, sample);
  await page.waitForTimeout(80);
  await page.click('#swap-next');
  await page.waitForTimeout(900);
  const next = await frames(page);
  const i = next.findIndex((f) => f.leaving.length > 0);
  const flight = next.slice(i).filter((f) => f.leaving.length > 0 || f.inline !== '');
  const rest = next[i - 1];
  const end = next[next.length - 1];
  // To a longer value: the element grows
  await record(page, sample);
  await page.waitForTimeout(80);
  await page.click('#swap-next');
  await page.waitForTimeout(900);
  const longer = await frames(page);
  // Back, the other way
  await record(page, sample);
  await page.click('#swap-prev');
  await page.waitForTimeout(900);
  const prev = await frames(page);
  const down = prev.filter((f) => f.leaving.length > 0).map((f) => f.leaving[0].at[1]);
  // Three in a row, faster than one relay takes
  await record(page, sample);
  await page.click('#swap-next');
  await page.waitForTimeout(70);
  await page.click('#swap-next');
  await page.waitForTimeout(70);
  await page.click('#swap-next');
  await page.waitForTimeout(1100);
  const fast = await frames(page);
  results.swap = {
    widths: { before: rest.width, first: next[i].width, after: end.width, longer: longer[longer.length - 1].width },
    // The old value is still there, where it was, when the new one is already in
    oldLeavesFromWhereItWas:
      next[i].leaving.length === 1 && next[i].leaving[0].text === 'Borrador' &&
      Math.abs(next[i].leaving[0].at[0] - rest.now[0]) <= 1.5 && Math.abs(next[i].leaving[0].at[1] - rest.now[1]) <= 1.5 &&
      next[i].leaving[0].hidden === 'true',
    newArrivesFromNothing: next[i].text === 'En curso' && next[i].opacity < 0.2 && end.opacity === 1,
    // The element takes the width of the new value on a spring: no jump at either end
    sizeIsContinuous:
      Math.abs(next[i].width - rest.width) <= 1.5 && paced(next, (f) => f.width) < 12 && flight.length > 5 &&
      longer[longer.length - 1].width > longer[0].width + 30 && rising(longer.map((f) => f.width), 1) && paced(longer, (f) => f.width) < 12,
    directionSaysSomething: down.length > 3 && down[down.length - 1] > down[0] + 2,
    interruptedEndsRight:
      fast[fast.length - 1].text === 'Borrador' && Math.max(...fast.map((f) => f.leaving.length)) <= 3 && paced(fast, (f) => f.width) < 20,
    cleanAtRest: [end, longer[longer.length - 1], prev[prev.length - 1], fast[fast.length - 1]].every((f) => f.leaving.length === 0 && f.inline === '' && f.opacity === 1),
  };
  // The icon: shrinks and grows in place
  await record(page, () => {
    const el = document.getElementById('swap-icon');
    const now = el.querySelector('[data-fx-current]');
    return { text: now.textContent, scale: new DOMMatrix(getComputedStyle(now).transform).a, leaving: el.querySelectorAll('[data-fx-leaving]').length };
  });
  await page.click('#swap-play');
  await page.waitForTimeout(700);
  const icon = await frames(page);
  results.swap.iconScalesInPlace = icon.some((f) => f.scale < 0.9 && f.leaving === 1) && icon[icon.length - 1].scale === 1 && icon[icon.length - 1].text === '❚❚';
  await page.close();
}

/* ---- 2. Counter: digits roll ---- */
{
  const page = await open();
  await page.locator('#counter').scrollIntoViewIfNeeded();
  const sample = () => {
    const el = document.getElementById('counter-views');
    const face = el.querySelector('[aria-hidden]');
    const slots = [...face.children];
    return {
      label: el.firstElementChild.textContent,
      shown: slots.map((s) => (s.firstElementChild ? s.firstElementChild.firstElementChild.textContent : s.textContent)).join(''),
      keys: slots.map((s) => s.getAttribute('data-k')).join(' '),
      rolling: slots.filter((s) => s.firstElementChild?.style.translate).length,
      tens: slots.find((s) => s.getAttribute('data-k') === 'i1')?.firstElementChild.firstElementChild.textContent,
      width: Math.round(face.getBoundingClientRect().width * 10) / 10,
      top: Math.round(face.getBoundingClientRect().top * 10) / 10,
      dirty: slots.filter((s) => s.style.width || s.style.opacity).length,
    };
  };
  const press = async (selector, wait = 1100) => {
    await record(page, sample);
    await page.waitForTimeout(60);
    await page.click(selector);
    await page.waitForTimeout(wait);
    return frames(page);
  };
  const up = await press('[data-add="37"]');
  const downBy = await press('[data-add="-250"]');
  const longer = await press('[data-mul="10"]');
  const shorter = await press('[data-mul="0.1"]');
  await record(page, sample);
  for (let n = 0; n < 5; n += 1) {
    await page.click('[data-add="1"]');
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(1100);
  const quick = await frames(page);
  const last = (log) => log[log.length - 1];
  const seen = (log) => new Set(log.map((f) => f.tens));
  results.counter = {
    values: [up[0].shown, last(up).shown, last(downBy).shown, last(longer).shown, last(shorter).shown, last(quick).shown],
    // 1.284 → 1.321: the tens go up from 8 to 2 through 9, 0 and 1
    rollsUpThroughTheDigits:
      last(up).shown === '1.321' && ['9', '0', '1'].every((d) => seen(up).has(d)) && !seen(up).has('5') && up.some((f) => f.rolling >= 2),
    // 1.321 → 1.071: the tens go down from 2 to 7 through 1, 0, 9 and 8
    rollsDownWhenItShrinks: last(downBy).shown === '1.071' && ['1', '0', '9', '8'].every((d) => seen(downBy).has(d)) && !seen(downBy).has('4'),
    // What a screen reader gets is the number, at once
    labelIsTheNumber: up.find((f) => f.rolling > 0)?.label === '1.321' && last(longer).label === '10.710',
    // A new digit opens its room: the number grows without a jump, to the left
    gainsADigitSmoothly:
      last(longer).shown === '10.710' && last(longer).keys.startsWith('i4') && paced(longer, (f) => f.width) < 14 &&
      last(longer).width > longer[0].width + 10,
    losesItTheSameWay: last(shorter).shown === '1.071' && paced(shorter, (f) => f.width) < 14 && !last(shorter).keys.includes('i4'),
    neverLeavesItsLine: new Set([...up, ...downBy, ...longer, ...shorter].map((f) => f.top)).size === 1,
    fiveClicksInARow: last(quick).shown === '1.076' && last(quick).label === '1.076',
    cleanAtRest: [up, downBy, longer, shorter, quick].every((log) => last(log).rolling === 0 && last(log).dirty === 0),
  };
  await page.close();
}

/* ---- 3. Switch: a thumb with weight ---- */
{
  const page = await open();
  await page.locator('#switch').scrollIntoViewIfNeeded();
  const sample = () => {
    const el = document.getElementById('sw-2');
    const thumb = el.querySelector('[data-fx-thumb]');
    const t = el.getBoundingClientRect();
    const r = thumb.getBoundingClientRect();
    return {
      checked: el.getAttribute('aria-checked'),
      left: Math.round((r.left - t.left) * 100) / 100,
      right: Math.round((t.right - r.right) * 100) / 100,
      width: Math.round(r.width * 100) / 100,
      on: Number(el.style.getPropertyValue('--fx-on')),
      inline: thumb.style.width,
    };
  };
  await record(page, sample);
  await page.waitForTimeout(60);
  await page.click('#sw-2');
  await page.waitForTimeout(900);
  const on = await frames(page);
  // Held down without letting go
  await record(page, sample);
  const box = await page.locator('#sw-2').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(500);
  const held = await frames(page);
  await record(page, sample);
  await page.mouse.up();
  await page.waitForTimeout(900);
  const off = await frames(page);
  // Twice, faster than it crosses
  await record(page, sample);
  await page.click('#sw-2');
  await page.waitForTimeout(60);
  await page.click('#sw-2');
  await page.waitForTimeout(900);
  const twice = await frames(page);
  await page.click('#sw-3', { force: true });
  await page.focus('#sw-1');
  await page.keyboard.press('Space');
  await page.waitForTimeout(700);
  const others = await page.evaluate(() => ({ disabled: document.getElementById('sw-3').getAttribute('aria-checked'), keyboard: document.getElementById('sw-1').getAttribute('aria-checked') }));
  const first = on[0];
  const end = on[on.length - 1];
  results.switch = {
    travel: { from: first.left, to: end.left, widest: Math.max(...on.map((f) => f.width)), base: first.width },
    thumbCrosses: end.checked === 'true' && end.left > first.left + 10 && rising(on.map((f) => f.left), 0.3) && paced(on, (f) => f.left) < 6,
    stretchesOnTheWay: Math.max(...on.map((f) => f.width)) > first.width * 1.1 && end.width === first.width && end.inline === '',
    neverLeavesItsTrack: [...on, ...held, ...off, ...twice].every((f) => f.left >= 2.5 && f.right >= 2.5),
    colourGoesWithIt: first.on === 0 && end.on === 1 && rising(on.map((f) => f.on), 0.01),
    widensWhileHeld: held[held.length - 1].width > first.width * 1.15 && Math.abs(held[held.length - 1].right - end.right) < 0.5,
    letGoItCrossesBack: off[off.length - 1].checked === 'false' && off[off.length - 1].left === first.left && off[off.length - 1].inline === '',
    twiceComesBackWithoutAJump: twice[twice.length - 1].checked === 'false' && paced(twice, (f) => f.left) < 6 && twice[twice.length - 1].left === first.left,
    disabledStays: others.disabled === 'false',
    keyboardToggles: others.keyboard === 'false',
  };
  await page.close();
}

/* ---- 4. Indicator: the mark slides, leading edge first ---- */
{
  const page = await open();
  await page.locator('#indicator').scrollIntoViewIfNeeded();
  const sample = () => {
    const out = {};
    for (const id of ['tabs-pill', 'tabs-line']) {
      const tabs = document.getElementById(id);
      const mark = tabs.querySelector('[data-fx-indicator]');
      const active = tabs.querySelector('[aria-selected="true"]');
      const box = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10); };
      out[id] = { mark: box(mark), active: box(active), opacity: Number(getComputedStyle(mark).opacity) };
    }
    return out;
  };
  const near = (a, b, by = 0.6) => a.every((v, i) => Math.abs(v - b[i]) <= by);
  await record(page, sample);
  await page.waitForTimeout(60);
  await page.click('#tabs-pill [role="tab"]:nth-of-type(4)');
  await page.waitForTimeout(1000);
  const pill = await frames(page);
  await record(page, sample);
  await page.waitForTimeout(60);
  await page.click('#tabs-line [role="tab"]:nth-of-type(3)');
  await page.waitForTimeout(1000);
  const line = await frames(page);
  await record(page, sample);
  await page.click('#tabs-pill [role="tab"]:nth-of-type(1)');
  await page.waitForTimeout(110);
  await page.click('#tabs-pill [role="tab"]:nth-of-type(3)');
  await page.waitForTimeout(1000);
  const turned = await frames(page);
  await page.setViewportSize({ width: 700, height: 900 });
  await page.waitForTimeout(400);
  const resized = await page.evaluate(sample.toString().replace(/^\(\) => /, '(() => ') + ')()').catch(() => null);
  const marks = (log, id) => log.map((f) => f[id].mark);
  const p = marks(pill, 'tabs-pill');
  const l = marks(line, 'tabs-line');
  results.indicator = {
    pill: { start: p[0], widest: Math.max(...p.map((m) => m[2])), end: p[p.length - 1] },
    startsOnTheActiveOne: near(pill[0]['tabs-pill'].mark, [...pill[0]['tabs-pill'].active.slice(0, 2), p[0][2], p[0][3]]) && pill[0]['tabs-pill'].opacity === 1,
    why: {
      left: worst(pill, (f) => f['tabs-pill'].mark[0]),
      right: worst(pill, (f) => f['tabs-pill'].mark[0] + f['tabs-pill'].mark[2]),
      endVsActive: p[p.length - 1].map((v, i) => Math.round((v - pill[pill.length - 1]['tabs-pill'].active[i]) * 100) / 100),
      between: p.filter((m) => Math.abs(m[0] - p[0][0]) > 2 && Math.abs(m[0] - p[p.length - 1][0]) > 2).length,
    },
    timing: { left: paced(pill, (f) => f['tabs-pill'].mark[0]), right: paced(pill, (f) => f['tabs-pill'].mark[0] + f['tabs-pill'].mark[2]), longestFrame: longest(pill), unpacedLeft: step(p.map((m) => m[0])) },
    slidesToTheNewOne:
      near(p[p.length - 1], pill[pill.length - 1]['tabs-pill'].active) &&
      paced(pill, (f) => f['tabs-pill'].mark[0]) < 40 && paced(pill, (f) => f['tabs-pill'].mark[0] + f['tabs-pill'].mark[2]) < 60 &&
      p.filter((m) => Math.abs(m[0] - p[0][0]) > 2 && Math.abs(m[0] - p[p.length - 1][0]) > 2).length >= 8,
    // The edge that leads sets off first: on the way it is longer than at either end
    stretchesOnTheWay: Math.max(...p.map((m) => m[2])) > Math.max(p[0][2], p[p.length - 1][2]) + 8,
    // As an underline the engine leaves the vertical placement to the CSS
    underlineKeepsItsHeight: l.every((m) => m[3] === 2 && m[1] === l[0][1]) && Math.abs(l[l.length - 1][0] - line[line.length - 1]['tabs-line'].active[0]) < 0.6 && Math.abs(l[l.length - 1][2] - line[line.length - 1]['tabs-line'].active[2]) < 0.6,
    redirectedInFlight: near(marks(turned, 'tabs-pill').pop(), turned[turned.length - 1]['tabs-pill'].active) && paced(turned, (f) => f['tabs-pill'].mark[0]) < 40,
    staysOnItWhenTheLayoutChanges: resized !== null && near(resized['tabs-pill'].mark, resized['tabs-pill'].active),
  };
  await page.close();
}

/* ---- 5. Menu: born from its trigger ---- */
{
  const page = await open();
  await page.locator('#menu').scrollIntoViewIfNeeded();
  const sample = () => {
    const panel = document.getElementById('menu-a');
    const trigger = document.getElementById('menu-a-trigger');
    const clip = panel.style.clipPath;
    const inset = (clip.match(/-?[\d.]+px/g) ?? []).map(parseFloat);
    const p = panel.getBoundingClientRect();
    const t = trigger.getBoundingClientRect();
    return {
      hidden: panel.hidden,
      expanded: trigger.getAttribute('aria-expanded'),
      clip,
      // How far down the panel shows, and the gap to the trigger
      shownTo: Math.round(Math.min(p.height, inset.length >= 4 ? p.height - inset[2] : p.height) * 10) / 10,
      height: Math.round(p.height * 10) / 10,
      left: Math.round((p.left - t.left) * 10) / 10,
      below: Math.round((p.top - t.bottom) * 10) / 10,
      first: Number(getComputedStyle(panel.firstElementChild).opacity),
      last: Number(getComputedStyle(panel.lastElementChild).opacity),
      focus: document.activeElement?.textContent ?? '',
    };
  };
  await record(page, sample);
  await page.waitForTimeout(60);
  await page.click('#menu-a-trigger');
  await page.waitForTimeout(1200);
  const opened = await frames(page);
  await record(page, sample);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  const closed = await frames(page);
  // Opened and shut again before it has finished opening
  await record(page, sample);
  await page.click('#menu-a-trigger');
  await page.waitForTimeout(130);
  await page.click('#menu-a-trigger');
  await page.waitForTimeout(1200);
  const flipped = await frames(page);
  // By keyboard
  await page.focus('#menu-a-trigger');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(900);
  const keyed = await page.evaluate(sample.toString().replace(/^\(\) => /, '(() => ') + ')()');
  await page.keyboard.press('ArrowDown');
  const second = await page.evaluate(() => document.activeElement?.textContent);
  await page.keyboard.press('End');
  const lastItem = await page.evaluate(() => document.activeElement?.textContent);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1100);
  const chosen = await page.evaluate(sample.toString().replace(/^\(\) => /, '(() => ') + ')()');
  await page.click('#menu-b-trigger');
  await page.waitForTimeout(1000);
  const end = await page.evaluate(() => {
    const p = document.getElementById('menu-b').getBoundingClientRect();
    const t = document.getElementById('menu-b-trigger').getBoundingClientRect();
    return { right: Math.round((p.right - t.right) * 10) / 10, hidden: document.getElementById('menu-b').hidden };
  });
  await page.mouse.click(5, 5);
  await page.waitForTimeout(1000);
  const outside = await page.evaluate(() => document.getElementById('menu-b').hidden);
  const i = opened.findIndex((f) => !f.hidden);
  const open1 = opened.slice(i);
  const shut = closed.filter((f) => !f.hidden);
  const flip = flipped.filter((f) => !f.hidden).map((f) => f.shownTo);
  results.menu = {
    open: { first: open1[0].shownTo, height: open1[0].height, below: open1[0].below, frames: open1.filter((f) => f.clip).length },
    why: {
      shown: worst(open1, (f) => f.shownTo, (f) => f.clip),
      // The first frame that goes back by more than the slack of `rising`, if any.
      fallsAt: open1.findIndex((f, i) => i > 0 && f.shownTo < open1[i - 1].shownTo - 0.5),
      shownSeries: open1.slice(0, 40).map((f) => f.shownTo),
    },
    // Nothing of the panel shows at first: what is seen starts at the trigger's box
    bornFromItsTrigger: open1[0].expanded === 'true' && open1[0].clip !== '' && open1[0].shownTo <= 1 && open1[0].left === 0 && open1[0].below === 6,
    opensWithoutAJump: rising(open1.map((f) => f.shownTo), 0.5) && paced(open1, (f) => f.shownTo, (f) => f.clip) < 40 && open1.filter((f) => f.clip).length > 15,
    itemsComeInOneByOne: open1[0].first < 0.1 && open1.some((f) => f.first > 0.5 && f.last < 0.2) && open1[open1.length - 1].last === 1,
    restsUncut: open1[open1.length - 1].clip === '' && open1[open1.length - 1].shownTo === open1[open1.length - 1].height && !open1[open1.length - 1].hidden,
    escapeSendsItBack: falling(shut.map((f) => f.shownTo), 0.5) && shut.length > 15 && closed[closed.length - 1].hidden && closed[closed.length - 1].expanded === 'false' && closed[closed.length - 1].focus.includes('Opciones'),
    turnsAroundInFlight: flip.length > 10 && Math.max(...flip) > 5 && Math.max(...flip) < open1[0].height && paced(flipped, (f) => f.shownTo, (f) => !f.hidden) < 30 && flipped[flipped.length - 1].hidden,
    arrowsWork: !keyed.hidden && keyed.focus === 'Duplicar' && second === 'Mover a otra serie' && lastItem === 'Archivar',
    choosingCloses: chosen.hidden && chosen.expanded === 'false',
    endPlacement: end.right === 0 && !end.hidden,
    outsideClickCloses: outside === true,
  };
  await page.close();
}

/* ---- 5b. A menu that hangs from an item of another ---- */
{
  const page = await open();
  await page.locator('#menu').scrollIntoViewIfNeeded();
  const read = () =>
    page.evaluate(() => {
      const sub = document.getElementById('menu-a-sub');
      const item = document.getElementById('menu-a-sub-trigger');
      const s = sub.getBoundingClientRect();
      const t = item.getBoundingClientRect();
      return {
        parent: !document.getElementById('menu-a').hidden,
        sub: !sub.hidden,
        beside: Math.round((s.left - t.right) * 10) / 10,
        level: Math.round((s.top - t.top) * 10) / 10,
        clip: sub.style.clipPath,
        expanded: item.getAttribute('aria-expanded'),
        focus: document.activeElement?.textContent ?? '',
      };
    });
  await page.click('#menu-a-trigger');
  await page.waitForTimeout(900);
  await page.click('#menu-a-sub-trigger');
  await page.waitForTimeout(60);
  const opening = await read();
  await page.waitForTimeout(1000);
  const opened = await read();
  await page.click('#menu-a-sub [role="menuitem"]:nth-of-type(2)');
  await page.waitForTimeout(1100);
  const chosen = await read();
  // By keyboard: down to the item, right into its menu, left back out
  await page.focus('#menu-a-trigger');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(700);
  await page.keyboard.press('p');
  const typed = (await read()).focus;
  await page.waitForTimeout(600);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(900);
  const into = await read();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(900);
  const out = await read();
  // With the mouse: resting on the item opens it, moving on to another one closes it
  await page.hover('#menu-a-sub-trigger');
  await page.waitForTimeout(900);
  const hovered = await read();
  await page.hover('#menu-a [role="menuitem"]:nth-of-type(1)');
  await page.waitForTimeout(900);
  const moved = await read();
  await page.hover('#menu-a-sub-trigger');
  await page.waitForTimeout(700);
  await page.mouse.click(5, 5);
  await page.waitForTimeout(1000);
  const outside = await read();
  results.submenu = {
    opening, opened,
    opensBesideItsItem: opening.sub && opening.parent && opening.clip !== '' && opened.beside === 6 && opened.level === 0 && opened.clip === '' && opened.expanded === 'true',
    aChoiceClosesBoth: !chosen.sub && !chosen.parent,
    typingFindsAnItem: typed === 'Programar publicación',
    rightGoesInLeftComesBack: into.sub && into.focus === 'Ciencia en un minuto' && !out.sub && out.parent && out.focus === 'Mover a otra serie',
    hoverOpensAndMovingOnCloses: hovered.sub && !moved.sub && moved.parent,
    outsideClosesBoth: !outside.sub && !outside.parent,
  };
  await page.close();
}

/* ---- 5c. Dialog: the trigger becomes the modal and goes back (SPEC §14.25) ---- */
{
  const page = await open();
  await page.locator('#dialog').scrollIntoViewIfNeeded();
  const sample = () => {
    const dialog = document.getElementById('dialog-a');
    const trigger = document.getElementById('dialog-a-trigger');
    const r = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((v) => Math.round(v * 10) / 10); };
    return {
      open: dialog.open,
      modal: dialog.open && dialog.matches(':modal'),
      box: r(dialog),
      trigger: r(trigger),
      triggerShown: getComputedStyle(trigger).visibility === 'visible',
      // Its geometry is the engine's while it grows or shrinks.
      growing: dialog.style.width !== '',
      veil: Number(dialog.style.getPropertyValue('--fx-open') || (dialog.open ? 1 : 0)),
      expanded: trigger.getAttribute('aria-expanded'),
      focusInside: dialog.contains(document.activeElement),
      focusOnTrigger: document.activeElement === trigger,
    };
  };
  const now = () => page.evaluate(sample.toString().replace(/^\(\) => /, '(() => ') + ')()');
  await record(page, sample);
  await page.waitForTimeout(60);
  await page.click('#dialog-a-trigger');
  await page.waitForTimeout(1300);
  const opened = await frames(page);
  await record(page, sample);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1300);
  const closed = await frames(page);
  await page.click('#dialog-a-trigger');
  await page.waitForTimeout(1100);
  await page.click('#dialog-a [data-fx-close]');
  await page.waitForTimeout(1200);
  const byButton = await now();
  await page.click('#dialog-a-trigger');
  await page.waitForTimeout(1100);
  await page.mouse.click(8, 8);
  await page.waitForTimeout(1200);
  const byBackdrop = await now();
  const i = opened.findIndex((f) => f.open);
  const flight = opened.slice(i);
  const shut = closed.filter((f) => f.open);
  const last = flight[flight.length - 1];
  const off = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
  const step = Math.max(paced(flight, (f) => f.box[2]), paced(flight, (f) => f.box[3]));
  results.dialog = {
    first: flight[0], last, step,
    // It starts as the trigger's own box, and the trigger is gone from its place
    bornFromItsTrigger: flight[0].modal && off(flight[0].box, flight[0].trigger) <= Math.max(4, step * 1.5) && !flight[0].triggerShown && flight[0].veil < 0.1 && flight[0].expanded === 'true',
    opensWithoutAJump: rising(flight.map((f) => f.box[2]), 2) && rising(flight.map((f) => f.box[3]), 2) && step < last.box[2] * 0.12 && flight.filter((f) => f.growing).length > 15,
    backdropComesWithIt: rising(flight.map((f) => f.veil), 0.01) && last.veil === 1,
    restsAsItselfWithFocusInside: !last.growing && off(last.box, last.trigger) > 40 && last.focusInside && !last.triggerShown,
    escapeSendsItBackIntoTheTrigger:
      shut.filter((f) => f.growing).length > 15 && falling(shut.map((f) => f.box[2]), 2) &&
      off(shut[shut.length - 1].box, shut[shut.length - 1].trigger) <= Math.max(4, step * 1.5) &&
      !closed[closed.length - 1].open && closed[closed.length - 1].focusOnTrigger && closed[closed.length - 1].expanded === 'false',
    // In every frame, the trigger or the dialog: never both, never neither
    neverBothNeverNeither: [...flight, ...closed].every((f) => f.open !== f.triggerShown),
    aButtonCloses: !byButton.open && byButton.triggerShown,
    aClickOutsideCloses: !byBackdrop.open && byBackdrop.triggerShown,
  };
  await page.close();
}

/* ---- 5d. The switch in the hand ---- */
{
  const page = await open();
  await page.locator('#switch').scrollIntoViewIfNeeded();
  const read = () =>
    page.evaluate(() => {
      const el = document.getElementById('sw-2');
      const thumb = el.querySelector('[data-fx-thumb]');
      return { checked: el.getAttribute('aria-checked'), left: Math.round((thumb.getBoundingClientRect().left - el.getBoundingClientRect().left) * 10) / 10 };
    });
  const box = await page.locator('#sw-2').boundingBox();
  const y = box.y + box.height / 2;
  const start = await read();
  // Dragged most of the way and let go
  await page.mouse.move(box.x + 14, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 20, y, { steps: 3 });
  const early = await read();
  await page.mouse.move(box.x + 27, y, { steps: 4 });
  const late = await read();
  await page.mouse.up();
  await page.waitForTimeout(800);
  const dropped = await read();
  // Dragged back a little and let go: not enough to change it
  await page.mouse.move(box.x + 32, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 27, y, { steps: 6 });
  await page.waitForTimeout(250);
  const nudged = await read();
  await page.mouse.up();
  await page.waitForTimeout(800);
  const stayed = await read();
  results.drag = {
    start, early, late, dropped, nudged, stayed,
    thumbFollowsThePointer: early.left > start.left + 3 && late.left > early.left + 4 && early.checked === 'false',
    letGoPastHalfItStaysOn: dropped.checked === 'true' && dropped.left === start.left + 18,
    theClickThatEndsADragIsNotATap: dropped.checked === 'true',
    aNudgeSpringsBack: nudged.left < dropped.left - 2 && stayed.checked === 'true' && stayed.left === dropped.left,
  };
  await page.close();
}

/* ---- 5e. The same division, with more or less show ---- */
{
  const page = await open();
  await page.locator('#cells').scrollIntoViewIfNeeded();
  const divide = async () => {
    await page.evaluate(() => {
      cancelAnimationFrame(window.__raf);
      window.__most = 0;
      window.__snapAt = 0;
      const loop = () => {
        const path = [...document.querySelectorAll('#cells-grid > [data-fx-membrane] path')].pop();
        window.__most = Math.max(window.__most, ((path?.getAttribute('d') ?? '').match(/M/g) ?? []).length);
        window.__raf = requestAnimationFrame(loop);
      };
      window.__raf = requestAnimationFrame(loop);
      window.__clickAt = performance.now();
      window.__before = window.__snaps;
    });
    await page.click('#cells-divide');
    await page.waitForTimeout(1500);
    const out = await page.evaluate(() => ({ pieces: window.__most, snapAfter: Math.round(window.__snapAt - window.__clickAt), snaps: window.__snaps - window.__before, cells: document.querySelectorAll('#cells-grid > [data-fx-cell]').length, leftovers: document.querySelectorAll('#cells-grid > [data-fx-membrane], #cells-grid > [data-fx-ghost]').length }));
    await page.click('#cells-reset');
    await page.waitForTimeout(1500);
    return out;
  };
  const expressive = await divide();
  await page.click('#cells-scheme [data-scheme="standard"]');
  await page.waitForTimeout(300);
  const standard = await divide();
  results.schemes = {
    expressive, standard,
    theNeckSnapsOnce: expressive.snaps === 1 && standard.snaps === 1,
    expressiveTakesItsTime: expressive.snapAfter > 330 && expressive.snapAfter < 520,
    standardIsQuicker: standard.snapAfter > 180 && standard.snapAfter < 330,
    standardThrowsNoDroplets: standard.pieces < expressive.pieces && standard.pieces >= 2,
    bothEndTheSame: expressive.cells === 4 && standard.cells === 4 && expressive.leftovers === 0 && standard.leftovers === 0,
  };
  await page.close();
}

/* ---- 5f. Skeleton: the layout before the content ---- */
{
  const page = await open();
  await page.locator('#skeleton').scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => document.querySelector('#skel-grid [data-fx-part="title"]').textContent);
  await record(page, () => {
    const grid = document.getElementById('skel-grid');
    const cells = [...grid.children].filter((c) => c.hasAttribute('data-fx-cell'));
    const bar = grid.querySelector('[data-fx-bone] > span');
    const title = grid.querySelector(':scope > [data-fx-cell] [data-fx-part="title"]');
    return {
      live: cells.reduce((n, c) => n + c.querySelectorAll('[data-fx-bone]').length, 0),
      ghostBones: grid.querySelectorAll(':scope > [data-fx-ghost] [data-fx-bone]').length,
      moving: cells.filter((c) => c.style.position === 'absolute').length + grid.querySelectorAll(':scope > [data-fx-ghost]').length,
      waves: grid.getAnimations({ subtree: true }).filter((a) => a.effect.getTiming().iterations === Infinity).length,
      bar: bar ? +getComputedStyle(bar).opacity : null,
      title: title.textContent.replace('​', ''),
      titleOpacity: +getComputedStyle(title).opacity,
      height: Math.round(cells[0].getBoundingClientRect().height),
      busy: cells.filter((c) => c.getAttribute('aria-busy') === 'true').length,
    };
  });
  await page.click('#skel-go');
  await page.waitForTimeout(900);
  const sync = await page.evaluate(() => {
    const all = [...document.querySelectorAll('#skel-grid [data-fx-bone] > span')].map((bar) => {
      const r = bar.parentElement.getBoundingClientRect();
      const wave = bar.getAnimations()[0];
      return { far: r.left + scrollX + r.top + scrollY, start: wave?.startTime ?? null, height: r.height, line: parseFloat(getComputedStyle(bar.parentElement).lineHeight) };
    });
    return {
      count: all.length,
      inPhase: all.every((b) => b.start !== null && Math.abs(b.start - ((b.far * 0.6) % 1400)) < 2),
      spread: new Set(all.map((b) => Math.round(b.start))).size,
      asTallAsALine: all.every((b) => Math.abs(b.height - b.line) < 1),
    };
  });
  await page.waitForTimeout(2600);
  const log = await frames(page);
  const first = log.findIndex((f) => f.live > 0);
  const reveal = log.findIndex((f, i) => i > first && f.live === 0);
  const around = log.slice(reveal - 2, reveal + 12).filter((f) => f.bar !== null);
  const last = log[log.length - 1];
  // What freeze() promises, on bones of our own
  const unit = await page.evaluate(() => {
    const box = document.createElement('div');
    box.innerHTML = '<span data-fx-bone id="u1"><span></span>​</span><span data-fx-bone id="u2"><span></span>​</span>';
    document.body.append(box);
    const wave = Fluxus.attachSkeleton(box);
    const [a, b] = [...box.querySelectorAll('[data-fx-bone] > span')];
    const running = () => box.getAnimations({ subtree: true }).length + a.getAnimations().length * 0;
    const started = box.getAnimations({ subtree: true }).length;
    const settle = wave.freeze();
    const untouched = a.style.opacity === '' && b.style.opacity === '' && box.getAnimations({ subtree: true }).length === 2;
    a.parentElement.remove();
    settle();
    const kept = a.style.opacity !== '' && b.style.opacity === '' && b.getAnimations().length === 1;
    wave.destroy();
    const stopped = running() === 0;
    box.remove();
    return { started, untouched, kept, stopped };
  });
  results.skeleton = {
    sync, unit,
    arrivesAsATransition: log[first].moving > 0 && log[first].live === 7 && log[first].busy === 3,
    oneWave: sync.count === 7 && sync.inPhase && sync.spread >= 4 && log[reveal - 1].waves === 7,
    aBoneIsALineTall: sync.asTallAsALine,
    contentOutOfIt: log[reveal].moving > 0 && log[reveal].ghostBones > 0 && log[reveal].title !== before && log[reveal].title !== '',
    contentCondenses: log[reveal].titleOpacity < 0.5 && last.titleOpacity === 1,
    bonesKeepTheirLight: around.length > 4 && paced(around, (f) => f.bar) < 0.02,
    heightIsContinuous: paced(log.slice(first, reveal + 40), (f) => f.height) <= 6,
    cleanAtRest: last.live === 0 && last.ghostBones === 0 && last.moving === 0 && last.waves === 0 && last.busy === 0,
    freezeKeepsOnlyWhatLeft: unit.started === 2 && unit.untouched && unit.kept && unit.stopped,
  };
  await page.close();

  const calm = await open({ reducedMotion: 'reduce' });
  await calm.locator('#skeleton').scrollIntoViewIfNeeded();
  await calm.click('#skel-go');
  await calm.waitForTimeout(400);
  const still = await calm.evaluate(() => ({ bones: document.querySelectorAll('#skel-grid [data-fx-bone]').length, animations: document.getElementById('skel-grid').getAnimations({ subtree: true }).length }));
  results.skeleton.stillWhenReduced = still.bones === 7 && still.animations === 0;
  await calm.close();
}

/* ---- 6. Reduced motion: everything gets to its place at once ---- */
{
  const page = await open({ reducedMotion: 'reduce' });
  await page.locator('#swap').scrollIntoViewIfNeeded();
  await page.click('#swap-next');
  await page.click('[data-add="37"]');
  await page.click('#sw-2');
  await page.click('#menu-a-trigger');
  await page.waitForTimeout(60);
  const now = await page.evaluate(() => ({
    swap: document.querySelector('#swap-status [data-fx-current]').textContent,
    swapWidth: document.getElementById('swap-status').style.width,
    counter: [...document.querySelectorAll('#counter-views [aria-hidden] > *')].map((s) => (s.firstElementChild ? s.firstElementChild.firstElementChild.textContent : s.textContent)).join(''),
    rolling: document.querySelectorAll('#counter-views [style*="translate"]').length,
    thumb: document.querySelector('#sw-2 [data-fx-thumb]').style.translate,
    on: document.getElementById('sw-2').style.getPropertyValue('--fx-on'),
    clip: document.getElementById('menu-a').style.clipPath,
    menuHidden: document.getElementById('menu-a').hidden,
  }));
  results.reducedMotion = {
    now,
    swapWithoutTravel: now.swap === 'En curso' && now.swapWidth === '',
    counterJumps: now.counter === '1.321' && now.rolling === 0,
    switchJumps: now.thumb !== '' && now.on === '1.000',
    menuOpensUncut: !now.menuHidden && now.clip === '',
  };
  await page.close();
}

/* ---- 7. The page itself ---- */
{
  const page = await open();
  await page.locator('#menu').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  const nav = await page.evaluate(() => {
    const current = document.querySelector('#nav [aria-current="true"]');
    const mark = document.querySelector('#nav [data-fx-indicator]');
    const a = current.getBoundingClientRect();
    const m = mark.getBoundingClientRect();
    return { current: current.textContent, on: Math.abs(a.top - m.top) < 1 && Math.abs(a.height - m.height) < 1, failures: window.__docsErrors };
  });
  // The other demos start and end where they should
  await page.click('#stagger-go');
  await page.click('#morph-go');
  await page.click('#cells-divide');
  await page.click('#part-pick');
  await page.click('[data-open="e2"]');
  await page.waitForTimeout(2000);
  const rest = await page.evaluate(() => ({
    list: [...document.querySelectorAll('#stagger-list > *')].map((c) => getComputedStyle(c).opacity).join(),
    morph: document.querySelector('#morph-box h4').textContent,
    cells: document.querySelectorAll('#cells-grid > [data-fx-cell]').length,
    pick: document.querySelector('#part-grid [data-fx-part="pick"]').closest('[data-fx-cell]').getAttribute('data-fx-cell'),
    screen: [...document.querySelectorAll('#screen-grid > [data-fx-cell]')].map((c) => c.getAttribute('data-fx-cell')).join(),
    leftovers: document.querySelectorAll('[data-fx-ghost], [data-fx-membrane], [data-fx-leaving]').length,
    failures: window.__docsErrors,
  }));
  const phone = await open({ viewport: { width: 400, height: 800 } });
  const narrow = await phone.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  await phone.close();
  results.page = {
    nav,
    everyDemoStarts: nav.failures.length === 0,
    navFollowsTheReader: nav.current === 'Menu' && nav.on,
    fitsAPhone: narrow.scroll <= narrow.client,
    rest,
    theOtherDemosWork:
      rest.list === '1,1,1,1' && rest.morph === 'Guion · detalle' && rest.cells === 4 && rest.pick === 'p2' &&
      rest.screen === 'e2,Guion,Voz,Render' && rest.leftovers === 0 && rest.failures.length === 0,
  };
  await page.close();
}

results.errors = errors;
const flags = Object.entries(results)
  .filter(([k]) => k !== 'errors')
  .flatMap(([group, checks]) => Object.entries(checks).filter(([, v]) => typeof v === 'boolean').map(([name, ok]) => [`${group}.${name}`, ok]));
const failed = flags.filter(([, ok]) => !ok).map(([name]) => name);
console.log(JSON.stringify(results, null, 2));
console.log(`\n${flags.length - failed.length}/${flags.length} checks passed`, failed.length ? `— FAILED: ${failed.join(', ')}` : '');
// The last run, with the machine it ran on: what a failure on another computer needs to be read.
const env = { at: new Date().toISOString(), platform: platform(), release: release(), cpus: cpus().length, load: loadavg().map((v) => Math.round(v * 100) / 100), chromium: browser.version(), cpuRate: Number(process.env.FX_CPU) || 1 };
mkdirSync(join(root, '.verify'), { recursive: true });
writeFileSync(join(root, '.verify/verify-components.json'), JSON.stringify({ env, failed, results }, null, 2));
await browser.close();
process.exit(failed.length || errors.length ? 1 : 0);
