// Builds the standalone playground: IIFE bundle of @fluxus-ui/core inlined into the template.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const core = join(root, 'packages/core');
execFileSync(
  'npx',
  ['tsup', 'src/index.ts', '--no-config', '--format', 'iife', '--global-name', 'Fluxus', '--out-dir', 'dist-iife', '--silent'],
  { cwd: core, stdio: 'inherit' },
);
const template = readFileSync(join(root, 'playground/index.template.html'), 'utf8');
const bundle = readFileSync(join(core, 'dist-iife/index.global.js'), 'utf8');
writeFileSync(
  join(root, 'playground/index.html'),
  template.replace('<!--FLUXUS_BUNDLE-->', () => `<script>${bundle}</script>`),
);
console.log('playground/index.html built');
