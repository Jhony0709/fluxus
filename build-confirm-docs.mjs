// Builds docs/confirm.html, self-contained: ConfirmButton with React (production) inside (SPEC §14.39).
// verify-confirm.mjs checks what this writes.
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
  ['esbuild', 'packages/ui/scripts/confirm-demo.tsx', '--bundle', '--minify', '--format=iife', '--jsx=automatic', '--define:process.env.NODE_ENV="production"', ...Object.entries(aliases).map(([k, v]) => `--alias:${k}=${v}`)],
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
<title>Fluxus · Confirmar</title>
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
.c-yolk{--fx-button-bg:linear-gradient(135deg,#ffc629,#ff9f1c);--fx-button-fg:#1a1200;--fx-accent-hover:#ffb020}
</style>
</head>
<body>
<main class="c-page">
<header class="c-section"><h1>Confirmar</h1><p class="c-lead"><code>ConfirmButton</code>, <code>@fluxus-ui/ui</code> ${version}. El botón que pide confirmación es una célula: al pulsarlo se divide en «Confirmar» y «Cancelar», y vuelve a ser uno al cancelar, con Escape o a los 8 s sin atención.</p></header>
${section('run', 'Un paso de pago', 'El icono pasa del botón a «Confirmar». Lo que va después en la fila se aparta con él.')}
${section('gradient', 'Con un degradado', 'El primario de social-studio. Un degradado no se vierte en la membrana: esa mitad crece como caja.')}
${section('delete', 'Borrar', 'La mitad que confirma es <code>danger</code>.')}
${section('quick', 'Con poco tiempo', 'Se funde solo a los 1,5 s, salvo que tenga el puntero encima o el foco dentro.')}
${section('busy', 'Mientras trabaja', 'Confirmar lo deshabilita 1,5 s.')}
</main>
<script>${bundle}</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/confirm.html'), page);
console.log(`docs/confirm.html built (${Math.round(page.length / 1024)} kB)`);
