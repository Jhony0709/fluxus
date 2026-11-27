// Builds docs/combobox.html, self-contained: the combobox, with React (production) inside (SPEC §14.45).
// verify-combobox.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
execFileSync('node', ['scripts/build-styles.mjs'], { cwd: ui, stdio: 'inherit' });
const src = (pkg, file) => `${join(root, 'packages', pkg, 'src', file)}`;
const aliases = {
  '@fluxus-ui/core/base': src('core', 'base.ts'),
  '@fluxus-ui/core/cells': src('core', 'cells.ts'),
  '@fluxus-ui/core': src('core', 'index.ts'),
  '@fluxus-ui/react/base': src('react', 'base.ts'),
  '@fluxus-ui/react/lazy': src('react', 'lazy.ts'),
  '@fluxus-ui/react/markup': src('react', 'markup.tsx'),
  '@fluxus-ui/icons/react': src('icons', 'react.tsx'),
  '@fluxus-ui/icons': src('icons', 'index.ts'),
};
const bundle = execFileSync(
  'npx',
  ['esbuild', 'packages/ui/scripts/combobox-demo.tsx', '--bundle', '--minify', '--format=iife', '--jsx=automatic', '--define:process.env.NODE_ENV="production"', ...Object.entries(aliases).map(([k, v]) => `--alias:${k}=${v}`)],
  { cwd: root, maxBuffer: 1 << 26 },
).toString();
const styles = readFileSync(join(ui, 'css/styles.css'), 'utf8');
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));

const section = (key, title, lead) => `<section class="c-section"><h2>${title}</h2><p class="c-lead">${lead}</p><div id="demo-${key}"></div></section>`;
const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Combobox</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,p{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
h2{font-size:var(--fx-type-heading-size);font-weight:var(--fx-type-heading-weight)}
.c-page{display:grid;gap:var(--fx-space-8);max-inline-size:56rem;margin:0 auto;padding:var(--fx-space-8) var(--fx-layout-gutter)}
.c-section{display:grid;gap:var(--fx-space-3)}
.c-lead{color:var(--fx-text-muted);max-inline-size:64ch}
.c-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fx-space-2);min-block-size:var(--fx-control-h-md)}
.e-stack{display:grid;gap:var(--fx-space-2)}
.e-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fx-space-3)}
.c-section form{display:grid;gap:var(--fx-space-3);max-inline-size:36rem}
</style>
</head>
<body>
<main class="c-page">
<header class="c-section"><h1>Combobox</h1><p class="c-lead"><code>@fluxus-ui/ui</code> ${version}. Un campo que filtra una lista mientras se escribe, sin distinguir mayúsculas ni tildes; lo que envía es siempre una de sus opciones (SPEC §14.45).</p></header>
${section('combo', 'Buscar y elegir', 'Flechas para moverse, Enter para elegir, Escape para cerrar. Al salir del campo vuelve el texto de la elegida.')}
${section('right', 'Contra el borde derecho', 'Una lista más ancha que su campo no se sale de la ventana.')}
<div style="block-size:60vh"></div>
${section('low', 'Cuando no cabe debajo', 'La lista se abre hacia arriba y crece desde abajo.')}
</main>
<script>${bundle}</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/combobox.html'), page);
console.log(`docs/combobox.html built (${Math.round(page.length / 1024)} kB)`);
