// Builds docs/forms.html, self-contained: fields, inputs, textareas, selects, checkboxes and switches.
// It builds everything first (`build-atoms-docs.mjs`). verify-forms.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
execFileSync('node', ['build-atoms-docs.mjs'], { cwd: root, stdio: 'inherit' });
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
const styles = readFileSync(join(ui, 'css/styles.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');

// What the React components render, written as HTML: the icons are those of @fluxus-ui/icons (SPEC §14.37).
const { chevron, iconMarkup, tick } = await import(pathToFileURL(join(root, 'packages/icons/dist/index.js')).href);
const CHEVRON = iconMarkup(chevron);
const attrs = (list) => list.filter(Boolean).map((a) => ` ${a}`).join('');
const field = (id, label, control, { hint = '', messages = '' } = {}) =>
  `<div class="fx-field"><label class="fx-field__label" for="${id}">${label}</label>${hint ? `<div class="fx-field__hint" id="${id}-hint">${hint}</div>` : ''}${control}<div class="fx-field__messages" id="${id}-messages"><div data-fx-current="">${messages}</div></div></div>`;
const message = (text, tone = 'danger') => `<div class="fx-field__message" data-tone="${tone}">${text}</div>`;
const input = (id, { size = 'md', extra = [], d = '' } = {}) => `<input class="fx-input" data-size="${size}" id="${id}"${attrs([d && `aria-describedby="${d}"`, ...extra])} />`;
const select = (id, options, { size = 'md', extra = [] } = {}) =>
  `<span class="fx-select"><select class="fx-input" data-size="${size}" id="${id}"${attrs(extra)}>${options.map((o) => `<option>${o}</option>`).join('')}</select><span class="fx-select__chevron" aria-hidden="true">${CHEVRON}</span></span>`;
const checkbox = (id, label, { checked = false, mixed = false, disabled = false } = {}) =>
  `<label class="fx-checkbox"><input type="checkbox" class="fx-checkbox__input" id="${id}"${attrs([checked && 'checked', mixed && 'data-indeterminate=""', disabled && 'disabled'])} /><span class="fx-checkbox__box" aria-hidden="true">${iconMarkup(tick, { state: mixed ? 'mixed' : checked ? undefined : 'off' })}</span><span class="fx-checkbox__label">${label}</span></label>`;
const switchButton = (id, { on = false, size = 'md', label = '', disabled = false } = {}) =>
  `<button type="button" class="fx-switch" role="switch" aria-checked="${on}" data-size="${size}" id="${id}"${attrs([label && `aria-label="${label}"`, disabled && 'disabled'])}><span data-fx-thumb=""></span></button>`;

const keyHint = { hint: 'Para usar su salida: steps.clave.…' };
const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Formularios</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,p{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
h2{font-size:var(--fx-type-heading-size);font-weight:var(--fx-type-heading-weight)}
code{font-family:var(--fx-font-mono);font-size:.92em}
.f-page{display:grid;gap:var(--fx-space-8);max-inline-size:56rem;margin:0 auto;padding:var(--fx-space-8) var(--fx-layout-gutter)}
.f-section{display:grid;gap:var(--fx-space-4)}
.f-lead{color:var(--fx-text-muted);max-inline-size:60ch}
.f-card{display:grid;gap:var(--fx-space-4);padding:var(--fx-space-5);border:1px solid var(--fx-card-border);border-radius:var(--fx-card-radius);background:var(--fx-surface-base)}
.f-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));gap:var(--fx-space-4);align-items:start}
.f-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fx-space-4)}
.f-row>.fx-input{inline-size:12rem}
</style>
</head>
<body>
<main class="f-page">
<header class="f-section"><h1>Formularios</h1><p class="f-lead"><code>@fluxus-ui/ui</code> ${version}. Los controles son los nativos y solo pintan. Lo que se mueve lo mueve el core: la marca de una casilla y los mensajes de un campo son valores que releva <code>createSwap</code>, y el pulgar del interruptor es <code>attachSwitch</code>.</p></header>

<section class="f-section" id="fields"><h2>Campos</h2>
<div class="f-card">
${field('key', 'Clave', input('key', { d: 'key-hint', extra: ['value="guion"', 'autocomplete="off"'] }), keyHint)}
<p class="f-lead" id="below">Escribe una mayúscula o más de 20 caracteres: los mensajes entran, el campo crece y este párrafo baja con él.</p>
</div>
<div class="f-grid">
${field('name', 'Nombre', input('name', { extra: ['placeholder="Guion del episodio"'] }))}
${field('tokens', 'Máximo de tokens (opcional)', input('tokens', { size: 'sm', extra: ['type="number"', 'min="1"', 'value="1024"'] }))}
${field('scene', 'Imagen del kit', input('scene', { extra: ['list="scenes"', 'placeholder="escena-prueba"'] }) + '<datalist id="scenes"><option value="escena-prueba"></option><option value="portada"></option></datalist>')}
${field('bad', 'Repetir por cada elemento', input('bad', { d: 'bad-messages', extra: ['value="steps.escenas"', 'aria-invalid="true"'] }), { messages: message('No existe un paso con esa clave') })}
${field('ro', 'Solo lectura', input('ro', { extra: ['value="v3 activa"', 'readonly'] }))}
${field('off', 'Desactivado', input('off', { extra: ['value="Sin canal"', 'disabled'] }))}
</div>
<div class="f-row">${input('size-sm', { size: 'sm', extra: ['aria-label="Pequeño"', 'placeholder="sm"'] })}${input('size-md', { extra: ['aria-label="Mediano"', 'placeholder="md"'] })}${input('size-lg', { size: 'lg', extra: ['aria-label="Grande"', 'placeholder="lg"'] })}</div>
</section>

<section class="f-section" id="textareas"><h2>Áreas de texto</h2>
${field('prompt', 'Prompt', '<textarea class="fx-input" data-size="md" data-mono="" id="prompt" rows="4">Escribe el guion de {{ entry.title }} en tres escenas.\n\nTono: cercano.</textarea>')}
</section>

<section class="f-section" id="selects"><h2>Selección</h2>
<div class="f-grid">
${field('model', 'Modelo', select('model', ['claude-sonnet', 'claude-opus', 'claude-haiku']))}
${field('quality', 'Calidad', select('quality', ['baja', 'media', 'alta'], { size: 'sm' }))}
${field('channel', 'Canal', select('channel', ['Sin canal'], { extra: ['disabled'] }))}
${field('icon', 'Icono del invitado', `<span class="fx-select"><select class="fx-input" data-size="md" id="icon"><option value="">Sin icono (el paso «Invitado» no podrá ejecutarse)</option><option>huevo</option><option selected>barco</option><option disabled>faro (sin licencia)</option><option>piramide</option><option>reloj</option><option>mapa</option></select><span class="fx-select__chevron" aria-hidden="true">${CHEVRON}</span></span>`)}
</div>
</section>

<section class="f-section" id="checkboxes"><h2>Casillas</h2>
<div class="f-row">${checkbox('cb', 'Búsqueda web')}${checkbox('cb-on', 'Saltar entradas con episodio', { checked: true })}${checkbox('cb-mixed', 'Algunas', { mixed: true })}${checkbox('cb-off', 'Desactivada', { disabled: true })}</div>
<div style="max-inline-size:16rem">${checkbox('cb-long', 'Buscar actualidad y fechas señaladas en la web')}</div>
<fieldset class="fx-field" aria-describedby="deps-hint"><legend class="fx-field__label">Pasos de los que depende</legend><div class="fx-field__hint" id="deps-hint">Su salida estará disponible en este paso.</div><div class="f-row">${checkbox('dep-1', 'Escenas', { checked: true })}${checkbox('dep-2', 'Voz')}${checkbox('dep-3', 'Imágenes')}</div></fieldset>
</section>

<section class="f-section" id="switches"><h2>Interruptores</h2>
<div class="f-row">${switchButton('sw', { label: 'Publicar al terminar' })}${switchButton('sw-on', { on: true, label: 'Encendido' })}${switchButton('sw-sm', { size: 'sm', label: 'Pequeño' })}${switchButton('sw-off', { label: 'Desactivado', disabled: true })}<label class="fx-switch-label">${switchButton('sw-labelled')}<span>Normalización (loudnorm)</span></label></div>
</section>
</main>
<script>${bundle}</script>
<script>
(() => {
  const { attachCheckbox, attachSwitch, createSwap } = FluxusUI;
  for (const el of document.querySelectorAll('.fx-checkbox__input')) {
    if (el.hasAttribute('data-indeterminate')) el.indeterminate = true;
    attachCheckbox(el);
  }
  for (const el of document.querySelectorAll('.fx-switch')) attachSwitch(el);

  // A field checked while it is written: its messages are one value.
  const key = document.getElementById('key');
  const box = document.getElementById('key-messages');
  const current = box.querySelector('[data-fx-current]');
  const messages = createSwap(box, { direction: 'up' });
  const check = (v) => [
    !/^[a-z0-9-]*$/.test(v) && ['danger', 'Solo minúsculas, cifras y guiones'],
    v.length > 20 && ['warning', 'Más de 20 caracteres: se corta en la URL'],
  ].filter(Boolean);
  const show = () => {
    const found = check(key.value);
    const bad = found.some(([tone]) => tone === 'danger');
    if (bad) key.setAttribute('aria-invalid', 'true');
    else key.removeAttribute('aria-invalid');
    key.setAttribute('aria-describedby', found.length ? 'key-hint key-messages' : 'key-hint');
    return messages.to(() => (current.innerHTML = found.map(([tone, text]) => '<div class="fx-field__message" data-tone="' + tone + '">' + text + '</div>').join('')));
  };
  key.addEventListener('input', show);
  window.formsDocs = { show, messages };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/forms.html'), page);
console.log(`docs/forms.html built (${Math.round(page.length / 1024)} kB)`);
