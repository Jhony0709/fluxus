// Builds docs/atoms.html, self-contained: buttons, icon buttons, badges, spinners and progress bars.
// It builds everything first (`build-nav-docs.mjs`). verify-atoms.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONS } from './packages/ui/scripts/docs-markup.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
execFileSync('node', ['build-nav-docs.mjs'], { cwd: root, stdio: 'inherit' });
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
const styles = readFileSync(join(ui, 'css/styles.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');

// What `<Button>` renders, written as HTML.
const button = (label, { variant = 'secondary', size = 'md', icon = '', id = '', attrs = '' } = {}) =>
  `<button type="button" class="fx-button" data-variant="${variant}" data-size="${size}"${id ? ` id="${id}"` : ''}${attrs ? ` ${attrs}` : ''}>${
    icon ? `<span class="fx-button__icon" aria-hidden="true">${ICONS[icon]}</span>` : ''
  }<span class="fx-button__label">${label}</span></button>`;
const iconButton = (label, icon, { variant = 'ghost', size = 'md', id = '' } = {}) =>
  `<button type="button" class="fx-button" data-variant="${variant}" data-size="${size}" data-icon-only="" aria-label="${label}" title="${label}"${id ? ` id="${id}"` : ''}><span class="fx-button__label">${ICONS[icon]}</span></button>`;
const badge = (text, tone, { dot = true, id = '', look = '' } = {}) => `<span class="fx-badge" data-tone="${tone}"${dot ? ' data-dot=""' : ''}${look ? ` data-look="${look}"` : ''}${id ? ` id="${id}"` : ''}>${text}</span>`;

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Átomos</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,p{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
h2{font-size:var(--fx-type-heading-size);font-weight:var(--fx-type-heading-weight)}
code{font-family:var(--fx-font-mono);font-size:.92em}
.a-page{display:grid;gap:var(--fx-space-8);max-inline-size:56rem;margin:0 auto;padding:var(--fx-space-8) var(--fx-layout-gutter)}
.a-section{display:grid;gap:var(--fx-space-3)}
.a-lead{color:var(--fx-text-muted);max-inline-size:60ch}
.a-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fx-space-3)}
.a-progress{display:grid;gap:var(--fx-space-2);max-inline-size:28rem}
</style>
</head>
<body>
<main class="a-page">
<header class="a-section"><h1>Átomos</h1><p class="a-lead"><code>@fluxus-ui/ui</code> ${version}. Cada pieza dice qué primitiva del core la mueve: el toque es <code>attachPress</code>, un texto que cambia es <code>createSwap</code>, la barra de progreso es un <code>spring</code>. El indicador de carga es la única animación en bucle de CSS.</p></header>

<section class="a-section" id="buttons"><h2>Botones</h2>
<div class="a-row">${button('Publicar', { variant: 'primary', id: 'primary' })}${button('Guardar borrador')}${button('Cancelar', { variant: 'ghost' })}${button('Eliminar', { variant: 'danger', id: 'danger' })}</div>
<div class="a-row">${button('Pequeño', { size: 'sm', id: 'small' })}${button('Mediano')}${button('Grande', { size: 'lg' })}${button('Con icono', { icon: 'film' })}<a class="fx-button" data-variant="secondary" data-size="md" href="#buttons" id="link"><span class="fx-button__label">Un enlace</span></a>${button('Desactivado', { attrs: 'disabled' })}</div>
<div class="a-row">${button('Guardar', { variant: 'primary', id: 'save' })}<span class="a-lead">Pulsa: el botón pasa a ocupado tres segundos. Mientras, ignora el clic y conserva el foco y su nombre.</span><span id="saves" hidden>0</span></div>
<div class="a-row">${iconButton('Bandeja', 'inbox', { id: 'icon-inbox' })}${iconButton('Agenda', 'calendar')}${iconButton('Cuentas', 'accounts', { variant: 'secondary', size: 'sm', id: 'icon-small' })}</div>
</section>

<section class="a-section" id="badges"><h2>Insignias</h2>
<div class="a-row">${badge('Borrador', 'neutral')}${badge('En revisión', 'accent')}${badge('Publicado', 'success')}${badge('Pendiente', 'warning')}${badge('Fallido', 'danger')}${badge('En curso', 'info')}${badge('Sin punto', 'neutral', { dot: false })}</div>
<div class="a-row" id="dots">${[['Borrador', 'neutral'], ['En revisión', 'accent'], ['Publicado', 'success'], ['Pendiente', 'warning'], ['Fallido', 'danger'], ['En curso', 'info']].map(([t, tone]) => badge(t, tone, { dot: false, look: 'dot' })).join('')}<span class="a-lead"><code>look="dot"</code>: el color solo en el punto.</span></div>
<div class="a-row">${badge('<span class="a-value">En cola</span>', 'info', { id: 'live' })}${button('Siguiente estado', { size: 'sm', id: 'next' })}</div>
</section>

<section class="a-section" id="spinners"><h2>Indicador de carga</h2>
<div class="a-row"><span class="fx-spinner" data-size="sm" aria-hidden="true"></span><span class="fx-spinner" data-size="md" aria-hidden="true"></span><span class="fx-spinner" data-size="lg" role="status" aria-label="Cargando episodios" id="spinner"></span></div>
</section>

<section class="a-section" id="progress"><h2>Progreso</h2>
<div class="a-progress"><div class="fx-progress" id="bar" role="progressbar" aria-label="Pasos hechos" aria-valuemin="0" aria-valuemax="100" aria-valuenow="25" style="--fx-progress:0.25"><span class="fx-progress__bar"></span></div>
<div class="a-row">${[0, 25, 60, 100].map((v) => button(`${v} %`, { size: 'sm', attrs: `data-value="${v}"` })).join('')}</div></div>
</section>
</main>
<script>${bundle}</script>
<script>
(() => {
  const { attachPress, attachProgress, createSwap } = FluxusUI;
  for (const el of document.querySelectorAll('.fx-button')) attachPress(el);

  // Busy: the label hands over to a spinner, and back.
  const save = document.getElementById('save');
  const label = save.querySelector('.fx-button__label');
  const swap = createSwap(label);
  const idle = label.innerHTML;
  let saves = 0;
  save.addEventListener('click', () => {
    if (save.getAttribute('aria-busy') === 'true') return;
    document.getElementById('saves').textContent = String(++saves);
    save.setAttribute('aria-busy', 'true');
    save.setAttribute('aria-disabled', 'true');
    void swap.to(() => (label.querySelector('[data-fx-current]').innerHTML = '<span class="fx-spinner" aria-hidden="true"></span><span class="fx-visually-hidden">Guardar</span>'));
    setTimeout(() => {
      save.removeAttribute('aria-busy');
      save.removeAttribute('aria-disabled');
      void swap.to(() => (label.querySelector('[data-fx-current]').innerHTML = idle));
    }, 3000);
  });

  // A badge whose value changes.
  const STATES = [['En cola', 'info'], ['Ejecutándose', 'info'], ['Esperando a una persona', 'accent'], ['Hecho', 'success']];
  const live = document.getElementById('live');
  const value = createSwap(live.querySelector('.a-value'));
  let at = 0;
  document.getElementById('next').addEventListener('click', () => {
    at = (at + 1) % STATES.length;
    live.dataset.tone = STATES[at][1];
    void value.to(STATES[at][0]);
  });

  const bar = document.getElementById('bar');
  attachProgress(bar);
  for (const b of document.querySelectorAll('[data-value]')) b.addEventListener('click', () => bar.setAttribute('aria-valuenow', b.dataset.value));
  window.atomsDocs = { swap, value };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/atoms.html'), page);
console.log(`docs/atoms.html built (${Math.round(page.length / 1024)} kB)`);
