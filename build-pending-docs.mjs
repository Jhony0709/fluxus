// Builds docs/pending.html, self-contained: the wait that starts at the finger (SPEC §14.35).
// It builds the core first (`build-playground.mjs`). verify-pending.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
execFileSync('node', ['build-playground.mjs'], { cwd: root, stdio: 'inherit' });
const styles = readFileSync(join(root, 'packages/ui/css/styles.css'), 'utf8');
const bundle = readFileSync(join(root, 'packages/core/dist-iife/index.global.js'), 'utf8');

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · La espera</title>
<style>${styles}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
h1,h2,p{margin:0}
h1{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight)}
h2{font-size:var(--fx-type-heading-size);font-weight:var(--fx-type-heading-weight)}
.o-page{display:grid;gap:var(--fx-space-8);max-inline-size:60rem;margin:0 auto;padding:var(--fx-space-8) var(--fx-layout-gutter)}
.o-section{display:grid;gap:var(--fx-space-3)}
.o-lead{color:var(--fx-text-muted);max-inline-size:64ch}
.o-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fx-space-3)}
.o-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));gap:var(--fx-space-3)}
.o-card{display:grid;gap:var(--fx-space-1);color:inherit;text-decoration:none}
.o-hint{color:var(--fx-text-muted);font-size:var(--fx-type-label-size)}
.o-slow{display:none;color:var(--fx-text-muted);font-size:var(--fx-type-label-size)}
[data-fx-slow] .o-slow{display:block}
</style>
</head>
<body>
<main class="o-page">
<header class="o-section"><h1>La espera</h1><p class="o-lead">Lo que se pulsa y espera se llena despacio desde el punto donde se tocó, sin llegar nunca al borde por sí solo. Al llegar la respuesta se llena del todo y se va; si falló, vuelve a su punto.</p></header>

<section class="o-section"><h2>Cuánto tarda</h2>
<div class="o-row" role="group" aria-label="Cuánto tarda">
<label><input type="radio" name="ms" value="100"> 0,1 s (no se ve)</label>
<label><input type="radio" name="ms" value="1800" checked> 1,8 s</label>
<label><input type="radio" name="ms" value="4000"> 4 s (lenta)</label>
<label><input type="checkbox" id="fail"> Que falle</label>
</div></section>

<section class="o-section"><h2>Tarjetas que navegan</h2>
<div class="o-cards">
<a href="#ep-1" class="fx-card o-card" data-wait><strong>Stonehenge</strong><span class="o-hint">Je t'explique tous les mystères · 12/15</span><span class="o-slow">Tarda un poco…</span></a>
<a href="#ep-2" class="fx-card o-card" data-wait><strong>Mary Celeste</strong><span class="o-hint">Aprobación final · 13/15</span><span class="o-slow">Tarda un poco…</span></a>
</div></section>

<section class="o-section"><h2>Pestañas</h2>
<nav class="fx-segmented" aria-label="Pestañas"><ul class="fx-segmented__list" role="list" id="tabs">
<li><a href="#paso" class="fx-segmented__link" aria-current="page" data-wait data-tab>Paso actual</a></li>
<li><a href="#guion" class="fx-segmented__link" data-wait data-tab>Guion <span class="fx-segmented__count">13</span></a></li>
<li><a href="#imagenes" class="fx-segmented__link" data-wait data-tab>Imágenes <span class="fx-segmented__count">6</span></a></li>
<li><a href="#video" class="fx-segmented__link" data-wait data-tab>Vídeo</a></li>
</ul></nav></section>

<section class="o-section"><h2>Enlaces con aspecto de botón</h2>
<div class="o-row"><a href="#ejecutar" class="fx-button" data-variant="primary" data-size="md" data-wait><span class="fx-button__label">Ejecutar · ≈ 0,06 US$</span></a><a href="#ver" class="fx-button" data-variant="secondary" data-size="md" data-wait><span class="fx-button__label">Ver el guion</span></a></div>
</section>
</main>
<script>${bundle}</script>
<script>
(() => {
  const { attachPending, attachIndicator, attachPress } = Fluxus;
  const tabs = document.getElementById('tabs');
  const mark = Object.assign(document.createElement('span'), { ariaHidden: 'true' });
  mark.dataset.fxIndicator = '';
  tabs.prepend(mark);
  const indicator = attachIndicator(tabs, { indicator: mark });
  for (const el of document.querySelectorAll('[data-wait]')) attachPress(el, { scale: 0.98 });
  const pending = attachPending(document.body);
  const wait = (el) => {
    if (el.hasAttribute('data-pending')) return;
    const ms = Number(document.querySelector('[name=ms]:checked').value);
    const fail = document.getElementById('fail').checked;
    el.setAttribute('data-pending', '');
    el.setAttribute('aria-busy', 'true');
    setTimeout(() => {
      if (fail) el.setAttribute('data-fx-failed', '');
      else if (el.hasAttribute('data-tab')) {
        for (const t of tabs.querySelectorAll('[data-tab]')) t.removeAttribute('aria-current');
        el.setAttribute('aria-current', 'page');
      }
      el.removeAttribute('data-pending');
      el.removeAttribute('aria-busy');
      setTimeout(() => el.removeAttribute('data-fx-failed'), 600);
    }, ms);
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-wait]');
    if (!el) return;
    e.preventDefault();
    wait(el);
  });
  window.pendingDocs = { pending, indicator, wait };
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/pending.html'), page);
console.log(`docs/pending.html built (${Math.round(page.length / 1024)} kB)`);
