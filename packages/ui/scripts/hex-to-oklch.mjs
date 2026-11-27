// A hex colour as the OKLCH components a theme file takes: `node hex-to-oklch.mjs '#0047BA' '#8FB6F0'`.
// It checks that the engine paints the same hex back. Run `tsup` first.
import { toSrgb } from '../dist/theme.js';

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const round = (v, digits) => Number(v.toFixed(digits));
for (const hex of process.argv.slice(2)) {
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const components = [round(0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 4), round(Math.hypot(a, bb), 4), round(((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360, 2)];
  const back = `#${toSrgb({ l: components[0], c: components[1], h: components[2], alpha: 1 }).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  console.log(`${hex}  {"colorSpace": "oklch", "components": [${components.join(', ')}]}${back === hex.toLowerCase() ? '' : `  WARNING: paints ${back}`}`);
}
