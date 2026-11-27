// Builds docs/navigation.html, self-contained: the navigation in a shell, the three bars on their own, tabs and breadcrumbs.
// It builds everything first (`build-layout-docs.mjs`). verify-nav.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONS, nav, navItem } from './packages/ui/scripts/docs-markup.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
execFileSync('node', ['build-layout-docs.mjs'], { cwd: root, stdio: 'inherit' });
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
const styles = readFileSync(join(ui, 'css/styles.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');

const SHELLS = [['rail', 'Barra lateral'], ['rail-compact', 'Plegada'], ['top', 'Cabecera'], ['dock', 'Barra inferior']];
const TABS = [
  ['resumen', 'Resumen', '<p>La marca de la pestaña es el indicador del core: el borde que va delante sale primero y el de atrás lo sigue.</p>'],
  ['guion', 'Guion', '<p>El panel cambia como un solo contenedor que toma su tamaño nuevo.</p><p>Este panel es más alto que el anterior, y lo que hay debajo baja con él en vez de saltar.</p><p>Flechas, Inicio y Fin cambian de pestaña.</p>'],
  ['publicacion', 'Publicación', '<p>Un tabulador entra en la lista y el siguiente va al panel.</p>'],
];
const fold = navItem('nav-fold', ICONS.fold, 'Menú', { tag: 'button', extra: 'fx-nav-collapse', attrs: 'id="fold" aria-expanded="true"' });
const brand = '<div class="n-brand"><span class="n-brand__mark" data-fx-part="nav-brand-mark" aria-hidden="true">F</span><span data-fx-part="nav-brand-name">Fluxus</span></div>';
const bar = (shape, label) =>
  `<figure class="n-bar"><figcaption><code>${shape === 'rail' ? 'NavRail' : shape === 'top' ? 'TopBar' : 'BottomBar'}</code></figcaption><div class="n-bar__box n-bar__box--${shape}">${nav({ id: `bar-${shape}`, label, shape, current: 2, prefix: `bar-${shape}` })}</div></figure>`;

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Navegación</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,p,figure{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
h2{font-size:var(--fx-type-heading-size);font-weight:var(--fx-type-heading-weight)}
code{font-family:var(--fx-font-mono);font-size:.92em}
.fx-shell__nav{background:var(--fx-surface-sunken);border-inline-end:1px solid var(--fx-border)}
.fx-shell[data-fx-shell='top'] > .fx-shell__nav,.fx-shell[data-fx-shell='dock'] > .fx-shell__nav{border-inline-end:0;border-block:1px solid var(--fx-border)}
@container fx-shell (max-width:48rem){.fx-shell > .fx-shell__nav{border-inline-end:0;border-block-start:1px solid var(--fx-border)}}
.fx-shell__header{display:grid;gap:var(--fx-space-1);padding:var(--fx-space-3) var(--fx-layout-gutter);border-block-end:1px solid var(--fx-border)}
.n-brand{display:flex;align-items:center;gap:calc(var(--fx-nav-inset) + var(--fx-nav-pad));min-block-size:var(--fx-target-min);padding:0 var(--fx-nav-pad);color:var(--fx-text);font-weight:var(--fx-type-heading-weight);white-space:nowrap}
.n-brand__mark{display:inline-grid;place-items:center;flex:none;inline-size:var(--fx-icon-md);block-size:var(--fx-icon-md);border-radius:var(--fx-radius-1);background:var(--fx-accent);color:var(--fx-text-on-accent);font-size:var(--fx-type-caption-size)}
.n-section{display:grid;gap:var(--fx-space-3);margin-block-end:var(--fx-space-8)}
.n-lead{color:var(--fx-text-muted);max-inline-size:60ch}
.n-seg{position:relative;display:inline-flex;flex-wrap:wrap;justify-self:start;padding:2px;background:var(--fx-surface-sunken);border:1px solid var(--fx-border);border-radius:var(--fx-radius-control)}
.n-seg button{position:relative;z-index:1;height:var(--fx-control-h-sm);padding:0 var(--fx-pad-control-x);border:0;background:none;color:var(--fx-text-muted);font:inherit;font-size:var(--fx-type-label-size);font-weight:var(--fx-type-label-weight);border-radius:calc(var(--fx-radius-control) - 2px);cursor:pointer}
.n-seg button[data-active]{color:var(--fx-text)}
.n-seg button:focus-visible{outline:var(--fx-focus-width) solid var(--fx-focus-ring);outline-offset:var(--fx-focus-offset)}
.n-seg [data-fx-indicator]{background:var(--fx-surface-raised);border-radius:calc(var(--fx-radius-control) - 2px);box-shadow:var(--fx-shadow-1)}
.n-card{padding:var(--fx-card-pad);background:var(--fx-card-bg);border:1px solid var(--fx-card-border);border-radius:var(--fx-card-radius)}
.fx-tabs__panel{color:var(--fx-text-muted)}
.fx-tabs__panel > * + *{margin-block-start:var(--fx-space-2)}
.n-after{color:var(--fx-text-muted);font-size:var(--fx-type-label-size)}
.n-bars{display:grid;gap:var(--fx-space-5);grid-template-columns:auto minmax(0,1fr);align-items:start}
.n-bar{display:grid;gap:var(--fx-space-2)}
.n-bar:first-child{grid-row:span 2}
.n-bar__box{container-type:inline-size;overflow:clip;background:var(--fx-surface-sunken);border:1px solid var(--fx-border);border-radius:var(--fx-radius-card)}
.n-bar__box--rail{inline-size:var(--fx-layout-nav-width);block-size:18rem}
@container fx-main (max-width:40rem){.n-bars{grid-template-columns:minmax(0,1fr)}.n-bar:first-child{grid-row:auto}}
</style>
</head>
<body>
<div class="fx-shell-host">
<a class="fx-skip" href="#fx-main">Saltar al contenido</a>
<div class="fx-shell" id="shell" data-fx-shell="rail" data-fx-content="fixed" data-fx-grid="auto" data-fx-detail="page" data-fx-density="comfortable">
<div class="fx-shell__nav" data-fx-cell="fx-nav">${nav({ id: 'nav', label: 'Principal', start: brand, end: fold })}</div>
<header class="fx-shell__header" data-fx-cell="fx-header">
<nav class="fx-crumbs" aria-label="Ruta"><ol class="fx-crumbs__list"><li><a href="index.html">Fluxus</a></li><li><a href="layout.html">Interfaz</a></li><li><span aria-current="page">Navegación</span></li></ol></nav>
<h1>Navegación</h1>
</header>
<main class="fx-shell__main" id="fx-main" tabindex="-1" data-fx-cell="fx-main">
<section class="n-section">
<h2>Una barra, tres formas</h2>
<p class="n-lead"><code>@fluxus-ui/ui</code> ${version}. La barra toma la forma del armazón. Al plegarla, las etiquetas se recortan y siguen ahí para un lector de pantalla; al cambiar de forma, el icono, la etiqueta y la marca viajan.</p>
<div class="n-seg" role="group" aria-label="Armazón" id="shells">${SHELLS.map(([value, text], i) => `<button type="button" data-value="${value}"${i === 0 ? ' data-active' : ''} aria-pressed="${i === 0}">${text}</button>`).join('')}</div>
</section>
<section class="n-section">
<h2>Pestañas</h2>
<div class="n-card">
<div class="fx-tabs" id="tabs">
<div class="fx-tabs__list" role="tablist" aria-label="Episodio">${TABS.map(([id, text], i) => `<button type="button" role="tab" class="fx-tab" id="tab-${id}" aria-controls="panel-${id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${text}</button>`).join('')}</div>
<div class="fx-tabs__panels">${TABS.map(([id, , body], i) => `<div role="tabpanel" class="fx-tabs__panel" id="panel-${id}" aria-labelledby="tab-${id}" tabindex="0"${i === 0 ? '' : ' hidden'}>${body}</div>`).join('')}</div>
</div>
</div>
<p class="n-after" id="after">Esto va debajo de las pestañas.</p>
</section>
<section class="n-section">
<h2>Fuera de un armazón</h2>
<p class="n-lead">Con la forma fijada, la misma barra sirve sola. Para que un <code>NavRail</code> suelto se pliegue con su caja, la caja tiene que ser un contenedor de tamaño (<code>container-type: inline-size</code>).</p>
<div class="n-bars">${bar('rail', 'Ejemplo lateral')}${bar('top', 'Ejemplo de cabecera')}${bar('bottom', 'Ejemplo inferior')}</div>
</section>
</main>
</div>
</div>
<script>${bundle}</script>
<script>
(() => {
  const { writeLayout, layoutTransaction, parseLayoutConfig, attachIndicator, attachNav, attachTabs, createCellLayout } = FluxusUI;
  const shell = document.getElementById('shell');
  createCellLayout(shell, { scheme: 'standard', budding: false });
  // A click on an item makes it the current one: in an application, the router does this.
  const live = (nav) => {
    attachNav(nav);
    nav.querySelector('.fx-nav__list').addEventListener('click', (event) => {
      const item = event.target.closest('.fx-nav-item');
      if (!item) return;
      event.preventDefault();
      for (const one of nav.querySelectorAll('.fx-nav__list .fx-nav-item')) one.removeAttribute('aria-current');
      item.setAttribute('aria-current', 'page');
    });
  };
  for (const nav of document.querySelectorAll('.fx-nav')) live(nav);
  const tabs = attachTabs(document.getElementById('tabs'));

  let config = parseLayoutConfig({ shell: 'rail', detail: 'page' });
  const fold = document.getElementById('fold');
  const seg = document.getElementById('shells');
  attachIndicator(seg);
  const go = (shellName) => {
    config = parseLayoutConfig({ ...config, shell: shellName });
    for (const button of seg.querySelectorAll('button')) {
      const on = button.dataset.value === config.shell;
      button.toggleAttribute('data-active', on);
      button.setAttribute('aria-pressed', String(on));
    }
    return layoutTransaction(() => {
      writeLayout(shell, config);
      // Folded is a layout: the button says which one it is, and there is none where there is no rail.
      fold.setAttribute('aria-expanded', String(config.shell === 'rail'));
      fold.hidden = config.shell !== 'rail' && config.shell !== 'rail-compact';
    }, { scheme: 'standard' });
  };
  seg.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (button) void go(button.dataset.value);
  });
  fold.addEventListener('click', () => void go(config.shell === 'rail' ? 'rail-compact' : 'rail'));
  window.navDocs = { go, tabs, get config() { return config; } };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/navigation.html'), page);
console.log(`docs/navigation.html built (${Math.round(page.length / 1024)} kB)`);
