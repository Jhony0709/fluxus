// Headless check of the cell layout (sections 4 and 5 of the playground).
// Run `node build-playground.mjs` first. Set PW_CHROMIUM to use a specific browser binary.
import { createRequire } from 'node:module';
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
const url = pathToFileURL(join(root, 'playground/index.html')).href;
const shots = process.env.SHOTS_DIR;

const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);
const results = {};
const errors = [];

const state = (page) =>
  page.evaluate(() => {
    const grid = document.getElementById('cells-grid');
    const g = grid.getBoundingClientRect();
    const cells = [...grid.children].filter(
      (c) => !c.hasAttribute('data-fx-ghost') && !c.hasAttribute('data-fx-membrane'),
    );
    return {
      ids: cells.map((c) => c.getAttribute('data-fx-cell')),
      rects: Object.fromEntries(
        cells.map((c) => {
          const r = c.getBoundingClientRect();
          return [
            c.getAttribute('data-fx-cell'),
            { x: Math.round(r.left - g.left), y: Math.round(r.top - g.top), w: Math.round(r.width), h: Math.round(r.height) },
          ];
        }),
      ),
      staged: cells.filter((c) => c.style.position === 'absolute').length,
      dirty: cells.filter(
        (c) =>
          c.style.position || c.style.left || c.style.width || c.style.transition ||
          c.style.backgroundColor || c.style.borderTopColor || c.style.boxShadow,
      ).length,
      shellsHidden: cells.filter((c) => getComputedStyle(c).backgroundColor === 'rgba(0, 0, 0, 0)').length,
      membrane: grid.querySelectorAll(':scope > [data-fx-membrane]').length,
      ...(() => {
        // The membrane is one SVG path per colour: its subpaths are the body, the bulbs, the necks…
        const layer = grid.querySelector(':scope > [data-fx-membrane]');
        const paths = layer ? [...layer.querySelectorAll('path')] : [];
        // A translucent border is backed by a second path with the same data: read the top one.
        const d = paths.length > 0 ? (paths[paths.length - 1].getAttribute('d') ?? '') : '';
        return {
          paths: paths.length,
          subpaths: (d.match(/M/g) ?? []).length,
          curves: (d.match(/C/g) ?? []).length,
          validPath: d.length > 0 && !/[^MLHVCAZ\d\s.\-]/.test(d),
          rim: paths.length > 0 ? paths[paths.length - 1].getAttribute('stroke-width') : null,
          shades: layer ? layer.querySelectorAll(':scope > div').length : 0,
          filters:
            (layer ? layer.querySelectorAll('filter').length : 0) +
            (layer && getComputedStyle(layer).filter !== 'none' ? 1 : 0),
        };
      })(),
      trailing: cells.filter((c) => [...c.children].some((k) => k.style.translate && k.style.translate !== '0.0px 0.0px')).length,
      leftovers: cells.filter((c) => [...c.children].some((k) => k.style.translate)).length,
      transformed: cells.filter((c) => getComputedStyle(c).transform !== 'none').length,
      ghosts: grid.querySelectorAll(':scope > [data-fx-ghost]').length,
      // How many children each ghost still shows (the ones alike in the new node are hidden)
      ghostKids: [...grid.querySelectorAll(':scope > [data-fx-ghost]')].map(
        (g) => [...g.children].filter((k) => k.style.visibility !== 'hidden').length,
      ),
      gridHeightPinned: grid.style.height !== '',
      gridW: Math.round(g.width),
      gridH: Math.round(g.height),
    };
  });

const open = async (init) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.waitForTimeout(400);
  await page.locator('#cells-grid').scrollIntoViewIfNeeded();
  return page;
};
const act = (page, action, id) => page.click(`#cells-grid button[data-act="${action}"][data-id="${id}"]`);
const settle = (page) => page.waitForTimeout(1500);

/* ---- 1. Division: c1 → c2 + c3 ---- */
{
  const page = await open();
  const before = await state(page);
  await act(page, 'divide', 'c1');
  await page.waitForTimeout(90);
  const mid = await state(page);
  if (shots) await page.screenshot({ path: join(shots, 'cells-1-dividing.png') });
  await page.waitForTimeout(170);
  const necking = await state(page);
  await settle(page);
  const after = await state(page);
  if (shots) await page.screenshot({ path: join(shots, 'cells-2-divided.png') });
  results.division = {
    before: before.rects,
    mid: mid.rects,
    after: after.rects,
    motherGone: !mid.ids.includes('c1') && mid.ids.join() === 'c2,c3',
    bothStagedMidFlight: mid.staged === 2 && mid.gridHeightPinned,
    motherContentDissolving: mid.ghosts === 1,
    // Mitosis: one daughter carries on as the body of the mother and draws back;
    // the other is a small bulb, still inside her, where it will end up.
    bodyDrawsBack:
      mid.rects.c2.x === 0 && mid.rects.c2.w > after.rects.c2.w && mid.rects.c2.w < before.rects.c1.w,
    budIsASmallBulb:
      mid.rects.c3.w < 80 && mid.rects.c3.w === mid.rects.c3.h &&
      Math.abs(mid.rects.c3.x + mid.rects.c3.w / 2 - (after.rects.c3.x + after.rects.c3.w / 2)) <= 2,
    // body + bulb at first; once the body has drawn back, the neck between them: four cubics
    membraneDrawsTheShells:
      mid.membrane === 1 && mid.subpaths >= 2 && mid.validPath && mid.shellsHidden === 2,
    neckIsACurve: necking.subpaths === 3 && necking.curves === 4 && necking.validPath,
    // The cards have a 1px border and a shadow: the membrane keeps both, with no filter.
    membraneDrawsBorderAndShadow: mid.rim === '2' && mid.shades === 2 && mid.filters === 0,
    noScaleTransform: mid.transformed === 0,
    cleanAtRest:
      after.dirty === 0 && after.ghosts === 0 && !after.gridHeightPinned &&
      after.membrane === 0 && after.shellsHidden === 0 && after.leftovers === 0,
    sideBySide: after.rects.c2.y === after.rects.c3.y && after.rects.c3.x > after.rects.c2.x,
  };

  /* ---- 2. Fusion: c2 + c3 → c4 ---- */
  await act(page, 'fuse', 'c2');
  await page.waitForTimeout(90);
  const fuseMid = await state(page);
  if (shots) await page.screenshot({ path: join(shots, 'cells-3-fusing.png') });
  await settle(page);
  const fuseAfter = await state(page);
  results.fusion = {
    mid: fuseMid.rects,
    after: fuseAfter.rects,
    twoGhostsTravelling: fuseMid.ghosts === 2,
    heirStartsFromUnion: fuseMid.ids.join() === 'c4' && fuseMid.staged === 1,
    // two drops and the weld between them
    dropsMergeInMembrane:
      fuseMid.membrane === 1 && fuseMid.subpaths === 3 && fuseMid.validPath && fuseMid.filters === 0,
    cleanAtRest:
      fuseAfter.dirty === 0 && fuseAfter.ghosts === 0 && fuseAfter.ids.join() === 'c4' &&
      fuseAfter.membrane === 0 && fuseAfter.shellsHidden === 0,
    fullWidthAgain: fuseAfter.rects.c4.w === before.rects.c1.w,
  };

  /* ---- 3. Reorder: every cell travels ---- */
  await act(page, 'divide', 'c4');
  await settle(page);
  await act(page, 'divide', 'c5');
  await settle(page);
  const orderBefore = await state(page);
  await page.click('#cells-shuffle');
  await page.waitForTimeout(90);
  const orderMid = await state(page);
  if (shots) await page.screenshot({ path: join(shots, 'cells-4-reordering.png') });
  await settle(page);
  const orderAfter = await state(page);
  const moved = orderAfter.ids.filter(
    (id) => orderBefore.rects[id].x !== orderAfter.rects[id].x || orderBefore.rects[id].y !== orderAfter.rects[id].y,
  );
  results.reorder = {
    idsBefore: orderBefore.ids,
    idsAfter: orderAfter.ids,
    moved,
    travelling: moved.every((id) => {
      const [b, m, a] = [orderBefore.rects[id], orderMid.rects[id], orderAfter.rects[id]];
      return (m.x !== a.x || m.y !== a.y) && (m.x !== b.x || m.y !== b.y);
    }),
    // The playground renders new nodes every time: a cell whose buttons changed with its
    // position dissolves that row alone, and nothing else leaves.
    ghostKids: orderMid.ghostKids,
    onlyWhatChangedDissolves: orderMid.ghosts === 2 && orderMid.ghostKids.every((n) => n === 1),
    noMembraneForPlainMoves: orderMid.membrane === 0 && orderMid.shellsHidden === 0,
    contentTrailsItsShell: orderMid.trailing > 0,
    cleanAtRest: orderAfter.dirty === 0 && orderAfter.leftovers === 0,
  };

  /* ---- 3b. Adding a box is a division too: it buds from its neighbour ---- */
  await page.click('#cells-add');
  await page.waitForTimeout(120);
  const budMid = await state(page);
  if (shots) await page.screenshot({ path: join(shots, 'cells-5-budding.png') });
  await settle(page);
  const budAfter = await state(page);
  const bud = budAfter.ids[budAfter.ids.length - 1];
  const mother = budAfter.ids[budAfter.ids.length - 2];
  results.budding = {
    bud,
    mother,
    mid: { bud: budMid.rects[bud], mother: budMid.rects[mother] },
    after: { bud: budAfter.rects[bud], mother: budAfter.rects[mother] },
    // A small bulb that starts inside its neighbour and heads for its own place.
    bornInsideItsNeighbour:
      budMid.rects[bud].w < 80 &&
      budMid.rects[bud].x >= orderAfter.rects[mother].x &&
      budMid.rects[bud].x < orderAfter.rects[mother].x + orderAfter.rects[mother].w &&
      budMid.rects[bud].y >= orderAfter.rects[mother].y &&
      budMid.rects[bud].y + budMid.rects[bud].h <= orderAfter.rects[mother].y + orderAfter.rects[mother].h,
    membraneJoinsMotherAndBud:
      budMid.membrane === 1 && budMid.subpaths >= 3 && budMid.validPath && budMid.shellsHidden === 2,
    cleanAtRest: budAfter.dirty === 0 && budAfter.membrane === 0 && budAfter.shellsHidden === 0,
  };

  /* ---- 4. Interruption: change columns while a division is in flight ---- */
  await act(page, 'divide', budAfter.ids[0]);
  await page.waitForTimeout(70);
  await page.click('#cells-cols-1');
  await page.waitForTimeout(70);
  const interruptedMid = await state(page);
  await page.click('#cells-cols-3');
  await settle(page);
  const interruptedAfter = await state(page);
  results.interruption = {
    stillAnimating: interruptedMid.staged === interruptedMid.ids.length,
    cleanAtRest:
      interruptedAfter.dirty === 0 && interruptedAfter.ghosts === 0 && !interruptedAfter.gridHeightPinned &&
      interruptedAfter.membrane === 0 && interruptedAfter.shellsHidden === 0,
    threeColumns: new Set(Object.values(interruptedAfter.rects).map((r) => r.x)).size === 3,
  };

  /* ---- 5. Exit: a closed cell leaves, the rest close the gap ---- */
  const closeId = interruptedAfter.ids[1];
  await act(page, 'close', closeId);
  await page.waitForTimeout(60);
  const closeMid = await state(page);
  await settle(page);
  const closeAfter = await state(page);
  results.exit = {
    // One whole ghost (the closed cell) besides the rows that changed in its neighbours
    ghostKids: closeMid.ghostKids,
    ghostLeaving: closeMid.ghostKids.filter((n) => n > 1).length === 1 && !closeMid.ids.includes(closeId),
    cleanAtRest: closeAfter.dirty === 0 && closeAfter.ghosts === 0,
  };
  await page.close();
}

/* ---- 6. Reduced motion: no staging, the layout simply changes ---- */
{
  const page = await open();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await act(page, 'divide', 'c1');
  await page.waitForTimeout(40);
  const s = await state(page);
  results.reducedMotion = { noStaging: s.staged === 0 && s.ghosts === 0, divided: s.ids.join() === 'c2,c3' };
  await page.close();
}

/* ---- 7. No WAAPI (jsdom-like): geometry still animates, nothing throws ---- */
{
  const page = await open(() => {
    delete Element.prototype.animate;
  });
  await act(page, 'divide', 'c1');
  await page.waitForTimeout(90);
  const mid = await state(page);
  await settle(page);
  await act(page, 'fuse', 'c2');
  await settle(page);
  const after = await state(page);
  results.noWaapi = {
    geometryAnimates: mid.staged === 2,
    noGhosts: mid.ghosts === 0 && mid.membrane === 0,
    cleanAtRest: after.dirty === 0 && after.ids.join() === 'c4',
  };
  await page.close();
}

/* ---- 8. Handover: every frame of a division, with cards that animate their own colours ---- */
{
  const page = await open();
  await page.addStyleTag({ content: '#cells-grid > [data-fx-cell] { transition: all 0.3s; }' });
  const resting = await page.evaluate(
    () => getComputedStyle(document.querySelector('#cells-grid > [data-fx-cell]')).backgroundColor,
  );
  await page.evaluate((colour) => {
    const grid = document.getElementById('cells-grid');
    const log = { frames: 0, invalid: 0, flashes: 0, necks: 0, snapped: 0, membranes: new Set() };
    window.__handover = log;
    const frame = () => {
      const layer = grid.querySelector(':scope > [data-fx-membrane]');
      const cells = [...grid.children].filter((c) => c.hasAttribute('data-fx-cell'));
      log.frames += 1;
      if (layer) {
        log.membranes.add(layer);
        const d = [...layer.querySelectorAll('path')].pop()?.getAttribute('d') ?? '';
        const subpaths = (d.match(/M/g) ?? []).length;
        if (/[^MLHVCAZ\d\s.\-]/.test(d)) log.invalid += 1;
        if (subpaths === 3) log.necks += 1;
        if (subpaths > 3) log.snapped += 1;
      } else if (cells.some((c) => getComputedStyle(c).backgroundColor !== colour)) {
        // No membrane and a shell that is not fully there: something popped.
        log.flashes += 1;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }, resting);
  await act(page, 'divide', 'c1');
  await settle(page);
  const log = await page.evaluate(() => ({ ...window.__handover, membranes: window.__handover.membranes.size }));
  results.handover = {
    log,
    everyFrameDrawable: log.invalid === 0 && log.frames > 40,
    neckThenSnap: log.necks > 3 && log.snapped > 3,
    oneMembrane: log.membranes === 1,
    shellsNeverFlash: log.flashes === 0,
  };
  await page.close();
}

/* ---- 9. Content: text is laid out as it will end, it never re-wraps in flight ---- */
{
  const page = await browser.newPage({ viewport: { width: 760, height: 900 } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(400);
  await page.locator('#cells-grid').scrollIntoViewIfNeeded();
  await act(page, 'divide', 'c1');
  await settle(page);
  await page.click('#cells-add');
  await settle(page);
  // Per cell: paragraph height and where its button row sits, on every frame; the first frame in flight in full
  const sample = () =>
    page.evaluate(() => {
      const grid = document.getElementById('cells-grid');
      const rel = (el, box) => {
        const r = el.getBoundingClientRect();
        return [Math.round(r.left - box.left), Math.round(r.top - box.top), Math.round(r.width), Math.round(r.height)];
      };
      const out = {};
      for (const cell of grid.querySelectorAll(':scope > [data-fx-cell]')) {
        const box = cell.getBoundingClientRect();
        out[cell.getAttribute('data-fx-cell')] = {
          staged: cell.style.position === 'absolute',
          p: rel(cell.querySelector('p'), box),
          actions: rel(cell.querySelector('.cell-actions'), box),
          opacity: Number(getComputedStyle(cell.querySelector('p')).opacity),
        };
      }
      const ghosts = [...grid.querySelectorAll(':scope > [data-fx-ghost]')].map((g) => {
        const shown = [...g.children].filter((k) => k.style.visibility !== 'hidden');
        return { shown: shown.map((k) => k.tagName), p: shown[0]?.tagName === 'P' ? rel(shown[0], g.getBoundingClientRect()) : null };
      });
      return { cells: out, ghosts };
    });
  const rest = await sample();
  await page.evaluate(() => {
    window.__content = [];
    const grid = document.getElementById('cells-grid');
    const loop = () => {
      const row = {};
      for (const cell of grid.querySelectorAll(':scope > [data-fx-cell]')) {
        if (cell.style.position !== 'absolute') continue;
        const box = cell.getBoundingClientRect();
        row[cell.getAttribute('data-fx-cell')] = [
          Math.round(cell.querySelector('p').getBoundingClientRect().height),
          Math.round(cell.querySelector('.cell-actions').getBoundingClientRect().top - box.top),
          Number(getComputedStyle(cell.querySelector('p')).opacity),
        ];
      }
      if (Object.keys(row).length > 0) window.__content.push(row);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.click('#cells-cols-3');
  const first = await sample();
  await settle(page);
  const flight = await page.evaluate(() => window.__content);
  const after = await sample();
  const ids = Object.keys(rest.cells);
  const leftovers = await page.evaluate(
    () =>
      [...document.querySelectorAll('#cells-grid > [data-fx-cell], #cells-grid > [data-fx-cell] > *')].filter(
        (el) =>
          el.style.width || el.style.maxWidth || el.style.translate || el.style.overflow ||
          (!el.hasAttribute('data-fx-cell') && el.getAttribute('style') === ''),
      ).length,
  );
  results.content = {
    paragraph: { before: rest.cells.c2.p, flight: [...new Set(flight.map((f) => f.c2?.[0]))], after: after.cells.c2.p },
    ghosts: first.ghosts,
    actions: { before: rest.cells.c4.actions, flight: flight.slice(0, 6).map((f) => f.c4?.[1]), highest: Math.max(...flight.map((f) => f.c4?.[1])), after: after.cells.c4.actions },
    // Narrower cards: the paragraph runs to another line
    theTextDoesReWrap: ids.every((id) => after.cells[id].p[3] > rest.cells[id].p[3]),
    // ...but not while the card travels: from the first frame it is laid out as it will end
    neverInFlight: ids.every((id) => new Set(flight.map((f) => f[id]?.[0])).size === 1 && flight[0][id][0] === after.cells[id].p[3]),
    // What is seen first is the old layout, where it was, dissolving; the new one is still to condense
    oldLayoutDissolvesInPlace:
      first.ghosts.length === ids.length &&
      first.ghosts.every((g) => g.shown.includes('P') && g.p[1] === rest.cells.c2.p[1] && g.p[3] === rest.cells.c2.p[3]) &&
      ids.every((id) => flight[0][id][2] < 0.2),
    // The button row of the last card does not re-wrap: it slides down from where it was,
    // without a jump (it would be one of 50 px) and no further than the card's inertia takes it
    siblingsSlide:
      flight[0].c4[1] === rest.cells.c4.actions[1] &&
      after.cells.c4.actions[1] > rest.cells.c4.actions[1] + 30 &&
      flight.every((f, i) => i === 0 || Math.abs(f.c4[1] - flight[i - 1].c4[1]) <= 20) &&
      flight.every((f) => f.c4[1] >= rest.cells.c4.actions[1] - 1 && f.c4[1] <= after.cells.c4.actions[1] + 12),
    cleanAtRest: leftovers === 0 && after.ghosts.length === 0,
  };
  await page.close();
}

/* ---- 10. Named elements: what has a name travels and grows from where it was ---- */
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(400);
  await page.locator('#parts-grid').scrollIntoViewIfNeeded();
  // Every frame, on screen: the card, its named elements (the title by the extent of its text) and its paragraph
  const record = () =>
    page.evaluate(() => {
      cancelAnimationFrame(window.__partsRaf);
      window.__parts = [];
      const grid = document.getElementById('parts-grid');
      const box = (r) => [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
      const text = (el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return box(range.getBoundingClientRect());
      };
      const loop = () => {
        const cell = grid.querySelector(':scope > [data-fx-cell="p1"]');
        const part = (name) => cell.querySelector(`[data-fx-part="${name}"]`);
        // What is left of this card's old self (the other card leaves whole)
        const ghosts = [...grid.querySelectorAll(':scope > [data-fx-ghost]')].filter((g) => g.textContent.includes('agujero'));
        const shown = (name) =>
          ghosts.some((g) =>
            [...g.querySelectorAll(`[data-fx-part="${name}"]`)].some((el) => getComputedStyle(el).visibility === 'visible'),
          );
        window.__parts.push({
          staged: cell.style.position === 'absolute',
          cell: box(cell.getBoundingClientRect()),
          title: text(part('title')),
          icon: box(part('icon').getBoundingClientRect()),
          badge: box(part('badge').getBoundingClientRect()),
          p: box(cell.querySelector('p').getBoundingClientRect()),
          badgeOpacity: Number(getComputedStyle(part('badge')).opacity),
          old: { icon: shown('icon'), title: shown('title'), badge: shown('badge') },
        });
        window.__partsRaf = requestAnimationFrame(loop);
      };
      window.__partsRaf = requestAnimationFrame(loop);
    });
  const run = async (...clicks) => {
    await record();
    await page.waitForTimeout(60);
    for (const [selector, wait] of clicks) {
      await page.click(selector);
      await page.waitForTimeout(wait);
    }
    const log = await page.evaluate(() => window.__parts);
    const start = log.findIndex((f) => f.staged);
    const flight = log.filter((f) => f.staged);
    return { rest: log[start - 1], first: log[start], flight, last: flight[flight.length - 1], after: log[log.length - 1] };
  };
  const near = (a, b, by = 1) => a.every((v, i) => Math.abs(v - b[i]) <= by);
  const rising = (values, slack = 0.6) => values.every((v, i) => i === 0 || v >= values[i - 1] - slack);
  const step = (frames, key) =>
    Math.max(0, ...frames.slice(1).flatMap((f, i) => f[key].map((v, j) => Math.abs(v - frames[i][key][j]))));

  // The same node: a class changes what is inside, its width stays
  const feature = await run(['#parts-toggle', 1500]);
  // Caught in flight and sent back
  const turned = await run(['#parts-toggle', 180], ['#parts-toggle', 1500]);
  const heights = turned.flight.map((f) => f.cell[3]);
  const deltas = heights.slice(1).map((h, i) => h - heights[i]);
  const turn = deltas.findIndex((d, i) => i > 3 && d > 0.05 && deltas[i - 1] <= 0.05 && deltas[i - 2] < 0);
  const back = deltas.slice(turn).filter((d) => d > 0);
  // Another node, with another structure: the card opens into a row
  const opened = await run(['#parts-open', 1700]);
  const closed = await run(['#parts-open', 1700]);
  const leftovers = await page.evaluate(
    () =>
      [...document.querySelectorAll('#parts-grid [data-fx-cell], #parts-grid [data-fx-cell] *')].filter(
        (el) =>
          el.style.translate || el.style.scale || el.style.transformOrigin || el.style.display ||
          el.style.width || el.style.overflow || el.style.position ||
          (!el.hasAttribute('data-fx-cell') && el.getAttribute('style') === ''),
      ).length + document.querySelectorAll('#parts-grid [data-fx-ghost]').length,
  );
  const typeRatio = opened.rest.title[3] / 2 / opened.after.title[3]; // two lines before, one after
  results.parts = {
    feature: { rest: feature.rest, first: feature.first, last: feature.last, after: feature.after, frames: feature.flight.length },
    opened: { rest: opened.rest, first: opened.first, after: opened.after },
    turn: { at: turn, firstBack: back[0], fastestBack: Math.max(...back) },
    // Nothing about the card's place or width changed: what is inside still gets its transition
    innerChangeIsATransition:
      feature.flight.length > 20 && Math.abs(feature.rest.cell[2] - feature.after.cell[2]) < 0.5 && feature.after.cell[3] > feature.rest.cell[3] + 50,
    // First frame: every named element is where it was, as big as it was
    startsWhereItWas:
      near(feature.first.icon, feature.rest.icon) &&
      near(feature.first.badge, feature.rest.badge) &&
      near(feature.first.title, feature.rest.title, 2),
    // ...and the title, the icon and the badge get to their new place and size without a jump
    travelsAndGrows:
      rising(feature.flight.map((f) => f.icon[2])) &&
      rising(feature.flight.map((f) => f.title[3])) &&
      rising(feature.flight.map((f) => f.badge[1])) &&
      feature.after.icon[2] > feature.rest.icon[2] + 10 &&
      feature.after.title[3] > feature.rest.title[3] + 10 &&
      ['title', 'icon', 'badge'].every((key) => step(feature.flight, key) < 30),
    endsWhereTheLayoutPutsIt:
      ['title', 'icon', 'badge', 'p'].every((key) => near(feature.last[key], feature.after[key], 2)),
    // A child without a name, pushed down by what grew above it, slides from where it was
    siblingSlides:
      near(feature.first.p, feature.rest.p) &&
      feature.after.p[1] > feature.rest.p[1] + 50 &&
      rising(feature.flight.map((f) => f.p[1])) &&
      step(feature.flight, 'p') < 30,
    // Sent back in flight, the card slows down and turns: it does not bounce back at full speed
    turnsWithMomentum: turn > 0 && back.length > 5 && back[0] < 0.75 * Math.max(...back),
    // On another node the icon carries on from where it was: nothing of it is left behind to dissolve
    carriesOnAcrossNodes:
      near(opened.first.icon, opened.rest.icon) && !opened.first.old.icon &&
      rising(opened.flight.map((f) => f.icon[2])) && opened.after.icon[2] > opened.rest.icon[2] + 10,
    // The title starts at the size of type it had, from where it began
    typeGrowsFromItsOldSize:
      Math.abs(opened.first.title[0] - opened.rest.title[0]) <= 1 &&
      Math.abs(opened.first.title[1] - opened.rest.title[1]) <= 1 &&
      Math.abs(opened.first.title[3] / opened.after.title[3] - typeRatio) < 0.08 &&
      rising(opened.flight.map((f) => f.title[3])),
    // Other words, or other line breaks: its old self dissolves where it was while the new one condenses
    rewordedCrossfades:
      opened.first.old.badge && opened.first.old.title && opened.first.badgeOpacity < 0.2 && opened.after.badgeOpacity === 1,
    andBack:
      near(closed.first.icon, closed.rest.icon) && near(closed.last.icon, closed.after.icon, 2) &&
      !closed.first.old.icon && closed.after.icon[2] === feature.rest.icon[2] &&
      Math.abs(closed.after.title[3] - feature.rest.title[3]) <= 1,
    cleanAtRest: leftovers === 0,
  };
  await page.close();
}

/* ---- 11. A named element that changes cell flies from one to the other ---- */
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForTimeout(400);
  await page.locator('#parts-grid').scrollIntoViewIfNeeded();
  // Every frame: each copy of the selection that can be seen, where it is and what holds it
  const record = () =>
    page.evaluate(() => {
      cancelAnimationFrame(window.__pickRaf);
      window.__pick = [];
      const grid = document.getElementById('parts-grid');
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10);
      };
      const loop = () => {
        const cells = [...grid.querySelectorAll(':scope > [data-fx-cell]')];
        const seen = [...grid.querySelectorAll('[data-fx-part="pick"]')].filter(
          (el) => getComputedStyle(el).visibility === 'visible',
        );
        window.__pick.push({
          staged: cells.some((c) => c.style.position === 'absolute'),
          seen: seen.map((el) => {
            const holder = el.closest('[data-fx-ghost]');
            return {
              at: box(el),
              copy: holder !== null,
              // Nothing may cut it on the way: its holder does not clip and lies over everything
              free: holder !== null && getComputedStyle(holder).overflowX === 'visible' && holder === grid.lastElementChild,
            };
          }),
          cells: Object.fromEntries(cells.map((c) => [c.getAttribute('data-fx-cell'), box(c)])),
        });
        window.__pickRaf = requestAnimationFrame(loop);
      };
      window.__pickRaf = requestAnimationFrame(loop);
    });
  const run = async (...waits) => {
    await record();
    await page.waitForTimeout(60);
    for (const wait of waits) {
      await page.click('#parts-pick');
      await page.waitForTimeout(wait);
    }
    const log = await page.evaluate(() => window.__pick);
    const start = log.findIndex((f) => f.staged);
    const flight = log.filter((f) => f.staged);
    return { log, rest: log[start - 1], first: log[start], flight, last: flight[flight.length - 1], after: log[log.length - 1] };
  };
  const near = (a, b, by = 1) => a.every((v, i) => Math.abs(v - b[i]) <= by);
  const within = ([x, y, w, h], [cx, cy, cw, ch]) => x + w / 2 > cx && x + w / 2 < cx + cw && y + h / 2 > cy && y + h / 2 < cy + ch;
  const steps = (frames) => frames.slice(1).map((f, i) => f.seen[0].at[0] - frames[i].seen[0].at[0]);

  const over = await run(1500);
  const xs = steps(over.flight);
  // Sent back to where it came from while it is between the two cards
  const turned = await run(1500, 200, 1500);
  const second = turned.log.slice(turned.log.findIndex((f, i) => i > 60 && f.staged));
  const back = steps(second.filter((f) => f.staged));
  const turn = back.findIndex((d, i) => i > 3 && d < -0.05 && back[i - 1] >= -0.05);
  const returning = back.slice(turn).filter((d) => d < 0);
  const leftovers = await page.evaluate(
    () =>
      [...document.querySelectorAll('#parts-grid *')].filter(
        (el) => el.style.visibility || el.style.translate || el.style.scale || el.style.position || el.getAttribute('style') === '',
      ).length + document.querySelectorAll('#parts-grid [data-fx-ghost]').length,
  );
  results.flight = {
    from: over.rest.seen[0].at,
    to: over.after.seen[0].at,
    frames: over.flight.length,
    turn: { at: turn, firstBack: returning[0], fastestBack: Math.min(...returning) },
    // It was in one card and is in the other: no card moved, and still there is a transition
    changingCellIsATransition:
      over.flight.length > 20 && within(over.rest.seen[0].at, over.rest.cells.p1) && within(over.after.seen[0].at, over.after.cells.p2) &&
      near(over.rest.cells.p1, over.after.cells.p1) && near(over.rest.cells.p2, over.after.cells.p2),
    // What is seen from the first frame is a copy of it, exactly where it was
    startsWhereItWas: over.first.seen.length === 1 && over.first.seen[0].copy && near(over.first.seen[0].at, over.rest.seen[0].at),
    // ...that crosses from one card to the other without a jump (they are 290 px apart)
    crossesWithoutAJump:
      xs.every((d) => d >= -0.6 && d < 45) &&
      over.flight.some((f) => !within(f.seen[0].at, f.cells.p1) && !within(f.seen[0].at, f.cells.p2)),
    // ...over the cards, where neither cuts it (both have overflow: hidden)
    nothingCutsIt: over.flight.every((f) => f.seen.length === 1 && f.seen[0].copy && f.seen[0].free),
    // ...and hands over to the element itself where the layout puts it
    landsOnTheElement:
      near(over.last.seen[0].at, over.after.seen[0].at, 2) && over.after.seen.length === 1 && !over.after.seen[0].copy,
    // Never two of it, never none
    alwaysExactlyOne: over.log.every((f) => f.seen.length === 1) && turned.log.every((f) => f.seen.length === 1),
    // Sent back in mid-air it slows down and turns, from where it was
    turnsInMidAir:
      turn > 0 && returning.length > 5 && Math.abs(returning[0]) < 0.75 * Math.abs(Math.min(...returning)) &&
      steps(turned.log).every((d) => Math.abs(d) < 45) &&
      near(turned.after.seen[0].at, over.rest.seen[0].at),
    cleanAtRest: leftovers === 0,
  };
  await page.close();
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
process.exit(failed.length || errors.length ? 1 : 0);
