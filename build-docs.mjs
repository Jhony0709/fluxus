// Builds the documentation page: docs/index.html, self-contained (the minified bundle of @fluxus-ui/core inlined).
// `node build-docs.mjs <path>` also writes the page without its document wrapper, for hosts that add their own.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const core = join(root, 'packages/core');
execFileSync(
  'npx',
  ['tsup', 'src/index.ts', '--no-config', '--format', 'iife', '--global-name', 'Fluxus', '--minify', '--out-dir', 'dist-docs', '--silent'],
  { cwd: core, stdio: 'inherit' },
);
const { version } = JSON.parse(readFileSync(join(core, 'package.json'), 'utf8'));
const bundle = readFileSync(join(core, 'dist-docs/index.global.js'), 'utf8');
const page = readFileSync(join(root, 'docs/index.template.html'), 'utf8')
  .replace('<!--FLUXUS_VERSION-->', () => version)
  .replace('<!--FLUXUS_BUNDLE-->', () => `<script>${bundle}</script>`);

const head = page.slice(0, page.indexOf('<div class="shell">'));
const body = page.slice(page.indexOf('<div class="shell">'));
writeFileSync(
  join(root, 'docs/index.html'),
  `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<style>body{margin:0}img{max-width:100%}[hidden]{display:none!important}</style>
${head}</head>
<body>
${body}
</body>
</html>
`,
);
console.log('docs/index.html built');
if (process.argv[2]) {
  writeFileSync(process.argv[2], page);
  console.log(`${process.argv[2]} built`);
}
