// Simulates a jsdom-like environment: Element.prototype.animate removed.
// Every Fluxus primitive must degrade to final state without throwing.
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
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

// Kill WAAPI before any script runs
await page.addInitScript(() => {
  delete Element.prototype.animate;
});

await page.goto(playgroundUrl);
await page.waitForTimeout(600);

// staggerIn without WAAPI → items simply visible
const itemsVisible = await page.evaluate(() =>
  [...document.querySelectorAll('#stagger-list .stagger-item')].every(
    (i) => Number(getComputedStyle(i).opacity) === 1,
  ),
);

// morph without WAAPI → size still springs (rAF), no crossfade, no crash
await page.fill('#prompt', 'test');
await page.click('#btn-generate');
await page.waitForTimeout(1300);
const resultsShown = await page.evaluate(
  () => document.querySelectorAll('#morph-card .variant').length === 3,
);

// back: staggerOut without WAAPI → jumps to hidden, then morph back
await page.click('#btn-back');
await page.waitForTimeout(1300);
const backToInput = await page.evaluate(() => !!document.querySelector('#prompt'));

// press without WAAPI → scale spring works (rAF), ripple skipped, no crash
await page.click('#btn-generate2');

console.log(JSON.stringify({ itemsVisible, resultsShown, backToInput, errors }, null, 2));
await browser.close();
