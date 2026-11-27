// Builds docs/overlays.html, self-contained: tooltip, menu, dialog and disclosure of @fluxus-ui/ui.
// It builds everything first (`build-forms-docs.mjs`). verify-overlays.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
execFileSync('node', ['build-forms-docs.mjs'], { cwd: root, stdio: 'inherit' });
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
const styles = readFileSync(join(ui, 'css/styles.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');

// What the React components render, written as HTML. The chevron is the one of @fluxus-ui/icons (SPEC §14.37).
const { chevron: chevronIcon, iconMarkup } = await import(pathToFileURL(join(root, 'packages/icons/dist/index.js')).href);
const svg = (inner, w = 2) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const ICON = { copy: svg('<rect x="5" y="5" width="8" height="8" rx="1.5"/><path d="M3 10.5V4a1 1 0 0 1 1-1h6.5"/>', 1.5), archive: svg('<rect x="2.5" y="3" width="11" height="3" rx="1"/><path d="M3.5 6v6.5a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V6M6.5 9h3"/>', 1.5) };
const anchor = (inner) => `<span class="fx-anchor">${inner}</span>`;
const button = (label, { id = '', variant = 'secondary', attrs = '' } = {}) =>
  `<button type="button" class="fx-button" data-variant="${variant}" data-size="md"${id ? ` id="${id}"` : ''}${attrs ? ` ${attrs}` : ''}><span class="fx-button__label">${label}</span></button>`;
const iconButton = (label, icon, id) =>
  `<button type="button" class="fx-button" data-variant="ghost" data-size="md" data-icon-only="" aria-label="${label}" title="${label}" id="${id}"><span class="fx-button__label">${ICON[icon]}</span></button>`;
const item = (label, { id = '', disabled = false } = {}) => `<button type="button" role="menuitem" tabindex="-1" class="fx-menu__item"${id ? ` id="${id}"` : ''}${disabled ? ' disabled' : ''}>${label}</button>`;

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Lo que se abre</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,p{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
h2{font-size:var(--fx-type-heading-size);font-weight:var(--fx-type-heading-weight)}
code{font-family:var(--fx-font-mono);font-size:.92em}
.o-page{display:grid;gap:var(--fx-space-8);max-inline-size:56rem;margin:0 auto;padding:var(--fx-space-8) var(--fx-layout-gutter)}
.o-section{display:grid;gap:var(--fx-space-3)}
.o-lead{color:var(--fx-text-muted);max-inline-size:60ch}
.o-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fx-space-3)}
.o-card{padding:var(--fx-space-4) var(--fx-space-5);border:1px solid var(--fx-card-border);border-radius:var(--fx-card-radius);background:var(--fx-surface-base)}
</style>
</head>
<body>
<main class="o-page">
<header class="o-section"><h1>Lo que se abre</h1><p class="o-lead"><code>@fluxus-ui/ui</code> ${version}. Cada pieza nace de lo que la abre y vuelve a ello: el tooltip es <code>attachTooltip</code>, el menú <code>attachMenu</code>, el diálogo <code>attachDialog</code>, y el cuerpo de un desplegable toma su alto con <code>createMorph</code>.</p></header>

<section class="o-section" id="tooltips"><h2>Tooltip</h2>
<div class="o-row">${anchor(iconButton('Duplicar', 'copy', 'tt-copy'))}<div class="fx-tooltip" role="tooltip" id="tip-copy" hidden>Duplica el episodio con su guion y sus imágenes</div>${anchor(iconButton('Archivar', 'archive', 'tt-archive'))}<div class="fx-tooltip" role="tooltip" id="tip-archive" hidden>Sale del tablero; se recupera desde el archivo</div>${anchor(button('Debajo', { id: 'tt-below' }))}<div class="fx-tooltip" role="tooltip" id="tip-below" hidden>Este se abre debajo</div></div>
</section>

<section class="o-section" id="menus"><h2>Menú</h2>
<div class="o-row">${anchor(button('Opciones', { id: 'menu-trigger' }))}<div role="menu" aria-label="Opciones del episodio" class="fx-menu" id="menu" hidden>${item('Duplicar', { id: 'menu-dup' })}${anchor(item('Mover a…', { id: 'menu-move' }))}<div role="menu" aria-label="Mover a" class="fx-menu" id="submenu" hidden>${item('Misterios', { id: 'sub-1' })}${item('Ciencia')}</div><div role="separator" class="fx-menu__separator"></div>${item('Eliminar', { id: 'menu-off', disabled: true })}</div><span class="o-lead" id="chosen">Nada elegido</span></div>
</section>

<section class="o-section" id="dialogs"><h2>Diálogo</h2>
<div class="o-row">${anchor(button('Archivar…', { id: 'dlg-trigger' }))}<dialog class="fx-dialog" id="dlg" aria-labelledby="dlg-title"><h2 class="fx-dialog__title" id="dlg-title">¿Archivar «Qué es un agujero negro»?</h2><div class="fx-dialog__body">Sale del tablero y deja de publicarse. Se recupera desde el archivo.</div><div class="fx-dialog__actions">${button('Cancelar', { id: 'dlg-cancel', attrs: 'data-fx-close' })}${button('Archivar', { variant: 'primary', attrs: 'data-fx-close' })}</div></dialog></div>
</section>

<section class="o-section" id="disclosures"><h2>Desplegable</h2>
<div class="o-card"><div class="fx-disclosure"><button type="button" class="fx-disclosure__button" aria-expanded="false" aria-controls="dis-region" id="dis"><span class="fx-disclosure__icon" aria-hidden="true">${iconMarkup(chevronIcon)}</span><span>Fuentes consultadas (3)</span></button><div class="fx-disclosure__body" id="dis-body"><div id="dis-region" hidden><ul><li>Agencia Espacial Europea, 2024</li><li>NASA, «Black Holes», 2025</li><li>Entrevista a una astrofísica del CSIC</li></ul></div></div></div></div>
<p class="o-lead" id="below">Lo que hay debajo se desliza con el desplegable.</p>
</section>
</main>
<script>${bundle}</script>
<script>
(() => {
  const { attachTooltip, attachMenu, attachDialog, attachDisclosure, attachPress } = FluxusUI;
  const $ = (id) => document.getElementById(id);
  for (const el of document.querySelectorAll('.fx-button')) attachPress(el);
  attachTooltip($('tt-copy'), $('tip-copy'));
  attachTooltip($('tt-archive'), $('tip-archive'));
  attachTooltip($('tt-below'), $('tip-below'), { placement: 'bottom' });
  const items = '[role="menuitem"], [role="separator"]';
  const menu = attachMenu($('menu-trigger'), $('menu'), { items });
  attachMenu($('menu-move'), $('submenu'), { parent: menu, items });
  $('menu').addEventListener('click', (e) => {
    const chosen = e.target.closest('[role="menuitem"]');
    if (chosen && !chosen.hasAttribute('aria-haspopup')) $('chosen').textContent = chosen.textContent;
  });
  attachDialog($('dlg-trigger'), $('dlg'));
  window.overlaysDocs = { disclosure: attachDisclosure($('dis'), $('dis-body')) };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/overlays.html'), page);
console.log(`docs/overlays.html built (${Math.round(page.length / 1024)} kB)`);
