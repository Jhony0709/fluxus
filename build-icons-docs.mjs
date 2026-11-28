// Builds docs/icons.html, self-contained: the live icons of @fluxus-ui/icons (SPEC §14.36).
// It builds the package first. verify-icons.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const pkg = join(root, 'packages/icons');
execFileSync('npm', ['run', 'build', '--silent'], { cwd: pkg, stdio: 'inherit' });
const bundle = execFileSync(
  'npx',
  ['esbuild', 'packages/icons/src/index.ts', '--bundle', '--minify', '--format=iife', '--global-name=FluxusIcons', '--alias:@fluxus-ui/core/base=./packages/core/src/base.ts'],
  { cwd: root, maxBuffer: 1 << 26 },
).toString();
const styles = readFileSync(join(root, 'packages/ui/css/styles.css'), 'utf8');
const { version } = JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8'));
const I = await import(pathToFileURL(join(pkg, 'dist/index.js')).href);
// Exports are camelCase (`arrowLeft`), names are kebab-case (`arrow-left`).
const byName = Object.fromEntries(Object.values(I).filter((v) => v && Array.isArray(v.parts)).map((d) => [d.name, d]));

export const LIVE = ['menu', 'chevron', 'sidebar', 'copy', 'trash', 'upload', 'refresh', 'check', 'error', 'bell', 'play', 'mic', 'wand', 'close', 'plus', 'arrow-left', 'arrow-right', 'arrow-up', 'arrow-down', 'pencil', 'tick', 'lock', 'login', 'shield', 'send', 'clock', 'check-double', 'retry', 'search', 'filter', 'eye', 'wifi', 'phone', 'chat', 'users', 'book', 'exam', 'medal', 'card', 'help', 'info', 'external', 'download', 'settings', 'map'];
export const STILL = ['inbox', 'list', 'stack', 'calendar', 'image', 'user', 'logout'];

const svg = (name, options) => I.iconMarkup(byName[name], options);
const button = (name, label, attrs = '', options) =>
  `<button type="button" class="fx-button o-ib" data-variant="secondary" data-size="md" data-icon="${name}" aria-label="${label}" title="${label}" ${attrs}>${svg(name, options)}</button>`;
const cell = (inner, caption) => `<figure class="o-cell">${inner}<figcaption>${caption}</figcaption></figure>`;

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Iconos vivos</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,p,figure{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
h2{font-size:var(--fx-type-heading-size);font-weight:var(--fx-type-heading-weight)}
code{font-family:var(--fx-font-mono);font-size:.92em}
.o-page{display:grid;gap:var(--fx-space-8);max-inline-size:64rem;margin:0 auto;padding:var(--fx-space-8) var(--fx-layout-gutter)}
.o-section{display:grid;gap:var(--fx-space-3)}
.o-lead{color:var(--fx-text-muted);max-inline-size:64ch}
.o-row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:var(--fx-space-4)}
.o-cell{display:grid;justify-items:center;gap:var(--fx-space-1)}
.o-cell figcaption{color:var(--fx-text-muted);font-size:var(--fx-type-caption-size)}
.o-ib{inline-size:var(--fx-control-h-md);padding:0}
.o-ib .fx-i{font-size:18px}
.o-big .fx-i{font-size:48px}
.o-sizes{display:flex;align-items:center;gap:var(--fx-space-3)}
.o-stress{display:grid;grid-template-columns:repeat(10,max-content);gap:var(--fx-space-2)}
</style>
</head>
<body>
<main class="o-page">
<header class="o-section"><h1>Iconos vivos</h1><p class="o-lead"><code>@fluxus-ui/icons</code> ${version}. Un icono es un dato: sus trazos, sus estados y sus gestos. El motor lo lleva de un estado a otro con un spring, y sin JavaScript es el mismo icono, quieto. Pulsa cada uno; con ratón, posa el puntero.</p></header>

<section class="o-section" id="estado"><h2>Cambian con su control</h2>
<p class="o-lead">El icono lee <code>aria-expanded</code> o <code>aria-pressed</code> del botón que lo lleva: nadie le dice nada.</p>
<div class="o-row">
${cell(button('menu', 'Menú', 'aria-expanded="false" data-toggle="aria-expanded"'), 'menu')}
${cell(button('chevron', 'Desplegar', 'aria-expanded="false" data-toggle="aria-expanded"'), 'chevron')}
${cell(button('sidebar', 'Barra lateral', 'aria-expanded="false" data-toggle="aria-expanded"'), 'sidebar')}
${cell(button('play', 'Reproducir', 'aria-pressed="false" data-toggle="aria-pressed"'), 'play')}
${cell(button('mic', 'Micrófono', 'aria-pressed="false" data-toggle="aria-pressed"'), 'mic')}
${cell(button('bell', 'Avisos', 'aria-pressed="false" data-toggle="aria-pressed"'), 'bell')}
</div></section>

<section class="o-section" id="dibujo"><h2>Se dibujan y se sustituyen</h2>
<p class="o-lead">«Copiar» pasa a «hecho» y vuelve a los 2 s. La subida avanza con su progreso y termina en un visto bueno. El visto bueno y el error se dibujan al aparecer.</p>
<div class="o-row">
${cell(button('copy', 'Copiar', 'data-act="copy"'), 'copy')}
${cell(button('upload', 'Subir', 'data-act="upload"'), 'upload')}
${cell(button('check', 'Mostrar el visto bueno', 'data-act="show"', { state: 'off' }), 'check')}
${cell(button('error', 'Mostrar el error', 'data-act="show"', { state: 'off' }), 'error')}
${cell(button('tick', 'Marcar', 'data-act="cycle" data-states="off,rest,mixed"', { state: 'off' }), 'tick: sin, con, guion')}
${cell(button('lock', 'Abrir el candado', 'data-act="cycle" data-states="rest,open"'), 'lock')}
</div></section>

<section class="o-section" id="gestos"><h2>Gestos</h2>
<p class="o-lead">Un impulso que un spring devuelve a su sitio: no cambia el estado. Con ratón al posar el puntero, y al pulsar.</p>
<div class="o-row">
${cell(button('trash', 'Borrar'), 'trash')}
${cell(button('refresh', 'Refrescar'), 'refresh')}
${cell(button('wand', 'Generar'), 'wand')}
${cell(button('close', 'Quitar'), 'close')}
${cell(button('plus', 'Añadir'), 'plus')}
${cell(button('pencil', 'Editar'), 'pencil')}
${cell(button('arrow-left', 'Anterior'), 'arrow-left')}
${cell(button('arrow-right', 'Siguiente'), 'arrow-right')}
${cell(button('arrow-up', 'Subir'), 'arrow-up')}
${cell(button('arrow-down', 'Bajar'), 'arrow-down')}
${cell(button('login', 'Entrar'), 'login')}
${cell(button('shield', 'Verificar'), 'shield')}
</div></section>

<section class="o-section" id="quietos"><h2>Sin movimiento propio</h2>
<div class="o-row">${STILL.map((name) => cell(`<span class="o-ib" style="display:grid;place-items:center;block-size:var(--fx-control-h-md)">${svg(name)}</span>`, name)).join('')}</div>
</section>

<section class="o-section" id="tamanos"><h2>Tamaños</h2>
<p class="o-lead">Mide <code>1em</code>: a 16, 24 y 48 px.</p>
<div class="o-row">${[...LIVE, ...STILL].map((name) => `<span class="o-sizes" data-sizes="${name}"><span style="font-size:16px">${svg(name)}</span><span style="font-size:24px">${svg(name)}</span><span style="font-size:48px">${svg(name)}</span></span>`).join('')}</div>
</section>

<section class="o-section" id="carga"><h2>Treinta a la vez</h2>
<div class="o-row"><button type="button" class="fx-button" data-variant="secondary" data-size="md" id="stress"><span class="fx-button__label">Cambiar los treinta</span></button></div>
<div class="o-stress" id="thirty">${Array.from({ length: 30 }, (_, i) => `<span style="font-size:24px">${svg(['menu', 'play', 'chevron', 'sidebar', 'mic'][i % 5])}</span>`).join('')}</div>
</section>
</main>
<script>${bundle}</script>
<script>
(() => {
  const { attachIcon } = FluxusIcons;
  const handles = new Map();
  const byName = Object.fromEntries(Object.values(FluxusIcons).filter((v) => v && Array.isArray(v.parts)).map((d) => [d.name, d]));
  for (const el of document.querySelectorAll('svg[data-fx-icon]')) handles.set(el, attachIcon(el, byName[el.dataset.fxIcon]));
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const icon = b.querySelector('svg');
    if (b.dataset.toggle) b.setAttribute(b.dataset.toggle, String(b.getAttribute(b.dataset.toggle) !== 'true'));
    if (b.dataset.act === 'copy') {
      icon.dataset.state = 'done';
      clearTimeout(b.timer);
      b.timer = setTimeout(() => delete icon.dataset.state, 2000);
    }
    if (b.dataset.act === 'show') {
      if (icon.dataset.state === 'off') delete icon.dataset.state;
      else icon.dataset.state = 'off';
    }
    if (b.dataset.act === 'cycle') {
      const states = b.dataset.states.split(',');
      const next = states[(states.indexOf(icon.dataset.state ?? 'rest') + 1) % states.length];
      if (next === 'rest') delete icon.dataset.state;
      else icon.dataset.state = next;
    }
    if (b.dataset.act === 'upload' && !b.busy) {
      b.busy = true;
      icon.dataset.progress = '0';
      icon.dataset.state = 'busy';
      let p = 0;
      const step = () => {
        p = Math.min(1, p + 0.125);
        icon.dataset.progress = String(p);
        if (p < 1) return void setTimeout(step, 220);
        setTimeout(() => {
          icon.dataset.state = 'done';
          setTimeout(() => {
            delete icon.dataset.state;
            b.busy = false;
          }, 2000);
        }, 300);
      };
      setTimeout(step, 220);
    }
    if (b.id === 'stress') for (const el of document.querySelectorAll('#thirty svg')) el.dataset.state === 'on' ? delete el.dataset.state : (el.dataset.state = 'on');
  });
  window.iconsDocs = { handles, byName };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/icons.html'), page);
console.log(`docs/icons.html built (${Math.round(page.length / 1024)} kB)`);
