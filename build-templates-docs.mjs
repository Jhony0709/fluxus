// Builds docs/templates.html, self-contained: the toasts and the templates ListDetail and ThreePanel of @fluxus-ui/ui.
// It builds everything first (`build-content-docs.mjs`). verify-templates.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
execFileSync('node', ['build-content-docs.mjs'], { cwd: root, stdio: 'inherit' });
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
const styles = readFileSync(join(ui, 'css/styles.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');

// The markup is what the components render on a server.
const local = createRequire(join(ui, 'package.json'));
const { createElement: h } = local('react');
const { renderToStaticMarkup: html } = local('react-dom/server');
const M = await import(pathToFileURL(join(ui, 'dist/markup.js')).href);
const R = await import(pathToFileURL(join(ui, 'dist/react.js')).href);

export const ITEMS = [
  ['ref-1', 'Voz del narrador', 'Prompt · 412 car.'],
  ['ref-2', 'Paleta de la serie', 'Imagen · 84 kB'],
  ['ref-3', 'Tono de los guiones', 'Prompt · 960 car.'],
  ['ref-4', 'Personaje principal', 'Imagen · 210 kB'],
];
const rows = ITEMS.map(([id, title, meta]) => h(M.DataRow, { key: id, id, title, href: `#${id}`, meta }));
const list = html(h(R.ListDetail, { list: h(R.DataList, { label: 'Referencias' }, ...rows) }));
const detail = (id) => {
  const [, title, meta] = ITEMS.find((i) => i[0] === id);
  return `<aside data-fx-cell="detalle" data-fx-from="${id}" data-fx-version="${id}" aria-label="Referencia" class="fx-list-detail__detail fx-card"><p class="o-hint">${meta}</p><h3 class="fx-card__title">${title}</h3><p class="fx-card__body">Lo que la serie usa de esta referencia y dónde aparece.</p><a href="#cerrar" class="o-close" data-close="">Cerrar</a></aside>`;
};
const three = html(
  h(R.ThreePanel, {
    header: h('div', { className: 'fx-card' }, h('h3', { className: 'fx-card__title' }, 'Qué es un agujero negro')),
    start: h('div', { className: 'fx-card' }, h('ol', { className: 'o-steps' }, ...['Guion', 'Voz', 'Imágenes', 'Vídeo', 'Revisión'].map((s) => h('li', { key: s }, s)))),
    end: h('div', { className: 'fx-card' }, h('dl', { className: 'o-props' }, h('dt', null, 'Duración'), h('dd', null, '58 s'), h('dt', null, 'Coste'), h('dd', null, '0,41 €'))),
    startLabel: 'Pasos',
    endLabel: 'Propiedades',
    children: h('div', { className: 'fx-card' }, h('p', null, 'El trabajo del paso actual: el guion, las imágenes o el vídeo.')),
  }),
);

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Avisos y plantillas</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,p{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
h2{font-size:var(--fx-type-heading-size);font-weight:var(--fx-type-heading-weight)}
code{font-family:var(--fx-font-mono);font-size:.92em}
.o-page{display:grid;gap:var(--fx-space-8);max-inline-size:80rem;margin:0 auto;padding:var(--fx-space-8) var(--fx-layout-gutter)}
.o-section{display:grid;gap:var(--fx-space-3)}
.o-lead{color:var(--fx-text-muted);max-inline-size:64ch}
.o-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fx-space-3)}
.o-host{inline-size:100%;max-inline-size:100%}
.o-hint{color:var(--fx-text-muted);font-size:var(--fx-type-label-size)}
.o-close{color:var(--fx-text-accent);font-size:var(--fx-type-label-size)}
.o-steps,.o-props{margin:0;padding-inline-start:1.2em}
.o-props{display:grid;grid-template-columns:auto 1fr;gap:var(--fx-space-1) var(--fx-space-3);padding:0}
.o-props dd{margin:0}
</style>
</head>
<body>
<main class="o-page">
<header class="o-section"><h1>Avisos y plantillas</h1><p class="o-lead"><code>@fluxus-ui/ui</code> ${version}. La pila de avisos y las plantillas son contenedores de células: un aviso brota del anterior, el detalle nace de su fila y los paneles viajan a su sitio cuando cambia el ancho.</p></header>

<section class="o-section" id="toasts"><h2>Avisos</h2>
<p class="o-lead">Abajo a la derecha. Se van solos a los 5 s, salvo el de error y el que tiene una acción; el reloj se para con el puntero encima.</p>
<div class="o-row"><button type="button" class="fx-button" data-variant="secondary" data-size="md" id="t-saved"><span class="fx-button__label">Guardado</span></button><button type="button" class="fx-button" data-variant="secondary" data-size="md" id="t-undo"><span class="fx-button__label">Con acción</span></button><button type="button" class="fx-button" data-variant="secondary" data-size="md" id="t-error"><span class="fx-button__label">Error</span></button><span class="o-hint" id="t-log"></span></div>
</section>

<section class="o-section" id="list-detail"><h2>Lista y detalle</h2>
<p class="o-lead">Elige una fila: el detalle nace de ella. Elige otra: su contenido se releva. Cambia el ancho sin volver a pintar nada: las zonas viajan a su sitio.</p>
<div class="o-row" role="group" aria-label="Ancho"><button type="button" class="fx-button" data-variant="secondary" data-size="sm" data-width="100%" data-for="ld-host"><span class="fx-button__label">Todo</span></button><button type="button" class="fx-button" data-variant="secondary" data-size="sm" data-width="900px" data-for="ld-host"><span class="fx-button__label">900 px</span></button><button type="button" class="fx-button" data-variant="secondary" data-size="sm" data-width="600px" data-for="ld-host"><span class="fx-button__label">600 px</span></button></div>
<div class="o-host" id="ld-host">${list}</div>
</section>

<section class="o-section" id="three-panel"><h2>Tres paneles</h2>
<div class="o-row" role="group" aria-label="Ancho"><button type="button" class="fx-button" data-variant="secondary" data-size="sm" data-width="100%" data-for="tp-host"><span class="fx-button__label">Todo</span></button><button type="button" class="fx-button" data-variant="secondary" data-size="sm" data-width="1000px" data-for="tp-host"><span class="fx-button__label">1000 px</span></button><button type="button" class="fx-button" data-variant="secondary" data-size="sm" data-width="600px" data-for="tp-host"><span class="fx-button__label">600 px</span></button></div>
<div class="o-host" id="tp-host">${three}</div>
</section>
</main>
<script>${bundle}</script>
<script>
(() => {
  const { attachPress, createCellLayout, createToaster, layoutTransaction } = FluxusUI;
  const $ = (id) => document.getElementById(id);
  for (const el of document.querySelectorAll('.fx-button')) attachPress(el);
  const toaster = createToaster({ label: 'Avisos', closeLabel: 'Cerrar' });
  $('t-saved').addEventListener('click', () => toaster.show({ title: 'Guardado', body: 'Los cambios del guion están a salvo.', tone: 'success' }));
  $('t-undo').addEventListener('click', () => toaster.show({ title: 'Episodio archivado', action: { label: 'Deshacer', onAction: () => ($('t-log').textContent = 'Deshecho') } }));
  $('t-error').addEventListener('click', () => toaster.show({ title: 'No se pudo publicar', body: 'Instagram rechazó el vídeo: dura más de 90 s.', tone: 'danger' }));

  const layouts = Array.from(document.querySelectorAll('.fx-list-detail, .fx-three, .fx-data-list')).map((el) => createCellLayout(el, { scheme: 'standard', budding: false }));
  const grid = document.querySelector('.fx-list-detail');
  const DETAIL = ${JSON.stringify(Object.fromEntries(ITEMS.map(([id]) => [id, detail(id)])))};
  const choose = (id) =>
    layoutTransaction(() => {
      grid.querySelector(':scope > .fx-list-detail__detail')?.remove();
      for (const a of grid.querySelectorAll('.fx-row__link')) {
        if (a.closest('[data-fx-cell]').dataset.fxCell === id) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
      if (id) grid.prepend(document.createRange().createContextualFragment(DETAIL[id]).firstElementChild);
    });
  grid.addEventListener('click', (e) => {
    const link = e.target.closest('.fx-row__link, [data-close]');
    if (!link) return;
    e.preventDefault();
    const id = link.closest('.fx-row')?.dataset.fxCell ?? null;
    void choose(id && link.getAttribute('aria-current') === null ? id : null);
  });
  for (const b of document.querySelectorAll('[data-width]')) b.addEventListener('click', () => ($(b.dataset.for).style.maxInlineSize = b.dataset.width));
  window.templatesDocs = { toaster, choose, layouts };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/templates.html'), page);
console.log(`docs/templates.html built (${Math.round(page.length / 1024)} kB)`);
