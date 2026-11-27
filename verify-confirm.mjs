// Checks docs/confirm.html: ConfirmButton divides as a cell and fuses back (SPEC §14.39).
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
const DOCS = pathToFileURL(join(root, 'docs/confirm.html')).href;
if (statSync(join(root, 'docs/confirm.html')).mtimeMs < Math.max(...['src/react/confirm.tsx', 'css/confirm.css', 'scripts/confirm-demo.tsx'].map((f) => statSync(join(ui, f)).mtimeMs))) {
  console.error('docs/confirm.html is older than its sources: run `node build-confirm-docs.mjs` first.');
  process.exit(1);
}

const checks = {};
const results = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};

/* ---- What is shipped ---- */
{
  const source = readFileSync(join(ui, 'src/react/confirm.tsx'), 'utf8').replace("from './atoms'", "from 'ATOMS'");
  const own = execFileSync('npx', ['esbuild', '--bundle', '--minify', '--format=esm', '--loader=tsx', '--jsx=automatic', '--external:ATOMS', '--external:react', '--external:react/jsx-runtime', '--external:@fluxus-ui/*'], { cwd: root, input: source });
  results.weight = { own: gzipSync(own, { level: 9 }).length, css: gzipSync(readFileSync(join(ui, 'css/confirm.css')), { level: 9 }).length };
  // A component's own budget is 512 B (SPEC 14.6); this one has a named exception, 768 B (SPEC 14.41).
  check('weight', 'componentWithinItsException', results.weight.own <= 768);
  check('weight', 'sheetUnderOneKilobyte', results.weight.css <= 1024);
  const pkg = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
  check('build', 'exported', pkg.exports['./confirm.css'] === './css/confirm.css' && /ConfirmButton/.test(readFileSync(join(ui, 'src/react/index.ts'), 'utf8')) && readFileSync(join(ui, 'css/styles.css'), 'utf8').includes('.fx-confirm'));
}

/* ---- In the browser ---- */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const helpers = () => {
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
  window.wrap = (key) => document.querySelector(`#demo-${key} .fx-confirm`);
  window.first = (key) => window.wrap(key).querySelector(':scope > .fx-button');
  window.cells = (key) => [...window.wrap(key).querySelectorAll(':scope > .fx-button')].map((b) => b.dataset.fxCell.replace(/^.*(ask|yes|no)$/, '$1'));
  window.box = (el) => {
    const r = el.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  };
};
const open = async (options = {}) => {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, ...options });
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.addInitScript(helpers);
  await page.goto(DOCS);
  await page.waitForTimeout(400);
  return page;
};
const center = async (page, selector) => {
  const b = await page.locator(selector).boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const settle = (page) => page.waitForTimeout(1200);

/* ---- A: it divides as a cell ---- */
{
  const page = await open();
  const before = await page.evaluate(() => ({ cells: window.cells('run'), box: window.box(window.wrap('run').firstElementChild), after: window.box(document.getElementById('after')) }));
  const run = page.evaluate(() =>
    window.sample(() => {
      const w = window.wrap('run');
      const kids = [...w.querySelectorAll(':scope > .fx-button')];
      const seen = kids.filter((k) => getComputedStyle(k).visibility !== 'hidden' && k.getBoundingClientRect().width > 0);
      const at = (end) => {
        const k = w.querySelector(`:scope > [data-fx-cell$="${end}"]`);
        return k ? window.box(k) : null;
      };
      return { n: kids.length, seen: seen.length, membrane: !!w.querySelector('[data-fx-membrane]'), yes: at('yes'), no: at('no'), after: document.getElementById('after').getBoundingClientRect().left };
    }, 1100),
  );
  const [x, y] = await center(page, '#demo-run .fx-confirm > .fx-button');
  await page.mouse.click(x, y);
  const frames = await run;
  const split = frames.filter((f) => f.v.n === 2);
  const first = split[0]?.v;
  const afters = frames.map((f) => f.v.after);
  results.split = {
    before: before.cells,
    firstYes: first?.yes,
    firstNo: first?.no,
    mother: before.box,
    bare: frames.filter((f) => f.v.seen === 0 && !f.v.membrane).length,
    membrane: frames.some((f) => f.v.membrane),
    afterSteps: new Set(afters.map(Math.round)).size,
    afterStep: Math.max(...afters.slice(1).map((v, i) => Math.abs(v - afters[i]))),
  };
  await settle(page);
  results.split.end = await page.evaluate(() => ({
    cells: window.cells('run'),
    focus: document.activeElement?.dataset.fxCell?.replace(/^.*(ask|yes|no)$/, '$1'),
    icon: !!window.wrap('run').querySelector('[data-fx-cell$="yes"] [data-fx-part="icon"][data-fx-icon="refresh"]'),
    labels: [...window.wrap('run').children].map((b) => b.textContent.trim()),
    clean: !window.wrap('run').querySelector('[data-fx-membrane], [data-fx-ghost]') && [...window.wrap('run').children].every((b) => !b.style.position),
  }));
  const s = results.split;
  check('split', 'oneButtonAtRest', s.before.join() === 'ask');
  // The one that confirms goes on as the body of the button; the other buds from its edge, small.
  check('split', 'theHalvesAreBornOfTheButton', s.firstYes && Math.abs(s.firstYes[0] - s.mother[0]) <= 2 && Math.abs(s.firstYes[2] - s.mother[2]) <= 12 && s.firstNo && s.firstNo[2] <= 36 && s.firstNo[0] >= s.mother[0] + s.mother[2] - 40 && s.firstNo[0] <= s.mother[0] + s.mother[2] + 40);
  check('split', 'aMembraneJoinsThem', s.membrane);
  check('split', 'neverNothing', s.bare === 0);
  check('split', 'whatComesAfterMovesWithoutAJump', s.afterSteps >= 8 && s.afterStep < 16);
  check('split', 'confirmAndCancel', s.end.cells.join() === 'yes,no' && s.end.labels.join('|') === 'Confirmar ≈ 0,54 US$|Cancelar');
  check('split', 'theIconFliesIntoConfirm', s.end.icon);
  check('split', 'focusOnConfirm', s.end.focus === 'yes');
  check('split', 'leavesNothingBehind', s.end.clean);

  /* ---- B: cancel fuses back; the focus returns ---- */
  const [cx, cy] = await center(page, '#demo-run [data-fx-cell$="no"]');
  const fuse = page.evaluate(() => window.sample(() => ({ n: window.wrap('run').querySelectorAll(':scope > .fx-button').length, membrane: !!window.wrap('run').querySelector('[data-fx-membrane]') }), 900));
  await page.mouse.click(cx, cy);
  const back = await fuse;
  await settle(page);
  results.cancel = await page.evaluate(() => ({ cells: window.cells('run'), focus: document.activeElement?.dataset.fxCell?.replace(/^.*(ask|yes|no)$/, '$1'), confirmed: window.confirmed.run ?? 0 }));
  results.cancel.membrane = back.some((f) => f.v.membrane);
  check('cancel', 'fusesBackIntoTheButton', results.cancel.cells.join() === 'ask' && results.cancel.membrane);
  check('cancel', 'focusReturnsToIt', results.cancel.focus === 'ask');
  check('cancel', 'nothingConfirmed', results.cancel.confirmed === 0);

  /* ---- C: a double click does not confirm ---- */
  await page.mouse.dblclick(x, y);
  await settle(page);
  results.double = await page.evaluate(() => ({ cells: window.cells('run'), confirmed: window.confirmed.run ?? 0 }));
  check('guard', 'aDoubleClickDoesNotConfirm', results.double.confirmed === 0 && results.double.cells.join() === 'yes,no');

  /* ---- D: confirm calls once and fuses back ---- */
  const [yx, yy] = await center(page, '#demo-run [data-fx-cell$="yes"]');
  await page.mouse.click(yx, yy);
  await settle(page);
  results.confirm = await page.evaluate(() => ({ cells: window.cells('run'), confirmed: window.confirmed.run ?? 0, focus: document.activeElement?.dataset.fxCell?.replace(/^.*(ask|yes|no)$/, '$1') }));
  check('confirm', 'callsOnceAndFusesBack', results.confirm.confirmed === 1 && results.confirm.cells.join() === 'ask' && results.confirm.focus === 'ask');

  /* ---- E: Escape ---- */
  await page.mouse.click(x, y);
  await settle(page);
  await page.keyboard.press('Escape');
  await settle(page);
  results.escape = await page.evaluate(() => window.cells('run'));
  check('escape', 'fusesBack', results.escape.join() === 'ask');

  /* ---- F: the keyboard: Enter divides; held, it does not confirm ---- */
  await page.evaluate(() => window.wrap('run').firstElementChild.focus());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(60);
  await page.keyboard.press('Enter');
  await settle(page);
  results.keys = await page.evaluate(() => ({ cells: window.cells('run'), confirmed: window.confirmed.run ?? 0, focus: document.activeElement?.dataset.fxCell?.replace(/^.*(ask|yes|no)$/, '$1') }));
  await page.keyboard.press('Enter');
  await settle(page);
  results.keys.after = await page.evaluate(() => ({ cells: window.cells('run'), confirmed: window.confirmed.run ?? 0 }));
  check('keys', 'enterDividesAndASecondOneTooSoonIsIgnored', results.keys.cells.join() === 'yes,no' && results.keys.confirmed === 1 && results.keys.focus === 'yes');
  check('keys', 'thenEnterConfirms', results.keys.after.confirmed === 2 && results.keys.after.cells.join() === 'ask');

  /* ---- G: time, and attention holds it ---- */
  const [qx, qy] = await center(page, '#demo-quick .fx-confirm > .fx-button');
  await page.mouse.click(qx, qy);
  await page.waitForTimeout(2300);
  results.time = { held: await page.evaluate(() => window.cells('quick')) };
  await page.evaluate(() => document.activeElement.blur());
  await page.mouse.move(5, 5);
  await page.waitForTimeout(2500);
  results.time.left = await page.evaluate(() => window.cells('quick'));
  check('time', 'heldByThePointer', results.time.held.join() === 'yes,no');
  check('time', 'thenItFusesByItself', results.time.left.join() === 'ask');

  /* ---- H: a gradient keeps its own shell ---- */
  const [gx, gy] = await center(page, '#demo-gradient .fx-confirm > .fx-button');
  const grad = page.evaluate(() => window.sample(() => window.wrap('gradient').querySelectorAll(':scope > .fx-button').length, 900));
  await page.mouse.click(gx, gy);
  const gframes = await grad;
  await settle(page);
  results.gradient = await page.evaluate(() => ({ cells: window.cells('gradient'), image: getComputedStyle(window.wrap('gradient').firstElementChild).backgroundImage.slice(0, 15) }));
  check('gradient', 'dividesToo', results.gradient.cells.join() === 'yes,no' && results.gradient.image === 'linear-gradient' && gframes.every((f) => f.v > 0));

  /* ---- I: busy: confirm disables it, and it comes back ---- */
  const [bx, by] = await center(page, '#demo-busy .fx-confirm > .fx-button');
  await page.mouse.click(bx, by);
  await settle(page);
  const [byx, byy] = await center(page, '#demo-busy [data-fx-cell$="yes"]');
  await page.mouse.click(byx, byy);
  await page.waitForTimeout(400);
  results.busy = await page.evaluate(() => ({ cells: window.cells('busy'), disabled: window.first('busy').disabled, text: window.first('busy').textContent.trim() }));
  await page.waitForTimeout(1500);
  results.busy.after = await page.evaluate(() => window.first('busy').disabled);
  check('busy', 'disabledWhileItWorks', results.busy.cells.join() === 'ask' && results.busy.disabled && results.busy.text === 'Ejecutándose…' && results.busy.after === false);

  /* ---- J: StrictMode mounts one of each ---- */
  results.strict = await page.evaluate(() => ['run', 'gradient', 'delete', 'quick', 'busy'].map((k) => document.querySelectorAll(`#demo-${k} .fx-confirm`).length));
  check('react', 'oneOfEachInStrictMode', results.strict.every((n) => n === 1));
  await page.close();
}

/* ---- L: the words lose focus and find it, with a membrane and without one (a gradient) ---- */
{
  const page = await open();
  // The blur of every label in the container, the old one (in a ghost) apart from the new ones.
  const look = (key) =>
    window.sample(() => {
      const w = window.wrap(key);
      const out = { old: 0, fresh: [] };
      for (const label of w.querySelectorAll('.fx-button__label')) {
        let blur = 0;
        for (let at = label; at && at !== w; at = at.parentElement) blur = Math.max(blur, Number(/blur\(([\d.]+)px\)/.exec(getComputedStyle(at).filter)?.[1] ?? 0));
        if (label.closest('[data-fx-ghost]')) out.old = Math.max(out.old, blur);
        else out.fresh.push(blur);
      }
      return out;
    }, 800);
  const change = async (key, selector) => {
    const [x, y] = await center(page, selector);
    const run = page.evaluate(look, key);
    await page.mouse.click(x, y);
    const frames = (await run).map((f) => f.v);
    await settle(page);
    const fresh = frames.filter((f) => f.fresh.length > 0);
    return {
      oldMost: Math.max(...frames.map((f) => f.old)),
      freshFirst: Math.min(...fresh.find((f) => Math.max(...f.fresh) > 0)?.fresh ?? [0]),
      freshEnd: Math.max(...frames.at(-1).fresh),
    };
  };
  results.focus = {};
  for (const key of ['run', 'gradient']) {
    results.focus[key] = {
      split: await change(key, `#demo-${key} .fx-confirm > .fx-button`),
      fuse: await change(key, `#demo-${key} [data-fx-cell$="no"]`),
    };
  }
  const blurs = (r) => r.oldMost >= 3 && r.freshFirst >= 4 && r.freshEnd === 0;
  check('focus', 'withAMembraneTheWordsBlurOutAndIn', blurs(results.focus.run.split) && blurs(results.focus.run.fuse));
  check('focus', 'withAGradientToo', blurs(results.focus.gradient.split) && blurs(results.focus.gradient.fuse));
  await page.close();
}

/* ---- K: reduced motion: at once ---- */
{
  const page = await open({ reducedMotion: 'reduce' });
  const run = page.evaluate(() => window.sample(() => ({ n: window.wrap('run').querySelectorAll(':scope > .fx-button').length, membrane: !!window.wrap('run').querySelector('[data-fx-membrane]'), after: Math.round(document.getElementById('after').getBoundingClientRect().left) }), 500));
  const [x, y] = await center(page, '#demo-run .fx-confirm > .fx-button');
  await page.mouse.click(x, y);
  const frames = await run;
  const split = frames.filter((f) => f.v.n === 2);
  results.reduced = { membrane: frames.some((f) => f.v.membrane), afters: new Set(split.map((f) => f.v.after)).size };
  check('reduced', 'atOnce', !results.reduced.membrane && results.reduced.afters === 1);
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
