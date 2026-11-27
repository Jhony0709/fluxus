// Builds @fluxus-ui/ui and its tokens page: docs/tokens.html, self-contained.
// verify-tokens.mjs checks what this writes.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const ui = join(root, 'packages/ui');
const run = (cwd, ...args) => execFileSync('npx', args, { cwd, stdio: 'inherit' });
run(join(root, 'packages/core'), 'tsup', '--silent');
// @fluxus-ui/ui draws its icons with @fluxus-ui/icons (SPEC §14.37).
run(join(root, 'packages/icons'), 'tsup', '--silent');
// The harness of the React suites imports @fluxus-ui/react from its dist.
run(join(root, 'packages/react'), 'tsup', '--silent');
run(ui, 'tsup', '--silent');
execFileSync('node', ['scripts/build-tokens.mjs'], { cwd: ui, stdio: 'inherit' });
execFileSync('node', ['scripts/build-styles.mjs'], { cwd: ui, stdio: 'inherit' });
run(ui, 'tsup', '--config', 'tsup.docs.config.ts', '--silent');

const { CONTRAST, describeTokens, validateTheme } = await import(pathToFileURL(join(ui, 'dist/theme.js')).href);
const read = (file) => JSON.parse(readFileSync(join(ui, 'tokens', file), 'utf8'));
const base = read('base.tokens.json');
const themes = readdirSync(join(ui, 'tokens/themes'))
  .filter((file) => file.endsWith('.tokens.json'))
  .sort()
  .map((file) => read(`themes/${file}`));
const names = ['base', ...themes.map((theme) => theme.$extensions['dev.fluxus'].name)];
const { version } = JSON.parse(readFileSync(join(ui, 'package.json'), 'utf8'));
const css = readFileSync(join(ui, 'css/tokens.css'), 'utf8');
const bundle = readFileSync(join(ui, 'dist-docs/ui.global.js'), 'utf8');

const GROUPS = [
  ['Semillas', 'Lo primero que cambia una marca. Las rampas las siguen. Los valores escritos en esta página son los del tema base.', /^seed\./],
  ['Rampa neutra', 'Doce pasos. Primitivos: los componentes no los leen.', /^gray\./],
  ['Rampa de acento', 'Doce pasos que siguen a la semilla del acento.', /^accent\.\d+$/],
  ['Superficie', '', /^surface\./],
  ['Texto', '', /^text\./],
  ['Acento', '', /^accent\.[a-z]/],
  ['Borde y foco', '', /^(border|focus)\./],
  ['Estado', '', /^state\./],
  ['Radio', 'Cambia con data-fx-radius.', /^radius\./],
  ['Espacio', 'La escala y los espacios con nombre. Los segundos cambian con data-fx-density.', /^(space|pad|gap)\./],
  ['Controles', '', /^(control|target|icon)\./],
  ['Tipografía', '', /^(font|type)\./],
  ['Elevación y capas', '', /^(shadow|layer)\./],
  ['Layout', '', /^layout\./],
  ['De componente', 'El punto de ajuste local: por defecto apuntan a un token semántico.', /^(button|card|input)\./],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const all = describeTokens(base);
const row = (token) => `<tr><td><code>${token.name}</code></td><td class="t-sample">${
  token.type === 'color'
    ? `<span class="t-chip" data-fx-mode="light" style="background:var(${token.name})" title="claro"></span><span class="t-chip" data-fx-mode="dark" style="background:var(${token.name})" title="oscuro"></span>`
    : token.type === 'dimension' && !/^(layout|font|type)/.test(token.path)
      ? `<span class="t-bar" style="width:var(${token.name})"></span>`
      : ''
}</td><td><code class="t-value">${esc(token.css)}</code></td></tr>`;
const tables = GROUPS.map(([title, note, match]) => {
  const list = all.filter((token) => match.test(token.path));
  return `<section class="t-section"><h2>${title}</h2>${note ? `<p class="t-note">${note}</p>` : ''}<div class="t-scroll"><table><tbody>${list.map(row).join('')}</tbody></table></div></section>`;
}).join('\n');

const motionRows = [...css.matchAll(/(--fx-(?:duration|ease)-[a-z]+): ([^;]+);/g)]
  .map(([, name, value]) => `<tr><td><code>${name}</code></td><td class="t-sample"></td><td><code class="t-value">${esc(value)}</code></td></tr>`)
  .join('');

// Contrast of every pair of the contract, per theme and mode: what the validator checks.
const docs = [undefined, ...themes];
const pairs = CONTRAST.map(([fg, bg, min]) => {
  const cells = docs
    .map((theme) => {
      const resolved = new Map(describeTokens(base, theme).map((token) => [token.path, token]));
      return ['light', 'dark']
        .map((mode) => {
          const lum = (hex) => {
            const [r, g, b] = [1, 3, 5].map((i) => {
              const v = parseInt(hex.slice(i, i + 2), 16) / 255;
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const [hi, lo] = [lum(resolved.get(fg)[mode]), lum(resolved.get(bg)[mode])].sort((x, y) => y - x);
          return `<td>${((hi + 0.05) / (lo + 0.05)).toFixed(1)}</td>`;
        })
        .join('');
    })
    .join('');
  return `<tr><td><code>${fg}</code> sobre <code>${bg}</code></td><td>${min}</td>${cells}</tr>`;
}).join('');
for (const theme of docs) {
  const report = validateTheme(base, theme);
  if (!report.ok) throw new Error(`a theme does not pass: ${report.errors.map((issue) => issue.message).join('; ')}`);
}

const seg = (axis, options) =>
  `<div class="t-seg" role="group" aria-label="${axis[1]}" data-axis="${axis[0]}">${options
    .map(([value, label, on]) => `<button type="button" data-value="${value}"${on ? ' data-active' : ''} aria-pressed="${on ? 'true' : 'false'}">${label}</button>`)
    .join('')}</div>`;

const page = `<!DOCTYPE html>
<html lang="es" data-fx-theme="base">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>Fluxus · Tokens</title>
<style>${css}</style>
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--fx-surface-page);color:var(--fx-text);font:var(--fx-type-body-size)/var(--fx-type-body-line) var(--fx-font-sans)}
.t-shell{max-width:var(--fx-layout-content-max);margin:0 auto;padding:var(--fx-space-8) var(--fx-layout-gutter) var(--fx-space-16)}
h1{font-size:var(--fx-type-display-size);line-height:var(--fx-type-heading-line);font-weight:var(--fx-type-heading-weight);margin:0}
h2{font-size:var(--fx-type-title-size);font-weight:var(--fx-type-heading-weight);margin:0 0 var(--fx-space-2)}
p{margin:0}
code{font-family:var(--fx-font-mono);font-size:var(--fx-type-label-size)}
.t-lead{color:var(--fx-text-muted);max-width:var(--fx-layout-content-narrow);margin-top:var(--fx-space-2)}
.t-panel{position:sticky;top:0;z-index:var(--fx-layer-sticky);display:flex;flex-wrap:wrap;gap:var(--fx-space-4) var(--fx-space-6);align-items:end;margin:var(--fx-space-6) calc(var(--fx-layout-gutter)*-1) var(--fx-space-8);padding:var(--fx-space-3) var(--fx-layout-gutter);background:var(--fx-surface-page);border-bottom:1px solid var(--fx-border)}
.t-field{display:grid;gap:var(--fx-space-1)}
.t-label{font-size:var(--fx-type-caption-size);font-weight:var(--fx-type-label-weight);color:var(--fx-text-muted)}
.t-seg{position:relative;display:inline-flex;padding:2px;background:var(--fx-surface-sunken);border:1px solid var(--fx-border);border-radius:var(--fx-radius-control)}
.t-seg button{position:relative;z-index:1;height:var(--fx-control-h-sm);padding:0 var(--fx-pad-control-x);border:0;background:none;color:var(--fx-text-muted);font:inherit;font-size:var(--fx-type-label-size);font-weight:var(--fx-type-label-weight);border-radius:calc(var(--fx-radius-control) - 2px);cursor:pointer}
.t-seg button[data-active]{color:var(--fx-text)}
.t-seg [data-fx-indicator]{background:var(--fx-surface-raised);border-radius:calc(var(--fx-radius-control) - 2px);box-shadow:var(--fx-shadow-1)}
.t-seg button:focus-visible,.t-btn:focus-visible,.t-input:focus-visible{outline:var(--fx-focus-width) solid var(--fx-focus-ring);outline-offset:var(--fx-focus-offset)}
.t-hue{width:11rem;accent-color:var(--fx-accent)}
.t-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--fx-layout-grid-min),1fr));gap:var(--fx-gap-grid);margin-bottom:var(--fx-space-12)}
.t-card{display:grid;gap:var(--fx-gap-stack);align-content:start;padding:var(--fx-card-pad);background:var(--fx-card-bg);border:1px solid var(--fx-card-border);border-radius:var(--fx-card-radius);box-shadow:var(--fx-shadow-1)}
.t-card h3{margin:0;font-size:var(--fx-type-body-size);font-weight:var(--fx-type-heading-weight)}
.t-card p{color:var(--fx-text-muted)}
.t-row{display:flex;flex-wrap:wrap;gap:var(--fx-gap-inline);align-items:center}
.t-btn{position:relative;overflow:hidden;height:var(--fx-button-h);padding:0 var(--fx-pad-control-x);border:0;border-radius:var(--fx-button-radius);background:var(--fx-button-bg);color:var(--fx-button-fg);font:inherit;font-weight:var(--fx-type-label-weight);cursor:pointer}
.t-btn--quiet{background:var(--fx-accent-subtle);color:var(--fx-text-accent)}
.t-input{height:var(--fx-control-h-md);width:100%;padding:0 var(--fx-pad-control-x);background:var(--fx-input-bg);color:var(--fx-text);border:1px solid var(--fx-input-border);border-radius:var(--fx-radius-control);font:inherit}
.t-badge{display:inline-flex;align-items:center;height:1.5rem;padding:0 var(--fx-space-2);border-radius:var(--fx-radius-pill);font-size:var(--fx-type-caption-size);font-weight:var(--fx-type-label-weight)}
${['success', 'warning', 'danger', 'info'].map((s) => `.t-badge--${s}{background:var(--fx-state-${s}-subtle);color:var(--fx-state-${s}-text)}`).join('')}
.t-section{margin-bottom:var(--fx-space-10)}
.t-note{color:var(--fx-text-muted);margin-bottom:var(--fx-space-3)}
.t-scroll{overflow-x:auto;border:1px solid var(--fx-border);border-radius:var(--fx-radius-card);background:var(--fx-surface-base)}
table{width:100%;border-collapse:collapse}
td,th{padding:var(--fx-space-2) var(--fx-space-3);text-align:left;border-bottom:1px solid var(--fx-border);vertical-align:middle;white-space:nowrap}
tr:last-child td{border-bottom:0}
th{font-size:var(--fx-type-caption-size);color:var(--fx-text-muted);font-weight:var(--fx-type-label-weight)}
.t-sample{width:6rem}
.t-chip{display:inline-block;width:1.5rem;height:1.5rem;border-radius:var(--fx-radius-1);border:1px solid var(--fx-border);vertical-align:middle;margin-right:var(--fx-space-1)}
.t-bar{display:inline-block;height:.5rem;max-width:5rem;border-radius:2px;background:var(--fx-accent);vertical-align:middle}
.t-value{color:var(--fx-text-muted);white-space:normal;word-break:break-word}
</style>
</head>
<body>
<div class="t-shell">
<h1>Tokens</h1>
<p class="t-lead"><code>@fluxus-ui/ui</code> ${version}. El aspecto es un dato: cada valor de esta página es un token, y un tema solo dice en qué se diferencia de la base. Cambia el modo, el tema o el acento: los colores cruzan, nada salta.</p>
<div class="t-panel">
<div class="t-field"><span class="t-label">Modo</span>${seg(['mode', 'Modo'], [['system', 'Sistema', true], ['light', 'Claro'], ['dark', 'Oscuro']])}</div>
<div class="t-field"><span class="t-label">Tema</span>${seg(['theme', 'Tema'], names.map((name, i) => [name, name, i === 0]))}</div>
<div class="t-field"><label class="t-label" for="hue">Acento (tono)</label><div class="t-row"><input class="t-hue" id="hue" type="range" min="0" max="360" step="1" value="255" /><button class="t-btn t-btn--quiet" id="hue-reset" type="button">El del tema</button></div></div>
<div class="t-field"><span class="t-label">Radio</span>${seg(['radius', 'Radio'], [['sharp', 'Recto'], ['soft', 'Suave', true], ['round', 'Redondo']])}</div>
<div class="t-field"><span class="t-label">Densidad</span>${seg(['density', 'Densidad'], [['compact', 'Compacta'], ['comfortable', 'Cómoda', true], ['spacious', 'Amplia']])}</div>
</div>
<div class="t-grid" id="sample">
<div class="t-card" data-fx-cell="a"><h3>Acciones</h3><p>El botón lee <code>--fx-button-bg</code>, que apunta al acento.</p><div class="t-row"><button class="t-btn" type="button">Guardar</button><button class="t-btn t-btn--quiet" type="button">Cancelar</button></div></div>
<div class="t-card" data-fx-cell="b"><h3>Campo</h3><p>El borde de un control contrasta 3:1 con su fondo.</p><input class="t-input" aria-label="Campo de ejemplo" placeholder="Escribe algo" /></div>
<div class="t-card" data-fx-cell="c"><h3>Estados</h3><p>Texto sobre su fondo sutil, 4,5:1 en claro y en oscuro.</p><div class="t-row"><span class="t-badge t-badge--success">Publicado</span><span class="t-badge t-badge--warning">Pendiente</span><span class="t-badge t-badge--danger">Error</span><span class="t-badge t-badge--info">Borrador</span></div></div>
<div class="t-card" data-fx-cell="d"><h3>Densidad</h3><p>Cambia alturas y espacios, así que es un cambio de layout: lo anima el motor de células.</p></div>
</div>
${tables}
<section class="t-section"><h2>Movimiento</h2><p class="t-note">Salen de <code>@fluxus-ui/core</code> y van en un solo sentido: un tema no los cambia. Los springs no existen en CSS.</p><div class="t-scroll"><table><tbody>${motionRows}</tbody></table></div></section>
<section class="t-section"><h2>Lo que comprueba el validador</h2><p class="t-note">Contraste de cada par del contrato, por tema y modo. Un tema que no llega al mínimo no se construye.</p><div class="t-scroll"><table><thead><tr><th>Par</th><th>Mínimo</th>${names.map((name) => `<th>${name} claro</th><th>${name} oscuro</th>`).join('')}</tr></thead><tbody>${pairs}</tbody></table></div></section>
</div>
<script>${bundle}</script>
<script>
(() => {
  const root = document.documentElement;
  const { applyAppearance, attachIndicator, attachPress, createCellLayout } = FluxusUI;
  const sample = createCellLayout(document.getElementById('sample'), { scheme: 'standard', budding: false });
  const set = (group, value) => {
    for (const button of group.querySelectorAll('button')) {
      const on = button.dataset.value === value;
      button.toggleAttribute('data-active', on);
      button.setAttribute('aria-pressed', String(on));
    }
  };
  for (const group of document.querySelectorAll('.t-seg')) {
    attachIndicator(group);
    group.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      const { axis } = group.dataset;
      const { value } = button.dataset;
      set(group, value);
      // Density moves boxes: it is a layout transition. The rest only repaints.
      if (axis === 'density') void sample.to(() => root.setAttribute('data-fx-density', value));
      else void applyAppearance(root, { [axis]: value });
    });
  }
  for (const button of document.querySelectorAll('.t-btn')) attachPress(button);
  const hue = document.getElementById('hue');
  hue.addEventListener('input', () => void applyAppearance(root, { accent: { h: Number(hue.value) } }, { animate: false }));
  document.getElementById('hue-reset').addEventListener('click', () => void applyAppearance(root, { accent: null }));
})();
</script>
</body>
</html>
`;
writeFileSync(join(root, 'docs/tokens.html'), page);
console.log(`docs/tokens.html built (${(page.length / 1024).toFixed(0)} kB)`);
