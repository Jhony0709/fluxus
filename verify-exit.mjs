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
const playgroundUrl = pathToFileURL(join(root, 'playground/index.html')).href;

const browser = await chromium.launch(
  process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
);
const page = await browser.newPage({ viewport: { width: 1000, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

await page.goto(playgroundUrl);
await page.waitForTimeout(800);

// Generate → results
await page.click('#btn-generate');
await page.waitForTimeout(1300);

// Click "Nuevo prompt": variants must animate OUT (opacity dropping) before the morph
await page.click('#btn-back');
await page.waitForTimeout(90);
const midExit = await page.evaluate(() => {
  const vs = [...document.querySelectorAll('#morph-card .variant')];
  return {
    stillPresent: vs.length,
    opacities: vs.map((v) => Number(getComputedStyle(v).opacity).toFixed(2)),
    running: vs.some((v) => v.getAnimations().some((a) => a.playState === 'running')),
  };
});
await page.screenshot({ path: join(root, 'shot-6-exit.png') });

await page.waitForTimeout(1600);
const backToInput = await page.evaluate(() => !!document.querySelector('#prompt'));

// Stagger replay: old items must animate out before rebuild
await page.evaluate(() => window.scrollTo(0, 600));
await page.click('#replay-stagger');
await page.waitForTimeout(100);
const listMidExit = await page.evaluate(() => {
  const items = [...document.querySelectorAll('#stagger-list .stagger-item')];
  return {
    count: items.length,
    exiting: items.some((v) => v.getAnimations().some((a) => a.playState === 'running')),
  };
});
await page.waitForTimeout(1600);
const listRestored = await page.evaluate(() => {
  const items = [...document.querySelectorAll('#stagger-list .stagger-item')];
  return items.length === 8 && items.every((v) => Number(getComputedStyle(v).opacity) > 0.95);
});

console.log(JSON.stringify({
  variantExit: midExit,
  variantsAnimateOutBeforeMorph: midExit.stillPresent === 3 && midExit.running,
  backToInputState: backToInput,
  staggerListExit: listMidExit,
  staggerListRestored: listRestored,
  errors,
}, null, 2));

await browser.close();
