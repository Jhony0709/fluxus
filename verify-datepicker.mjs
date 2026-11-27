// Checks docs/datepicker.html: the date picker of @fluxus-ui/ui and attachDatePicker of the core (SPEC §14.47).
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
const DOCS = pathToFileURL(join(root, 'docs/datepicker.html')).href;
const sources = [join(ui, 'src/react/forms.tsx'), join(ui, 'css/datepicker.css'), join(ui, 'scripts/datepicker-demo.tsx'), join(root, 'packages/core/src/datepicker.ts'), join(root, 'packages/core/src/toplayer.ts')];
if (statSync(join(root, 'docs/datepicker.html')).mtimeMs < Math.max(...sources.map((f) => statSync(f).mtimeMs))) {
  console.error('docs/datepicker.html is older than its sources: run `node build-datepicker-docs.mjs` first.');
  process.exit(1);
}

const checks = {};
const results = {};
const check = (group, name, ok) => {
  checks[`${group}.${name}`] = !!ok;
};
const read = (f) => readFileSync(join(ui, f), 'utf8');
const esbuild = (input, ...flags) => execFileSync('npx', ['esbuild', '--bundle', '--minify', '--format=esm', '--loader=tsx', '--jsx=automatic', '--external:react', '--external:react/jsx-runtime', ...flags], { cwd: root, input });
const gz = (buf) => gzipSync(buf, { level: 9 }).length;

/* ---- What is shipped ---- */
{
  const forms = read('src/react/forms.tsx');
  // As the others in forms.tsx: on it without them, what it gains with this one alone.
  const head = forms.slice(0, forms.indexOf('export interface RadioOption')).replace(/^import \{[^}]*\} from '@fluxus-ui\/core\/base';\n/m, '');
  const size = (src) => gz(esbuild(src, '--external:@fluxus-ui/*', '--sourcefile=forms.tsx'));
  results.weight = {
    datePicker: size("import { attachDatePicker, type DatePickerHandle } from '@fluxus-ui/core/base';\n" + head + forms.slice(forms.indexOf('export interface DatePickerProps'))) - size(head),
    attachDatePicker: gz(esbuild(`export { attachDatePicker } from './packages/core/src/base.ts';`, '--loader=ts')),
    css: gz(readFileSync(join(ui, 'css/datepicker.css'))),
  };
  check('weight', 'datePickerUnderHalfAKilobyte', results.weight.datePicker <= 512);
  check('weight', 'attachDatePickerUnder4Kilobytes', results.weight.attachDatePicker <= 4096);
  check('weight', 'sheetUnderOneKilobyte', results.weight.css <= 1024);
  const pkg = JSON.parse(read('package.json'));
  check('build', 'exportedAndInTheSheet', pkg.exports['./datepicker.css'] === './css/datepicker.css' && read('css/styles.css').includes('.fx-date__panel') && read('src/react/index.ts').includes('DatePicker') && readFileSync(join(root, 'packages/core/src/base.ts'), 'utf8').includes('attachDatePicker'));
}

/* ---- On a server: a button, and a panel that is empty until it opens ---- */
{
  const dir = mkdtempSync(join(tmpdir(), 'fx-date-'));
  const src = (pkg, file) => join(root, 'packages', pkg, 'src', file);
  const out = join(dir, 'server.mjs');
  execFileSync('npx', ['esbuild', '--bundle', '--format=esm', '--platform=node', '--loader=tsx', '--jsx=automatic', `--outfile=${out}`, '--external:react', '--external:react-dom', `--alias:@fluxus-ui/core/base=${src('core', 'base.ts')}`, `--alias:@fluxus-ui/react/base=${src('react', 'base.ts')}`, `--alias:@fluxus-ui/icons/react=${src('icons', 'react.tsx')}`, `--alias:@fluxus-ui/icons=${src('icons', 'index.ts')}`], {
    cwd: root,
    input: `export { DatePicker, Field } from './packages/ui/src/react/index.ts';`,
  });
  const local = createRequire(join(ui, 'package.json'));
  const { createElement: h } = local('react');
  const { renderToStaticMarkup: html } = local('react-dom/server');
  writeFileSync(out, readFileSync(out, 'utf8').replace(/from "react\/jsx-runtime"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react/jsx-runtime')).href)}`).replace(/from "react"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react')).href)}`).replace(/from "react-dom"/g, `from ${JSON.stringify(pathToFileURL(local.resolve('react-dom')).href)}`));
  const S = await import(pathToFileURL(out).href);
  const day = html(h(S.Field, { label: 'Día', required: true }, h(S.DatePicker, { name: 'd', locale: 'es-ES', defaultValue: '2026-11-23' })));
  const week = html(h(S.DatePicker, { mode: 'week', locale: 'es-ES', defaultValue: '2026-11-16' }));
  const none = html(h(S.DatePicker, { placeholder: 'Elige' }));
  results.server = { day, week, none };
  const button = /<button[^>]*>/.exec(day)?.[0] ?? '';
  check('server', 'aButtonWithTheDateAndItsLabel', button.includes('type="button"') && button.includes('class="fx-input fx-date__field"') && !button.includes('required') && day.includes('>23 nov 2026<') && new RegExp(`<label class="fx-field__label" for="${/ id="([^"]+)"/.exec(button)?.[1]}">`).test(day));
  check('server', 'anEmptyHiddenPanelAndTheValue', day.includes('<div class="fx-date__panel" hidden=""></div>') && day.includes('<input type="hidden" name="d" value="2026-11-23"/>'));
  check('server', 'aWeekAndNothingYet', week.includes('>16–22 nov 2026<') && none.includes('>Elige<'));
}

/* ---- In the browser ---- */
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
const open = async (options = {}) => {
  const page = await browser.newPage({ viewport: { width: 800, height: 900 }, ...options });
  if (Number(process.env.FX_CPU) > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.FX_CPU) });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.addInitScript(() => {
    window.state = (id) => {
      const button = document.getElementById(id);
      const panel = button.parentElement.querySelector('.fx-date__panel');
      const grid = panel.querySelector('.fx-date__body > :last-child [role="grid"]');
      const days = grid ? [...grid.querySelectorAll('[data-date]')] : [];
      return {
        open: panel.matches(':popover-open'),
        expanded: button.getAttribute('aria-expanded'),
        haspopup: button.getAttribute('aria-haspopup'),
        role: panel.getAttribute('role'),
        month: document.getElementById(panel.getAttribute('aria-labelledby'))?.lastElementChild?.textContent,
        gridNamed: grid && document.getElementById(grid.getAttribute('aria-labelledby')) !== null,
        rows: grid ? grid.querySelectorAll('[role="row"]').length : 0,
        first: days[0]?.dataset.date,
        last: days.at(-1)?.dataset.date,
        dates: days.map((d) => d.dataset.date),
        outside: days.filter((d) => d.hasAttribute('data-outside')).length,
        disabled: days.filter((d) => d.getAttribute('aria-disabled') === 'true').map((d) => d.dataset.date),
        selected: [...(grid?.querySelectorAll('[aria-selected="true"] [data-date]') ?? [])].map((d) => d.dataset.date),
        rowSelected: grid?.querySelector('[data-selected] [data-date]')?.dataset.date ?? null,
        today: grid?.querySelector('[aria-current="date"]')?.dataset.date ?? null,
        focus: document.activeElement?.dataset?.date ?? (document.activeElement === button ? 'button' : document.activeElement?.tagName),
        tabbable: days.filter((d) => d.tabIndex === 0).map((d) => d.dataset.date),
        label: document.activeElement?.getAttribute?.('aria-label'),
        text: button.textContent,
        dows: [...panel.querySelectorAll('.fx-date__dow')].map((d) => d.textContent).join(),
      };
    };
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
  await page.waitForTimeout(500);
  return page;
};
const st = (page, id = 'day') => page.evaluate((i) => window.state(i), id);
const local = new Date();
const today = new Date(Date.UTC(local.getFullYear(), local.getMonth(), local.getDate())).toISOString().slice(0, 10);

/* ---- A: it opens on the chosen day, with the month it builds ---- */
{
  const page = await open();
  const closed = await st(page);
  await page.click('#day');
  await page.waitForTimeout(400);
  const opened = await st(page);
  results.open = { closed, opened };
  check('aria', 'aDialogFromAButton', closed.expanded === 'false' && closed.haspopup === 'dialog' && !closed.open && opened.open && opened.expanded === 'true' && opened.role === 'dialog' && opened.month === 'noviembre de 2026' && opened.gridNamed);
  // November 2026 starts on a Sunday: the grid goes from Monday 26 October to Sunday 6 December.
  check('month', 'theWholeWeeksOfTheMonth', opened.rows === 6 && opened.first === '2026-10-26' && opened.last === '2026-12-06' && opened.outside === 12 && opened.dows === 'lun,mar,mié,jue,vie,sáb,dom');
  check('month', 'beforeMinIsDisabled', opened.disabled.join() === ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09'].join());
  check('aria', 'theChosenHasTheFocusAndIsSelected', opened.focus === '2026-11-23' && opened.tabbable.join() === '2026-11-23' && opened.selected.join() === '2026-11-23' && opened.label === 'lunes, 23 de noviembre de 2026' && (today.startsWith('2026-11') || today.startsWith('2026-10') || today.startsWith('2026-12') ? opened.today === (opened.dates.includes(today) ? today : null) : opened.today === null));

  /* ---- B: the keys ---- */
  const keys = {};
  await page.keyboard.press('ArrowRight');
  keys.right = (await st(page)).focus;
  await page.keyboard.press('ArrowUp');
  keys.up = (await st(page)).focus;
  await page.keyboard.press('End');
  keys.end = (await st(page)).focus;
  await page.keyboard.press('Home');
  keys.home = (await st(page)).focus;
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  keys.down = await st(page);
  // Down again leaves November: the month goes as a page.
  const relay = page.evaluate(() => window.sample(() => {
    const body = document.querySelector('#day').parentElement.querySelector('.fx-date__body');
    const kids = [...body.children];
    return [kids.length, kids.map((k) => new DOMMatrix(getComputedStyle(k).transform).m41)];
  }, 400));
  await page.keyboard.press('ArrowDown');
  const frames = await relay;
  await page.waitForTimeout(200);
  keys.december = await st(page);
  await page.keyboard.press('PageUp');
  await page.waitForTimeout(400);
  keys.pageUp = await st(page);
  await page.keyboard.press('Shift+PageDown');
  await page.waitForTimeout(400);
  keys.year = await st(page);
  results.keys = { ...keys, relay: frames.filter((f) => f[0] === 2).length, moves: frames.filter((f) => f[1].some((x) => Math.abs(x) > 1)).length };
  check('keys', 'arrowsHomeAndEnd', keys.right === '2026-11-24' && keys.up === '2026-11-17' && keys.end === '2026-11-22' && keys.home === '2026-11-16' && keys.down.focus === '2026-11-30');
  check('keys', 'intoTheNextMonthAndByMonthsAndYears', keys.december.focus === '2026-12-07' && keys.december.month === 'diciembre de 2026' && keys.pageUp.focus === '2026-11-07' && keys.pageUp.month === 'noviembre de 2026' && keys.year.focus === '2027-11-07' && keys.year.month === 'noviembre de 2027' && keys.year.tabbable.join() === '2027-11-07');
  check('motion', 'theMonthGoesAsAPage', results.keys.relay >= 3 && results.keys.moves >= 3);

  /* ---- C: a disabled day is not chosen; Enter chooses, the focus goes back; Escape closes ---- */
  await page.keyboard.press('Shift+PageUp');
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const onDisabled = await st(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const chosen = await st(page);
  const reported = await page.evaluate(() => [document.getElementById('day-value').textContent, window.changes.join()]);
  await page.click('#day');
  await page.waitForTimeout(300);
  const reopened = await st(page);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const escaped = await st(page);
  results.choose = { onDisabled: [onDisabled.open, onDisabled.focus], chosen, reported, reopened: [reopened.focus, reopened.selected], escaped };
  check('keys', 'aDisabledDayIsNotChosen', onDisabled.open && onDisabled.focus === '2026-11-07');
  check('keys', 'enterChoosesAndTheFocusGoesBack', chosen.text === '14 nov 2026' && !chosen.open && chosen.expanded === 'false' && chosen.focus === 'button' && reported.join('|') === '2026-11-14|2026-11-14' && reopened.focus === '2026-11-14' && reopened.selected.join() === '2026-11-14');
  check('keys', 'escapeClosesAndGivesTheFocusBack', !escaped.open && escaped.focus === 'button' && escaped.text === '14 nov 2026');

  /* ---- D: the pointer: a day, the arrows of the month, a click outside ---- */
  await page.click('#day');
  await page.waitForTimeout(300);
  await page.click('#demo-day [data-to="1"]');
  await page.waitForTimeout(400);
  const next = await st(page);
  await page.click('#demo-day [data-date="2026-12-03"]');
  await page.waitForTimeout(300);
  const clicked = await st(page);
  await page.click('#day');
  await page.waitForTimeout(300);
  await page.mouse.click(700, 20);
  await page.waitForTimeout(300);
  const outside = await st(page);
  await page.click('#day-send');
  results.pointer = { next: [next.month, next.focus], clicked: [clicked.text, clicked.open], outside: [outside.open, outside.focus], sent: await page.evaluate(() => window.sent.day) };
  check('pointer', 'theArrowsTurnTheMonth', next.month === 'diciembre de 2026' && next.open);
  check('pointer', 'aClickChoosesAndOutsideCloses', clicked.text === '3 dic 2026' && !clicked.open && !outside.open && outside.focus !== '2026-12-03');
  check('form', 'itSendsTheValue', JSON.stringify(results.pointer.sent) === '[["day","2026-12-03"]]');

  /* ---- D2: it goes with its button when the page scrolls ---- */
  await page.click('#day');
  await page.waitForTimeout(300);
  await page.evaluate(() => scrollBy(0, 40));
  await page.waitForTimeout(200);
  const scrolled = await page.evaluate(() => {
    const b = document.getElementById('day').getBoundingClientRect();
    const p = document.querySelector('#demo-day .fx-date__panel').getBoundingClientRect();
    return [p.top - b.bottom, p.left - b.left];
  });
  await page.keyboard.press('Escape');
  await page.evaluate(() => scrollTo(0, 0));
  results.scrolled = scrolled;
  check('place', 'itGoesWithItsButton', Math.abs(scrolled[0] - 4) <= 1 && Math.abs(scrolled[1]) <= 1);

  /* ---- E: a value from outside, and a month with a change of clock ---- */
  await page.click('#day-set');
  await page.waitForTimeout(200);
  const set = await st(page);
  await page.click('#day');
  await page.waitForTimeout(300);
  const setOpen = await st(page);
  await page.keyboard.press('Escape');
  await page.click('#day-march');
  await page.waitForTimeout(200);
  await page.click('#day');
  await page.waitForTimeout(300);
  const march = await st(page);
  const contiguous = march.dates.every((d, i) => i === 0 || Date.parse(d) - Date.parse(march.dates[i - 1]) === 86_400_000);
  await page.keyboard.press('Escape');
  results.outside = { set: set.text, setOpen: [setOpen.month, setOpen.focus], march: [march.month, march.first, march.last, contiguous, march.dates.includes('2026-03-29'), march.dates.includes('2026-03-30')] };
  check('react', 'aValueFromOutside', set.text === '25 dic 2026' && setOpen.month === 'diciembre de 2026' && setOpen.focus === '2026-12-25');
  check('month', 'aChangeOfClockMovesNoDay', march.month === 'marzo de 2026' && march.first === '2026-02-23' && march.last === '2026-04-05' && contiguous);
  await page.close();
}

/* ---- F: a week ---- */
{
  const page = await open();
  await page.click('#week');
  await page.waitForTimeout(400);
  const opened = await st(page, 'week');
  const row = async (date) => page.evaluate((d) => getComputedStyle(document.querySelector(`#demo-week [data-date="${d}"]`).closest('[role="row"]')).backgroundColor, date);
  const plain = await row('2026-11-02');
  const chosenRow = await row('2026-11-16');
  await page.hover('#demo-week [data-date="2026-11-04"]');
  await page.waitForTimeout(200);
  const hovered = await row('2026-11-02');
  await page.click('#demo-week [data-date="2026-11-26"]');
  await page.waitForTimeout(300);
  const after = await st(page, 'week');
  results.week = { opened: [opened.rowSelected, opened.selected.length], plain, chosenRow, hovered, text: after.text };
  check('week', 'theWholeWeekIsMarked', opened.rowSelected === '2026-11-16' && opened.selected.length === 7 && chosenRow !== plain && hovered === chosenRow);
  check('week', 'whatIsChosenIsItsMonday', after.text === '23–29 nov 2026' && !after.open);
  await page.close();
}

/* ---- G: reduced motion: the month changes in place ---- */
{
  const page = await open({ reducedMotion: 'reduce' });
  await page.click('#day');
  await page.waitForTimeout(300);
  const run = page.evaluate(() => window.sample(() => [...document.querySelector('#day').parentElement.querySelector('.fx-date__body').children].map((k) => new DOMMatrix(getComputedStyle(k).transform).m41), 300));
  await page.keyboard.press('PageDown');
  const frames = await run;
  results.reduced = frames.flat().filter((x) => Math.abs(x) > 0.5).length;
  check('motion', 'reducedChangesInPlace', results.reduced === 0);
  await page.close();
}

/* ---- I: marked dates: a line under them, said to a screen reader, and changed with the panel open ---- */
{
  const page = await open();
  const marked = (id) => page.evaluate((i) => [...document.getElementById(i).parentElement.querySelectorAll('.fx-date__body > :last-child [data-marked]')].map((d) => d.dataset.date), id);
  const day = (id, d) => page.evaluate(([i, x]) => { const b = document.getElementById(i).parentElement.querySelector(`.fx-date__body > :last-child [data-date="${x}"]`); return [b.getAttribute('aria-label'), getComputedStyle(b).textDecorationLine]; }, [id, d]);
  await page.click('#day');
  await page.waitForTimeout(400);
  const days = await marked('day');
  const on = await day('day', '2026-11-25');
  const off = await day('day', '2026-11-24');
  await page.evaluate(() => window.setMarks(['2026-11-30']));
  await page.waitForTimeout(300);
  const changed = { marks: await marked('day'), state: await st(page) };
  await page.keyboard.press('Escape');
  await page.click('#week');
  await page.waitForTimeout(400);
  const week = await marked('week');
  const weekDay = await day('week', '2026-11-20');
  results.marks = { days, on, off, changed: [changed.marks, changed.state.open, changed.state.focus], week, weekDay };
  check('marks', 'markedDaysUnderlined', days.join() === '2026-11-25,2026-12-02' && on[1] === 'underline' && off[1] === 'none');
  check('marks', 'saidToAScreenReader', on[0] === 'miércoles, 25 de noviembre de 2026, con publicaciones previstas' && off[0] === 'martes, 24 de noviembre de 2026');
  check('marks', 'changedWithThePanelOpen', changed.marks.join() === '2026-11-30' && changed.state.open && changed.state.focus === '2026-11-23');
  check('marks', 'aWeekUnderlinedWhole', week.join() === '2026-11-16,2026-11-17,2026-11-18,2026-11-19,2026-11-20,2026-11-21,2026-11-22' && weekDay[0].endsWith(', con publicaciones previstas'));
  await page.close();
}

/* ---- H: React 19 in StrictMode: one calendar, one change per choice ---- */
{
  const page = await open();
  await page.click('#day');
  await page.waitForTimeout(300);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  results.strict = await page.evaluate(() => [document.querySelectorAll('#demo-day .fx-date__head').length, window.changes.join()]);
  check('react', 'strictModeOnceEach', results.strict[0] === 1 && results.strict[1] === '2026-11-24');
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
