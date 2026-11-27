// Writes css/tokens.css from tokens/*.tokens.json. It stops if a theme breaks the contract.
// Run `tsup` first (`pnpm build` does both): this uses the compiled engine.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokensToCss, validateTheme } from '../dist/theme.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(readFileSync(join(root, 'tokens', file), 'utf8'));
const base = read('base.tokens.json');
const themes = readdirSync(join(root, 'tokens/themes'))
  .filter((file) => file.endsWith('.tokens.json'))
  .sort()
  .map((file) => [file, read(`themes/${file}`)]);

let failed = false;
for (const [file, theme] of [['base.tokens.json', undefined], ...themes]) {
  const report = validateTheme(base, theme);
  for (const issue of report.warnings) console.warn(`warning  ${file}  [${issue.rule}] ${issue.message}`);
  for (const issue of report.errors) console.error(`error    ${file}  [${issue.rule}] ${issue.message}`);
  failed ||= !report.ok;
}
if (failed) process.exit(1);

writeFileSync(join(root, 'css/tokens.css'), tokensToCss(base, themes.map(([, theme]) => theme)));
console.log(`css/tokens.css built (${themes.length} theme${themes.length === 1 ? '' : 's'})`);
