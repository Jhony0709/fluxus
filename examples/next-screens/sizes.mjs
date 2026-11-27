// What each route downloads before it is interactive, and what it leaves for later. Run after `npm run build`.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const next = `${dirname(fileURLToPath(import.meta.url))}/.next/`;
const manifest = JSON.parse(readFileSync(`${next}app-build-manifest.json`, 'utf8'));
const kb = (file) => gzipSync(readFileSync(next + file)).length / 1024;
const has = (file, mark) => readFileSync(next + file).includes(mark);
const shared = new Set(manifest.pages['/layout']);
const out = {};
for (const route of Object.keys(manifest.pages)) {
  if (!route.endsWith('/page')) continue;
  // A route loads its page and every layout above it.
  const parts = route.split('/').slice(0, -1);
  const files = new Set(manifest.pages[route]);
  for (let i = 1; i <= parts.length; i += 1) {
    for (const f of manifest.pages[`${parts.slice(0, i).join('/')}/layout`] ?? []) files.add(f);
  }
  const own = [...files].filter((f) => f.endsWith('.js') && !shared.has(f));
  out[route] = {
    ownKb: +own.reduce((sum, f) => sum + kb(f), 0).toFixed(2),
    engine: own.some((f) => has(f, 'data-fx-ghost')),
    controls: own.some((f) => has(f, 'data-fx-leaving')),
  };
}
const engine = readdirSync(`${next}static/chunks`).filter((f) => f.endsWith('.js') && has(`static/chunks/${f}`, 'data-fx-ghost'));
out.engineChunks = engine.map((f) => `${f} ${kb(`static/chunks/${f}`).toFixed(2)} kB`);
console.log(JSON.stringify(out, null, 2));
