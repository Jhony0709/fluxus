// Builds docs/essentials.html, self-contained: the first batch (RadioGroup, Message, Avatar, FileDrop) and the second (Tag, DescriptionList, Stat, Steps), with React (production) inside (SPEC §14.42, §14.43).
// verify-essentials.mjs checks what this writes.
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
  ['esbuild', 'packages/ui/scripts/essentials-demo.tsx', '--bundle', '--minify', '--format=iife', '--jsx=automatic', '--define:process.env.NODE_ENV="production"', ...Object.entries(aliases).map(([k, v]) => `--alias:${k}=${v}`)],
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
<title>Fluxus · Lo básico</title>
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
<header class="c-section"><h1>Lo básico</h1><p class="c-lead"><code>@fluxus-ui/ui</code> ${version}. Lo que tienen todas las librerías grandes. Primera tanda: radios, avisos en su sitio, avatares y una zona para soltar ficheros (SPEC §14.42). Segunda: fichas, listas de propiedades, cifras y pasos (SPEC §14.43).</p></header>
${section('radios', 'Radios', 'Un solo punto viaja a la opción elegida. Con las flechas también.')}
${section('cards', 'Radios en tarjetas', 'Para elegir entre imágenes: el contorno viaja de una a otra.')}
${section('messages', 'Avisos en su sitio', 'La franja de un aviso flotante, sobre el fondo de su tono. El de un error en bruto lleva su propio scroll.')}
${section('avatars', 'Avatares', 'Las iniciales y un color que sale del nombre: el mismo nombre, el mismo color.')}
${section('file', 'Soltar un fichero', 'El control del formulario de siempre, en una zona donde también se suelta. Lo que no encaja se queda fuera.')}
${section('tags', 'Fichas', 'Una clave, una variable, una etiqueta. Como botón, inserta.')}
${section('dl', 'Propiedades', 'Término y valor; en estrecho, uno bajo otro.')}
${section('stats', 'Cifras', 'La etiqueta y la cifra, que rueda cuando cambia.')}
${section('steps', 'Pasos', 'Una sola marca se desliza al paso en curso.')}
</main>
<script>${bundle}</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/essentials.html'), page);
console.log(`docs/essentials.html built (${Math.round(page.length / 1024)} kB)`);
