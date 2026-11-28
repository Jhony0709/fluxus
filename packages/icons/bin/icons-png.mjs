#!/usr/bin/env node
// The icons at rest as tintable PNG, for what cannot draw an SVG of React (a native tab bar):
//   fluxus-icons-png --out assets/tabs [--size 24] [--icons chat,users]
// Black on transparent, at 1x, 2x and 3x. It needs @resvg/resvg-js. (SPEC §15.13)
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as icons from '../dist/index.js';

const all = Object.values(icons).filter((v) => v && typeof v === 'object' && Array.isArray(v.parts));

/** Writes `name.png`, `name@2x.png` and `name@3x.png` of each icon in `out`; the paths written. */
export async function writeIconPngs({ out, size = 24, names } = {}) {
  let Resvg;
  try {
    ({ Resvg } = await import('@resvg/resvg-js'));
  } catch {
    throw new Error('fluxus-icons-png needs @resvg/resvg-js: npm install --save-dev @resvg/resvg-js');
  }
  const chosen = names ? names.map((name) => all.find((d) => d.name === name) ?? (() => { throw new Error(`No icon called ${name}`); })()) : all;
  mkdirSync(out, { recursive: true });
  const written = [];
  for (const def of chosen) {
    // The markup measures 1em and draws with currentColor: here, 16 units in black.
    const svg = icons.iconMarkup(def).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('width="1em" height="1em"', 'width="16" height="16" style="color:#000"');
    for (const [scale, suffix] of [[1, ''], [2, '@2x'], [3, '@3x']]) {
      const png = new Resvg(svg, { fitTo: { mode: 'width', value: size * scale } }).render().asPng();
      const file = join(out, `${def.name}${suffix}.png`);
      writeFileSync(file, png);
      written.push(file);
    }
  }
  return written;
}

// Run as a command, not imported. Installed, the command is a link to this file: compare what the link points to.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
  const out = arg('--out');
  if (!out) {
    console.error('Usage: fluxus-icons-png --out <dir> [--size 24] [--icons chat,users]');
    process.exit(1);
  }
  try {
    const files = await writeIconPngs({ out, size: Number(arg('--size') ?? 24), names: arg('--icons')?.split(',') });
    console.log(`${files.length} PNG in ${out}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
