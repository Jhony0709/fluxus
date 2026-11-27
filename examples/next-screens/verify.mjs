// Screen transitions on a real Next.js navigation: `npm run build` first, then `node verify.mjs`.
// Starts the production server, drives Chromium through it and checks what every frame shows.
// `MODE=dev node verify.mjs` runs the same checks against `next dev` (StrictMode, compile on demand).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let chromium;
for (const from of [here, `${here}/../../`]) {
  try {
    ({ chromium } = createRequire(`${from}/`)('playwright'));
    break;
  } catch {
    /* try the next place */
  }
}
if (!chromium) ({ chromium } = require('@playwright/test'));

const PORT = 3111;
const base = `http://localhost:${PORT}`;
const dev = process.env.MODE === 'dev';
const server = spawn('npx', ['next', dev ? 'dev' : 'start', '-p', String(PORT)], { cwd: here, stdio: 'ignore', detached: true });
const stop = () => {
  try {
    process.kill(-server.pid);
  } catch {
    /* already gone */
  }
};
process.on('exit', stop);
for (let i = 0; i < 160; i += 1) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {
    await new Promise((r) => setTimeout(r, 250));
  }
}
// In dev every route compiles on first use: visit them all before measuring.
if (dev) {
  for (const path of ['/lab/pantallas/regiones', '/lab/pantallas/regiones/tablero', '/lab/pantallas', '/lab/pantallas/ep-3', '/lab/pantallas/ep-3/produccion', '/solo', '/solo/b', '/perezoso', '/lab/pantallas/lento/ep-3']) {
    await fetch(base + path);
  }
}

const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);
const errors = [];
const results = {};

const open = async (path, options = {}) => {
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text().slice(0, 160)}`);
  });
  await page.goto(base + path);
  await page.waitForTimeout(900);
  return page;
};

/** Record what the stage shows on every frame, following the cell `watch`. */
const record = (page, watch) =>
  page.evaluate((id) => {
    window.__log = [];
    const loop = () => {
      const stage = document.getElementById('stage');
      const cells = [...stage.children].filter((c) => c.hasAttribute('data-fx-cell'));
      const cell = cells.find((c) => c.getAttribute('data-fx-cell') === id);
      const rect = cell?.getBoundingClientRect();
      const path = [...stage.querySelectorAll(':scope > [data-fx-membrane] path')].pop();
      window.__log.push({
        path: location.pathname,
        ids: cells.map((c) => c.getAttribute('data-fx-cell')).join(),
        staged: cells.filter((c) => c.style.position === 'absolute').length,
        ghosts: stage.querySelectorAll(':scope > [data-fx-ghost]').length,
        membrane: stage.querySelectorAll(':scope > [data-fx-membrane]').length,
        invalid: path ? /[^MLHVCAZ\d\s.\-]/.test(path.getAttribute('d') ?? '') : false,
        pending: stage.querySelectorAll(':scope > [data-fx-cell] [data-pending]').length,
        rect: rect ? [rect.left, rect.top, rect.width, rect.height].map(Math.round) : null,
        // Its title, by the extent of its text: a named element, it travels and grows
        title: (() => {
          const el = cell?.querySelector('[data-fx-part="title"]');
          if (!el) return null;
          const range = document.createRange();
          range.selectNodeContents(el);
          const r = range.getBoundingClientRect();
          return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
        })(),
        // Order among the children of the stage: the last cell that leaves alone, the membrane, the first cell
        stack: (() => {
          const kids = [...stage.children];
          return [
            kids.findLastIndex((c) => c.getAttribute('data-fx-ghost') === 'under'),
            kids.findIndex((c) => c.hasAttribute('data-fx-membrane')),
            kids.findIndex((c) => c.hasAttribute('data-fx-cell')),
          ];
        })(),
        // Height of its first paragraph: it changes when the text re-wraps
        text: cell?.querySelector('p') ? Math.round(cell.querySelector('p').getBoundingClientRect().height) : null,
        // The border as drawn: by the membrane while there is one, by the cell otherwise
        rim: path ? getComputedStyle(path).stroke : cell ? getComputedStyle(cell).borderTopColor : null,
        dirty:
          cells.filter((c) => c.style.position || c.style.left || c.style.backgroundColor || c.style.overflow).length +
          cells.filter((c) => [...c.querySelectorAll('*')].some((k) => k.style.width || k.style.translate || k.style.scale)).length +
          (stage.style.height ? 1 : 0),
      });
      window.__raf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(window.__raf);
    window.__raf = requestAnimationFrame(loop);
  }, watch);
const frames = (page) => page.evaluate(() => window.__log);
const near = (a, b, by = 2) => a && b && a.every((v, i) => Math.abs(v - b[i]) <= by);
/** Wait for the navigation to commit, then for the transition to rest. */
const settle = async (page, path) => {
  if (path) await page.waitForFunction((p) => location.pathname === p, path);
  await page.waitForTimeout(2300);
};

/* ---- 1. Into a screen: load first, then one transition ---- */
{
  const page = await open('/lab/pantallas');
  const structure = await page.evaluate(() => {
    const stage = document.getElementById('stage');
    return { cellsOnly: [...stage.children].every((c) => c.hasAttribute('data-fx-cell')), count: stage.children.length, mounts: window.__templateMounts };
  });
  await record(page, 'ep-3');
  await page.click('#open-ep-3');
  await settle(page, '/lab/pantallas/ep-3');
  const log = await frames(page);
  const commit = log.findIndex((f) => f.path.endsWith('/ep-3'));
  const waiting = log.slice(1, commit);
  const flight = log.slice(commit).filter((f) => f.staged > 0);
  const last = log[log.length - 1];
  results.enter = {
    card: log[0].rect,
    title: { card: log[0].title, firstFrame: log[commit].title, hero: last.title },
    firstFrame: log[commit].rect,
    hero: last.rect,
    waitedFrames: waiting.length,
    // Next adds no node between the layout and the page: the blocks are the cells
    blocksAreCells: structure.cellsOnly && structure.count === 8,
    // While the server answers the screen is whole and the pressed link says so
    screenStaysWhileLoading:
      waiting.length > 15 && waiting.every((f) => f.staged === 0 && f.ghosts === 0 && f.ids === log[0].ids && near(f.rect, log[0].rect, 0)),
    linkSaysPending: waiting.some((f) => f.pending === 1),
    // The commit that brings the new page starts the transition, from where things were
    startsInTheSameCommit: log[commit].staged === 4 && near(log[commit].rect, log[0].rect),
    cardBecomesTheScreen: last.rect[2] > log[0].rect[2] * 2 && flight.some((f) => f.rect[2] > log[0].rect[2] + 40 && f.rect[2] < last.rect[2] - 40),
    // Its title is the same title: it starts where and as big as it was on the card, and grows with the type
    titleTravelsAndGrows:
      near(log[commit].title, log[0].title, 2) &&
      last.title[3] > log[0].title[3] + 5 &&
      flight.every((f, i) => i === 0 || f.title[3] >= flight[i - 1].title[3] - 0.6) &&
      flight.every((f, i) => i === 0 || Math.abs(f.title[0] - f.rect[0] - (flight[i - 1].title[0] - flight[i - 1].rect[0])) <= 16) &&
      near(flight[flight.length - 1].title, last.title, 2),
    panelsBudFromIt: log[commit].membrane === 1 && log[commit].ids === 'ep-3,guion,voz,render',
    // The cards that leave do so behind the one that grows and behind its membrane
    leavingCardsGoUnder: log[commit].stack[0] >= 4 && log[commit].stack[0] < log[commit].stack[1] && log[commit].stack[1] < log[commit].stack[2],
    othersLeaveInCascade: new Set(flight.map((f) => f.ghosts)).size >= 4 && log[commit].ghosts >= 7,
    everyFrameDrawable: log.every((f) => !f.invalid),
    // The pressed card had its "loading" border: the membrane takes over with it, settles
    // into the border of the new card, and hands over without a change of colour
    rim: { pressed: waiting[waiting.length - 1].rim, first: log[commit].rim, lastDrawn: flight[flight.length - 1].rim, card: last.rim },
    borderNeverPops:
      waiting[waiting.length - 1].rim !== last.rim &&
      log[commit].rim !== last.rim &&
      flight[flight.length - 1].rim === last.rim,
    // The card's paragraph ran to two lines and the screen's to one: the change is a relay
    // at the start, never a re-wrap while the card grows
    text: { card: log[0].text, flight: [...new Set(flight.map((f) => f.text))], screen: last.text },
    textNeverRewrapsInFlight: log[0].text !== last.text && flight.every((f) => f.text === last.text),
    cleanAtRest: last.staged === 0 && last.ghosts === 0 && last.membrane === 0 && last.dirty === 0,
    templateNotRemounted: (await page.evaluate(() => window.__templateMounts)) === structure.mounts,
  };

  /* ---- 2. Back with the browser: what was born from the card returns to it ---- */
  await record(page, 'ep-3');
  await page.goBack();
  await settle(page, '/lab/pantallas');
  const back = await frames(page);
  const backCommit = back.findIndex((f) => f.path === '/lab/pantallas');
  const backLast = back[back.length - 1];
  results.back = {
    panelsFuseBack: back[backCommit].membrane === 1 && back[backCommit].ghosts >= 3,
    startsFromTheScreen: near(back[backCommit].rect, last.rect),
    cardIsBack: near(backLast.rect, log[0].rect),
    cleanAtRest: backLast.staged === 0 && backLast.ghosts === 0 && backLast.membrane === 0 && backLast.dirty === 0,
  };

  /* ---- 3. Scrolled: the page jumps to the top, the cells do not ---- */
  await page.evaluate(() => window.scrollTo(0, 260));
  await page.waitForTimeout(150);
  await record(page, 'ep-3');
  await page.click('#open-ep-3');
  await settle(page, '/lab/pantallas/ep-3');
  const scrolled = await frames(page);
  const scrolledCommit = scrolled.findIndex((f) => f.path.endsWith('/ep-3'));
  results.scrolled = {
    before: scrolled[0].rect,
    firstFrame: scrolled[scrolledCommit].rect,
    startsWhereItWasOnScreen: near(scrolled[scrolledCommit].rect, scrolled[0].rect),
    endsAtTheTop: near(scrolled[scrolled.length - 1].rect, last.rect),
  };

  /* ---- 4. Sibling screen: same ids travel, one divides, one leaves ---- */
  await record(page, 'render');
  await page.click('#to-prod');
  await settle(page, '/lab/pantallas/ep-3/produccion');
  const sibling = await frames(page);
  const siblingCommit = sibling.findIndex((f) => f.path.endsWith('/produccion'));
  const siblingLast = sibling[sibling.length - 1];
  results.sibling = {
    renderTravels: near(sibling[siblingCommit].rect, sibling[0].rect) && siblingLast.rect[2] > sibling[0].rect[2] + 100,
    guionDivides: sibling[siblingCommit].membrane === 1 && sibling[siblingCommit].ids === 'render,ep-3,guion-texto,guion-tomas',
    cleanAtRest: siblingLast.staged === 0 && siblingLast.ghosts === 0 && siblingLast.dirty === 0,
  };

  /* ---- 5. Interruption: back while the transition is still running ---- */
  await page.click('#back-ep');
  await page.waitForFunction(() => location.pathname.endsWith('/ep-3'));
  await page.waitForTimeout(120);
  await record(page, 'ep-3');
  await page.click('#back');
  await page.waitForFunction(() => location.pathname === '/lab/pantallas');
  await settle(page);
  const cut = await frames(page);
  const cutLast = cut[cut.length - 1];
  results.interruption = {
    cutMidFlight: cut[0].staged > 0,
    endsOnTheBoard: cutLast.ids.startsWith('titulo,ep-1') && near(cutLast.rect, log[0].rect),
    cleanAtRest: cutLast.staged === 0 && cutLast.ghosts === 0 && cutLast.membrane === 0 && cutLast.dirty === 0,
  };
  await page.context().close();
}

/* ---- 6. A stage of its own: the first screen comes in, with no flash ---- */
{
  const html = await (await fetch(`${base}/solo`)).text();
  const page = await open('/solo');
  const after = await page.evaluate(() => document.getElementById('stage').getAttribute('data-fx'));
  await record(page, 'b');
  await page.click('#to-b');
  await settle(page, '/solo/b');
  const log = await frames(page);
  const commit = log.findIndex((f) => f.path === '/solo/b');
  results.appear = {
    serverHtmlStartsHidden: /id="stage"[^>]*data-fx="pre"|data-fx="pre"[^>]*id="stage"/.test(html),
    shownOnceMounted: after === 'on',
    morphsOnNavigation: log[commit].staged === 1 && near(log[commit].rect, log[0].rect) && log[log.length - 1].rect[2] > log[0].rect[2] * 1.8,
  };
  await page.context().close();
}

/* ---- 7. Reduced motion: the screen changes, nothing travels ---- */
{
  const page = await open('/lab/pantallas', { reducedMotion: 'reduce' });
  await record(page, 'ep-3');
  await page.click('#open-ep-3');
  await settle(page, '/lab/pantallas/ep-3');
  const log = await frames(page);
  results.reducedMotion = {
    noStage: log.every((f) => f.staged === 0 && f.ghosts === 0 && f.membrane === 0),
    arrived: log[log.length - 1].ids === 'ep-3,guion,voz,render',
  };
  await page.context().close();
}

/* ---- 8. Deferred engine: the first load does without it, and it is fetched on mount ---- */
{
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text().slice(0, 160)}`);
  });
  // The chunk with the engine is held back until `release()`.
  let release;
  const held = new Promise((r) => (release = r));
  const seen = { before: 0, engine: 0, engineKb: 0 };
  await page.route('**/_next/static/chunks/**', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('data-fx-ghost')) {
      seen.engine += 1;
      seen.engineKb = Math.round(body.length / 102.4) / 10;
      await held;
    } else if (!seen.engine) seen.before += 1;
    await route.fulfill({ response, body });
  });
  await page.goto(`${base}/perezoso`);
  await page.waitForTimeout(700);
  const inHtml = await page.evaluate(async () => {
    const html = await (await fetch(location.href)).text();
    const srcs = [...html.matchAll(/src="([^"]+\.js[^"]*)"/g)].map((m) => m[1]);
    const bodies = await Promise.all(srcs.map(async (src) => (await fetch(src)).text()).map((p) => p.catch(() => '')));
    return { scripts: srcs.length, engine: bodies.some((b) => b.includes('data-fx-ghost')) };
  }).catch(() => null);
  const width = () => page.evaluate(() => Math.round(document.querySelector('#manual > [data-fx-cell]').getBoundingClientRect().width));
  const narrow = await width();

  // Without the engine: a render applies as plain DOM, and `layoutTo` waits.
  await page.click('#split');
  await page.waitForTimeout(120);
  const plain = await page.evaluate(() => {
    const stage = document.getElementById('stage');
    return { cells: [...stage.children].map((c) => c.getAttribute('data-fx-cell')).join(), extras: stage.querySelectorAll('[data-fx-ghost], [data-fx-membrane]').length };
  });
  await page.click('#widen');
  await page.waitForTimeout(300);
  const waiting = await width();

  await page.evaluate(() => {
    window.__w = [];
    const loop = () => {
      window.__w.push(Math.round(document.querySelector('#manual > [data-fx-cell]').getBoundingClientRect().width));
      window.__wraf = requestAnimationFrame(loop);
    };
    loop();
  });
  release();
  await page.waitForTimeout(1600);
  const widths = await page.evaluate(() => (cancelAnimationFrame(window.__wraf), window.__w));
  const wide = await width();

  // With the engine: the same render is a transition.
  await record(page, 'a');
  await page.click('#split');
  await page.waitForTimeout(1800);
  const log = await frames(page);
  results.deferred = {
    engineNotInDocument: inHtml !== null && inHtml.scripts > 0 && inHtml.engine === false,
    engineFetchedOnce: seen.engine === 1,
    plainWhileItLoads: plain.cells === 'a,b' && plain.extras === 0,
    layoutToWaits: waiting === narrow,
    layoutToAnimatesOnArrival: wide > narrow + 200 && new Set(widths.filter((w) => w > narrow + 4 && w < wide - 4)).size >= 4,
    thenRendersAnimate: log.some((f) => f.staged > 0 || f.ghosts > 0 || f.membrane > 0) && log[log.length - 1].ids === 'a',
    cleanAtRest: log[log.length - 1].dirty === 0 && log[log.length - 1].ghosts === 0,
    scriptsBeforeEngine: seen.before,
    engineKbRaw: seen.engineKb,
  };
  await context.close();
}

/* ---- 9. A skeleton is a layout: it arrives as a transition and the screen arrives out of it ---- */
{
  const page = await open('/lab/pantallas');
  await page.evaluate(() => {
    window.__sk = [];
    const loop = () => {
      const stage = document.getElementById('stage');
      const cells = [...stage.children].filter((c) => c.hasAttribute('data-fx-cell'));
      const cell = cells.find((c) => c.getAttribute('data-fx-cell') === 'ep-3');
      const rect = cell?.getBoundingClientRect();
      const title = cell?.querySelector('[data-fx-part="title"]');
      // The first bone of the screen, wherever it is: in its cell, or in the copy that dissolves.
      const bar = stage.querySelector('[data-fx-bone] > span');
      window.__sk.push({
        path: location.pathname,
        ids: cells.map((c) => c.getAttribute('data-fx-cell')).join(),
        live: cells.reduce((n, c) => n + c.querySelectorAll('[data-fx-bone]').length, 0),
        ghostBones: stage.querySelectorAll(':scope > [data-fx-ghost] [data-fx-bone]').length,
        waves: document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity).length,
        moving: cells.filter((c) => c.style.position === 'absolute').length + stage.querySelectorAll(':scope > [data-fx-ghost]').length,
        rect: rect ? [rect.left, rect.top, rect.width, rect.height].map(Math.round) : null,
        text: (title?.textContent ?? '').replace('​', ''),
        titleOpacity: title ? +getComputedStyle(title).opacity : null,
        bar: bar ? +getComputedStyle(bar).opacity : null,
        busy: cell?.getAttribute('aria-busy') ?? null,
        dirty: cells.filter((c) => c.style.position || c.style.left || c.style.overflow).length + (stage.style.height ? 1 : 0),
      });
      window.__skraf = requestAnimationFrame(loop);
    };
    loop();
  });
  await page.click('#slow-ep-3');
  await page.waitForFunction(() => document.querySelectorAll('#stage > [data-fx-cell] [data-fx-bone]').length > 0);
  await page.waitForTimeout(1000);
  // Every bone pulses on the clock of the page: later the further it is from the corner.
  const sync = await page.evaluate(() => {
    const bars = [...document.querySelectorAll('#stage [data-fx-bone] > span')];
    const read = (bar) => {
      const r = bar.parentElement.getBoundingClientRect();
      const wave = bar.getAnimations().find((a) => a.effect.getTiming().iterations === Infinity);
      return { far: r.left + scrollX + r.top + scrollY, start: wave ? wave.startTime : null, period: wave?.effect.getTiming().duration };
    };
    const all = bars.map(read);
    return {
      count: all.length,
      waving: all.filter((b) => b.start !== null).length,
      inPhase: all.every((b) => b.start !== null && Math.abs(b.start - ((b.far * 0.6) % b.period)) < 2),
      spread: new Set(all.map((b) => Math.round(b.start))).size,
    };
  });
  await page.waitForFunction(() => location.pathname.endsWith('/lento/ep-3') && document.querySelectorAll('#stage [data-fx-bone]').length === 0 && !document.querySelector('#stage > [data-fx-ghost]'));
  await page.waitForTimeout(1500);
  const log = await page.evaluate(() => (cancelAnimationFrame(window.__skraf), window.__sk));
  const first = log.findIndex((f) => f.live > 0);
  const reveal = log.findIndex((f, i) => i > first && f.live === 0 && f.path.endsWith('/lento/ep-3'));
  const skeleton = log.slice(first, reveal);
  const after = log.slice(reveal);
  const last = log[log.length - 1];
  const steps = (frames, of) => frames.slice(1).map((f, i) => Math.abs(of(f) - of(frames[i])));
  const around = log.slice(reveal - 2, reveal + 12).filter((f) => f.bar !== null);
  results.skeleton = {
    arrivesAsTransition: skeleton[0].moving > 0 && skeleton[0].ids === 'ep-3,guion,voz,render' && near(skeleton[0].rect, log[first - 1].rect, 40),
    bonesWave: sync.count === 10 && sync.waving === 10 && sync.inPhase && sync.spread >= 4,
    busyWhileItLoads: skeleton.every((f) => f.busy === 'true'),
    contentOutOfSkeleton: after[0].moving > 0 && after[0].ghostBones > 0 && after[0].text === 'Episodio 3',
    contentCondenses: after[0].titleOpacity < 0.5 && last.titleOpacity === 1,
    cellDoesNotJump: Math.max(...steps(log.slice(reveal - 2, reveal + 40), (f) => f.rect[3])) <= 6 && near(after[0].rect, log[reveal - 1].rect, 6),
    bonesKeepTheirLight: around.length > 4 && Math.max(...steps(around, (f) => f.bar)) < 0.02,
    cleanAtRest: last.live === 0 && last.ghostBones === 0 && last.waves === 0 && last.moving === 0 && last.dirty === 0 && last.busy === null,
    wavesStopped: after.slice(1).every((f) => f.waves === 0),
  };
  if (!Object.values(results.skeleton).every(Boolean)) results.skeleton.debug = { sync, first: skeleton[0], prev: log[first - 1], reveal: after[0], before: log[reveal - 1], bars: around.map((f) => f.bar), last };
  await page.context().close();

  // Reduced motion: the skeleton shows, still.
  const calm = await open('/lab/pantallas', { reducedMotion: 'reduce' });
  await calm.click('#slow-ep-3');
  await calm.waitForFunction(() => document.querySelectorAll('#stage [data-fx-bone]').length > 0);
  await calm.waitForTimeout(300);
  const stillBones = await calm.evaluate(() => ({ bones: document.querySelectorAll('#stage [data-fx-bone]').length, waves: document.getAnimations().length }));
  await calm.waitForFunction(() => document.querySelectorAll('#stage [data-fx-bone]').length === 0);
  results.skeleton.stillWhenReduced = stillBones.bones === 10 && stillBones.waves === 0;
  await calm.context().close();

  // Opened directly, the server streams the skeleton and then the screen: no transition, no error.
  const direct = await open('/lab/pantallas/lento/ep-3');
  await direct.waitForTimeout(1600);
  results.skeleton.directLoadEndsInContent = await direct.evaluate(() => document.querySelectorAll('#stage [data-fx-bone]').length === 0 && document.querySelector('#stage [data-fx-part="title"]')?.textContent === 'Episodio 3');
  await direct.context().close();
}

/* ---- 10. Regions: a row is the same cell in the list, in a column and in the ficha (SPEC §13) ---- */
{
  const page = await open('/lab/pantallas/regiones');
  // Follows the live ep-3 wherever it is (not its copies), and how visible it is
  const follow = () =>
    page.evaluate(() => {
      window.__nested = [];
      const loop = () => {
        const el = [...document.querySelectorAll('[data-fx-cell="ep-3"]')].find((c) => !c.closest('[data-fx-ghost]'));
        const r = el?.getBoundingClientRect();
        let opacity = 1;
        let clipped = false;
        for (let n = el; n; n = n.parentElement) {
          opacity *= parseFloat(getComputedStyle(n).opacity);
          if (n !== el && r && n !== document.body && n !== document.documentElement) {
            const cs = getComputedStyle(n);
            if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
              const b = n.getBoundingClientRect();
              if (r.left < b.left - 1 || r.top < b.top - 1 || r.right > b.right + 1 || r.bottom > b.bottom + 1) clipped = true;
            }
          }
        }
        const stage = document.getElementById('stage');
        window.__nested.push({
          path: location.pathname,
          rect: r ? [r.left, r.top, r.width, r.height].map(Math.round) : null,
          opacity,
          clipped,
          blank: stage.querySelectorAll(':scope > [data-fx-cell]').length === 0,
          farewell: document.querySelectorAll('[data-fx-ghost][data-fx-was="ep-3"]').length,
          dirty: document.querySelectorAll('[data-fx-unclip]').length,
        });
        window.__nraf = requestAnimationFrame(loop);
      };
      cancelAnimationFrame(window.__nraf);
      window.__nraf = requestAnimationFrame(loop);
      // Some frames at rest first: where it was before the change
      return new Promise((r) => setTimeout(r, 150));
    });
  const take = () => page.evaluate(() => window.__nested);
  const summary = (log, path) => {
    const commit = log.findIndex((f) => f.path === path);
    const last = log[log.length - 1];
    const flight = log.slice(commit);
    return {
      before: log[commit - 1]?.rect,
      first: log[commit]?.rect,
      mid: flight[Math.floor(flight.length / 6)]?.rect,
      last: last.rect,
      // Position and width; a card cannot be shorter than its padding (24 + 24 + borders)
      startsWhereItWas:
        near(log[commit]?.rect?.slice(0, 3), log[commit - 1]?.rect?.slice(0, 3), 3) &&
        Math.abs(log[commit].rect[3] - log[commit - 1].rect[3]) <= 12,
      travels: flight.some((f) => f.rect && !near(f.rect, log[commit - 1].rect, 6) && !near(f.rect, last.rect, 6)),
      alwaysVisible: flight.every((f) => f.opacity > 0.99),
      neverCut: flight.every((f) => !f.clipped),
      noFarewell: flight.every((f) => f.farewell === 0),
      neverBlank: log.every((f) => !f.blank),
      restoredAtEnd: last.dirty === 0,
    };
  };
  await follow();
  await page.click('#toggle');
  await page.waitForFunction(() => location.pathname === '/lab/pantallas/regiones/tablero');
  await page.waitForTimeout(1600);
  const toBoard = summary(await take(), '/lab/pantallas/regiones/tablero');
  await follow();
  await page.click('#open-ep-3');
  await page.waitForFunction(() => location.pathname === '/lab/pantallas/ep-3');
  await page.waitForTimeout(1600);
  const toFicha = summary(await take(), '/lab/pantallas/ep-3');
  await follow();
  await page.goBack();
  await page.waitForFunction(() => location.pathname === '/lab/pantallas/regiones/tablero');
  await page.waitForTimeout(1600);
  const back = summary(await take(), '/lab/pantallas/regiones/tablero');
  results.regions = {
    toBoard,
    toFicha,
    listToColumnStarts: toBoard.startsWhereItWas,
    listToColumnTravels: toBoard.travels,
    listToColumnVisible: toBoard.alwaysVisible && toBoard.neverCut,
    listToColumnNoFarewell: toBoard.noFarewell && toBoard.neverBlank,
    columnToFichaStarts: toFicha.startsWhereItWas,
    columnToFichaTravels: toFicha.travels,
    columnToFichaNoFarewell: toFicha.noFarewell && toFicha.neverBlank,
    fichaToColumnStarts: back.startsWhereItWas,
    fichaToColumnTravels: back.travels,
    fichaToColumnVisible: back.alwaysVisible && back.neverCut && back.noFarewell && back.neverBlank,
    unclipRestored: toBoard.restoredAtEnd && toFicha.restoredAtEnd && back.restoredAtEnd,
    back,
  };
  await page.context().close();
}

results.errors = errors;
const flags = Object.entries(results)
  .filter(([k]) => k !== 'errors')
  .flatMap(([group, checks]) =>
    Object.entries(checks)
      .filter(([, v]) => typeof v === 'boolean')
      .map(([name, ok]) => [`${group}.${name}`, ok]),
  );
const failed = flags.filter(([, ok]) => !ok).map(([name]) => name);
console.log(JSON.stringify(results, null, 2));
console.log(`\n${flags.length - failed.length}/${flags.length} checks passed`, failed.length ? `— FAILED: ${failed.join(', ')}` : '');
await browser.close();
stop();
process.exit(failed.length || errors.length ? 1 : 0);
