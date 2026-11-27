// Builds docs/layout.html, self-contained: a shell whose configuration changes live.
// It builds everything first (`build-tokens-docs.mjs`). verify-layout.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { nav as navMarkup } from './packages/ui/scripts/docs-markup.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
execFileSync('node', ['build-tokens-docs.mjs'], { cwd: root, stdio: 'inherit' });
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
const styles = readFileSync(join(ui, 'css/styles.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');

const AXES = [
  ['shell', 'Armazón', [['rail', 'Barra lateral'], ['rail-compact', 'Compacta'], ['top', 'Cabecera'], ['dock', 'Barra inferior'], ['focus', 'Foco']]],
  ['content', 'Ancho', [['fixed', 'Fijo'], ['fluid', 'Fluido'], ['narrow', 'Estrecho']]],
  ['grid', 'Rejilla', [['auto', 'Automática'], ['columns', 'Columnas'], ['list', 'Lista'], ['board', 'Tablero'], ['bento', 'Áreas']]],
  ['density', 'Densidad', [['compact', 'Compacta'], ['comfortable', 'Cómoda'], ['spacious', 'Amplia']]],
  ['detail', 'Detalle', [['side', 'Al lado'], ['page', 'En página'], ['modal', 'En modal']]],
];
const START = { shell: 'rail', content: 'fixed', grid: 'auto', density: 'comfortable', detail: 'side' };
const seg = ([axis, label, options]) =>
  `<div class="l-field"><span class="l-label">${label}</span><div class="l-seg" role="group" aria-label="${label}" data-axis="${axis}">${options
    .map(([value, text]) => `<button type="button" data-value="${value}"${START[axis] === value ? ' data-active' : ''} aria-pressed="${START[axis] === value}">${text}</button>`)
    .join('')}</div></div>`;
const nav = navMarkup({ id: 'nav', label: 'Principal' });
const SIZES = ['big', '', 'wide', '', 'tall', '', '', 'wide', ''];
const cards = SIZES.map(
  (size, i) =>
    `<article class="l-card" data-fx-cell="pieza-${i + 1}"${size ? ` data-fx-size="${size}"` : ''} style="--fx-span:${[6, 3, 3, 4, 4, 4, 3, 6, 3][i]}"><h3 data-fx-part="title">Pieza ${i + 1}</h3><p>Reel · borrador</p></article>`,
).join('');

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Layout</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,h3,p{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
.fx-shell__nav{background:var(--fx-surface-sunken);border-inline-end:1px solid var(--fx-border)}
.fx-shell[data-fx-shell='top'] > .fx-shell__nav,.fx-shell[data-fx-shell='dock'] > .fx-shell__nav{border-inline-end:0;border-block:1px solid var(--fx-border)}
.l-seg button:focus-visible{outline:var(--fx-focus-width) solid var(--fx-focus-ring);outline-offset:var(--fx-focus-offset)}
.fx-shell__header{display:flex;align-items:center;gap:var(--fx-space-3);padding:var(--fx-space-3) var(--fx-layout-gutter);border-block-end:1px solid var(--fx-border);background:var(--fx-surface-page)}
.l-lead{color:var(--fx-text-muted)}
.l-panel{display:flex;flex-wrap:wrap;gap:var(--fx-space-3) var(--fx-space-5);margin-block-end:var(--fx-space-6)}
.l-field{display:grid;gap:var(--fx-space-1)}
.l-label{font-size:var(--fx-type-caption-size);font-weight:var(--fx-type-label-weight);color:var(--fx-text-muted)}
.l-seg{position:relative;display:inline-flex;flex-wrap:wrap;padding:2px;background:var(--fx-surface-sunken);border:1px solid var(--fx-border);border-radius:var(--fx-radius-control)}
.l-seg button{position:relative;z-index:1;height:var(--fx-control-h-sm);padding:0 var(--fx-pad-control-x);border:0;background:none;color:var(--fx-text-muted);font:inherit;font-size:var(--fx-type-label-size);font-weight:var(--fx-type-label-weight);border-radius:calc(var(--fx-radius-control) - 2px);cursor:pointer}
.l-seg button[data-active]{color:var(--fx-text)}
.l-seg [data-fx-indicator]{background:var(--fx-surface-raised);border-radius:calc(var(--fx-radius-control) - 2px);box-shadow:var(--fx-shadow-1)}
.l-card{display:grid;gap:var(--fx-space-1);align-content:start;min-block-size:calc(var(--fx-control-h-lg) * 2);padding:var(--fx-card-pad);background:var(--fx-card-bg);border:1px solid var(--fx-card-border);border-radius:var(--fx-card-radius)}
.l-card h3{font-size:var(--fx-type-body-size);font-weight:var(--fx-type-heading-weight)}
.l-card p{color:var(--fx-text-muted);font-size:var(--fx-type-label-size)}
.fx-shell__detail{padding:var(--fx-layout-gutter);border-inline-start:1px solid var(--fx-border);background:var(--fx-surface-base)}
</style>
</head>
<body>
<div class="fx-shell-host">
<div class="fx-shell" id="shell" data-fx-shell="${START.shell}" data-fx-content="${START.content}" data-fx-grid="${START.grid}" data-fx-detail="${START.detail}" data-fx-density="${START.density}">
<div class="fx-shell__nav" data-fx-cell="fx-nav">${nav}</div>
<header class="fx-shell__header" data-fx-cell="fx-header"><h1>Layout</h1><p class="l-lead"><code>@fluxus-ui/ui</code> ${version} · el layout es un dato que la aplicación guarda por usuario</p></header>
<main class="fx-shell__main" data-fx-cell="fx-main">
<div class="l-panel">${AXES.map(seg).join('')}</div>
<div class="fx-grid" id="grid">${cards}</div>
</main>
<aside class="fx-shell__detail" data-fx-cell="fx-detail" data-fx-from="fx-main"><h2>Detalle</h2><p class="l-lead">Va al lado mientras haya sitio. Con el contenido estrecho pasa a su página.</p></aside>
</div>
</div>
<script>${bundle}</script>
<script>
(() => {
  const { writeLayout, layoutTransaction, parseLayoutConfig, attachIndicator, attachNav, createCellLayout } = FluxusUI;
  const shell = document.getElementById('shell');
  const options = { scheme: 'standard', budding: false };
  createCellLayout(shell, options);
  createCellLayout(document.getElementById('grid'), options);
  const nav = document.getElementById('nav');
  attachNav(nav);
  nav.addEventListener('click', (event) => {
    const item = event.target.closest('.fx-nav-item');
    if (!item) return;
    event.preventDefault();
    for (const one of nav.querySelectorAll('.fx-nav-item')) one.toggleAttribute('aria-current', one === item);
    item.setAttribute('aria-current', 'page');
  });
  const detail = shell.querySelector('.fx-shell__detail');
  let config = parseLayoutConfig(${JSON.stringify(START)});
  const show = () => {
    for (const group of document.querySelectorAll('.l-seg')) {
      for (const button of group.querySelectorAll('button')) {
        const on = config[group.dataset.axis] === button.dataset.value;
        button.toggleAttribute('data-active', on);
        button.setAttribute('aria-pressed', String(on));
      }
    }
  };
  for (const group of document.querySelectorAll('.l-seg')) {
    attachIndicator(group);
    group.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      // What comes back is the combination that has room to exist, which may not be the one asked for.
      config = parseLayoutConfig({ ...config, [group.dataset.axis]: button.dataset.value });
      show();
      // One change for the whole page. The detail is taken out or put back with it, so it leaves and arrives as a cell.
      void layoutTransaction(() => {
        writeLayout(shell, config);
        if (config.detail === 'side') shell.appendChild(detail);
        else detail.remove();
      }, { scheme: 'standard' });
    });
  }
  window.layoutDocs = { get config() { return config; } };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/layout.html'), page);
console.log(`docs/layout.html built (${(page.length / 1024).toFixed(0)} kB)`);
