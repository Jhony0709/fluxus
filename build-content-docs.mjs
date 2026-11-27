// Builds docs/content.html, self-contained: cards, link cards, data lists and empty states of @fluxus-ui/ui.
// It builds everything first (`build-overlays-docs.mjs`). verify-content.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
execFileSync('node', ['build-overlays-docs.mjs'], { cwd: root, stdio: 'inherit' });
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
const styles = readFileSync(join(ui, 'css/styles.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');

// The markup is what the components render on a server: the page cannot drift from them.
const local = createRequire(join(ui, 'package.json'));
const { createElement: h } = local('react');
const { renderToStaticMarkup: html } = local('react-dom/server');
const M = await import(pathToFileURL(join(ui, 'dist/markup.js')).href);
const svg = (inner) => h('svg', { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }, inner);
const CHECK = svg(h('path', { d: 'M3.5 8.5l3 3 6-7' }));
const INBOX = svg(h('path', { d: 'M2.5 9l1.8-5h7.4l1.8 5v3.5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1zM2.5 9h3l1 1.5h3l1-1.5h3' }));
const approve = (id) => h('button', { type: 'button', className: 'fx-button', 'data-variant': 'ghost', 'data-size': 'sm', 'data-icon-only': '', 'aria-label': 'Aprobar', title: 'Aprobar', 'data-approve': id }, h('span', { className: 'fx-button__label' }, CHECK));
const dot = (tone) => h('span', { className: 'o-dot', 'data-tone': tone, 'aria-hidden': true });

export const EPISODES = [
  ['ep-1', 'Qué es un agujero negro', 'Revisar guion', 'warning'],
  ['ep-2', 'Por qué el cielo es azul', 'Aprobar portada', 'warning'],
  ['ep-3', 'Cómo vuela un avión', 'Falló la voz', 'danger'],
  ['ep-4', 'De dónde sale la sal del mar', 'Revisar guion', 'warning'],
  ['ep-5', 'Qué es la fotosíntesis', 'Aprobar portada', 'warning'],
  ['ep-6', 'Cuánto pesa una nube', 'Revisar guion', 'warning'],
];
const row = ([id, title, meta, tone]) => html(h(M.DataRow, { id, title, href: `#${id}`, meta, lead: dot(tone), actions: approve(id) }));
const done = ([id, title]) => html(h(M.DataRow, { id, title, href: `#${id}`, meta: 'Listo', lead: dot('success') }));
const empty = (id, title, body) => `<li class="fx-data-list__empty" data-fx-cell="${id}">${html(h(M.EmptyState, { title, titleAs: 'p', icon: INBOX }, body))}</li>`;
const pool = Object.fromEntries(EPISODES.map((e) => [e[0], { waiting: row(e), done: done(e) }]));

const card = html(h(M.Card, { id: 'card' }, h('h3', { className: 'fx-card__title' }, 'Misterios del universo'), h('p', { className: 'fx-card__body' }, '12 episodios, 3 esperan de ti.')));
const linkCard = (id, title, body, attrs = '') => `<a href="#${id}" class="fx-card" data-link="" id="${id}"${attrs}><h3 class="fx-card__title">${title}</h3><p class="fx-card__body">${body}</p></a>`;
const R = await import(pathToFileURL(join(ui, 'dist/react.js')).href);
const segmented = html(h(R.Segmented, { label: 'Estado', id: 'seg', items: [{ href: '#todos', label: 'Todos', current: true }, { href: '#curso', label: 'En curso', count: 6 }, { href: '#revision', label: 'Esperan de ti', count: 3 }, { href: '#listos', label: 'Listos', count: 12 }] }));
const VIEWS = {
  view: '<div data-view="view"><p class="fx-card__body">Referencia «Voz del narrador»: tono cercano, frases cortas, sin tecnicismos.</p><button type="button" class="fx-button" data-variant="secondary" data-size="sm" data-go="edit"><span class="fx-button__label">Editar</span></button></div>',
  edit: '<div data-view="edit"><label class="fx-card__body" for="mp-text">Texto de la referencia</label><textarea id="mp-text" class="fx-input" rows="5" style="inline-size:100%">Tono cercano, frases cortas, sin tecnicismos.</textarea><div class="o-row"><button type="button" class="fx-button" data-variant="primary" data-size="sm" data-go="view"><span class="fx-button__label">Guardar</span></button><button type="button" class="fx-button" data-variant="ghost" data-size="sm" data-go="view"><span class="fx-button__label">Cancelar</span></button></div></div>',
};
const lonely = html(h(M.Card, { id: 'empty-card' }, h(M.EmptyState, { title: 'Ninguna serie todavía', icon: INBOX, action: h('button', { type: 'button', className: 'fx-button', 'data-variant': 'primary', 'data-size': 'md' }, h('span', { className: 'fx-button__label' }, 'Crear una serie')) }, 'Una serie agrupa episodios con el mismo personaje y el mismo tono.')));

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Contenido</title>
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
.o-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));gap:var(--fx-space-3)}
.o-lists{display:grid;grid-template-columns:repeat(auto-fit,minmax(18rem,1fr));gap:var(--fx-space-4);align-items:start}
.o-lane{display:grid;gap:var(--fx-space-2)}
.o-dot{display:block;inline-size:.5rem;block-size:.5rem;border-radius:50%;background:var(--fx-state-warning-solid)}.o-dot[data-tone=danger]{background:var(--fx-state-danger-solid)}.o-dot[data-tone=success]{background:var(--fx-state-success-solid)}
.o-lane h3{margin:0;font-size:var(--fx-type-label-size);font-weight:var(--fx-type-label-weight);color:var(--fx-text-muted)}
</style>
</head>
<body>
<main class="o-page">
<header class="o-section"><h1>Contenido</h1><p class="o-lead"><code>@fluxus-ui/ui</code> ${version}. Lo que muestra contenido se mueve con las células: una tarjeta viaja con su contenedor, una fila pasa de una lista a otra y una lista vacía deja sitio a su estado vacío. Solo la tarjeta que es un enlace tiene movimiento propio: se hunde al pulsarla (<code>attachPress</code>).</p></header>

<section class="o-section" id="cards"><h2>Tarjetas</h2>
<div class="o-cards">${card}${linkCard('lc-1', 'Ciencia para curiosos', '8 episodios', ' aria-current="true"')}${linkCard('lc-2', 'Historias de la Tierra', '5 episodios')}${linkCard('lc-3', 'Cómo funcionan las cosas', 'Pulsa: navega 1,2 s')}</div>
</section>

<section class="o-section" id="lists"><h2>Lista</h2>
<p class="o-lead">«Aprobar» pasa la fila a la otra lista: viaja hasta allí. Cuando una lista se queda sin filas, entra su estado vacío.</p>
<div class="o-row"><button type="button" class="fx-button" data-variant="secondary" data-size="md" id="add"><span class="fx-button__label">Añadir uno</span></button><button type="button" class="fx-button" data-variant="secondary" data-size="md" id="clear"><span class="fx-button__label">Vaciar «Listos»</span></button></div>
<div class="o-lists">
<div class="o-lane"><h3 id="h-waiting">Esperan de ti</h3><ul class="fx-data-list" role="list" aria-labelledby="h-waiting" id="waiting">${EPISODES.slice(0, 3).map((e) => pool[e[0]].waiting).join('')}</ul></div>
<div class="o-lane"><h3 id="h-done">Listos</h3><ul class="fx-data-list" role="list" aria-labelledby="h-done" id="done">${empty('done-empty', 'Nada listo todavía', 'Lo que apruebes aparece aquí.')}</ul></div>
</div>
</section>

<section class="o-section" id="segmented"><h2>Segmentado</h2>
<p class="o-lead">Enlaces, uno de ellos donde estás: la marca se desliza al nuevo. No son pestañas de ARIA: cada opción es una dirección.</p>
${segmented}
</section>

<section class="o-section" id="morph-panel"><h2>Panel que cambia de vista</h2>
<div class="fx-card" id="mp">${VIEWS.view}</div>
<p class="o-lead" id="mp-below">Lo de debajo se desliza con el panel.</p>
</section>

<section class="o-section" id="empty"><h2>Estado vacío</h2>
${lonely}
</section>
</main>
<script>${bundle}</script>
<script>
(() => {
  const { attachPress, createCellLayout, layoutTransaction } = FluxusUI;
  const $ = (id) => document.getElementById(id);
  const POOL = ${JSON.stringify(pool)};
  const ORDER = ${JSON.stringify(EPISODES.map((e) => e[0]))};
  const EMPTY = { waiting: ${JSON.stringify(empty('waiting-empty', 'Nada te espera', 'Todo está al día.'))}, done: ${JSON.stringify(empty('done-empty', 'Nada listo todavía', 'Lo que apruebes aparece aquí.'))} };
  for (const el of document.querySelectorAll('.fx-button, .fx-card[data-link]')) attachPress(el, el.matches('.fx-card') ? { scale: 0.98 } : undefined);
  const lists = { waiting: $('waiting'), done: $('done') };
  const layouts = Object.values(lists).map((ul) => createCellLayout(ul, { scheme: 'standard', budding: false }));
  const fragment = (markup) => document.createRange().createContextualFragment(markup).firstElementChild;
  const settle = (ul) => {
    const rows = ul.querySelectorAll(':scope > .fx-row:not([data-fx-ghost])');
    const blank = ul.querySelector(':scope > .fx-data-list__empty:not([data-fx-ghost])');
    if (rows.length && blank) blank.remove();
    if (!rows.length && !blank) ul.append(fragment(EMPTY[ul.id]));
  };
  const change = (mutate) =>
    layoutTransaction(() => {
      mutate();
      Object.values(lists).forEach(settle);
    });
  let next = 3;
  $('add').addEventListener('click', () => {
    const id = ORDER[next++ % ORDER.length];
    if (document.querySelector('[data-fx-cell="' + id + '"]:not([data-fx-ghost])')) return;
    change(() => lists.waiting.prepend(fragment(POOL[id].waiting)));
  });
  $('clear').addEventListener('click', () => change(() => lists.done.querySelectorAll(':scope > .fx-row').forEach((r) => r.remove())));
  lists.waiting.addEventListener('click', (e) => {
    const button = e.target.closest('[data-approve]');
    if (!button) return;
    const id = button.dataset.approve;
    change(() => {
      lists.waiting.querySelector('[data-fx-cell="' + id + '"]').remove();
      lists.done.prepend(fragment(POOL[id].done));
    });
  });
  document.addEventListener('click', (e) => {
    const link = e.target.closest('.fx-row__link');
    if (!link) return;
    e.preventDefault();
    for (const l of document.querySelectorAll('.fx-row__link[aria-current]')) l.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'true');
  });
  for (const a of document.querySelectorAll('.fx-card[data-link]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      if (a.id !== 'lc-3') return;
      a.setAttribute('data-pending', '');
      a.setAttribute('aria-busy', 'true');
      setTimeout(() => {
        a.removeAttribute('data-pending');
        a.removeAttribute('aria-busy');
      }, 1200);
    });
  }
  // Segmented without React: a named mark, and attachIndicator on the list.
  const segList = document.querySelector('#seg .fx-segmented__list');
  const mark = document.createElement('span');
  mark.setAttribute('data-fx-indicator', '');
  mark.setAttribute('data-fx-part', 'seg-mark');
  mark.setAttribute('aria-hidden', 'true');
  segList.prepend(mark);
  FluxusUI.attachIndicator(segList, { indicator: mark, active: '[aria-current="page"]' });
  segList.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    for (const l of segList.querySelectorAll('a')) l.removeAttribute('aria-current');
    a.setAttribute('aria-current', 'page');
  });
  // MorphPanel without React: createMorph and the two views.
  const VIEWS = ${JSON.stringify(VIEWS)};
  const panel = document.getElementById('mp');
  const morph = FluxusUI.createMorph(panel);
  panel.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    if (go) void morph.to(() => (panel.innerHTML = VIEWS[go.dataset.go]));
  });
  window.contentDocs = { change, lists, layouts };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/content.html'), page);
console.log(`docs/content.html built (${Math.round(page.length / 1024)} kB)`);
