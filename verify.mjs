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
await page.waitForTimeout(900);
await page.screenshot({ path: join(root, 'shot-1-initial.png') });

// Type a prompt and click Generate → morph + stagger
await page.fill('#prompt', 'cafetería de especialidad');
const h1 = await page.evaluate(() => document.getElementById('morph-card').getBoundingClientRect().height);
await page.click('#btn-generate');
await page.waitForTimeout(120);
const hMid = await page.evaluate(() => document.getElementById('morph-card').getBoundingClientRect().height);
await page.screenshot({ path: join(root, 'shot-2-morphing.png') });
await page.waitForTimeout(1200);
const h2 = await page.evaluate(() => document.getElementById('morph-card').getBoundingClientRect().height);
const inlineCleaned = await page.evaluate(() => {
  const el = document.getElementById('morph-card');
  return el.style.width === '' && el.style.height === '';
});
await page.screenshot({ path: join(root, 'shot-3-results.png') });

// Back to input state
await page.click('#btn-back');
await page.waitForTimeout(1200);
const h3 = await page.evaluate(() => document.getElementById('morph-card').getBoundingClientRect().height);

// Press feedback: pointer down should scale the button below 1
await page.hover('#btn-generate2');
const box = await page.locator('#btn-generate2').boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(120);
const pressedTransform = await page.evaluate(() => document.getElementById('btn-generate2').style.transform);
const rippleCount = await page.evaluate(() => document.querySelectorAll('#btn-generate2 span span').length);
await page.screenshot({ path: join(root, 'shot-4-press.png') });
await page.mouse.up();
await page.waitForTimeout(700);
const releasedTransform = await page.evaluate(() => document.getElementById('btn-generate2').style.transform);

// Stagger replay
await page.click('#replay-stagger');
await page.waitForTimeout(150);
await page.screenshot({ path: join(root, 'shot-5-stagger.png') });

console.log(JSON.stringify({
  heights: { input: h1, midMorph: hMid, results: h2, backToInput: h3 },
  morphGrew: h2 > h1 + 40,
  morphAnimatedThrough: hMid > h1 && hMid < h2,
  returnedToInputSize: Math.abs(h3 - h1) < 3,
  inlineStylesCleaned: inlineCleaned,
  pressedTransform,
  rippleSpawned: rippleCount > 0,
  releasedTransform,
  errors,
}, null, 2));

await browser.close();
