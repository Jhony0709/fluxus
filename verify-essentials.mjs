// Checks docs/essentials.html: RadioGroup, Message, Avatar and FileDrop (SPEC §14.42); Tag, DescriptionList, Stat and Steps (SPEC §14.43).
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
const DOCS = pathToFileURL(join(root, 'docs/essentials.html')).href;
const SHEETS = ['radio', 'message', 'avatar', 'file-drop', 'tag', 'description-list', 'stat', 'steps'];
const sources = ['src/react/forms.tsx', 'src/react/steps.tsx', 'src/markup.tsx', ...SHEETS.map((n) => `css/${n}.css`), 'scripts/essentials-demo.tsx'];
if (statSync(join(root, 'docs/essentials.html')).mtimeMs < Math.max(...sources.map((f) => statSync(join(ui, f)).mtimeMs))) {
  console.error('docs/essentials.html is older than its sources: run `node build-essentials-docs.mjs` first.');
  process.exit(1);
}

const checks = {};
const results = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const read = (f) => readFileSync(join(ui, f), 'utf8');
const esbuild = (input, ...flags) => execFileSync('npx', ['esbuild', '--bundle', '--minify', '--format=esm', '--loader=tsx', '--jsx=automatic', '--external:react', '--external:react/jsx-runtime', '--external:@fluxus-ui/*', ...flags], { cwd: root, input });
const gz = (buf) => gzipSync(buf, { level: 9 }).length;

/* ---- What is shipped ---- */
{
  // Both live in forms.tsx: the weight of each is what forms.tsx gains with it.
  const forms = read('src/react/forms.tsx');
  // Each is measured on the same base, forms.tsx without the three: what that base gains with it alone (Combobox, §14.45, is the third).
  const [radioAt, fileAt, comboAt] = [forms.indexOf('export interface RadioOption'), forms.indexOf('export interface FileDropProps'), forms.indexOf('export interface ComboboxOption')];
  const head = forms.slice(0, radioAt).replace(/^import \{[^}]*\} from '@fluxus-ui\/core\/base';\n/m, '');
  const size = (src) => gz(esbuild(src, '--sourcefile=forms.tsx'));
  const own = (part, imp = '') => size(imp + head + part) - size(head);
  results.weight = {
    radioGroup: own(forms.slice(radioAt, fileAt), "import { attachIndicator } from '@fluxus-ui/core/base';\n"),
    fileDrop: own(forms.slice(fileAt, comboAt)),
    steps: gz(esbuild(read('src/react/steps.tsx'), '--sourcefile=steps.tsx')),
    css: Object.fromEntries(SHEETS.map((n) => [n, gz(readFileSync(join(ui, `css/${n}.css`)))])),
  };
  check('weight', 'radioGroupUnderHalfAKilobyte', results.weight.radioGroup <= 512);
  check('weight', 'fileDropUnderHalfAKilobyte', results.weight.fileDrop <= 512);
  check('weight', 'stepsUnderHalfAKilobyte', results.weight.steps <= 512);
  check('weight', 'everySheetUnderOneKilobyte', Object.values(results.weight.css).every((b) => b <= 1024));
  const pkg = JSON.parse(read('package.json'));
  const styles = read('css/styles.css');
  // Tooltip, Menu and Dialog wrap their trigger in .fx-anchor: each sheet carries its rule (§14.43).
  check('build', 'anchorInEachSheetThatUsesIt', ['tooltip', 'menu', 'dialog'].every((n) => /\.fx-anchor \{\s*display: contents;/.test(read(`css/${n}.css`))));
  check('build', 'exportedAndInTheSheet', SHEETS.every((n) => pkg.exports[`./${n}.css`] === `./css/${n}.css`) && ['.fx-radios', '.fx-message', '.fx-avatar', '.fx-file', '.fx-tag', '.fx-dl', '.fx-stat', '.fx-steps'].every((c) => styles.includes(c)) && ['RadioGroup', 'FileDrop', 'Steps'].every((n) => read('src/react/index.ts').includes(n)));
}

/* ---- On a server: the markup before any script ---- */
const dir = mkdtempSync(join(tmpdir(), 'fx-essentials-'));
let server;
{
  const src = (pkg, file) => join(root, 'packages', pkg, 'src', file);
  const out = join(dir, 'server.mjs');
  execFileSync('npx', ['esbuild', '--bundle', '--format=esm', '--platform=node', '--loader=tsx', '--jsx=automatic', `--outfile=${out}`, '--external:react', '--external:react-dom', `--alias:@fluxus-ui/core/base=${src('core', 'base.ts')}`, `--alias:@fluxus-ui/react/base=${src('react', 'base.ts')}`, `--alias:@fluxus-ui/icons/react=${src('icons', 'react.tsx')}`, `--alias:@fluxus-ui/icons=${src('icons', 'index.ts')}`], {
    cwd: root,
    input: `export { RadioGroup, FileDrop, Steps } from './packages/ui/src/react/index.ts'; export { Message, Avatar, Tag, DescriptionList, Stat } from './packages/ui/src/markup.tsx';`,
  });
  // React from the package of ui, the one the page bundles.
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  const reactPath = local.resolve('react');
  writeFileSync(out, readFileSync(out, 'utf8').replace(/from "react\/jsx-runtime"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react/jsx-runtime')).href)}`).replace(/from "react"/g, `from ${JSON.stringify(pathToFileURL(reactPath).href)}`).replace(/from "react-dom"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react-dom')).href)}`));
  const S = await import(pathToFileURL(out).href);
  server = {
    radios: html(h(S.RadioGroup, { name: 't', defaultValue: 'b', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B', hint: 'h' }] })),
    danger: html(h(S.Message, { tone: 'danger', title: 'T' }, 'x')),
    info: html(h(S.Message, { tone: 'info' }, 'x')),
    quiet: html(h(S.Message, { live: false }, 'x')),
    mono: html(h(S.Message, { tone: 'danger', mono: true }, '{}')),
    avatar: html(h(S.Avatar, { name: 'Ana María López' })),
    named: html(h(S.Avatar, { name: 'Ana', label: 'Ana', src: 'x.png' })),
    separated: html(h(S.Avatar, { name: 'Jhonny · owner' })),
    file: html(h(S.FileDrop, { name: 'file', label: 'Suelta', accept: 'image/png', required: true })),
    tags: [html(h(S.Tag, null, 'a')), html(h(S.Tag, { as: 'code', tone: 'accent', mono: true }, 'k')), html(h(S.Tag, { as: 'button' }, 'b'))],
    dl: html(h(S.DescriptionList, { items: [{ term: 'A', value: '1' }, false, null, undefined, '', 0, { term: 'B', value: '2' }] })),
    stat: html(h(S.Stat, { label: 'L', value: 3, tone: 'accent', hint: 'h' })),
    steps: html(h(S.Steps, { label: 'Pasos', current: 'b', items: [{ key: 'a', label: 'A', state: 'done' }, { key: 'b', label: 'B', meta: 'm' }, { key: 'c', label: 'C' }] })),
  };
  const s = server;
  const radio = (v) => new RegExp(`<input[^>]*value="${v}"[^>]*>`).exec(s.radios)?.[0] ?? '';
  check('server', 'radiosCheckedFromTheStart', radio('b').includes('checked=""') && radio('b').includes('name="t"') && !radio('a').includes('checked') && s.radios.includes('class="fx-radio__hint">h<'));
  check('server', 'messageAnnouncesByTone', s.danger.includes('role="alert"') && s.danger.includes('data-tone="danger"') && s.danger.includes('<p class="fx-message__title">T</p>') && s.info.includes('role="status"') && !s.quiet.includes('role=') && s.mono.includes('<pre class="fx-message__body">'));
  check('server', 'avatarInitialsAndName', s.avatar.includes('>AM<') && s.separated.includes('>JO<') && s.avatar.includes('aria-hidden="true"') && s.named.includes('role="img"') && s.named.includes('aria-label="Ana"') && s.named.includes('<img class="fx-avatar__img" src="x.png" alt=""/>'));
  const fileInput = /<input[^>]*type="file"[^>]*>/.exec(s.file)?.[0] ?? '';
  check('server', 'tagTakesItsElement', s.tags[0] === '<span class="fx-tag" data-tone="neutral">a</span>' && s.tags[1] === '<code class="fx-tag" data-tone="accent" data-mono="">k</code>' && s.tags[2].startsWith('<button class="fx-tag" data-tone="neutral" type="button">'));
  check('server', 'descriptionsSkipTheEmpty', (s.dl.match(/<dt>/g) ?? []).length === 2 && s.dl.includes('<dt>A</dt><dd>1</dd><dt>B</dt><dd>2</dd>') && s.dl.includes('data-layout="columns"'));
  check('server', 'statLabelThenValue', /fx-stat__label">L<\/span><span class="fx-stat__value">3<\/span><span class="fx-stat__hint">h</s.test(s.stat) && s.stat.includes('data-tone="accent"'));
  const li = (k) => s.steps.split('<li').find((x) => x.includes(`>${k}<`)) ?? '';
  check('server', 'stepsMarkTheCurrent', s.steps.startsWith('<ol class="fx-steps" aria-label="Pasos">') && li('B').includes('aria-current="step"') && !li('A').includes('aria-current') && li('A').includes('data-state="done"') && li('C').includes('data-state="todo"') && li('B').includes('fx-step__meta">m<'));
  check('server', 'fileDropIsAFileInput', ['class="fx-file__input"', 'name="file"', 'accept="image/png"', 'required=""'].every((a) => fileInput.includes(a)));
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
  window.box = (el) => {
    const r = el.getBoundingClientRect();
    return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
  };
  window.ringOf = (scope, value) => document.querySelector(`${scope} input[value="${value}"]`).nextElementSibling;
  window.mark = (scope) => document.querySelector(`${scope} .fx-radios > [data-fx-indicator]`);
};
const open = async (options = {}) => {
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 }, ...options });
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.addInitScript(helpers);
  await page.goto(DOCS);
  await page.waitForTimeout(500);
  return page;
};
const near = (a, b, by = 1.5) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= by);

/* ---- A: one mark travels to the chosen radio ---- */
{
  const page = await open();
  results.radio = await page.evaluate(() => ({ rest: window.box(window.mark('#demo-radios')), ring: window.box(window.ringOf('#demo-radios', 'serie')), group: [document.querySelector('#demo-radios fieldset legend')?.textContent, new Set([...document.querySelectorAll('#demo-radios input[type=radio]')].map((i) => i.name)).size, document.querySelector('#demo-radios input[value="nada"]').disabled] }));
  const run = page.evaluate(() => window.sample(() => window.box(window.mark('#demo-radios')), 700));
  await page.click('#demo-radios >> text=Otro tema');
  const frames = (await run).map((f) => f.v);
  const tops = frames.map((f) => f[1]);
  results.radio.travel = {
    distinct: new Set(tops).size,
    step: Math.max(...tops.slice(1).map((v, i) => Math.abs(v - tops[i]))),
    tallest: Math.max(...frames.map((f) => f[3])),
    end: frames.at(-1),
    target: await page.evaluate(() => window.box(window.ringOf('#demo-radios', 'otro'))),
  };
  const r = results.radio;
  check('radio', 'aFieldsetWithOneName', r.group[0] === 'Tema' && r.group[1] === 1 && r.group[2] === true);
  check('radio', 'theMarkIsOnTheChosenRing', near(r.rest, r.ring));
  check('radio', 'itTravelsStretchingWithoutAJump', r.travel.distinct >= 8 && r.travel.step < 20 && r.travel.tallest > r.ring[3] + 6 && near(r.travel.end, r.travel.target));
  // The keyboard is the system's: arrows move the choice, and the disabled one is skipped.
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(100);
  const up = await page.evaluate(() => document.getElementById('radio-value').textContent);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(600);
  const wrapped = await page.evaluate(() => [document.getElementById('radio-value').textContent, window.box(window.mark('#demo-radios')), window.box(window.ringOf('#demo-radios', 'serie'))]);
  results.radio.keys = [up, wrapped[0]];
  check('radio', 'arrowsChooseAndSkipTheDisabled', up === 'agenda' && wrapped[0] === 'serie' && near(wrapped[1], wrapped[2]));
  // An unchecked ring answers the pointer, as a field does (§14.44).
  const ringColor = () => page.evaluate(() => getComputedStyle(window.ringOf('#demo-radios', 'agenda')).borderColor);
  const ringRest = await ringColor();
  const ring = await page.evaluate(() => window.box(window.ringOf('#demo-radios', 'agenda')));
  await page.mouse.move(ring[0] + ring[2] / 2, ring[1] + ring[3] / 2);
  await page.waitForTimeout(200);
  results.radio.hover = [ringRest, await ringColor()];
  check('radio', 'anUncheckedRingAnswersThePointer', results.radio.hover[0] !== results.radio.hover[1]);
  await page.click('#radio-send');
  await page.click('#demo-cards input[value="a"]', { force: true });
  await page.waitForTimeout(700);
  results.cards = await page.evaluate(() => ({ mark: window.box(window.mark('#demo-cards')), card: window.box(document.querySelector('#demo-cards input[value="a"]').closest('.fx-radio')) }));
  await page.click('#cards-send');
  results.sent = await page.evaluate(() => window.sent);
  check('radio', 'theFormGetsTheValue', JSON.stringify(results.sent.radio) === '[["tema","serie"]]');
  check('radio', 'cardsTheOutlineTravelsToo', near(results.cards.mark, results.cards.card) && JSON.stringify(results.sent.cards) === '[["variante","a"]]');

  /* ---- B: messages ---- */
  results.messages = await page.evaluate(() => {
    const m = (id) => document.getElementById(id);
    const bg = (id) => getComputedStyle(m(id)).backgroundColor;
    const mono = m('m-mono');
    const pre = mono.querySelector('pre');
    return {
      roles: ['m-neutral', 'm-info', 'm-danger', 'm-quiet'].map((id) => m(id).getAttribute('role')),
      tones: new Set(['m-neutral', 'm-info', 'm-success', 'm-warning', 'm-danger'].map(bg)).size,
      action: !!m('m-warning').querySelector('.fx-message__action .fx-button'),
      mono: [pre?.tagName, getComputedStyle(pre).overflow, Math.round(mono.getBoundingClientRect().width) === Math.round(m('m-neutral').getBoundingClientRect().width), getComputedStyle(pre).fontFamily.length > 0],
    };
  });
  const msg = results.messages;
  check('message', 'announcedByTone', msg.roles.join() === 'status,status,alert,');
  check('message', 'eachToneItsColour', msg.tones === 5 && msg.action);
  check('message', 'aRawErrorDoesNotWidenItsColumn', msg.mono[0] === 'PRE' && msg.mono[1] === 'auto' && msg.mono[2]);

  /* ---- C: avatars ---- */
  results.avatars = await page.evaluate(() => {
    const all = [...document.querySelectorAll('#demo-avatars .fx-avatar')];
    return all.map((a) => ({ text: a.textContent, tone: a.dataset.tone, w: Math.round(a.getBoundingClientRect().width), role: a.getAttribute('role'), hidden: a.getAttribute('aria-hidden'), img: !!a.querySelector('img') }));
  });
  const av = results.avatars;
  check('avatar', 'initialsFromTheName', av.map((a) => a.text).join() === 'J,J,J,AM,O,É,CF');
  check('avatar', 'theSameNameTheSameColour', av[0].tone === av[1].tone && av[1].tone === av[2].tone && new Set(av.map((a) => a.tone)).size >= 2);
  check('avatar', 'sizesAndNames', av[0].w < av[1].w && av[1].w < av[2].w && av[1].hidden === 'true' && av[3].role === 'img' && av[6].img);

  /* ---- D: dropping a file ---- */
  await page.locator('#demo-file input[type=file]').setInputFiles({ name: 'elegida.png', mimeType: 'image/png', buffer: Buffer.from('89504e47', 'hex') });
  await page.waitForTimeout(500);
  results.file = { chosen: await page.evaluate(() => [document.getElementById('file-names').textContent, document.querySelector('#demo-file .fx-file__name')?.textContent]) };
  const dropped = await page.evaluate(async () => {
    const zone = document.querySelector('#demo-file .fx-file');
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array([1, 2, 3])], 'soltada.webp', { type: 'image/webp' }));
    data.items.add(new File(['hola'], 'notas.txt', { type: 'text/plain' }));
    const input = zone.querySelector('input');
    input.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data }));
    await new Promise((r) => setTimeout(r, 80));
    const over = [zone.hasAttribute('data-over'), getComputedStyle(zone).animationName];
    // What the browser does with a file dropped on a file input: it takes the files and says change.
    input.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 600));
    return { over, after: zone.hasAttribute('data-over'), names: document.getElementById('file-names').textContent, held: [...input.files].map((f) => f.name), left: zone.querySelector('.fx-file__left')?.textContent };
  });
  results.file.dropped = dropped;
  await page.click('#file-send', { force: true });
  results.file.sent = await page.evaluate(() => window.sent.file);
  const f = results.file;
  check('file', 'choosingShowsTheFile', f.chosen[0] === 'elegida.png' && f.chosen[1] === 'elegida.png');
  check('file', 'heldOverItTheEdgeBreathes', f.dropped.over[0] && f.dropped.over[1] === 'fx-file-breathe' && !f.dropped.after);
  check('file', 'whatDoesNotFitIsLeftOut', f.dropped.names === 'soltada.webp' && f.dropped.held.join() === 'soltada.webp' && f.dropped.left === 'No se admite: notas.txt');
  check('file', 'theFormSendsTheDroppedFile', JSON.stringify(f.sent) === '[["file","soltada.webp:3"]]');
  await page.close();
}

/* ---- G: steps, tags, figures and descriptions ---- */
{
  const page = await open();
  // In view first: a click that scrolls would move what is measured.
  await page.evaluate(() => document.getElementById('demo-steps').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
  const stepMark = () => window.box(document.querySelector('#demo-steps .fx-steps > [data-fx-indicator]'));
  const row = (i) => window.box(document.querySelectorAll('#demo-steps .fx-step')[i]);
  results.steps = await page.evaluate(([m, r]) => {
    const mark = new Function(`return (${m})()`), rowAt = new Function('i', `return (${r})(i)`);
    return { rest: mark(), row: rowAt(1) };
  }, [stepMark.toString(), row.toString()]);
  await page.evaluate(([m]) => { window.stepMark = new Function(`return (${m})()`); }, [stepMark.toString()]);
  const run = page.evaluate(() => window.sample(() => window.stepMark(), 700));
  await page.click('#steps-next');
  const tops = (await run).map((f) => f.v[1]);
  results.steps.travel = { distinct: new Set(tops).size, step: Math.max(...tops.slice(1).map((v, i) => Math.abs(v - tops[i]))), end: await page.evaluate(() => window.stepMark()), target: await page.evaluate(() => window.box(document.querySelectorAll('#demo-steps .fx-step')[2])) };
  await page.click('#steps-fail');
  await page.waitForTimeout(400);
  results.steps.looks = await page.evaluate(() => {
    const n = (i) => getComputedStyle(document.querySelectorAll('#demo-steps .fx-step__n')[i]);
    const li = [...document.querySelectorAll('#demo-steps .fx-step')];
    return { done: n(0).backgroundColor, error: n(2).backgroundColor, todo: n(3).backgroundColor, current: li.findIndex((l) => l.getAttribute('aria-current') === 'step'), states: li.map((l) => l.dataset.state).join() };
  });
  const st = results.steps;
  check('steps', 'theMarkIsOnTheCurrent', near(st.rest, st.row));
  check('steps', 'itSlidesToTheNextWithoutAJump', st.travel.distinct >= 6 && st.travel.step < 20 && near(st.travel.end, st.travel.target));
  check('steps', 'eachStateItsLook', st.looks.current === 2 && st.looks.states === 'done,done,error,todo' && new Set([st.looks.done, st.looks.error, st.looks.todo]).size === 3);

  results.tags = await page.evaluate(() => {
    const b = document.getElementById('t-button');
    const before = document.getElementById('t-text').textContent;
    b.click();
    return new Promise((done) => requestAnimationFrame(() => setTimeout(() => done({ tag: b.tagName, type: b.type, before, after: document.getElementById('t-text').textContent, mark: getComputedStyle(document.getElementById('t-mark')).display, mono: getComputedStyle(document.getElementById('t-code')).fontFamily !== getComputedStyle(document.getElementById('t-plain')).fontFamily }), 50)));
  });
  const tg = results.tags;
  check('tag', 'aButtonThatInserts', tg.tag === 'BUTTON' && tg.type === 'button' && tg.after === tg.before + '{{ serie.nombre }} ' && tg.mark === 'inline' && tg.mono);

  await page.click('#s-more');
  await page.waitForTimeout(900);
  results.stats = await page.evaluate(() => ({ value: document.querySelector('#s-review .fx-stat__value > * > :first-child').textContent, accent: getComputedStyle(document.querySelector('#s-review .fx-stat__value')).color, plain: getComputedStyle(document.querySelector('#s-plain .fx-stat__value')).color, nums: getComputedStyle(document.querySelector('#s-plain .fx-stat__value')).fontVariantNumeric }));
  check('stat', 'itRollsAndAsksForAttention', results.stats.value === '3' && results.stats.accent !== results.stats.plain && results.stats.nums === 'tabular-nums');

  results.dl = await page.evaluate(() => ({ columns: getComputedStyle(document.getElementById('dl-columns')).gridTemplateColumns.split(' ').length, stacked: getComputedStyle(document.getElementById('dl-stacked')).gridTemplateColumns.split(' ').length, terms: document.querySelectorAll('#dl-columns dt').length }));
  check('dl', 'columnsOrStacked', results.dl.columns === 2 && results.dl.stacked === 1 && results.dl.terms === 3);
  await page.close();
}

/* ---- E: reduced motion: the mark jumps ---- */
{
  const page = await open({ reducedMotion: 'reduce' });
  const run = page.evaluate(() => window.sample(() => window.box(window.mark('#demo-radios'))[1], 500));
  await page.click('#demo-radios >> text=Otro tema');
  results.reduced = new Set((await run).map((f) => f.v)).size;
  check('reduced', 'theMarkJumps', results.reduced <= 2);
  await page.close();
}

/* ---- F: without a script, the chosen ring is marked by CSS ---- */
{
  const page = await browser.newPage({ viewport: { width: 600, height: 400 }, javaScriptEnabled: false });
  const styles = read('css/styles.css');
  await page.setContent(`<!DOCTYPE html><html data-fx-theme="base"><head><style>${styles}</style></head><body>${server.radios}${server.file}${server.steps}</body></html>`);
  results.noScript = await page.evaluate(() => {
    const ring = (v) => getComputedStyle(document.querySelector(`input[value="${v}"]`).nextElementSibling);
    const li = document.querySelectorAll('.fx-step');
    return { on: ring('b').borderColor, off: ring('a').borderColor, mark: document.querySelectorAll('[data-fx-indicator]').length, file: getComputedStyle(document.querySelector('.fx-file')).borderStyle, step: [getComputedStyle(li[1]).backgroundColor, getComputedStyle(li[2]).backgroundColor] };
  });
  check('static', 'theCheckedRingIsMarked', results.noScript.on !== results.noScript.off && results.noScript.mark === 0 && results.noScript.file === 'dashed');
  check('static', 'theCurrentStepIsMarked', results.noScript.step[0] !== results.noScript.step[1]);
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
