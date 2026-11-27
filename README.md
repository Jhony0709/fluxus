# Fluxus

**Fluent Motion / Dynamic UI** — una librería de motion donde la interfaz no aparece ni desaparece: se transforma mediante física y trayectorias continuas.

## Paquetes

| Paquete | Estado | Descripción |
|---|---|---|
| `@fluxus-ui/core` | ✅ v0.12 | Core en TypeScript puro, cero dependencias, opera sobre el DOM |
| `@fluxus-ui/react` | ✅ v0.12 | Hooks y componentes (`'use client'`) |
| `@fluxus-ui/ui` | 🚧 v0.18 | Capa de interfaz. Hoy: tokens con temas como datos (`docs/tokens.html`); layouts configurables por usuario (`docs/layout.html`); navegación: barra lateral plegable, cabecera, barra inferior, pestañas y migas (`docs/navigation.html`); átomos: botones, insignias, indicador de carga y progreso (`docs/atoms.html`); formularios: campos, selección, casillas e interruptores (`docs/forms.html`); y lo que se abre: tooltip, menú, diálogo y desplegable (`docs/overlays.html`). El resto, en camino (SPEC §14) |
| `@fluxus-ui/vue` | 🔜 | Directivas y componentes |
| `@fluxus-ui/svelte` | 🔜 | Actions y transitions |

## Los tres recursos del MVP

```ts
import { createMorph, staggerIn, attachPress } from '@fluxus-ui/core';

// 1) Morph de contenedor — la tarjeta se estira y transforma su contenido
const morph = createMorph(container, { spring: 'smooth' });
await morph.to(() => container.replaceChildren(newContent));

// 2) Entradas y salidas escalonadas — nada aparece ni desaparece de golpe
staggerIn(list.children, { delayStep: 70 });
await staggerOut(list.children, { delayStep: 40 }); // cascada inversa, luego reemplaza el DOM

// 3) Press feedback + ripple — scale 0.97 con retorno spring y halo desde el click
const press = attachPress(button, { spring: 'snappy' });
```

## Documentación

`docs/index.html` enseña cada recurso en vivo, con cuándo usarlo, el código y sus opciones. Ábrela en el navegador (es autocontenida); se regenera con `node build-docs.mjs`.

## Valores y controles

```ts
import { createSwap, createCounter, attachSwitch, attachIndicator, attachMenu, attachDialog } from '@fluxus-ui/core';

createSwap(statusEl).to('En curso');            // un valor releva al anterior
createCounter(viewsEl, { value: 1284 }).set(1321); // las cifras ruedan
attachSwitch(button);                           // el pulgar viaja con peso; el estado es aria-checked
attachIndicator(tablist);                       // la marca se desliza a la pestaña activa
attachMenu(trigger, panel);                     // el panel nace de su botón
attachDialog(trigger, dialogEl);                // un <dialog> modal que crece desde lo que lo abrió
```

```tsx
import { Swap, Counter, Switch, useIndicator, useMenu } from '@fluxus-ui/react';

<Swap direction="up">{status}</Swap>
<Counter value={views} />
<Switch checked={on} onChange={setOn} className="switch" aria-label="Subtítulos" />
```

Solo pagas lo que importas: un control suelto pesa entre 2 y 3,5 kB (min+gzip) y el layout por células 14,7 kB. Ver SPEC.md §10.

## Layout por células

El layout es un dato; al cambiarlo, las células viajan, se dividen o se fusionan. Dividir, fusionar y añadir una caja es líquido: la caja nueva brota como una gota, por un cuello que se afina y se rompe, y después se infla (mitosis). La membrana es un trazado SVG por color, sin filtros: dibuja también el borde y la sombra de las tarjetas. El contenido se coloca desde el primer fotograma como va a quedar: el texto no cambia de líneas mientras su tarjeta cambia de tamaño.

```tsx
import { Cells, Cell, FluxusLayout } from '@fluxus-ui/react';

<Cells className="grid">
  {panels.map((p) => (
    <Cell key={p.id} id={p.id} from={p.from} className="card">…</Cell>
  ))}
</Cells>

// o desde un documento de layout
<FluxusLayout layout={doc} render={(cell) => views[cell.slot]} cellClassName="card" />
```

`id` da identidad y `from` procedencia: una célula nueva con `from="a"` nace de `a` (división); con `from={['a', 'b']}` es la fusión de ambas; sin `from` nace de su vecina más cercana. Ver SPEC.md §8.

Dentro de una célula, lo que lleva nombre conserva su identidad: viaja y cambia de tamaño desde donde estaba en vez de disolverse, aunque el contenido cambie de estructura o de pantalla.

```tsx
import { Cell, Part } from '@fluxus-ui/react';

<Cell id={ep.id} className="card">
  <Part id="icon" className="icon" />
  <Part id="title" as="h3">{ep.title}</Part>
  <p>{ep.text}</p>
</Cell>
```

Sin React basta el atributo: `<h3 data-fx-part="title">`.

Si el elemento pasa a otra célula (la selección que cambia de tarjeta, el título que hereda la célula que nace de otra), vuela de una a otra por encima de las tarjetas.

## Transiciones entre pantallas

Con el mismo contenedor en un layout que sobrevive a la navegación, cambiar de pantalla es cambiar de layout: la siguiente se carga primero y, cuando llega, sus bloques hacen morph, nacen de los de la pantalla actual o entran, y los que sobran salen en cascada. Volver atrás es el movimiento inverso.

```tsx
'use client';
export function ScreenStage({ children }: { children: ReactNode }) {
  usePathname();
  return <Cells className="stage" budding={false} stagger={35} appear>{children}</Cells>;
}
```

`examples/next-screens` es una app de Next.js que lo comprueba fotograma a fotograma sobre una navegación real (`npm install && npm run build && node verify.mjs`). Ver SPEC.md §9.

## Carga por niveles

El motor de las células es más de la mitad de la librería. Las entradas por subruta lo dejan para después del primer pintado:

```tsx
// Server component: no envía JavaScript al cliente
import { Cell, Part, Bone } from '@fluxus-ui/react/markup';

// Client component: el motor se descarga al montar el primer <Cells>
import { Cells, Skeleton, preloadCells } from '@fluxus-ui/react/lazy';
import { usePress, Swap } from '@fluxus-ui/react/base';
```

| Entrada | Qué trae |
|---|---|
| `@fluxus-ui/core` · `@fluxus-ui/react` | Todo. |
| `@fluxus-ui/core/base` · `@fluxus-ui/react/base` | Todo menos las células. |
| `@fluxus-ui/core/cells` | `createCellLayout`, para `import()`. |
| `@fluxus-ui/react/lazy` | Las células con el motor en diferido. |
| `@fluxus-ui/react/markup` | `Cell`, `Part` y `Bone` sin `'use client'`. |

Una página con células baja de 16,2 kB a 3,1 kB de primera carga, con 13,7 kB después (min+gzip, sin React). En Next.js, importa `Cell` y `Part` desde `/markup` en los server components: desde `@fluxus-ui/react` Next envía al cliente todos los hooks y controles. Con `/lazy`, un cambio declarativo anterior a la llegada del motor no se anima; `layoutTo` espera.

## Esqueletos

El esqueleto de una pantalla es otro layout con los mismos bloques y huesos donde irán los valores. Llega como una transición y el contenido sale de él.

```tsx
// app/episodios/[id]/loading.tsx, dentro del escenario
'use client';
import { useParams } from 'next/navigation';
import { Skeleton } from '@fluxus-ui/react';
import { Bone, Cell, Part } from '@fluxus-ui/react/markup';

export default function Loading() {
  const { id } = useParams<{ id: string }>();
  return (
    <Skeleton>
      <Cell id={id} className="card" aria-busy="true">
        <Part id="title" as="h3"><Bone width="30%" /></Part>
        <p><Bone lines={2} /></p>
      </Cell>
    </Skeleton>
  );
}
```

`<Skeleton>` hace latir los huesos como una sola ola y entrega el layout cuando React sustituye la pantalla de carga, también en un `Suspense` que se resuelve sin que `<Cells>` renderice. Fuera de un `<Cells>`, `useSkeleton()`; sin React, `attachSkeleton(root)`. Dentro de un bloque que sigue en pantalla, un valor suelto se releva con `<Swap>{valor ?? <Bone inline width="5em" />}</Swap>`.

## Desarrollo

```bash
pnpm install
pnpm build                  # compila @fluxus-ui/core y @fluxus-ui/react (ESM + CJS + tipos)
pnpm typecheck
node build-playground.mjs   # genera playground/index.html
node verify.mjs             # morph, stagger y press
node verify-exit.mjs        # salidas
node verify-nowaapi.mjs     # sin Web Animations API
node verify-cells.mjs       # layout por células
node build-docs.mjs         # genera docs/index.html
node verify-components.mjs  # valores, controles y esqueletos, sobre la página de documentación
cd examples/next-screens && npm i && npm run build && node verify.mjs && node sizes.mjs   # pantallas, motor en diferido y esqueletos en Next.js
```

Los scripts `verify-*` necesitan Playwright (`playwright` o `@playwright/test`) y un Chromium; con `PW_CHROMIUM=/ruta/al/binario` se elige el navegador.

El playground vive en `playground/index.html` (autocontenido, ábrelo en el navegador).

Ver [SPEC.md](./SPEC.md) para la filosofía de motion, los tokens y el roadmap.
