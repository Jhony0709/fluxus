# Fluxus — Spec de diseño v0.1

> Librería de motion orientada a UI y contenido. Las interfaces no aparecen ni desaparecen: se transforman mediante física y trayectorias continuas. Inspirada en Fluent 2 Motion y en el estilo "Dynamic UI".

## 1. Filosofía de motion

Cuatro principios rigen cada animación de Fluxus:

1. **Continuidad** — Ningún elemento aparece o desaparece de golpe. Todo cambio de estado se expresa como una transformación del estado anterior (morph, fade cruzado, desplazamiento). El usuario nunca pierde el hilo espacial.
2. **Física, no keyframes** — Las animaciones interactivas usan springs (masa-rigidez-amortiguación), de modo que son interrumpibles a mitad de vuelo: si el estado cambia mientras una animación corre, la nueva animación hereda la velocidad actual y no hay saltos.
3. **Jerarquía temporal** — El contenido llega en cascada (stagger) para guiar la mirada y reducir carga cognitiva. El contenedor se transforma primero; el contenido lo sigue.
4. **Respeto al usuario** — `prefers-reduced-motion` degrada toda animación a fades breves u opacidad instantánea. El motion nunca bloquea la interacción.

## 2. Tokens de animación

Estilo Fluent 2: pocas duraciones y curvas con nombre, reutilizadas en toda la librería.

### Duraciones (ms)

| Token | Valor | Uso |
|---|---|---|
| `duration.fast` | 150 | Micro-interacciones (press, hover) |
| `duration.normal` | 250 | Fades, entradas individuales |
| `duration.gentle` | 350 | Morph de contenedores medianos |
| `duration.slow` | 500 | Transformaciones grandes de layout |

### Curvas (easing)

| Token | Valor | Uso |
|---|---|---|
| `easing.decelerate` | `cubic-bezier(0.2, 0, 0, 1)` | Entradas — el elemento llega y frena |
| `easing.accelerate` | `cubic-bezier(0.9, 0.1, 1, 0.2)` | Salidas — el elemento se va rápido |
| `easing.standard` | `cubic-bezier(0.8, 0, 0.2, 1)` | Movimientos punto a punto |

### Springs (presets físicos)

| Token | stiffness | damping | mass | Carácter |
|---|---|---|---|---|
| `spring.smooth` | 170 | 26 | 1 | Crítico, sin rebote — morphs de layout |
| `spring.snappy` | 300 | 24 | 1 | Rápido con overshoot sutil — press feedback |
| `spring.bouncy` | 210 | 14 | 1 | Rebote visible — énfasis, celebración |

## 3. Arquitectura

```
fluxus/
├─ packages/
│  ├─ core/        @fluxus-ui/core     — TS puro, cero dependencias, opera sobre DOM
│  ├─ react/       @fluxus-ui/react    — (futuro) hooks + componentes
│  ├─ vue/         @fluxus-ui/vue      — (futuro) directivas + componentes
│  └─ svelte/      @fluxus-ui/svelte   — (futuro) actions + transitions
└─ playground/     demo interactiva (vite, sin framework)
```

**Motor híbrido:**

- **WAAPI** (`element.animate`) para propiedades composited simples — opacity y transform de trayectoria fija. Corre off-main-thread cuando el navegador puede.
- **Spring engine propio en rAF** para todo lo interactivo o interrumpible: morphing de tamaño, overshoot de press, cualquier animación cuyo destino puede cambiar en vuelo. Un solo loop rAF global comparte tick entre todas las springs activas (semi-implicit Euler, reposo cuando velocidad y desplazamiento caen bajo umbral).

Regla de decisión: si la animación puede ser interrumpida o su destino es dinámico → spring/rAF; si es fire-and-forget → WAAPI.

## 4. API pública del core (v0.1)

```ts
// Tokens
import { tokens } from '@fluxus-ui/core';

// 1) Morph de contenedor
const morph = createMorph(containerEl, { spring: 'smooth' });
await morph.to(() => {
  // mutación del DOM que cambia el contenido/tamaño
  containerEl.replaceChildren(newContent);
});
// mide antes/después, anima width/height con spring,
// crossfade del contenido saliente/entrante

// 2) Entradas y salidas escalonadas
staggerIn(listEl.children, {
  delayStep: 70,        // ms entre elementos (50–100 recomendado)
  fromY: 12,            // px de desplazamiento inicial
  duration: 250,
  easing: 'decelerate',
});
await staggerOut(listEl.children, {
  delayStep: 40,        // las salidas son más rápidas
  toY: 10,              // se van hacia abajo mientras se desvanecen
  order: 'reverse',     // el último en llegar es el primero en irse
});
// los elementos quedan a opacity 0 (inline) para removerlos sin flash

// 3) Press feedback + ripple
const press = attachPress(buttonEl, {
  scale: 0.97,
  spring: 'snappy',     // retorno con overshoot
  ripple: true,         // halo desde el punto exacto del click
});
press.destroy();

// Primitiva de bajo nivel
const s = spring({ from: 0, to: 1, ...tokens.spring.smooth,
  onUpdate: v => {…}, onRest: () => {…} });
s.retarget(newTo); // interrumpible: conserva la velocidad
```

Decisiones de API: funciones pequeñas y componibles (no un objeto dios), cada `attach*` devuelve un handle con `destroy()`, todo acepta tokens por nombre o valores custom, y `prefers-reduced-motion` se respeta por defecto (desactivable explícitamente con `respectReducedMotion: false`).

## 5. Los tres recursos del MVP

### 5.1 Morph de contenedor (Layout Morphing)
Técnica: variante de FLIP para tamaño. (1) Medir rect actual → (2) aplicar la mutación de DOM → (3) medir rect final → (4) fijar el tamaño inicial con `width/height` explícitos y animar hacia el final con `spring.smooth` → (5) al reposar, limpiar estilos inline. En paralelo, el contenido anterior **sale con trayectoria** (snapshot en overlay: fade-out + `translateY(exitY)`, por defecto −8 px, `accelerate`) y los hijos nuevos **entran en cascada** (fade-in + `translateY(enterY→0)`, por defecto 10 px, con `staggerChildren` de 40 ms entre hijos directos). `overflow: hidden` durante el morph. Principio: toda transición tiene entrada Y salida — nada aparece ni desaparece de golpe.

### 5.2 Entradas y salidas escalonadas (Staggered Entrance/Exit)
Entrada (`staggerIn`): WAAPI por elemento, `opacity 0→1` + `translateY(12px→0)`, `duration.normal`, `easing.decelerate`, delay incremental de `delayStep` (por defecto 70 ms), `fill: backwards` para evitar flash del estado final antes del delay. Salida (`staggerOut`): espejo de la entrada pero más rápida (`duration.fast`, `delayStep` 40 ms), `easing.accelerate`, orden inverso por defecto (el último en entrar es el primero en salir) y estado final persistido como estilos inline (`opacity: 0`) para que el caller reemplace el DOM sin flash. Orden configurable en ambas.

### 5.3 Press feedback + ripple
Pointer down → spring a `scale(0.97)`; pointer up/leave → spring de retorno `snappy` (overshoot natural de la física, sin keyframe artificial). Ripple: elemento posicionado en las coordenadas exactas del pointer, radial-gradient expandiéndose vía WAAPI (`scale 0→cubierta total`, `opacity 0.25→0`), eliminado al terminar. Funciona con teclado (Enter/Space → ripple desde el centro).

## 6. Roadmap

- **v0.1 (MVP, ahora):** `@fluxus-ui/core` con morph + stagger + press/ripple, tokens, playground.
- **v0.1.1 (hecho):** exit animations de primera clase — `staggerOut()` y salida con trayectoria + entrada en cascada dentro del morph.
- **v0.2 (hecho, 2026-11-12):** layout por células — `createCellLayout` (mover, redimensionar, dividir, fusionar, entrar, salir), documento de layout como dato y bindings de React (`<Cells>`, `<Cell>`, `<FluxusLayout>`, `useCellLayout`). `@fluxus-ui/react` existe desde v0.1 (`useMorph`, `useStagger`, `usePress`). Ver §8.
- **v0.3 (hecho, 2026-11-12):** mitosis líquida — membrana con filtro goo para divisiones y fusiones (pinzamiento, cuello que se rompe, asentamiento elástico), contenido que se disuelve y condensa con desenfoque, gemación (una caja nueva nace de su vecina) y reanudación de la transición ante renders ajenos. Ver §8.4.
- **v0.4 (hecho, 2026-11-12):** gemación en lágrima — la célula nueva sale como un bulbo pequeño por un cuello que se afina y se rompe junto a ella, saltan gotitas por la ranura, el bulbo se infla y la cola de la madre se recoge; aplastar y estirar al asentarse; contenido con inercia; `clock()` para la fase de tensión. Referencia estudiada en `docs/investigacion-motion-2026-11.md`.
- **v0.5 (hecho, 2026-11-12):** membrana vectorial — las envolturas las dibuja un trazado SVG por color en vez de bloques bajo un filtro: cuello con curvas reales, borde y sombra dibujados durante la mitosis, puente entre gotas que se funden, y ningún filtro. Corrige el parpadeo de envolturas en tarjetas con `transition` propia y disuelve la membrana de una transición interrumpida. Medición en §8.8.
- **v0.6 (hecho, 2026-11-12):** transiciones entre pantallas — un escenario que sobrevive a la navegación: la pantalla siguiente se carga primero y, en el commit que la trae, sus bloques hacen morph, nacen de los de la pantalla actual o entran, y los que sobran salen en cascada. Procedencia simétrica (lo que nació de una célula vuelve a ella), relevo de contenido hijo a hijo, compensación del scroll y entrada inicial (`appear`). Ver §9.
- **v0.7 (hecho, 2026-11-12):** contenido compuesto en destino — el texto de una célula que cambia de ancho ya no cambia de líneas en vuelo: se fija a su ancho final desde el primer fotograma, su layout viejo se disuelve en su sitio y el nuevo condensa, y los hermanos que eso desplaza se deslizan. Los fantasmas de contenido son rígidos. En una fusión, la heredera que ya existía se dibuja sobre toda su caja. Ver §8.4.
- **v0.8 (hecho, 2026-11-12):** elementos internos con identidad — lo que lleva nombre dentro de una célula (`data-fx-part`, `<Part>`) viaja y cambia de tamaño desde donde estaba, en el mismo nodo o en otro con otra estructura; el texto crece con su tipografía; los hijos sin nombre de un nodo que cambia por dentro se deslizan desde donde estaban y los que no existían condensan; un cambio que solo ocurre dentro de una célula también es una transición. Una transición interrumpida conserva el impulso en vez de rebotar. Ver §8.4.
- **v0.9 (hecho, 2026-11-13):** vuelo entre células — un elemento con nombre que en el layout nuevo está en otra célula vuela de una a otra por encima de las tarjetas, sin que ninguna lo recorte; se empareja por procedencia (`from`) o porque el nombre es único. Las células que salen solas lo hacen por debajo de las que se quedan. Una transición solo se reanuda si el interior de cada célula va al mismo sitio, y un elemento con nombre conserva su impulso al interrumpirla. Ver §8.4.
- **v0.10 (hecho, 2026-11-13):** valores y controles — `createSwap` (un valor releva al anterior, con dirección; también iconos), `createCounter` (cifras que ruedan), `attachSwitch` (interruptor con peso), `attachIndicator` (la marca del elemento activo se desliza) y `attachMenu` (un panel que nace de su disparador), con sus componentes y hooks de React. Página de documentación con todo en vivo (`docs/index.html`). Ver §10.
- **v0.11 (hecho, 2026-11-13):** esquemas `expressive` y `standard` para las divisiones y gancho `onSnap`; `attachDialog` (un modal que nace de lo que lo abrió, sobre `<dialog>` nativo); submenús, búsqueda al teclear y colocación lateral en `attachMenu`; el interruptor se arrastra y se lanza. El movimiento de «nacer de una caja» pasa a un módulo compartido (`reveal.ts`). Ver §8.5 y §10.
- **v0.12 (hecho, 2026-11-13):** carga por niveles — entradas por subruta (`@fluxus-ui/core/base`, `@fluxus-ui/core/cells`, `@fluxus-ui/react/base`, `@fluxus-ui/react/lazy`, `@fluxus-ui/react/markup`) para que el motor de las células llegue después del primer pintado y los server components no envíen JavaScript; y esqueletos como layout — `attachSkeleton`, `<Bone>`, `<Skeleton>` y `useSkeleton`: el esqueleto llega como una transición y el contenido sale de él, también cuando lo sustituye un `Suspense` o un `loading.tsx`. Ver §11 y §12.
- **v0.13 (hecho, 2026-11-14):** regiones — un `<Cells>` dentro de una célula anima lo suyo y la identidad es de la página: una célula pasa de una región a otra, o al escenario, viajando; scroll de cualquier antepasado compensado; cambios de ancho sin render animados (`followWidth`); y `data-fx-version` / `<Cell version>` para relevar el contenido de un mismo nodo. Ver §13.
- **v0.14 (hecho, 2026-11-20):** tokens — paquete `@fluxus-ui/ui` con el contrato, la fuente en formato DTCG, el generador de `tokens.css`, tema base y tema OAF, densidad y radio como variantes, validador (contraste, objetivo táctil, tipografía y membrana) y `applyAppearance` para que cambiar de modo, tema, acento o radio se vea en vez de saltar. Página `docs/tokens.html`. Ver §14.3 y §14.13.
- **v0.15, primera mitad (hecho, 2026-11-20):** el core para el layout configurable — una transición del contenedor arrastra a las regiones que lleva dentro, `layoutTransaction` para un cambio que alcanza a varios contenedores, esquema por transición, y prueba de células `sticky` y `fixed`. Ver §14.14.
- **v0.15, segunda mitad (hecho, 2026-11-20):** layout configurable — `LayoutConfig` con `parseLayoutConfig` y `resolveLayout`, `layout.css` con los cinco armazones, las cinco rejillas y las primitivas `Stack`, `Cluster` y `Split`, `applyLayout`, y para React `LayoutProvider`, `AppShell` y `Grid`. Página `docs/layout.html`. Dos arreglos más en el core: células ancladas al borde lejano y cambios de ancho que alcanzan a contenedores anidados. Ver §14.15.
- **v0.16 (hecho, 2026-11-20; social-studio la usa desde ese día, §14.18):** navegación — un `Nav` que toma la forma del armazón (`NavRail`, `TopBar`, `BottomBar`), `NavItem`, `NavCollapseButton`, `Tabs`, `Breadcrumbs`, enlace de salto en `AppShell`, `attachNav` y `attachTabs` sin framework, y `styles.css`. En el core, el aviso `fluxus:measure` para que la marca de un indicador viaje con su elemento. Página `docs/navigation.html`. Ver §14.16.
- **Core, adelantado de la v0.18 (hecho, 2026-11-20):** el menú se abre en la capa superior (`topLayer`): ningún contenedor lo recorta y sigue a su disparador. Ver §14.17.
- **v0.17, primera mitad (hecha, 2026-11-21):** acciones e indicadores — `Button`, `IconButton`, `Icon` con `createIcons`, `Badge`, `Spinner`, `Progress` y `attachProgress` sin framework; página `docs/atoms.html`. Ver §14.19.
- **v0.17, segunda mitad (hecha, 2026-11-21):** formularios — `Field`, `Input`, `Textarea`, `Select` nativo, `Checkbox` y `Switch` con aspecto, y `attachCheckbox` sin framework; página `docs/forms.html`. Ver §14.20.
- **Criterio de la v0.17 (cumplido, 2026-11-21):** el editor de workflow de social-studio usa solo estos campos. Ver §14.21.
- **Insignia «punto» (hecha, 2026-11-21):** `Badge` con `look="dot"`; el panel usa ya el `Button` y el `Badge` de Fluxus. Ver §14.22.
- **v0.18, core del tooltip (hecho, 2026-11-21):** `attachTooltip` y `useTooltip`, nacidos de lo que explican y en la capa superior. Ver §14.23.
- **v0.18, primera mitad (hecha, 2026-11-21):** lo que se abre — `Tooltip`, `Menu` con `MenuItem` y `MenuSeparator`, `Dialog`, `Disclosure`, y `attachDisclosure` sin framework; página `docs/overlays.html`. Ver §14.24.
- **Core, el diálogo es el botón (hecho, 2026-11-21):** transformación de contenedor en vez de revelado. Ver §14.25.
- **v0.18, segunda mitad, lo que muestra contenido (hecho, 2026-11-21):** `Card`, `LinkCard`, `EmptyState`, `DataList` y `DataRow`; página `docs/content.html`. Ver §14.26.
- **Core, el tooltip que brota (hecho, 2026-11-21):** el tooltip sale del borde del botón y se queda unido a él por un cuello. Es el efecto por defecto desde el mismo día; el revelado queda como `revealEffect`. Ver §14.27.
- **v0.18, lo que quedaba (hecho, 2026-11-21):** `Toast` (`createToaster`, `ToastProvider`, `useToast`) y las plantillas `ListDetail` y `ThreePanel`; página `docs/templates.html`. Ver §14.28.
- **`Segmented` y `MorphPanel` (hecho, 2026-11-21):** las dos piezas que el panel tenía y Fluxus no. Ver §14.29.
- **Criterio de la v0.18 (cumplido, 2026-11-21):** `apps/web/components/ui` de social-studio ya no existe. Ver §14.30.
- **Iconos vivos (hechos, 2026-11-22):** `@fluxus-ui/icons`, veinte iconos como datos y un motor que los lleva de un estado a otro. Ver §14.36.
- **Todos los iconos, de `@fluxus-ui/icons` (hecho, 2026-11-22):** `@fluxus-ui/icons` 0.2.0, con once iconos más (31), y `@fluxus-ui/ui` dibuja los suyos con el paquete. Ver §14.37.
- **El hover de un botón, encima de su superficie (hecho, 2026-11-22):** un primario con degradado ya no parpadea. Ver §14.38.
- **`ConfirmButton` (hecho, 2026-11-22):** el botón que pide confirmación se divide como una célula; tiene una excepción de peso de 768 B. Ver §14.39 y §14.41.
- **Core, el contenido pierde el foco también sin membrana (hecho, 2026-11-22):** una división o una fusión con una envoltura que no se vierte (un degradado) desenfoca y condensa su texto como las demás. Ver §14.40.
- **Presupuesto: excepciones con nombre (decidido, 2026-11-22):** cómo se concede una excepción sin tocar los 512 B; `ConfirmButton` optimizado de 954 a 747 B. Ver §14.41.
- **Lo básico, primera tanda (hecho, 2026-11-22):** `RadioGroup`, `Message`, `Avatar` y `FileDrop`, y el panel deja sus formularios a mano. Ver §14.42.
- **Lo básico, segunda tanda (hecho, 2026-11-23):** `Tag`, `DescriptionList`, `Stat` y `Steps`, y el panel deja sus fichas, listas de propiedades, cifras y pasos a mano. Ver §14.43.
- **`Select` y `Checkbox`, revisados (hecho, 2026-11-23):** la lista del select es de Fluxus donde el navegador lo permite, y la casilla se alinea con la primera línea y responde al puntero. Ver §14.44.
- **Tercera tanda, `Combobox` (hecho, 2026-11-23):** un campo que filtra una lista mientras se escribe; el icono del invitado de social-studio lo usa. Ver §14.45.
- **Tercera tanda, `Slider` (hecho, 2026-11-23):** un deslizador dibujado sobre el nativo; los números del editor de workflow con un recorrido corto lo usan. Ver §14.46.
- **Tercera tanda, `DatePicker` (hecho, 2026-11-23):** un calendario en la capa superior, de día o de semana; la agenda de social-studio lo usa para saltar de semana. Ver §14.47.
- **Tercera tanda, `DataTable` (hecho, 2026-11-23):** una tabla de columnas ordenables cuyas filas viajan al reordenarse; «Episodios» de social-studio gana la vista «Tabla». Ver §14.48.
- **`DatePicker` con fechas marcadas (hecho, 2026-11-27):** el calendario subraya los días, o las semanas, que tienen algo; la agenda de social-studio marca las semanas con publicaciones previstas. Ver §14.49.
- **Publicados en npm (2026-11-27):** `@fluxus-ui/core` 0.13.0, `react` 0.13.0, `icons` 0.2.0, `ui` 0.18.0 y `native` 0.1.0, instalados desde el registro y probados en un proyecto web y en una app de Expo. Ver §16.3.
- **Listos para publicar (hecho, 2026-11-27):** licencia MIT, README por paquete, el generador de temas como comando `fluxus-native-theme` y `native` compilado con builder-bob. Los cinco, empaquetados e instalados fuera del monorepo, funcionan en un proyecto web y en una app de Expo. Ver §16.2.
- **El scope `@fluxus-ui` (hecho, 2026-11-27):** los cinco paquetes se renombran porque `@fluxus` es de otra cuenta en npm; con ello, `repository`, `publishConfig` y dos rangos corregidos. Ver §16.1.
- **Fluxus para React Native, tres deudas (hecho, 2026-11-27; sin ver en un teléfono):** la espera que falla se ve, un tema puede llevar tokens de su app bajo `app.` (cambia el motor de temas, sin cambiar el CSS de la web), y las piezas viejas pasan a `role` y `aria-*`. Ver §15.9.
- **Fluxus para React Native, el movimiento de los componentes, tanda B (hecho, 2026-11-28; sin ver en un teléfono; `native` 0.3.0, sin publicar):** el botón confirma con un visto o se sacude, los controles se dibujan y ceden, los avisos y las burbujas dibujan su marca, llega `Success` y la háptica por registro en `@fluxus-ui/native/haptics`. Ver §15.14.
- **Fluxus para React Native, iconos vivos, tanda A2 (hecho, 2026-11-28; sin revisar por un diseñador; `icons` 0.3.0, sin publicar):** los 21 iconos que pide ALBA, 52 en total, y `fluxus-icons-png` para la barra de pestañas nativa. Ver §15.13.
- **Fluxus para React Native, iconos vivos, tanda A1 (hecho, 2026-11-28; sin ver en un teléfono; `native` 0.3.0 e `icons` 0.3.0, sin publicar):** los iconos de `@fluxus-ui/icons` se mueven en native con el motor de la web, en el hilo de la interfaz, y toman el estado, el color y la pulsación del control en el que están. Ver §15.12.
- **Fluxus para React Native, cuatro peticiones de la app de ALBA (hecho, 2026-11-27; sin ver en un teléfono; `native` 0.2.0, sin publicar):** `Screen` da su `ScrollView`, y llegan `Link`, `Bubble`, `AudioPlayer` y la entrada `@fluxus-ui/native/audio`. `Link` espera la promesa de su pulsación. Ver §15.10 y §15.11.
- **Fluxus para React Native, catálogo competitivo, tanda 3 (hecho, 2026-11-27; sin ver en un teléfono):** lo que se abre encima: `BottomSheet`, `Dialog`, `ConfirmDialog`, `Menu`, `Popover`, `Select`, `Disclosure` y `Accordion`. Con esto están las 18 piezas comunes. Ver §15.8.
- **Fluxus para React Native, catálogo competitivo, tanda 2 (hecho, 2026-11-27; sin ver en un teléfono):** los formularios: `Checkbox`, `Switch`, `RadioGroup`, `Slider`, `TextArea` y `SearchField`. `Select` pasa a la tanda 3. Ver §15.7.
- **Fluxus para React Native, la espera y el relevo (hecho, 2026-11-27; Jhonny lo vio):** lo pulsado que espera se llena desde el dedo, y el contenido que cambia se disuelve y condensa, con desenfoque. Ver §15.6.
- **Fluxus para React Native, catálogo competitivo, tanda 1 (hecho, 2026-11-27; Jhonny la dio por buena):** las prácticas de hoy que se adoptan, y la base de cualquier pantalla: `Icon`, `Screen`, `Stack`, `Row`, `Divider`, `Spinner`, `Skeleton`, `ListItem`, `EmptyState`, `Avatar`, `Toast`, `Tabs` y la contraseña de `TextField`. Ver §15.5.
- **Fluxus para React Native, fase 4, primera parte (hecho, 2026-11-27; sin ver en un teléfono):** lo que llega, se va y se mueve no salta; la letra propia de la app; el anillo de foco del botón. Ver §15.4.
- **Fluxus para React Native, fase 2 (hecho, 2026-11-27; Jhonny verificó el ejemplo):** el resto del catálogo mínimo, el tema propio de una app y una app de ejemplo con Expo. Ver §15.3.
- **Fluxus para React Native, fase 1 (hecho, 2026-11-27):** `@fluxus-ui/native`: los tokens para nativo desde la misma fuente, el tema, el movimiento, `Text` y `Button`. Ver §15.
- **La espera (hecha, 2026-11-22):** `attachPending`, lo pulsado que espera se llena desde el dedo. Ver §14.35.
- **Pendiente de v0.12, fuera del código:** medición en móvil real y en Safari/Firefox (hacen falta los dispositivos) y publicación en npm. **El scope `@fluxus` está ocupado** (comprobado el 2026-11-27 con `npm search`: `@fluxus/sdk`, `@fluxus/http` y `@fluxus/constants`, del usuario `garyhe`): hay que elegir otro nombre. La guía, con el estado de cada paquete, está en el documento «Publicar Fluxus en npm» del proyecto.
- **v0.13:** gestos (drag con física de lanzamiento), scroll-driven animations; `@fluxus-ui/vue`.
- **v1.0:** docs site con playground embebido, presets temáticos (Fluent, iOS-like, Material-like).

## 7. Restricciones técnicas

Cero dependencias en runtime del core; bundle objetivo < 6 kB min+gzip para v0.1; solo se animan propiedades composited (transform, opacity) salvo en morph, donde width/height son inevitables y se mitigan con `contain: layout` cuando aplica; TypeScript estricto; ESM + CJS vía tsup.

## 8. Layout por células (v0.2 – v0.9)

### 8.1 Tesis

Las librerías de motion animan componentes que el desarrollador anota uno a uno. Fluxus anima **el cambio de layout**: si la interfaz se arma a partir de una descripción de layout (un documento de datos), el layout anterior y el nuevo son comparables y la coreografía es una función determinista de su diferencia. El contenedor se comporta como un tejido: sus hijos directos son **células** que viajan, cambian de tamaño, se dividen y se fusionan sobre un único spring compartido.

### 8.2 Contrato de identidad

Sin identidad no hay continuidad: para animar A dividiéndose en B y C el motor tiene que saber que B y C vienen de A.

| Dato | Atributo DOM | Significado |
|---|---|---|
| `id` | `data-fx-cell` | Identidad estable de la célula entre layouts. Sin `id`, la célula se reconoce mientras sobreviva su nodo. |
| `from` | `data-fx-from` | Procedencia: ids separados por espacios. Un id = la célula nace de esa (división); varios = es la fusión de ellas. |
| nombre | `data-fx-part` | Identidad de un elemento **dentro** de una célula, a cualquier profundidad. El nombre es único dentro de la célula (si se repite vale el primero) y puede repetirse en células distintas: `title` en cada tarjeta. Si en el layout nuevo el nombre ya no está en su célula y aparece en otra, es el mismo elemento que se ha mudado (ver 8.4). |

`from` solo se consulta cuando la célula es nueva o cuando alguno de sus orígenes desaparece; puede quedarse en los datos para siempre.

### 8.3 Vocabulario de operaciones

| Situación entre el layout anterior y el nuevo | Operación | Qué se ve |
|---|---|---|
| Mismo `id`, otro rectángulo | mover / redimensionar | La célula viaja a su sitio; su contenido refluye de verdad |
| `id` nuevo con `from` de una célula existente | división (mitosis) | Una hija continúa como cuerpo de la madre y se retira; cada una de las demás sale como un bulbo pequeño unido por un cuello que se afina y se rompe junto a ella; después el bulbo se infla hasta ser la célula. El contenido de la madre se desenfoca y el de las hijas condensa |
| `id` nuevo sin `from`, con una vecina que ya estaba | gemación | Lo mismo con la madre intacta: la caja nueva brota de la hermana más cercana (la anterior; si no hay, la siguiente). Se desactiva con `budding: false` |
| `id` nuevo con `from` de varias | fusión | Los orígenes viajan a su parte de la heredera y se funden como dos gotas; su contenido se desenfoca y el de la heredera condensa |
| `id` que desaparece y alguien lo nombra en `from` | absorción | Su fantasma viaja hacia la unión de sus herederas mientras se disuelve |
| `id` que desaparece y había nacido (`from`) de una célula que sigue | reabsorción | La procedencia vale en los dos sentidos: vuelve a su origen y se funde con él, como una fusión |
| Mismo `id` en otro nodo (otra pantalla, o un render que recrea los nodos) | relevo | La envoltura viaja como si fuera la misma célula; de lo que contenía, los hijos que son iguales en los dos nodos se quedan, los demás se disuelven y los nuevos condensan |
| Elemento con nombre que sigue en su célula | viaje | Va desde donde estaba hasta donde está y cambia de tamaño por el camino; no se disuelve. Si cambió de texto o de saltos de línea, además hace fundido entre el viejo y el nuevo |
| Elemento con nombre que pasa a otra célula | vuelo | Una copia suya cruza de una célula a otra por encima de todas, sin que ninguna la recorte, y al llegar es el elemento |
| Hijo sin nombre de un nodo que cambia por dentro | deslizamiento | Parte de donde estaba y llega a su sitio; si no existía, condensa |
| `id` nuevo sin `from` y sin vecinas previas | entrada | Fade + deslizamiento corto en su sitio |
| `id` que desaparece sin heredera | salida | Su fantasma se aleja y se disuelve |

### 8.4 Técnica

FLIP sobre geometría real. `snapshot()` mide el rectángulo de cada célula justo antes de la mutación; `play()` mide después, clasifica y anima. Durante la transición el contenedor se convierte en escenario (alto y ancho fijados e interpolados) y cada célula se posiciona en absoluto con `left/top/width/height` interpolados por un único spring (`smooth`).

- **Membrana líquida** (divisiones y fusiones, `liquid: true` por defecto): las envolturas de las células implicadas no las pinta cada célula sino una capa detrás de ellas (`data-fx-membrane`) con un `<svg>` y **un `<path>` por color**. Cada pieza (cuerpo, bulbo, cuello, cola, gotita, puente) es una función del instante que devuelve datos de trazado, así que la coreografía es determinista y se puede reanudar. Todos los subtrazados giran en el mismo sentido y se rellenan con `nonzero`: el relleno es la unión exacta, sin costuras. No hay filtros.
- **Borde y sombra**. El trazado se construye sobre la caja de relleno (la envoltura menos su borde) y lleva un trazo del doble del ancho del borde pintado **antes** que el relleno (`paint-order: stroke`): lo que queda a la vista es un anillo del ancho del borde alrededor de la unión, también en el cuello. Si el borde es translúcido, un segundo `<path>` con los mismos datos lo respalda con el color de la envoltura, para que el tono sea el mismo que tendrá la tarjeta en reposo. La sombra la proyectan elementos vacíos con el `box-shadow` calculado de cada envoltura, colocados bajo el SVG. Los colores se usan tal como los calcula el navegador (`rgb()`, `oklch()`, `color()`…).
- **Gemación en dos tiempos**. *Tensión* (reloj exacto de 380 ms con ease-in-out, `clock()`): el cuerpo se recoge un instante y se retira el 85 % de su camino para liberar al brote; el brote es un disco pequeño (22 % del lado menor de la célula, entre 12 y 34 px) que recorre el 70 % de su trayecto. Primero asoma del cuerpo como una protuberancia con los flancos redondeados; al alejarse, entre ambos queda un **cuello**: dos cúbicas por lado, tangentes al contorno del cuerpo y al del disco, cuya cintura se cierra sobre el eje, más cerca del brote, hasta tocarse. *Liberación* (spring `liquid`): el disco se infla hasta el rectángulo final, estirado en el eje del viaje y con un aplastamiento al rebasar; del cuello quedan dos puntas, la cola de la madre y la del brote, que se recogen; cuatro gotitas salen del punto de rotura a lo largo de la ranura que se abre entre las dos células, el único sitio donde se ven una vez inflado el brote. Ningún lado se deforma más de 10 px, para que una tarjeta grande ceda igual de poco que una gota pequeña.
- **Fusión**: las partes se redondean a mitad de camino y entre cada par crece un puente, un hilo a media altura que sale tangente de sus extremos y engorda hasta rellenar la muesca entre sus esquinas. En reposo no hay puente: aparece con el movimiento.
- **Relevo sin salto**: al terminar se quita la capa y se devuelven las envolturas en el mismo fotograma, con las transiciones CSS de la célula todavía desactivadas; así una tarjeta con `transition` en sus colores no reaparece desde transparente.
- **El aspecto también es continuo**: la membrana dibuja cada célula con el aspecto de destino (el del nodo que queda). Si la célula de origen se veía distinta en el instante de la foto (pulsada, con hover, otra tarjeta), el trazado arranca con aquel color de fondo y de borde y pasa al nuevo en 250 ms. Y si al terminar la envoltura real ya no coincide con lo dibujado (su estado cambió en vuelo, o es translúcida y su borde no se dibujó), hace un fundido de 150 ms desde lo dibujado.
- **Inercia del contenido**: los hijos de una célula que viaja van hasta 12 px por detrás de su envoltura (retraso de 70 ms, propiedad CSS `translate`, que no pisa el `transform` de `attachPress`).
- **Contenido**: el de una célula que se divide o se funde se disuelve con `blur` y opacidad; el de las recién nacidas condensa desde el desenfoque en el instante de la rotura.
- **Contenido compuesto en destino** (`pinContent`, por defecto sí). La envoltura cambia de tamaño con geometría real, pero el texto no puede acompañarla de forma continua: entre dos anchos sus saltos de línea cambian de golpe. Así que el contenido se coloca desde el primer fotograma como va a quedar y la envoltura lo descubre:
  - Al arrancar se compara, hijo a hijo, lo que la célula tenía (un clon al tamaño viejo, que enseña el layout viejo) con lo que tiene ahora. Sirve igual si el nodo es el mismo o si es otro con el mismo `id`.
  - Un hijo se **releva** si es otro, o si es el mismo texto con otros saltos de línea (cambia su ancho y ocupa más de una línea): se fija a su ancho final (`width`, `min-width` y `max-width` con el valor calculado), su versión vieja se disuelve donde estaba y la nueva condensa.
  - Un hijo que no cambia **se desliza**: si fijar a sus hermanos lo movió, parte de donde lo tenía el layout viejo y llega a su sitio con el progreso de la transición.
  - Lo demás sigue al layout vivo, que ya es continuo: una fila con un elemento a cada lado se abre o se cierra con la tarjeta.
  - Una célula nueva no tiene layout viejo: todo su texto se fija a su ancho final y el brote, al inflarse, lo descubre.
  - Mientras lleva contenido más ancho que ella, la célula recorta (`overflow: clip`) si no recortaba ya.
- **Elementos con identidad** (v0.8). El relevo compara por posición, y eso no basta para lo que el ojo sigue: el título, el icono, la etiqueta de estado. Lo que lleva nombre (`data-fx-part`) no se releva: es el mismo elemento antes y después.
  - `snapshot()` mide cada elemento con nombre respecto a su célula: su caja y, si solo contiene texto, la extensión de ese texto y el tamaño de su tipografía. Tal como se ve en ese instante, también a mitad de otro vuelo.
  - Al arrancar se busca por nombre en el contenido nuevo de la misma célula, sea el mismo nodo (cambió una clase) u otro con otra estructura (otra pantalla). Puede haber cambiado de padre y de profundidad.
  - **Viaja** con las propiedades CSS `translate` y `scale`, sobre su propio `transform-origin`, desde donde estaba y con el tamaño que tenía. Una caja (un icono) escala hasta su caja nueva; el **texto** con las mismas palabras y las mismas líneas escala desde la extensión **medida** que tenía, anclado donde empezaba. Hasta v0.12 escalaba por la razón entre tamaños de tipografía, y eso falla con las fuentes de sistema: San Francisco (macOS, iOS) espacia las letras distinto a cada tamaño, así que un título de 16 px no es una copia reducida del de 28 px y arrancaba 2,6 px más estrecho de lo que era (lo vio la suite en macOS; en Linux la fuente es lineal y no se veía). La razón de tipografías se usa ya solo para decidir si es la misma imagen —mismo alto con un 20 % de margen, mismo ancho para ese alto con un 15 %— y para el texto que cambia de palabras, que no tiene extensión vieja con la que casar. El playground y el ejemplo de Next llevan un `letter-spacing` distinto por tamaño para que la suite cubra el caso en cualquier sistema.
  - Si a su tamaño viejo no ocuparía lo que ocupaba (otros saltos de línea) o dice otra cosa, no es la misma imagen: su versión vieja se disuelve donde estaba y la nueva condensa mientras viaja.
  - Se excluye del relevo de sus antecesores: del hijo que lo contiene condensa todo menos él. Lo que lo lleva se fija a su ancho final, y él también si es hijo directo, para que el layout que mide sea el definitivo.
  - Entre nodos distintos los hijos se emparejan primero por nombre y después por posición entre los que no lo tienen: insertar un elemento con nombre ya no descoloca a los demás.
- **De una célula a otra** (v0.9). Un nombre que una célula tenía y ya no tiene, y que otra tiene y no tenía, es un elemento que se ha mudado.
  - **A quién le toca**. Primero entre células unidas por procedencia: la que nace de otra (`from`, o gemación), la que es fusión de varias, la que vuelve a su origen. Si dos orígenes tenían el nombre, vale el primero. Después, un nombre que perdió una sola célula y ganó una sola: no hay duda de a quién pertenece. Lo que no encaja en ninguna de las dos reglas es nuevo y entra con su célula.
  - **Por dónde va**. Dentro de su célula nueva estaría fuera de la caja durante casi todo el camino, y una tarjeta con `overflow: hidden` lo cortaría. Así que vuela una **copia**: un clon de la célula de destino, a su tamaño final, sin recorte, invisible salvo el elemento, colocado encima de todo y pegado a la célula. El elemento de verdad espera oculto (`visibility`) y aparece en el fotograma en que la copia se retira, en el mismo sitio.
  - **Lo que deja atrás**. Su versión vieja se quita de las copias de su célula antigua (no se disuelve mientras vuela), salvo que cambie de texto o de saltos de línea: entonces se disuelve allí y la copia condensa en vuelo.
  - **Interrumpido en el aire**, parte de donde iba la copia y sigue volando mientras no esté del todo dentro de su célula.
- **Dentro del mismo nodo** (v0.8). `snapshot()` guarda también dónde estaba cada hijo directo de cada célula. Si la célula sigue siendo el mismo nodo y un hijo ya no está donde estaba (creció el de arriba, cambió una clase), **se desliza** desde allí; el que no existía o no ocupaba sitio **condensa**. Y si lo único que cambió está dentro de una célula cuya caja no se movió, eso también arranca una transición: antes no se animaba nada.
- **Fantasmas rígidos**: el contenido que se disuelve mientras viaja (el de una célula relevada, absorbida o reabsorbida) conserva el tamaño que tenía, y con él sus líneas; se recorta a la célula que lo lleva y arrastra la misma inercia que el contenido que lo sustituye.
- **Reanudación**: si entre `snapshot()` y `play()` no cambió nada del layout (un render ajeno del padre), la transición en curso se reanuda en el mismo punto en vez de reiniciarse. «Nada» incluye el interior: cada célula guarda dónde acaban sus hijos y sus elementos con nombre, y solo se reanuda si siguen yendo ahí (hasta v0.8 bastaba con que las cajas coincidieran, y un cambio interior a mitad de vuelo se quedaba sin animar).
- **Por qué no `transform: scale`**: escalar deforma el texto y obliga a contra-escalar el contenido. Con geometría real la envoltura tiene en cada fotograma el tamaño que dice tener, y su contenido se coloca con el layout real del navegador. El coste es layout por fotograma, asumible para las pocas zonas de un layout (y menor desde v0.7, porque el texto fijado no se vuelve a partir en cada fotograma).
- **Por qué `left/top` y no `translate`**: `transform` queda libre para `attachPress`, que lo usa en la misma célula.
- **Células que se van**: se muestra un clon del nodo que salió del documento (fantasma, `data-fx-ghost`, `inert`), nunca el nodo original. La que sale sola (`data-fx-ghost="under"`) se coloca al principio del contenedor, debajo de la membrana y de las células que se quedan: la tarjeta que crece le pasa por encima. Las que se funden con otra y el contenido que se disuelve siguen encima.
- **Interrupción**: un `snapshot()` a mitad de vuelo captura la posición animada y devuelve el DOM a flujo normal antes de que nada lo mute. El spring nuevo hereda el impulso: la velocidad que llevaba cada célula, en píxeles por segundo y por lado, se proyecta sobre el movimiento nuevo. Hacia el mismo destino sigue a la misma velocidad; hacia el contrario frena y da la vuelta (hasta v0.7 rebotaba al instante, a varias veces la velocidad que llevaba). Desde v0.9 los elementos con nombre aportan su propio impulso, así que uno que vuela solo entre dos células quietas también frena y gira. La membrana de la transición cortada se disuelve en 150 ms sobre las envolturas ya devueltas: solo se ve irse el cuello.
- **Cascada**: con `stagger` las células que salen solas lo hacen escalonadas, primero las que ocupan el sitio al que va otra célula y después el resto, de la última a la primera; el arranque de la última nunca se retrasa más de 120 ms, porque las salidas son rápidas. Las que entran solas lo hacen de la primera a la última, y la última nunca arranca más de 300 ms después de la primera, sean las que sean.
- **Scroll**: si la página se desplazó entre `snapshot()` y `play()` (una navegación la devuelve arriba), cada célula parte de donde estaba en pantalla, no de donde estaba en el contenedor.
- **Solo se escribe lo que cambia**: una célula que ni se mueve ni cambia de tamaño se coloca una vez; el tamaño del contenedor se escribe por fotograma solo si cambia; el trazado no se reasigna si es idéntico al anterior; un fotograma con un valor no finito conserva el último trazado válido.
- **Al reposar** se restauran todos los estilos inline que el motor tocó (incluida la colocación de grid); solo `position: relative` del contenedor se conserva hasta `destroy()`.
- `prefers-reduced-motion`: el layout cambia sin escenario; las células nuevas hacen un fundido corto. Sin WAAPI la geometría se anima igual (rAF) y se omiten fundidos y fantasmas.

### 8.5 API

```ts
// Core
const layout = createCellLayout(container, { spring: 'smooth' });
await layout.to(() => renderNewLayout());   // snapshot → mutación → play
layout.snapshot(); /* … el framework muta el DOM … */ layout.play();

// El layout como dato
const doc: LayoutDoc = {
  columns: 3, gap: 12,
  cells: [
    { id: 'agenda', slot: 'agenda' },
    { id: 'guion-texto', from: 'guion', slot: 'guion' },   // división de «guion»
    { id: 'guion-voz', from: 'guion', slot: 'voz' },
    { id: 'render', slot: 'render', col: 1, span: 3 },
  ],
};
layoutContainerStyle(doc); layoutCellStyle(cell); layoutCellAttrs(cell);
```

```tsx
// React — declarativo: cualquier render que cambie las células se anima
<Cells className="grid">
  {panels.map((p) => <Cell key={p.id} id={p.id} from={p.from}>…</Cell>)}
</Cells>

// React — la interfaz se arma desde el documento
<FluxusLayout layout={doc} render={(cell) => views[cell.slot]} cellClassName="card" />

// React — imperativo
const { ref, layoutTo } = useCellLayout();
layoutTo(() => setPanels(next));

// React — elementos con identidad dentro de una célula
<Cell id={ep.id}>
  <Part id="icon" className="icon" />
  <Part id="title" as="h3">{ep.title}</Part>
</Cell>
```

`<Part>` solo pone `data-fx-part`; en HTML a mano basta el atributo. Por defecto es un `<span>`.

`<Cells>` usa un límite de clase (`getSnapshotBeforeUpdate`) para medir en el único instante en que React aún no ha mutado el DOM; por eso no necesita `flushSync` ni llamadas imperativas.

Opciones que más cambian el carácter (todas en `createCellLayout` y como props de `<Cells>`): `scheme` (`'expressive'`, por defecto: cuello de 380 ms, gotitas, rebote al asentarse y spring `liquid`; `'standard'`: la misma división con el cuello en 220 ms, sin gotitas ni rebote y con spring `smooth`, para interfaces donde ocurre a menudo), `onSnap` (se llama en el instante en que se rompe un cuello), `liquid` (membrana, por defecto sí), `budding` (una célula nueva sin `from` brota de su vecina, por defecto sí), `stagger` (ms entre células que entran o salen solas, por defecto 0), `pinContent` (contenido compuesto en destino y deslizamiento de los hijos, por defecto sí), `partAttr` (el atributo de los elementos con nombre, por defecto `data-fx-part`) y, solo en React, `appear` (las células entran en cascada al montar). `<Cells>` reparte sus props con una lista comprobada en compilación: una opción nueva del motor que no esté en ella no compila.

### 8.6 Límites conocidos (v0.9)

1. Las células son los **hijos directos** del contenedor; no hay células anidadas coordinadas. Los nodos de texto sueltos del contenedor no se gestionan.
2. `<Cells>` reacciona a los renders de su padre. Una célula que cambia de tamaño por estado interno, sin que el padre renderice, no se anima.
3. La mutación debe ser síncrona para que una interrupción sea continua; con una mutación asíncrona a mitad de vuelo las células vuelven a flujo mientras se espera.
4. La membrana necesita envolturas con color de fondo liso: con fondo transparente, degradado o imagen esa familia cae al modo sin membrana (rectángulos que viajan). Con fondo translúcido hay membrana pero sin borde hasta el final. Se lee el borde y el radio superiores: bordes o radios distintos por lado se aproximan.
5. La entrada inicial al montar es opcional: `appear` en `<Cells>` (React); en el core sigue siendo `staggerIn`.
6. Una interrupción real (otro cambio de layout a mitad de una mitosis) corta la coreografía: el cuello se disuelve y las células siguen su viaje con sus envolturas normales.
7. Los fantasmas son clones: un `<canvas>` o un vídeo se ven vacíos mientras se disuelven.
8. Las gotitas tienen el color de las células y solo caben en la ranura entre ellas.
9. Todas las familias de una transición se pinzan a la vez; no hay escalonado entre ellas.
10. Mientras dura una transición el contenedor tiene hijos extra (al principio las células que salen solas y la capa de la membrana; al final los demás fantasmas y las copias que vuelan elementos): un CSS que seleccione células con `:first-child`, `:last-child` o `:nth-child()` cambia de destinatario durante ese tiempo. Selecciona por clase o por `[data-fx-cell]`.
11. El cuello no proyecta sombra; el cuerpo y el brote sí.
12. El relevo compara por posición los hijos que no tienen nombre: si se inserta uno sin nombre al principio, los siguientes cuentan como distintos y se relevan. Para que un elemento conserve su identidad aunque cambie de sitio hay que dársela con `data-fx-part`.
13. En una fusión con heredera nueva, entre partes de alturas distintas el contorno es escalonado hasta que terminan de unirse. Con una heredera que ya existía no: se dibuja sobre toda su caja.
14. Solo se fija el texto que está en una caja propia. El texto suelto de la célula y los hijos `inline` siguen al layout vivo y pueden cambiar de línea en vuelo; el texto suelto que cambia sale con fundido, pero el nuevo aparece sin él.
15. Mientras lleva contenido fijado, la célula recorta lo que sobresalga de ella: un anillo de foco o una sombra de un hijo pegado al borde se cortan durante el vuelo.
16. Una célula con más de 40 hijos se trata como una lista: su contenido sigue al layout vivo.
17. Si se interrumpe una transición, el layout viejo de la siguiente es el de ese instante sin fijar: el texto puede cambiar de líneas una vez, en el corte.
18. Componer el contenido cuesta al arrancar, no por fotograma: un clon por célula que cambia de ancho (ver §8.8).
19. Entre células, un elemento con nombre solo vuela si se sabe de quién es: por procedencia o porque el nombre es único entre lo que se perdió y lo que apareció. Si el mismo nombre desaparece de dos células y aparece en otras dos, sin procedencia entre ellas, no se sabe cuál es cuál: cada uno es nuevo en su sitio. Y a la inversa: dos células sin relación que pierden y ganan el mismo nombre quedan unidas por él; el nombre es una decisión.
20. Los caminos son rectos y cada elemento va por el suyo: dos elementos con nombre que intercambian posiciones se cruzan en vuelo, uno por encima del otro (en la demo, el título pasa sobre el icono al destacar la tarjeta). Y un título que encoge parte más grande que el hueco que le deja el layout nuevo: durante unos fotogramas pisa lo que condensa debajo de él.
21. En el **mismo nodo** no queda nada de lo viejo que enseñar: un elemento que cambia de texto solo condensa el nuevo (sin fundido desde el viejo), un hijo que desaparece lo hace de golpe y un texto que cambia de saltos de línea sin que cambie el ancho de la célula los cambia de golpe. Entre nodos distintos sí hay fundido.
22. Una caja con nombre que cambia de proporciones se estira en vuelo, con lo que contenga. El texto no: escala uniforme.
23. Un elemento con nombre usa las propiedades CSS `translate` y `scale` mientras viaja; si las usa por su cuenta, se pisan durante ese tiempo. `transform` queda libre.
24. Un `inline` de una sola línea se convierte en `inline-block` mientras viaja; uno que ocupa varias líneas no es una caja y se queda con sus líneas.
25. Un cambio de texto que no mueve ni cambia de tamaño nada (un dígito por otro del mismo ancho) no arranca una transición: es materia del vocabulario de cambios de valor (v0.9).
26. Medir elementos con nombre cuesta en cada render del contenedor, haya transición o no (ver §8.8): pensado para unos pocos por célula, no para cada fila de una tabla.
27. Con `pinContent: false` los hijos no se deslizan ni condensan dentro del mismo nodo; los elementos con nombre viajan igual.
28. La copia que vuela un elemento es un clon de toda la célula de destino: cuesta lo que cueste clonarla, una vez por transición. Sus `id` se repiten en el documento mientras dura, y un estilo que dependa de la posición entre hermanos (`:nth-child`) puede colocar el elemento de la copia distinto que el de verdad.
29. La copia no la recorta su célula, pero sí un antecesor **dentro** de ella que recorte (un envoltorio con `overflow: hidden`).
30. La copia no lleva la inercia del contenido: mientras su célula viaja, va pegada a la envoltura y el resto del contenido unos píxeles por detrás.
31. Un elemento con nombre que desaparece de su célula arranca una transición aunque no haya llegado a ninguna otra: no se ve nada, pero las células pasan ese tiempo en `position: absolute`.

### 8.7 Verificación

`node build-playground.mjs && node verify-cells.mjs` (62 comprobaciones en Chromium: mitosis con membrana, cuello como curva, borde y sombra sin filtro, fusión, gemación, reordenación con inercia, interrupción, salida, reduced-motion, sin WAAPI, un relevo fotograma a fotograma con tarjetas que animan sus propios colores, y un cambio de columnas en el que el párrafo de cada tarjeta pasa de una línea a dos: ninguna cambia de altura en vuelo, lo primero que se ve es el layout viejo disolviéndose en su sitio, y la fila de botones que no cambia se desliza; y, para los elementos con nombre, una tarjeta que cambia por dentro sin cambiar de ancho —icono, título y etiqueta parten de donde estaban y llegan sin salto, el párrafo se desliza—, la misma tarjeta enviada de vuelta a mitad de vuelo, que frena y gira, y la tarjeta abriéndose en otro nodo con otra estructura, donde el icono sigue, el título crece desde su tamaño de letra y la etiqueta que cambia de texto hace fundido; y un elemento que pasa de una tarjeta a otra, las dos con `overflow: hidden`: desde el primer fotograma se ve una sola copia, donde estaba, cruza sin salto por encima de las dos, aterriza en el elemento y, devuelto a mitad de vuelo, frena y gira). Los bindings de React se comprobaron con React 19 en StrictMode (52 comprobaciones, incluidos `<Part>` en un nodo que React vuelve a renderizar y en otro que monta de nuevo, un elemento que React pinta en otra célula, el título que hereda la fusión de dos células y el que vuelve a la primera al separarlas, un padre que renderiza cada 50 ms durante una división, y los mismos nodos cambiando de ancho, también bajo renders continuos: solo se releva el párrafo, el pie se desliza y los fantasmas no se acumulan). Casos límite revisados a mano en cámara lenta: sin borde ni radio, fondo translúcido, `oklch()`, píldora, columna, brote en diagonal, degradado, colores distintos entre madre y brote, fusión vertical y de tres, células de 34 px, contenedor con scroll y borde grueso.

### 8.8 Medición (v0.4 → v0.5)

Mismo guion en las dos versiones (dividir, añadir dos veces, dividir, fusionar, fusionar todo), Chromium headless con CPU ralentizada ×4, mediana de 3 pasadas. **Es raster por software, sin GPU: sirve para comparar las dos versiones entre sí, no como cifra de un dispositivo real.**

| | v0.4 (filtro) | v0.5 (trazado) |
|---|---|---|
| Fotogramas producidos en el mismo tiempo | 290 | 486 |
| Intervalo entre fotogramas, p95 | 66,7 ms | 16,8 ms |
| Fotogramas de más de 25 ms | 153 | 21 |
| Raster total | 7,28 s | 3,57 s |
| Hilo principal por fotograma | 6,9 ms | 5,7 ms |
| `@fluxus-ui/core` min+gzip | 9,17 kB | 11,08 kB |

La reordenación sin membrana ya iba a 16,8 ms de p95 con la CPU ×4 (2 fotogramas largos de 356), así que no se añadió la ruta de `translate` con capa propia: no hacía falta y cambia el antialiasing del texto en algunas plataformas. `snapshot()` + `play()` sin cambios cuesta 0,24 ms con 24 células, así que tampoco se cachean las envolturas: una caché daría colores obsoletos tras un cambio de tema.

**Contenido compuesto en destino (v0.7).** Arrancar una transición de 24 tarjetas cuyo párrafo cambia de líneas cuesta 7,3 ms con `pinContent` y 2,0 ms sin él (sin ralentizar; 4,7 ms si ninguna necesita relevo). Es coste de arranque, una vez: un clon por tarjeta para ver su layout viejo. Con el guion de siempre y la CPU ×4, el peor fotograma de cada paso es el mismo que en v0.6 (33 ms, mediana de 5 pasadas) y el p95 sigue en 16,8 ms; el layout total baja de 279 a 242 ms porque el texto fijado no se vuelve a partir. El core pasa de 11,94 a 13,20 kB.

**Elementos con identidad (v0.8).** Lo que se añade se paga sobre todo en `snapshot()`, que corre en cada render del contenedor. 24 tarjetas con 3 hijos cada una, sin ralentizar, mediana:

| | v0.7 | v0.8 sin nombres | v0.8 con 72 elementos con nombre |
|---|---|---|---|
| `snapshot()` + `play()` sin cambios | 0,2 ms | 0,4 ms | 0,8 ms |
| Arrancar con 24 párrafos que cambian de líneas | ~7 ms | ~7,5 ms | ~9 ms |
| Arrancar un cambio de tamaño de letra en las 24 | 1,6 ms (el interior no se animaba) | 2,3 ms | 4 ms |

Con el guion de siempre y la CPU ×4 el peor fotograma de cada paso no cambia (33 ms; 50 ms en la fusión total, igual que en v0.7). El core pasa de 13,26 a 15,25 kB.

**Vuelo entre células (v0.9).** Las mismas tres medidas quedan dentro del ruido de v0.8 (0,4–0,5 ms y 0,8–0,9 ms sin cambios; arranques entre 0 y 1 ms más): emparejar solo trabaja cuando alguna célula perdió un nombre, y guardar el destino interior de cada célula es una lectura más por hijo al arrancar. Lo que sí cuesta es cada vuelo: un clon de la célula de destino. El core pasa de 15,25 a 16,78 kB.

## 9. Transiciones entre pantallas (v0.6)

### 9.1 Principio

**Primero se carga, después se transforma.** Al pulsar un enlace la pantalla actual se queda entera y el elemento pulsado indica que está cargando. Cuando la pantalla siguiente está lista, un único movimiento lleva de una a otra. No hay pantalla vacía entre las dos ni indicador de carga a pantalla completa.

Una pantalla es un layout y navegar es cambiar de layout sobre un **escenario** que no se desmonta. Vale el contrato de §8.2, sin nada nuevo que aprender:

| Bloque | Qué hace al navegar |
|---|---|
| Mismo `id` en las dos pantallas | Morph: viaja y cambia de tamaño; su contenido hace el relevo |
| Nuevo, con `from` de un bloque de la pantalla anterior | Nace de él (mitosis): pulsas una tarjeta y la pantalla siguiente brota de esa tarjeta |
| Solo en la anterior, nacido de uno que sigue | Vuelve a su origen: al retroceder, lo que brotó de la tarjeta se recoge en ella |
| Solo en la anterior | Sale, en cascada |
| Solo en la nueva | Entra, en cascada |

La coreografía depende solo de los dos layouts, así que ir y volver son simétricos sin código adicional.

### 9.2 Receta (Next.js App Router)

El escenario es `<Cells>` en un **layout**, no en un template ni en la página. Las páginas devuelven sus bloques sueltos (un fragmento de `<Cell>`), que quedan como hijos directos del escenario.

```tsx
// components/ScreenStage.tsx
'use client';
export function ScreenStage({ children }: { children: ReactNode }) {
  usePathname(); // cambia en el mismo commit que la página: ese render deja medir justo antes
  return (
    <Cells className="stage" budding={false} stagger={35} fadeInDelay={120} appear>
      {children}
    </Cells>
  );
}

// app/(panel)/layout.tsx
<ScreenStage>{children}</ScreenStage>

// app/(panel)/episodios/[id]/page.tsx
<>
  <Cell id={ep.id}>…</Cell>                 {/* la misma tarjeta del tablero */}
  <Cell id="guion" from={ep.id}>…</Cell>    {/* nace de ella */}
</>
```

- `budding={false}`: en una pantalla solo nace de otro bloque el que lo declara con `from`.
- `appear`: la primera pantalla entra en cascada al montar. El HTML del servidor llega con `data-fx="pre"`; hace falta la regla `[data-fx='pre'] > * { opacity: 0 }` para que no destelle antes de hidratar.
- El enlace navega dentro de `startTransition` y expone `data-pending` mientras dura: `start(() => router.push(href))`.
- Sin `loading.tsx` por encima del escenario: con uno, Next sustituye la pantalla por el fallback en el acto y el principio de 9.1 se pierde.

No depende de la View Transitions API: es la misma geometría real y los mismos springs de §8.

### 9.3 Lo comprobado

`examples/next-screens` es una app de Next 15.5.28 con React 19 y la estructura de un panel real (layout dinámico, template, escenario en un layout anidado, páginas que tardan 300–400 ms en responder). `npm install && npm run build && node verify.mjs` arranca el servidor de producción y revisa cada fotograma (31 comprobaciones); `MODE=dev node verify.mjs` hace lo mismo contra `next dev`, con StrictMode. Solo se ha probado en Chromium:

- Mientras el servidor responde, la pantalla está entera y el enlace marca `data-pending`.
- La transición arranca en el mismo commit que trae la página, con cada célula donde estaba.
- Next no inserta nodos entre el layout y los bloques de la página, y un template por encima no se vuelve a montar al navegar en segmentos más profundos.
- La tarjeta pulsada se convierte en la cabecera de la pantalla y de ella brotan tres paneles; el resto sale en cascada, por debajo de ella.
- El borde de «cargando» de la tarjeta pulsada pasa al borde de la tarjeta nueva sin cambio brusco de color.
- El párrafo de la tarjeta (dos líneas) y el de la pantalla (una) se relevan al arrancar: mientras la tarjeta crece no cambia de altura.
- El título de la tarjeta es un `<Part>`: en la pantalla siguiente es más grande, y llega creciendo desde donde estaba, sin disolverse.
- Con el botón atrás del navegador los paneles se funden de vuelta en la tarjeta.
- Con la página desplazada 260 px, la célula parte de donde estaba en pantalla.
- Entre pantallas hermanas un bloque viaja, otro se divide y otro vuelve a su origen.
- Una navegación a mitad de otra termina limpia.
- Un escenario con `appear` llega oculto del servidor y entra al montar.
- Con `prefers-reduced-motion` la pantalla cambia sin escenario.

### 9.4 Límites conocidos

1. ~~Solo los bloques de **primer nivel** del escenario son células.~~ Resuelto en la v0.13 con regiones (§13). Hasta entonces: solo los bloques de primer nivel del escenario son células. Un elemento anidado (una tarjeta dentro de una rejilla) no se comparte entre pantallas como célula: para que lo haga, la rejilla tiene que ser el escenario. Lo que sí puede seguir es un elemento con nombre (`<Part>`) dentro de un bloque que está en las dos pantallas.
2. El escenario vive en un layout: dos zonas con layouts raíz distintos (acceso y panel, por ejemplo) no comparten escenario y entre ellas la transición es salir y entrar.
3. ~~Se compensa el scroll de la ventana, no el de un contenedor con scroll propio.~~ Desde la v0.13 se compensa el de cualquier antepasado (§13).
4. Si la respuesta tarda, la pantalla espera sin más señal que el enlace pendiente, salvo que la ruta tenga un `loading.tsx` con `<Skeleton>` (v0.12, §12): entonces el esqueleto llega enseguida como layout intermedio y la pantalla sale de él.
5. `budding` desactivado es deliberado: un bloque nuevo sin `from` entra, no brota de su vecino.

## 10. Valores y controles (v0.10)

### 10.1 Principio

Las células resuelven el layout; esto resuelve lo pequeño que cambia dentro: un estado, una cifra, un interruptor, la pestaña activa, un menú. La regla es la misma: nada aparece ni salta. Y la misma forma de API: una función por recurso sobre un elemento del DOM, que devuelve un handle con `destroy()`; el estado se lee del propio DOM siempre que existe un atributo para él (`aria-checked`, `aria-selected`), así que no hay que llamar a nada cuando cambia.

| Recurso | Core | React | Qué se ve |
|---|---|---|---|
| Relevo de valor | `createSwap(el)` | `<Swap>`, `useSwap` | El valor viejo sale por un lado, el nuevo entra por el otro y el elemento toma su tamaño con un spring |
| Cifras | `createCounter(el)` | `<Counter>`, `useCounter` | Cada cifra rueda hasta la nueva, hacia arriba si el número crece y hacia abajo si mengua |
| Interruptor | `attachSwitch(el)` | `<Switch>`, `useSwitch` | El pulgar cruza con un spring y se estira al viajar; mantenido, se ensancha contra su lado |
| Marca del activo | `attachIndicator(grupo)` | `useIndicator` | La marca se desliza al elemento activo: el borde delantero sale primero y el trasero lo sigue |
| Menú | `attachMenu(disparador, panel)` | `useMenu` | Lo que se ve del panel empieza siendo la caja del botón y se abre hasta el panel entero. Un menú puede colgar de un elemento de otro (`parent`) |
| Diálogo | `attachDialog(disparador, dialog)` | `useDialog` | Un `<dialog>` modal: el botón que lo abre se convierte en él y vuelve a ser el botón (desde §14.25); el fondo se oscurece con él |

### 10.2 Técnica

- **Swap**. El valor vive en una caja propia (`data-fx-current`; si no existe, el motor envuelve el contenido). Al cambiar, una copia del valor anterior (`data-fx-leaving`, `aria-hidden`) se queda donde estaba y sale con WAAPI; el nuevo entra con retraso del 20 %. El elemento pasa del ancho y alto viejos a los nuevos con dos springs. Mientras cambia de ancho, el valor nuevo se fija a su ancho final, para que no cambie de líneas, y el elemento recorta por los lados (`clip-path`, no `overflow`, que movería la línea base): lo descubre al crecer. Un cambio a mitad de relevo sale desde la opacidad y la posición que llevaba el valor. `refresh()` es para quien sea dueño del DOM (React): compara con el último contenido que vio y no hace nada si es el mismo.
- **Counter**. El número se trocea en glifos con clave: las cifras enteras y sus separadores se cuentan desde la derecha de la parte entera (las unidades son siempre `i0`), los decimales desde la izquierda, y el resto por tipo (`Intl.NumberFormat.formatToParts`). Una cifra es una rueda con dos caras, la que se ve y la siguiente, y una posición continua (13,4 es el 40 % del camino de un 3 a un 4) sobre su propio spring; rueda lo justo en el sentido del cambio. Un glifo que aparece o se va abre o cierra su hueco (ancho y opacidad). Mientras rueda, la cifra se funde en los bordes de su línea con una máscara. Para lectores de pantalla hay un texto oculto con el número formateado; las ruedas son `aria-hidden`.
- **Switch**. El estado es `aria-checked` en el botón (un `MutationObserver` lo sigue). El pulgar se mueve con `translate` sobre un spring `snappy`; su ancho crece con la velocidad (hasta un 35 %) y con la presión (20 %), siempre alejándose del lado en el que está, así que no se sale del carril. `--fx-on` va de 0 a 1 con él para mezclar colores en CSS. Con `onToggle` es controlado.
- **Indicator**. Cuatro springs, uno por lado de la marca. En cada eje, el lado que mira hacia el destino usa el spring rápido (`snappy`) y el otro uno algo más blando (220 · 26): la marca se estira en el camino. Lee el elemento activo del DOM (`aria-selected`, `aria-current`, `data-active`) con un `MutationObserver`; un `ResizeObserver` la mantiene pegada si cambia el layout. La primera vez no vuela: aparece sobre el activo. `axis: 'x'` deja la posición vertical y el alto al CSS (subrayado).
- **Menu**. El panel se coloca junto al disparador (se da la vuelta si no cabe en la ventana) con su contenido ya como va a quedar. Lo que se ve lo decide un `clip-path: inset(… round …)` que un spring lleva de la caja del disparador, expresada en coordenadas del panel, hasta el panel entero más 32 px de margen, para que la sombra entre de forma continua. Los elementos entran en cascada (el último, antes de que el panel se asiente). Cerrar es el mismo camino de vuelta, hasta donde esté el disparador en ese momento. Escape, clic fuera, flechas, Inicio y Fin; elegir un `menuitem` cierra.
- **Nacer de una caja** (`reveal.ts`, v0.11). El movimiento del menú es un módulo aparte que comparten menú y diálogo: mide la caja de origen en coordenadas del panel, lleva el `clip-path` con un spring, hace entrar los elementos en cascada y avisa del progreso (0 → 1) y del cierre.
- **Submenús** (v0.11). `attachMenu(elemento, panel, { parent })`: el disparador es un elemento del menú padre. Se coloca a su lado (`right-start`, o a la izquierda si no cabe), nace de ese elemento, se abre con clic, con flecha derecha o al posar el ratón 120 ms, y se cierra con flecha izquierda, al pasar a otro elemento del padre o cuando se cierra el padre. Elegir algo en él cierra toda la cadena. Escribir lleva el foco al siguiente elemento que empiece por lo tecleado (500 ms de memoria).
- **Dialog** (v0.11). Sobre `<dialog>` y `showModal()`: el foco atrapado, la capa superior, la página inerte y la devolución del foco son del navegador. Fluxus pone el camino: hasta el 2026-11-21, el mismo `clip-path` desde la caja del disparador; desde entonces, el disparador se convierte en el diálogo (§14.25). Y `--fx-open` (0 → 1) en el diálogo para que `::backdrop` se oscurezca con él. Escape no lo cierra de golpe: se intercepta `cancel` y vuelve por donde vino. Cierra también `data-fx-close` y un clic fuera de la caja.
- **Interruptor en la mano** (v0.11). Con más de 3 px de movimiento el pulgar sigue al puntero; al soltar cae del lado hacia el que iba (posición más velocidad × 0,12) y el spring arranca con esa velocidad. Parado más de 80 ms antes de soltar, no cuenta como lanzado. El clic que cierra un arrastre no cambia el estado.
- **Nada se escala**: ni el texto del menú ni el de un valor. El único `scale` es el de `effect: 'scale'` del relevo, pensado para iconos.
- **Reduced motion**: el relevo es un fundido corto sin recorrido ni cambio de tamaño animado; las cifras, el pulgar y la marca saltan a su sitio; el menú se abre con un fundido.

### 10.3 Límites conocidos

1. `createSwap` pone `position: relative` en el elemento y `inline-block` si era `inline`, y lo recorta por los lados mientras cambia de ancho: un anillo de foco o una sombra a los lados se cortan ese tiempo. El alto no se recorta.
2. El relevo compara nodos (`isEqualNode`): un cambio de atributo en el contenido cuenta como valor nuevo.
3. Las cifras necesitan dígitos del mismo ancho (`tabular-nums`, que el motor activa): con una tipografía que no los tenga, cada columna toma el ancho de la cifra que enseña y el número tiembla al rodar.
4. Con una función como `format` no hay partes: todo se cuenta desde la derecha, así que un número que gana decimales desplaza sus claves. Con `Intl.NumberFormat` no pasa.
5. Solo se reconocen dígitos ASCII; otros sistemas de numeración se tratan como signos fijos.
6. El interruptor no se refleja en RTL. Controlado (`onToggle`), si quien manda no cambia `aria-checked` tras un arrastre, el pulgar vuelve a su sitio.
7. `--fx-on` necesita `color-mix()` o equivalente en tu CSS para dar color; sin él el pulgar se mueve igual.
8. La marca del activo se estira en proporción a la distancia. Un cambio de texto de una pestaña que no cambie atributos no se detecta: `update()`.
9. El menú usa `clip-path` en el panel mientras se mueve (uno propio se pisa ese tiempo); el diálogo, desde §14.25, geometría, relleno, radio y colores en línea. El menú no atrapa el foco; hasta la v0.15 se colocaba con `position: absolute` y un antepasado que recortara lo cortaba, y desde el 2026-11-20 se abre en la capa superior (§14.17). Escape cierra toda la cadena de submenús, no un nivel.
10. ~~El contenido del menú no se recoloca si el disparador se mueve mientras está abierto.~~ En la capa superior se recoloca al desplazar o cambiar de tamaño la ventana (§14.17); con `topLayer: false` sigue sin recolocarse, y al cerrar vuelve a donde esté.
11. El diálogo necesita `<dialog>`; `::backdrop` solo se oscurece con él donde hereda propiedades personalizadas del diálogo. Una segunda pulsación rápida de Escape puede cerrarlo de golpe: lo decide el navegador.
12. Un submenú se coloca respecto a la ventana, no respecto a un contenedor con scroll. En la capa superior eso ya no lo corta (§14.17).
13. Solo se ha probado en Chromium.

### 10.4 Verificación y documentación

`node build-docs.mjs && node verify-components.mjs` (80 comprobaciones desde v0.12, 70 de ellas de esta sección, sobre la página de documentación, fotograma a fotograma; desde v0.11 también el submenú —se abre junto a su elemento, con flecha derecha y al posar el ratón, y elegir cierra los dos—, el diálogo —que hasta el 2026-11-21 no enseñaba nada al empezar (el error de §14.25) y desde entonces empieza siendo la caja del botón, se abre sin salto, el fondo llega con él, Escape lo devuelve y el foco vuelve al botón—, el pulgar arrastrado y soltado, y las dos divisiones: la estándar rompe el cuello antes y no lanza gotas): el valor viejo sale desde donde estaba y el elemento cambia de ancho sin salto; tres relevos seguidos acaban bien; las decenas de 1.284 → 1.321 pasan por 9, 0 y 1 y las de 1.321 → 1.071 bajan por 1, 0, 9 y 8; el número gana y pierde una cifra sin salto y sin moverse de su línea; el pulgar cruza, se estira, no se sale del carril y da la vuelta si se pulsa dos veces; la marca llega a la pestaña nueva más larga por el camino que en los extremos y sigue pegada tras un cambio de ancho de la ventana; el menú empieza sin enseñar nada del panel, se abre sin salto, sus elementos entran uno a uno, vuelve con Escape, da la vuelta a mitad de apertura y responde a las flechas; con `prefers-reduced-motion` todo llega de una vez. En React 19 con StrictMode, 67 comprobaciones en total desde v0.12 (cada efecto se monta dos veces: un solo indicador, un clic cambia el interruptor una vez, el menú se abre una vez).

`docs/index.html` es la documentación: una sección por recurso con su demo en vivo, cuándo usarlo, el código (core, React y CSS cuando hace falta) y sus opciones. Es autocontenida (el bundle minificado va dentro) y se genera con `node build-docs.mjs` desde `docs/index.template.html`. La barra lateral usa `attachIndicator` para marcar la sección que se está leyendo, y las pestañas de código también.

El core entero pasa de 16,78 kB (v0.9) a 24,13 kB (v0.11, min+gzip), pero nadie carga el core entero: el paquete declara `sideEffects: false` y lo que se importa es lo que pesa. Medido con esbuild en v0.11, importando un solo recurso cada vez (en v0.12, medido sobre el paquete compilado, cada cifra baja unos 0,2 kB y el total es 23,94 kB; ver §11.3 para lo que esto **no** garantiza en Next):

| Importas | min+gzip |
|---|---|
| `staggerIn` | 0,88 kB |
| `spring` | 1,00 kB |
| `createMorph` · `attachPress` | 1,98 · 2,01 kB |
| `attachIndicator` · `attachDialog` · `attachSwitch` | 2,22 · 2,38 · 2,40 kB (`attachDialog`, 2,9 kB desde §14.25) |
| `createSwap` · `createCounter` | 2,54 · 2,89 kB |
| `attachMenu` | 3,51 kB |
| `createCellLayout` | 14,67 kB |

## 11. Carga por niveles (v0.12)

### 11.1 Principio

El motor de las células pesa más que todo lo demás junto (14,5 de 23,9 kB). Una página pinta, responde al toque y releva valores sin él; lo necesita cuando su layout cambia. Las entradas por subruta separan las dos mitades para que la segunda llegue después.

| Entrada | Qué trae |
|---|---|
| `@fluxus-ui/core` | Todo, como siempre. |
| `@fluxus-ui/core/base` | Todo menos `createCellLayout`: springs, tokens, morph, stagger, press, valores, controles, esqueletos y el documento de layout. Los tipos de las células también. |
| `@fluxus-ui/core/cells` | `createCellLayout`. |
| `@fluxus-ui/react` | Todo, con el motor en el mismo bundle. |
| `@fluxus-ui/react/base` | Hooks y componentes sin células, `Bone` y `useSkeleton`. |
| `@fluxus-ui/react/lazy` | `Cells`, `Cell`, `Part`, `Bone`, `Skeleton`, `FluxusLayout`, `useCellLayout` con el motor en diferido, y `preloadCells()`. |
| `@fluxus-ui/react/markup` | `Cell`, `Part` y `Bone` **sin** `'use client'`: un server component los renderiza y no envía JavaScript. |

### 11.2 Técnica

- **Chunks compartidos.** En ESM las entradas de cada paquete comparten chunks (`splitting`), así que mezclarlas nunca carga un módulo dos veces: `spring` es el mismo objeto venga de `@fluxus-ui/core` o de `@fluxus-ui/core/base` (comprobado). El core queda en tres: lo común (springs y tokens), los controles y el motor.
- **El motor se entrega, no se importa.** `cells-base.tsx` tiene los componentes sin motor y lo recibe como dato (`CellEngine`: `ready()` y `load()`). `cells.tsx` lo enlaza al momento; `lazy.ts` hace `import('@fluxus-ui/core/cells')` al montar el primer `<Cells>` y lo guarda para los siguientes. Un fallo de red se reintenta en el siguiente contenedor.
- **Mientras llega.** El contenedor es DOM normal. Un cambio declarativo en ese hueco se aplica sin animación; `layoutTo` de `useCellLayout` espera al motor, así que siempre anima.
- **Sin directiva.** `markup.tsx` no lleva `'use client'` ni comparte chunk con las entradas de cliente: se compila aparte.
- **Tipos.** Cada entrada declara tipos para `import` (`.d.ts`) y para `require` (`.d.cts`); `typesVersions` cubre `moduleResolution: node`.

### 11.3 Lo medido

Con esbuild (min+gzip, sin React), una página con un `<Cells>`:

| Importando de | Primera carga | En diferido |
|---|---|---|
| `@fluxus-ui/react` | 16,18 kB | — |
| `@fluxus-ui/react/lazy` | 3,05 kB | 13,67 kB |
| `/lazy` + `/markup` con esqueleto | 3,49 kB | 13,67 kB |
| `/lazy` + `usePress` y `Swap` de `/base` | 5,42 kB | 13,67 kB |

En el ejemplo de Next.js 15.5.28 (`node sizes.mjs` tras `npm run build`: JavaScript propio de la ruta, sin lo que Next comparte entre todas):

| Ruta | Antes | Ahora |
|---|---|---|
| Con escenario, `Cell` importado de `@fluxus-ui/react` en server components | 31,93 kB | — |
| La misma, importando de `@fluxus-ui/react/markup` | — | 21,10 kB (con esqueletos) |
| Con el motor en diferido (`/perezoso`) | — | 5,47 kB + 13,44 kB después |

El primer dato es un hallazgo, no una mejora: **Next no elimina exports sin usar de un módulo `'use client'` importado desde un server component**. Importar `Cell` desde `@fluxus-ui/react` enviaba al cliente todos los hooks y controles. La tabla de pesos por import de §10.4 sigue siendo cierta dentro del grafo de cliente, pero no cruzando esa frontera.

### 11.4 Límites conocidos

1. Con `/lazy`, un cambio declarativo anterior a la llegada del motor no se anima.
2. En CommonJS cada entrada es autónoma: mezclar `require('@fluxus-ui/core')` y `require('@fluxus-ui/core/base')` duplica el estado (el bucle de fotogramas, la familia de submenús). En ESM no ocurre.
3. Las copias en `vendor/` o como paquete del monorepo necesitan su propio mapa de `exports` hacia `src/` y `sideEffects: false`.
4. Medido con esbuild y con webpack (Next 15.5.28). Turbopack, Vite y Rollup no están probados.

### 11.5 Verificación

`examples/next-screens/verify.mjs`, grupo `deferred` (7 comprobaciones, en producción y en desarrollo): el motor no está entre los scripts del documento, se pide una sola vez, un render mientras llega se aplica como DOM normal, `layoutTo` espera y anima al llegar, y los renders posteriores son transiciones. La prueba retiene el chunk del motor para abrir ese hueco a propósito.

## 12. Esqueletos como layout (v0.12)

### 12.1 Principio

El esqueleto de una pantalla no es un estado de sus componentes: es otro layout con los mismos bloques. Llega como cualquier cambio de layout (los bloques nacen de donde venían) y cuando llegan los datos el contenido sale de él: cada bloque se transforma, los huesos se disuelven y el texto condensa. Nada aparece de golpe en ninguno de los dos pasos.

### 12.2 Piezas

| Recurso | Qué es |
|---|---|
| `attachSkeleton(root, { period, sweep, crest })` | Los huesos (`[data-fx-bone]`) bajo `root` laten como una ola. Devuelve `refresh()`, `freeze()` y `destroy()`. |
| `<Bone width lines inline thickness />` | Un hueso: una barra centrada en una caja tan alta como una línea del texto que la rodea. Sin JavaScript de cliente. |
| `<Skeleton>` | La pantalla de carga dentro de un `<Cells>`: hace latir los huesos del contenedor y entrega el layout cuando React la sustituye. |
| `useSkeleton()` | La ola para huesos fuera de un `<Cells>`. |

### 12.3 Técnica

- **Un hueso mide una línea.** Lleva un carácter sin ancho (U+200B) que le da la altura de línea de su texto, y la barra va centrada encima. Así el esqueleto ocupa lo que ocupará el contenido y `lines={2}` son dos líneas reales.
- **Una sola ola.** Cada barra anima su opacidad con WAAPI, y su `startTime` es la distancia a la esquina (izquierda + arriba, con scroll) × `sweep`, módulo `period`, contado desde el origen de la línea de tiempo del documento. Todos los huesos comparten reloj, se monten cuando se monten.
- **La pantalla sale del esqueleto.** Si el esqueleto y la pantalla son nodos distintos con los mismos `id` (otro árbol de React, otra `key`), el relevo de contenido de §9 hace el resto: la copia del esqueleto se disuelve y el contenido condensa.
- **Cuando `<Cells>` no renderiza.** Al resolverse un `Suspense` (o un `loading.tsx`), React quita el esqueleto y pone la pantalla sin renderizar el contenedor, así que `getSnapshotBeforeUpdate` no se llama. `<Skeleton>` es una clase cuyo `componentWillUnmount` se ejecuta antes de que React saque sus nodos del DOM: ahí pide al contenedor que mida (`snapshot()`), y la transición empieza en una microtarea, con el DOM ya cambiado. Dentro de un commit del propio contenedor no hace nada: ya está medido.
- **La copia no parpadea.** `freeze()` anota la opacidad de cada barra antes del cambio y devuelve una función que, después, se la fija solo a las que han salido del documento. La copia que se disuelve las clona así. Las que siguen en pantalla no se tocan.

### 12.4 Límites conocidos

1. Un esqueleto que **aparece** sin que `<Cells>` renderice (un `Suspense` que vuelve a suspender) no se anima: al montar no hay un momento anterior al cambio del DOM. Por navegación sí, porque el escenario renderiza.
2. Abriendo la URL directamente, el servidor envía el esqueleto y luego la pantalla, y el cambio lo hace el script de streaming antes de que React hidrate: es en seco. Comprobado que termina bien y sin errores.
3. La ola es del contenedor entero: los huesos que estén fuera de un `<Skeleton>` pero dentro del mismo `<Cells>` laten con él, y cuando sale el último `<Skeleton>` vuelven a su opacidad de reposo de golpe (hasta 0,14 de diferencia).
4. Dentro de un bloque que sigue siendo el mismo nodo y no cambia de tamaño, un hueso que pasa a ser valor no lo anima el motor (solo ve cambios de geometría). Se releva con `<Swap>`; dentro de él, el hueso necesita ancho en `em` o `px` e `inline`.
5. Si React reutiliza el nodo del bloque (misma `key` para esqueleto y contenido), lo que no lleva nombre cambia de golpe. Es inferencia desde el diseño del motor, no una medición.
6. La fase de un hueso se calcula al empezar a latir: si después se mueve, la conserva.
7. El hueso añade un carácter invisible a `textContent`.
8. El orden «`componentWillUnmount` antes de quitar los nodos» es de React 19 (probado con 19.x y Next 15.5.28). Con React 18 no está probado.

### 12.5 Verificación

- `verify-components.mjs`, grupo `skeleton` (10): llega como transición, una sola ola en fase con la posición, un hueso mide una línea, el contenido sale de él y condensa, la barra no cambia de brillo al pasar a la copia (menos de 0,02 por fotograma), la altura es continua, queda limpio, `freeze()` solo fija lo que salió, y quieto con `prefers-reduced-motion`.
- `examples/next-screens/verify.mjs`, grupo `skeleton` (11, producción y desarrollo): lo mismo sobre una ruta lenta con `loading.tsx`, más `aria-busy` mientras carga y la carga directa. **Control:** sin `<Skeleton>` fallan 5 de las 11.
- React 19 con StrictMode (7 de 67): la ola arranca aunque esqueleto y contenedor se monten a la vez, el árbol viejo se disuelve, los huesos que siguen no se tocan, `useSkeleton` sigue a los renders, un valor suelto se releva con `<Swap>` y el esqueleto vuelve.

## 13. Regiones, scroll propio, ancho y versión (v0.13)

### 13.1 Principio

Hasta la v0.12 solo eran células los bloques de primer nivel del escenario (§9.4, límite 1): una pantalla con columnas (una lista y su detalle, un tablero) tenía que aplanarse en una sola rejilla para que sus filas siguieran siendo las mismas al cambiar de pantalla. La v0.13 deja anidar: un `<Cells>` dentro de una célula es una **región**, con su propio motor para lo que cambia dentro, y la identidad es de la página entera. Una célula que sale de una región y aparece en otra (o en el escenario, o al revés) en el mismo commit viaja de un sitio al otro como si fueran el mismo contenedor.

Con eso, tres límites más que la v0.12 dejaba abiertos:

- **Scroll propio.** Se compensa el scroll de cualquier antepasado con scroll, no solo el de la ventana (§9.4, límite 3).
- **Ancho.** Si el contenedor cambia de ancho sin que se renderice (una barra lateral que se pliega, la ventana), sus células viajan a su sitio nuevo.
- **Versión.** Una célula que sigue siendo el mismo nodo pero muestra otra cosa (el detalle de otro elemento) puede declararlo, y su contenido se releva en vez de cambiar de golpe.

### 13.2 Piezas

| Pieza | Qué hace |
|---|---|
| `<Cells>` dentro de una célula | Región. Sin opción nueva: anidar basta. |
| `data-fx-from` hacia otro contenedor | Una célula nueva puede nacer de una que está dentro de otro bloque o de otra región: sale de su rectángulo y su contenido condensa. |
| `data-fx-version` / `<Cell version>` | Si cambia sobre el mismo nodo, la célula se trata como relevada (§9): lo que cambió se disuelve y lo nuevo condensa. |
| `followWidth` (opción, `true` por defecto) | Observa el ancho del contenedor y anima los cambios que no vienen de un render. |
| `adopt()` (handle) | Lo llama `<Cells>` al montar: recoge las células que vienen de otra región. |

### 13.3 Técnica

- **Avistamientos.** Cada `snapshot()` anota, además de sus células, todas las `[data-fx-cell]` que hay debajo, a cualquier profundidad: nodo, rectángulo en pantalla y elementos con nombre. Las anotaciones son de la página (un registro del módulo) y caducan a los 500 ms: viven lo que dura un commit.
- **Reclamar.** En `play()` (o `adopt()` al montar), una célula nueva para este contenedor cuyo id se avistó en otro sitio se reclama: entra en la transición como si siempre hubiera estado en el contenedor, en el rectángulo de pantalla donde se avistó. Sigue la posición viva del contenedor en cada fotograma, porque el contenedor también puede estar moviéndose (una región dentro de un bloque que crece). Si el nodo es otro, es un relevo (§9): viaja y su contenido se funde.
- **Nacer de lejos.** Si ninguno de los orígenes de `data-fx-from` es célula de este contenedor pero alguno se avistó, la célula nueva sale del rectángulo de pantalla de esos orígenes, sin membrana (la membrana une células del mismo contenedor), y su contenido condensa.
- **Soltar.** El contenedor de donde sale no la despide: la copia que se disolvería se quita, y dentro de la copia de un bloque que se va, la célula reclamada se oculta. Como el contenedor de origen puede animar antes que el de destino (React ejecuta primero los efectos de los hijos), esta limpieza se hace en una microtarea, antes de pintar. En esa misma microtarea cada contenedor con una transición en marcha vuelve a colocar sus células: una región que colocó lo que le llega antes de que el bloque que la contiene se moviera a su punto de partida lo pintaría desplazado en el primer fotograma (medido en social-studio: −25 px en vez de 264 px, lista → tablero; con la recolocación, 264 px).
- **No esconder lo que llega.** Un bloque que entra o condensa no anima la opacidad de una célula reclamada que lleva dentro, ni de los elementos que la contienen: anima el resto.
- **Scroll.** `snapshot()` anota el desplazamiento de la ventana y de cada antepasado con scroll; si cualquiera cambia antes de `play()`, todo sale de donde estaba en pantalla.
- **Ancho.** Un `ResizeObserver` sobre el contenedor. Tras cada transición (y al crearse) el motor guarda una medición en reposo; si el ancho cambia sin transición en curso, juega desde esa medición. Los cambios de alto no disparan nada: son los del contenido.
- **Versión.** Si una célula tiene `data-fx-version`, `snapshot()` guarda una copia de su nodo; si al jugar la versión es otra, la copia hace de nodo viejo y entra en el relevo de §9.
- **Que no se corte al llegar.** Mientras dura la transición, los antepasados de una célula que llega con `overflow: hidden` o `clip` pasan a `visible`: un atributo (`data-fx-unclip`) y una regla `!important` que el módulo añade una vez. No se toca su estilo en línea, que guardan y restauran sus propios layouts. Los contenedores con scroll (`auto`, `scroll`) no se tocan: conservan su posición.

### 13.4 Límites conocidos

1. La identidad entre contenedores vale dentro de un commit: los avistamientos caducan a los 500 ms. Una región cuyo motor llega más tarde (`/lazy` sin cargar todavía) no recoge nada al montar.
2. Si la política CSP de la página no deja insertar estilos (`style-src` sin `'unsafe-inline'`), la regla de `data-fx-unclip` no se aplica y un antepasado con `overflow: hidden` corta lo que llega.
3. Lo que llega desde fuera de un contenedor con scroll propio se corta en su borde.
4. **Ancho:** solo el ancho. Durante un redimensionado continuo (arrastrar la ventana) anima el primer cambio; lo que cambie mientras tanto salta al terminar. Un cambio de alto o de tamaño de una sola célula sin render sigue sin animarse (§5).
5. **Versión:** cada `snapshot()` copia el nodo de las células que la declaran; el coste es el de su contenido.
6. Una tarjeta no puede empezar más pequeña que su relleno: en el ejemplo, una fila de 40 px que crece hasta una ficha con 24 px de padding empieza con 50 px de alto. Es así desde la v0.8.
7. La transición de llegada sigue la posición viva del contenedor en cada fotograma (una lectura de layout por fotograma y célula llegada).

### 13.5 Verificación

- `verify-regions.mjs` (28): una fila sale de una región y es un bloque (empieza donde estaba, viaja, el origen no la despide, queda limpio); un bloque entra en una región que aparece (lo mismo con `adopt()`, y nunca pierde opacidad aunque el bloque que la contiene esté entrando); un bloque que sale lleva dentro una célula que se queda (su copia la oculta, el resto sí se va); scroll de un antepasado que vuelve a 0 (empieza donde estaba en pantalla); ancho sin render, dos veces seguidas; versión sobre el mismo nodo (lo viejo se disuelve, lo nuevo condensa, y sin versión no cambia nada); un bloque nuevo nace de una fila que está dentro de otro bloque (empieza en su rectángulo, condensa, queda limpio); una región dentro de un bloque que se mueve (primer fotograma pintado en su sitio). Este último no reproduce el desplazamiento del primer fotograma sin React: pasa también sin la recolocación; la prueba de que hace falta es la medición en social-studio.
- `examples/next-screens/verify.mjs`, grupo `regions` (10, producción y desarrollo): lista → tablero (tres regiones nuevas), columna → ficha (bloque del escenario) y ficha → columna (atrás en el navegador). En cada uno: empieza donde estaba, viaja, siempre visible, nunca cortada, sin despedida, nunca el escenario vacío y sin atributos al final.
- **Encontrado así:** en desarrollo (StrictMode) la lista → tablero saltaba. React monta la región dos veces y la segunda ya no encontraba los avistamientos, que se borraban en la microtarea. Ahora caducan por tiempo.
- El motor de la v0.12 no puede ejecutar `verify-regions.mjs`: no tiene `adopt()`.
- Sin cambios en lo anterior: `verify-cells` 62/62, `verify-components` 80/80, `verify`, `verify-exit`, `verify-nowaapi` sin errores, React 19 con StrictMode 67/67, Next 50 de antes + 10 nuevas en producción y en desarrollo.

## 14. Capa de interfaz: tokens, layouts configurables y componentes (v0.14 – v0.17 hechas; v0.18 en plan)

Estado: **la v0.14 (tokens, 14.13), la v0.15 (core y layout, 14.14 y 14.15) y la v0.16 (navegación, 14.16; menú en la capa superior, 14.17; adopción en social-studio, 14.18) y la v0.17 (acciones e indicadores, 14.19; formularios, 14.20; adopción en el editor de workflow de social-studio, 14.21; insignia «punto», 14.22) están hechas y auditadas, y de la v0.18 están hechos el core del tooltip (14.23), lo que se abre (14.24), el diálogo como transformación del botón (14.25), lo que muestra contenido (14.26), el tooltip que brota (14.27), y los avisos y las plantillas (14.28). Su criterio, que social-studio vacíe `apps/web/components/ui`, se cumplió el mismo día (14.29 y 14.30).** Auditado contra el core el 2026-11-20 (14.11). Encargo de Jhonny del 2026-11-20: «vamos a usar fluxus para todos o la gran mayoría de los componentes», «que los layout sean configurables según la configuración del usuario, por ejemplo tipos de diseño, estructura y estilos de grids», «tomaremos ejemplo también del sistema de token design de donpepo» y «todo debe ser altamente customizable de manera optimizada».

### 14.1 Principio

Hasta la v0.13 Fluxus solo mueve. Desde aquí también da el aspecto y la estructura, con cuatro reglas:

1. **El aspecto es un dato.** Colores, medidas, tipografía y movimiento son tokens. Un tema es un fichero de valores, no código.
2. **El layout es un dato.** Qué tipo de armazón, qué rejilla y qué densidad usa una pantalla sale de una configuración que la aplicación guarda por usuario.
3. **Aplicar es CSS; cambiar es una transición.** Una configuración guardada se aplica con atributos que escribe el servidor: sin JavaScript y sin salto. Cambiarla con la página abierta pasa siempre por el motor de células (§8): mide antes, se cambian los atributos y anima la diferencia. Un cambio de atributos que el motor no ve es un salto, y no se admite.
4. **El movimiento es del core.** Ningún componente trae su propia animación. Todo lo que entra, sale, se mueve o cambia de tamaño usa una primitiva de `@fluxus-ui/core` (contrato en 14.5), con entrada y salida. El CSS solo hace transiciones de pintura (color, fondo, borde, sombra) en estados de puntero y foco, con los tokens de duración y curva.

### 14.2 Paquete

Un paquete nuevo, `@fluxus-ui/ui`, en `packages/ui`. Depende de `@fluxus-ui/core` y `@fluxus-ui/react`, que siguen siendo solo movimiento. Sin dependencias de terceros, como el resto.

Importa del core por subruta, nunca de la raíz (§11): las piezas de servidor de `@fluxus-ui/react/markup`, las de cliente de `@fluxus-ui/react/base` y lo que lleva células de `@fluxus-ui/react/lazy`. El paquete repite ese corte: `@fluxus-ui/ui/markup` sin `'use client'` y una subruta por componente de cliente. La razón está medida en §11.3: Next no elimina los exports sin usar de un módulo `'use client'` importado desde un server component.

```
packages/ui/
├─ tokens/        fuente de los tokens (*.tokens.json) y temas
├─ scripts/       generador de CSS y validador (solo en build)
├─ src/
│  ├─ layout/     LayoutConfig, AppShell, Grid, Stack, Cluster, Split
│  ├─ atoms/      Button, Icon, Badge, Input…
│  ├─ molecules/  Field, Tabs, NavItem, Menu…
│  ├─ organisms/  NavRail, TopBar, BottomBar, DataList
│  └─ templates/  ListDetail, ThreePanel
└─ css/           tokens.css (generado), layout.css, un fichero por componente
```

### 14.3 Tokens

Tres niveles. Un componente solo lee el tercero, que por defecto apunta al segundo.

| Nivel | Qué es | Ejemplo |
|---|---|---|
| Primitivo | Escalas sin significado | `--fx-space-4`, `--fx-gray-11`, `--fx-radius-2` |
| Semántico | Para qué se usa | `--fx-surface-raised`, `--fx-text-muted`, `--fx-accent`, `--fx-border-control` |
| De componente | El punto de ajuste local | `--fx-button-bg`, `--fx-nav-width`, `--fx-card-pad` |

Grupos del contrato semántico: superficie, texto, acento, borde, estado, radio, elevación, espacio, tamaño de control, tipografía por papel, icono, foco, capa (`z-index`), movimiento y layout. Los de movimiento son las duraciones y curvas de `packages/core/src/tokens.ts:13-31`, emitidas también como variables CSS (`--fx-duration-*`, `--fx-ease-*`) para las transiciones de pintura. Van en un solo sentido, del core al CSS: el motor lee sus constantes (`tokens.ts:13`, `as const`), no las variables, así que **un tema no puede cambiar el movimiento**. Los springs (`tokens.ts:32-41`) no se emiten: no existen en CSS. El carácter del movimiento se elige con lo que el core ya ofrece, el esquema `expressive` o `standard` (`cells.ts:93`).

**Lo que se toma de donpepo** (`~/development/food-save`, leído el 2026-11-20):

| Idea | Dónde está allí | Cómo queda aquí |
|---|---|---|
| Un contrato tipado, separado de los valores | `packages/design-tokens/src/contract/SemanticTokens.ts:713-731` | El mismo corte: contrato en TypeScript, valores en ficheros de tema |
| Un tema es un dato que extiende a otro | `packages/theme-engine/src/types.ts:88-104`, mezcla en `inherit.ts:37` | `extends` en el tema; el generador mezcla |
| El CSS se genera y se sube al repositorio, con deltas por tema, modo y densidad | `apps/web/theme/generate-css-vars.ts:13-20` | `css/tokens.css` generado y versionado |
| Atributos en `<html>` puestos antes del primer pintado | `apps/web/theme/no-flash.ts` | Igual, y mejor: con SSR los pone el servidor y no hace falta script |
| La densidad es un grupo de tokens | `SemanticTokens.ts:339`, aplicada en `theme-engine/src/factory.ts:203` | `data-fx-density` con tres valores |
| El tema se valida al construir: contraste, objetivo táctil, tamaño de letra | `packages/theme-engine/src/validate.ts:117`, `:149`, `:170` | El validador falla el build si un tema no cumple |
| Lo que el tema quiere frente a lo que la plataforma permite | `packages/design-tokens/src/contract/Capabilities.ts:103` | En web lo resuelven `prefers-reduced-motion`, `prefers-reduced-transparency` y `prefers-contrast` |

**Lo que no se toma:** las recetas como funciones que devuelven estilos (`theme-engine/src/recipes.ts`), que allí hacen falta para React Native y aquí las sustituye el CSS; la resolución del tema en tiempo de ejecución con caché (`factory.ts:96`), que en web hace la cascada; el preset de Tailwind; y los grupos propios de donpepo (podio, marca, holográficos).

**Fuente y generación.** Los tokens se escriben en el formato del Design Tokens Community Group, versión 2025.10, la primera estable (28 de octubre de 2025): ficheros `.tokens.json` con `$value`, `$type` y alias entre llaves. Un generador propio, sin dependencias, emite `css/tokens.css`. El formato estándar deja la puerta abierta a herramientas de diseño; en donpepo la fuente es TypeScript. Lo que el formato no tiene campo para decir va en `$extensions['dev.fluxus']`: el nombre del tema, el valor en oscuro de un color, qué semilla sigue y las variantes. No se usa el módulo Resolver ni `$extends`.

**Temas de tenant.** El tema de un cliente llega con la aplicación en marcha: es un dato, no un fichero del repositorio. Por eso el generador y el validador son funciones puras que también corren en el servidor (`@fluxus-ui/ui/theme`): `validateTheme` rechaza al guardar y `themeToCss` emite el delta, que la aplicación sirve como hoja de estilo del tenant. No va en una etiqueta `<style>` en línea: una CSP sin `'unsafe-inline'` la bloquearía (el mismo límite de §13.4, 2).

**Estructura del CSS emitido:**

```css
@layer fx.reset, fx.tokens, fx.layout, fx.components, fx.utilities;

@layer fx.tokens {
  :root { /* tema base, claro y oscuro con light-dark() */ }
  [data-fx-theme='x'] { /* solo lo que cambia */ }
  [data-fx-density='compact'] { /* solo espacios y alturas */ }
  [data-fx-radius='sharp'] { /* solo radios */ }
}
```

Las capas hacen que el CSS de la aplicación, sin capa, gane siempre sin subir la especificidad. El color se define en OKLCH a partir de cuatro semillas (tono y croma del acento y del neutro). De cada semilla sale una rampa de doce pasos con la luminosidad fija y el croma proporcional al de la semilla; los estados (hover, sutil, borde) son pasos de la rampa. Cambiar el acento es cambiar dos variables. No se usa `color-mix()` ni color relativo: con luminosidad fija por paso el validador puede calcular el contraste de cualquier tema.

**Niveles de personalización**, del más barato al más fino:

| Nivel | Cómo | Quién lo decide |
|---|---|---|
| Modo | `data-fx-mode`: `light`, `dark` o el del sistema | Usuario |
| Densidad | `data-fx-density`: `compact`, `comfortable`, `spacious` | Usuario |
| Radio | `data-fx-radius`: `sharp`, `soft`, `round` | Usuario o tenant |
| Acento | `--fx-accent-h` y `--fx-accent-c` | Usuario o tenant |
| Tema | `data-fx-theme`: un fichero de deltas | Tenant (su marca) |
| Token de componente | Una variable en un ámbito | Quien compone la pantalla |

**Cómo se ve cada cambio.** Personalizar tampoco salta.

| Cambia | Qué toca | Cómo se anima |
|---|---|---|
| Modo, acento, tema de color, radio | Pintura | Las propiedades de color y el radio hacen una transición de `duration.normal` (250 ms) solo mientras dura el cambio: un atributo que se pone y se quita |
| Densidad, tipografía, tamaños de control | Geometría | Transición coordinada de 14.4: las células viajan a su sitio |

Una célula en vuelo lleva `transition: none` (`cells.ts:968`), así que un cambio que toca las dos cosas se aplica en dos pasos: primero la geometría y después la pintura. Sin medir: el coste de esa transición de pintura en toda la página; si no cabe en el fotograma (§8.8), se limita a las superficies.

**Lo que el motor exige a un tema.** La membrana de divisiones y fusiones (§8.4) solo se dibuja sobre envolturas de color liso: con degradado o imagen la célula conserva su envoltura y no hay mitosis (`cells.ts:998-999`), y con fondo translúcido no hay borde hasta el final (§8.6, límite 4). Lee el radio de una esquina y el borde de un lado (`cells.ts:994-996`). El contrato fija por eso que las superficies de tarjeta son opacas y lisas, con borde y radio iguales en los cuatro lados, y el validador lo comprueba. Un tema que quiera cristal o degradado en las tarjetas lo declara y pierde la membrana: se sabe al construir, no al verlo.

**Nombres reservados.** El core ya escribe `--fx-on` (`switch.ts:7`) y `--fx-open` (`dialog.ts:7`), y usa `data-fx` y catorce atributos `data-fx-*` de identidad y estado. El generador rechaza un token con esos nombres. Los atributos de configuración de esta sección (`data-fx-theme`, `-mode`, `-density`, `-radius`, `-shell`, `-content`, `-grid`, `-detail`) no coinciden con ninguno (grep del 2026-11-20).

**Sin `!important` en las capas.** El core inserta una regla sin capa, `[data-fx-unclip]{overflow:visible!important}` (`cells.ts:390-395`), para que nada corte a una célula que llega. Entre declaraciones `!important`, las de una capa ganan a las que no tienen capa; una sola en `fx.*` sobre `overflow` la anularía. Es la regla de la cascada por capas, no reverificada hoy.

### 14.4 Layout configurable

La configuración es un objeto serializable. La aplicación lo guarda; Fluxus lo valida y lo aplica.

```ts
interface LayoutConfig {
  version: 1;
  shell: 'rail' | 'rail-compact' | 'top' | 'dock' | 'focus';
  content: 'fixed' | 'fluid' | 'narrow';
  grid: 'columns' | 'auto' | 'list' | 'board' | 'bento';
  gridMin?: number; // ancho mínimo de columna en `auto`, en rem
  detail: 'side' | 'page' | 'modal';
  density: 'compact' | 'comfortable' | 'spacious';
  screens?: Record<string, Partial<Omit<LayoutConfig, 'version' | 'screens'>>>;
}
```

**Resolución**, de menos a más específico: defecto de Fluxus ← defecto del tenant ← preferencia del usuario ← ajuste de esa pantalla. `parseLayoutConfig` rellena lo que falta, recorta lo que se sale de rango y descarta lo que no conoce; `version` permite migrar configuraciones guardadas.

**Aplicación.** `AppShell` escribe la configuración como atributos (`data-fx-shell`, `data-fx-content`, `data-fx-grid`, `data-fx-detail`, `data-fx-density`) en su propio elemento, no en `<html>`, para que una pantalla pueda llevar su ajuste. Con SSR los escribe el servidor, así que no hay parpadeo ni salto de layout. Cada valor es una regla de `grid-template-areas` en `layout.css`.

| `shell` | Armazón |
|---|---|
| `rail` | Barra lateral de 232 px con icono y texto |
| `rail-compact` | Barra lateral de 56 px, solo iconos |
| `top` | Navegación en la cabecera |
| `dock` | Barra inferior. Es además el destino automático en contenedores estrechos |
| `focus` | Sin navegación: solo el contenido y una salida |

| `grid` | Rejilla |
|---|---|
| `columns` | 12 columnas; cada bloque declara cuántas ocupa |
| `auto` | Tantas columnas como quepan con un ancho mínimo |
| `list` | Una columna de filas |
| `board` | Carriles en horizontal; se desplaza el tablero entero, no cada carril |
| `bento` | Áreas con nombre de tamaños distintos |

La rejilla tipo mampostería queda fuera por ahora: no comprobé que esté disponible en todos los navegadores.

**Primitivas de layout:** `Grid`, `Stack`, `Cluster` y `Split`. Los componentes nunca fijan márgenes exteriores; el espacio lo pone la primitiva que los contiene.

**Adaptación.** Las rejillas responden al ancho de su contenedor, no al de la ventana. `auto` no necesita consulta (`repeat(auto-fill, minmax(…, 1fr))`). Las container queries se usan con una regla: **cambian las pistas de una rejilla, nunca el interior de una célula.** Las unidades de contenedor (`cqi`) sí pueden usarse dentro: son continuas y solo recortan (14.16). El motor anima el ancho de cada célula con geometría real, fotograma a fotograma (`cells.ts:951-956`, `:1212`), y también el del contenedor (`cells.ts:1269`). Una consulta sobre ese ancho cambiaría el interior de la tarjeta de golpe al cruzar el umbral, a mitad de vuelo, y el relevo de contenido no lo vería: compara nodos (`isEqualNode`, `cells.ts:2732`) y el nodo es el mismo. Esto es inferencia de la lectura del código, no una medición; se prueba en la v0.15. La variante de una tarjeta (horizontal, vertical, compacta) la decide un atributo que escribe quien la pinta: ese cambio sí llega al motor en un render, el hijo que cambia se releva (`cells.ts:2714-2752`) y lo que lleva nombre (`<Part>`) viaja. Las alineaciones internas de tarjetas hermanas usan `subgrid`.

**Animación.** El armazón es un `<Cells>` y sus zonas (navegación, cabecera, contenido, detalle) son células. El escenario de pantallas de §9 pasa a ser una región dentro de la célula de contenido (§13). Cambiar la configuración es una transición de §8 con el esquema `standard`: la barra se pliega, el contenido crece y las tarjetas viajan a su sitio, todo en el mismo movimiento.

Para eso todos los contenedores afectados tienen que medir antes del cambio, y hoy no pasa solo:

- `<Cells>` mide cuando él mismo renderiza (`getSnapshotBeforeUpdate`, `packages/react/src/cells-base.tsx:73-76`, `:182-185`). Un hijo que React recibe ya hecho, como el contenido de un server component, no renderiza cuando cambia el estado del armazón: su región no mide y salta. El escenario de social-studio ya lo resuelve a mano para la navegación, leyendo la ruta para renderizar en el mismo commit (`apps/web/components/motion/ScreenStage.tsx:12-14`).
- `followWidth` anima un cambio de ancho sin render (`cells.ts:3013-3028`), pero aquí no basta: el ancho de la región cambia en cada fotograma mientras el armazón se mueve, y de un cambio continuo solo se anima el primero (§13.4, límite 4). Tampoco ve cambios de alto ni de una sola célula, que es lo que produce la densidad.

El mecanismo es una **transición coordinada** del core: mide todos los motores vivos de la página, aplica el cambio y los reproduce a la vez. `LayoutProvider`, de cliente, es su envoltorio en React: guarda la configuración y la cambia dentro de esa transición. Así funciona igual en HTML a mano.

**Lo que el core tenía que ganar antes: hecho el 2026-11-20** (detalle y auditoría en 14.14):

1. Una célula que cambia de ancho con una región dentro. Estaba roto de dos maneras; arreglado.
2. La transición coordinada, `layoutTransaction(mutar)` (`cells.ts:429`).
3. Esquema por transición: `play({ scheme })` y `to(mutar, { scheme })` (`cells.ts:111`, `:2105`).
4. Células `sticky` y `fixed`: funcionaban; ahora tienen prueba.

**Plegar la barra.** Las etiquetas no se quitan del DOM ni se ocultan con `display`: la célula se estrecha y las recorta, y vuelve a descubrirlas al abrirse. Un hijo que desaparece dentro del mismo nodo lo hace de golpe (§8.6, límite 21). Icono y etiqueta son `<Part>`.

**El paso automático a `dock`** en estrecho es un cambio de CSS por ancho, sin render: le corresponde a `followWidth` del armazón (`cells.ts:3013-3028`), con el límite de §13.4 al arrastrar la ventana. Sin probar; va en `verify-layout`.

**El detalle nace de lo que lo abrió, en los tres modos.** `side`: una célula nueva con `from` de la tarjeta (división, §8.3). `page`: la tarjeta es la cabecera de la pantalla siguiente y el resto brota de ella (§9.1). `modal`: `attachDialog` desde la tarjeta (§10.2). Cerrar es el mismo camino de vuelta.

**Límites que se fijan desde el diseño:** no toda combinación es válida (`board` con `detail: 'side'` no cabe en `narrow`); la tabla de combinaciones admitidas se escribe y se prueba. Ninguna configuración puede bajar el objetivo táctil de 44 px en `dock` ni el contraste del tema. El tablero es un contenedor con scroll propio: una tarjeta que vuelve a él desde fuera se corta en su borde mientras llega (§13.4, límite 3).

### 14.5 Componentes

Diseño atómico: átomos, moléculas, organismos y plantillas, en las carpetas de 14.2. El catálogo de partida y lo que hoy existe en cada sitio está en `social-studio/reference/17-componentes.md`.

Reglas de todos:

- **Componente de servidor por defecto.** `'use client'` solo en la pieza con interacción.
- **El estado vive en el DOM**, como ya hace el resto de Fluxus (§10): `aria-current`, `aria-selected`, `aria-expanded`. El CSS selecciona por esos atributos y por `data-variant`, `data-size` y `data-tone`. Sin utilidades de concatenar clases.
- **Elementos nativos para la semántica, el core para el movimiento.** `<dialog>` ya funciona así (`attachDialog`, `dialog.ts:41`, `:68`). `<details>` y `popover` abren y cierran de golpe por sí solos: se usan solo con una primitiva del core que intercepte el cierre, como hace el diálogo con `cancel` (§10.2).
- **Accesibilidad de serie:** nombre accesible obligatorio en los que solo llevan icono, foco siempre visible, todo operable con teclado.
- **Polimorfismo con `as`**, como `Press` y `Stagger` (`packages/react/src/components.tsx:22`, `:78`).
- **Sin iconos propios de terceros:** `Icon` recibe un SVG o un nombre de un registro que rellena la aplicación.
- **Un fichero CSS por componente**, para que cada pantalla cargue solo lo que usa, y `styles.css` con todo.

**Contrato de movimiento.** Cada componente declara qué primitiva del core lo mueve. Uno sin fila aquí no se construye.

| Componente | Primitiva del core | Qué se ve |
|---|---|---|
| `Button`, `IconButton`, `NavItem`, `LinkCard` | `attachPress` | Se hunde y vuelve con spring; halo desde el punto del toque |
| `Badge`, textos de estado, icono que cambia, marca de `Checkbox`, mensaje de error de `Field` | `createSwap` | El valor viejo sale, el nuevo entra y el ancho se ajusta |
| Cifras | `createCounter` | Ruedan hasta el valor nuevo |
| `Switch` | `attachSwitch` | El pulgar cruza con peso y se puede arrastrar |
| `Tabs`, `NavRail`, `TopBar`, `BottomBar` | `attachIndicator` | La marca se desliza al elemento activo |
| `AppShell`, `Grid`, `NavRail` plegable, `Card`, `DataList` | células, `createCellLayout` | Viajan, se dividen, se funden; entran y salen en cascada |
| `Menu` | `attachMenu` | Nace de su disparador y vuelve a él |
| `Select` nativo (desde 14.20; uno propio, sobre `attachMenu`, va con `Menu`) | ninguna: la lista la pinta el sistema | Solo pintura en foco y error |
| `Dialog`, detalle en modal | `attachDialog` | Lo que lo abrió se convierte en él y vuelve (§14.25) |
| `Disclosure` | `createMorph` | El contenedor toma el tamaño nuevo; el contenido sale con trayectoria y entra en cascada |
| Listas que llegan, `EmptyState` | células (desde 14.26; antes, `staggerIn` y `staggerOut`) | Lo que llega entra en su sitio y lo que sale se disuelve; el estado vacío es una célula más de su contenedor |
| Cargas | `attachSkeleton`, `<Bone>`, `<Skeleton>` | El esqueleto es un layout y el contenido sale de él (§12) |
| `Progress` | `spring` | La barra avanza con spring, sin saltos entre valores |
| `Tooltip` | `attachTooltip` (desde 14.23) | Brota del borde de lo que explica y se queda unido a él por un cuello (desde 14.27) |
| `Toast` | células: la pila es un contenedor (desde 14.28) | Cada aviso brota del anterior y se disuelve al irse |
| `Input`, `Textarea` | ninguna | Solo pintura en foco y error |
| `Spinner` | ninguna | La única animación en bucle de CSS; donde haya layout que enseñar se usa esqueleto |

**Lo que el core tiene que ganar antes** (entra en la v0.18):

1. ~~`Tooltip`: una primitiva pública sobre `createReveal`.~~ **Hecho el 2026-11-21 (14.23).**
2. ~~Menú en la capa superior.~~ **Hecho el 2026-11-20, adelantado (14.17).** Se colocaba con `position: absolute` y dentro de la célula de navegación se cortaba (probado, 14.16).
3. Safari y Firefox. Todo §10 está probado solo en Chromium (§10.3, límite 13). Una librería de componentes no se cierra con eso.
4. El interruptor en RTL (§10.3, límite 6).

### 14.6 Presupuesto

Objetivos, sin medir todavía. Se miden como en §10.4.

| Qué | Objetivo (gzip) |
|---|---|
| `tokens.css`, tema base | ≤ 3 kB. **Medido: 2,22 kB** con variantes y el tema OAF dentro (12,4 kB sin comprimir, sin minificar) |
| Delta de un tema | ≤ 1 kB. **Medido: 0,18 kB** (OAF) |
| `layout.css` | ≤ 2 kB. **Medido: 1,83 kB** (7,6 kB sin comprimir, sin minificar) |
| CSS de un componente medio | ≤ 1 kB |
| JavaScript para **aplicar** una configuración guardada | 0 con SSR; un script en línea de ≤ 0,5 kB sin él |
| JavaScript para **cambiarla** en vivo (**medido:** `@fluxus-ui/ui/react` 2,05 kB y `@fluxus-ui/ui/layout` 1,39 kB en gzip, sin el motor) | El motor de células en diferido (14,8 kB medidos en social-studio, 14.12; hoy el panel lo lleva en la primera carga), más `LayoutProvider`: ≤ 1 kB |
| JavaScript propio de un componente | 0 si es de servidor; ≤ 0,5 kB más su primitiva del core (tabla de §10.4) si es de cliente |
| La pila de avisos (`@fluxus-ui/ui/toast`) | ≤ 1,4 kB, minificada. **Excepción decidida por Jhonny el 2026-11-21:** trae su propio DOM, sus relojes y sus voces (14.28). Medido: 1382 B |
| `ConfirmButton` (`@fluxus-ui/ui/react`) | ≤ 768 B, minificado y sin sus dependencias. **Excepción decidida por Jhonny el 2026-11-22** (14.41): el tiempo que se detiene con la atención, el foco que va y vuelve, la protección del doble clic, Escape y el icono que vuela. Medido: 747 B |
| **Cómo se concede una excepción** | Ver 14.41: el presupuesto general no cambia; una excepción tiene nombre, límite medido con poco margen, motivo, fecha y el visto bueno de Jhonny, y la suite la vigila |
| Salto de layout (CLS) al aplicar una configuración guardada | 0 |

### 14.7 Plataforma

Lo que se usa del CSS actual: capas de cascada, anidamiento, container queries de tamaño, `subgrid`, `light-dark()`, `@property`, OKLCH, `color-mix()` y `:has()`. Todos eran Baseline antes de 2026; no se reverificaron el 20 de noviembre. `@starting-style` y las entradas por CSS no se usan: no se pueden interrumpir conservando el impulso y dejarían la entrada fuera del core (§1, principio 2). Comprobados ese día en web.dev: `@scope` es Baseline desde diciembre de 2025 y las container queries de estilo desde mayo de 2026. El posicionamiento por anclas no se usa como requisito: no tiene todas sus partes en todos los navegadores.

### 14.8 Entregas

| Versión | Contenido | Está hecha cuando |
|---|---|---|
| v0.14 **(hecha)** | Paquete, contrato, fuente de tokens, generador, tema base y uno alternativo, densidad, validador (con las reglas de la membrana), `themeToCss` y `validateTheme` para el servidor, variables de movimiento emitidas desde `tokens.ts` | `tokens.css` sale del generador, el validador rechaza un tema con poco contraste o con tarjetas translúcidas sin declararlo, la documentación muestra cada token en claro y oscuro, y cambiar de modo y de acento se ve sin salto |
| v0.15 **(hecha:** core en 14.14, layout en 14.15**)** | **Primero el core:** región dentro de una célula que cambia de ancho, `layoutTransaction`, esquema por transición, células `sticky` y `fixed`. Después `LayoutConfig`, `parseLayoutConfig`, `LayoutProvider`, `AppShell`, los cinco armazones, `Grid`, `Stack`, `Cluster`, `Split` | En la documentación se cambia de armazón, de rejilla y de densidad en vivo, y `verify-layout` comprueba fotograma a fotograma que nada salta |
| v0.16 **(hecha:** 14.16 – 14.18**)** | `NavItem`, `NavRail` plegable, `TopBar`, `BottomBar`, `Tabs`, `Breadcrumbs` | Las tres barras pasan las pruebas de teclado y de nombres accesibles **(hecho)**, y social-studio sustituye su `Sidebar` **(hecho, 14.18)** |
| v0.17 **(hecha:** 14.19 – 14.21**)** | Átomos y formularios: `Button`, `IconButton`, `Icon`, `Badge`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch` con aspecto, `Field`, `Spinner`, `Progress` | El editor de workflow de social-studio usa solo estos campos **(hecho, 14.21)** |
| v0.18 **(hecha:** 14.23 – 14.30; criterio cumplido el 2026-11-21; quedan Safari y Firefox**)** | **Primero el core:** ~~primitiva pública sobre `createReveal`~~ (hecho, 14.23), ~~menú en la capa superior~~ (hecho, 14.17), Safari y Firefox. Después `Card`, `LinkCard`, `Disclosure`, `Menu`, `Dialog`, `Toast`, `Tooltip`, `EmptyState`, `DataList`, y las plantillas `ListDetail` y `ThreePanel` | `apps/web/components/ui` de social-studio queda vacío |

Las deudas de la v0.13 (§13.4 y §13.5) se cierran antes de la v0.15, porque el cambio de layout se apoya en las regiones. Arrastrar entre regiones y los conectores entre células pasan a después de la v0.16.

Ninguna entrega se cierra con una suite de fotogramas en rojo ni con cambios en las anteriores, como hasta ahora (§13.5). Un componente cuyo movimiento todavía no existe en el core espera al core: no se entrega con una animación de CSS de sustituto.

### 14.9 Verificación prevista

- `verify-tokens.mjs` (hecho, 53 comprobaciones; detalle en 14.13): el CSS generado coincide con la fuente, cada tema pasa el validador y un tema roto lo hace fallar.
- `verify-layout.mjs`: cada combinación admitida de armazón, rejilla y detalle, en tres anchos; sin salto de layout al cargar con configuración guardada. Y fotograma a fotograma, como `verify-cells`: de cada armazón a cada otro, entre las tres densidades y en el paso automático a `dock`, cada zona empieza donde estaba, ninguna cambia de tamaño de golpe, ninguna tarjeta cambia de variante en vuelo, la región interior viaja con el armazón, un cambio a mitad de otro frena y gira, y con `prefers-reduced-motion` cambia sin escenario.
- `verify-ui.mjs`: por componente, teclado, atributos ARIA, contraste calculado en claro y oscuro, y tamaño del objetivo táctil. Y su movimiento: tiene entrada y salida, ninguna es instantánea, y una interrupción no salta. Un componente sin fila en el contrato de 14.5 hace fallar la suite.
- Control, como en §12.5: cada prueba de movimiento se ejecuta también con el mecanismo quitado y tiene que fallar.

### 14.10 Decisiones abiertas

1. ~~Paquete.~~ `@fluxus-ui/ui`, creado en la v0.14 con el visto bueno de Jhonny para arrancar.
2. ~~Fuente de los tokens.~~ JSON en el formato estándar; el contrato, en TypeScript (`packages/ui/src/theme/contract.ts`).
3. ~~Temas iniciales.~~ Base neutro y OAF (`packages/ui/tokens/themes/oaf.tokens.json`), con el yema `#ffc629` de `social-studio/apps/web/app/globals.css:22`. social-studio todavía no lo usa.
4. **Dónde guarda la aplicación la configuración.** En social-studio, en el esquema nuevo: preferencia por usuario y defecto por tenant.
5. **El tablero.** Aceptar que una tarjeta que vuelve a un tablero con scroll se corte en su borde (§13.4, límite 3), o resolverlo en el core antes de la v0.18.

### 14.11 Auditoría contra el core (2026-11-20)

Jhonny, al aprobar el plan: «todo debe seguir el core de fluxus y sus animaciones de alta calidad». Se releyó la sección contra `packages/core/src` y `packages/react/src`. Lo que estaba mal en la primera redacción:

1. Decía que cambiar la configuración «no vuelve a renderizar» y que el motor animaba el resto. El motor no anima lo que no mide (`cells-base.tsx:73-76`; `cells.ts:3013-3028` solo cubre el ancho): eran saltos. Corregido en 14.1 y 14.4.
2. Proponía container queries sin límite. Sobre una célula cuyo ancho se anima, cambian su interior a mitad de vuelo. Corregido en 14.4.
3. Decía «una sola fuente para CSS y JavaScript» en los tokens de movimiento. Un tema que cambiara la variable no cambiaría el motor. Corregido en 14.3.
4. Ponía `popover`, `<details>` y `@starting-style` como base, que abren, cierran y entran sin pasar por el core. Corregido en 14.5 y 14.7.
5. No decía qué primitiva mueve a cada componente ni qué le falta al core para moverlos. Añadido en 14.4, 14.5 y 14.8.
6. Los temas de tenant no pueden generarse al construir. Añadido en 14.3.
7. El presupuesto decía 0 JavaScript para cambiar de layout. Es 0 para aplicar. Corregido en 14.6.

Lo que no se pudo comprobar leyendo: el comportamiento real de una región dentro de una célula que cambia de ancho (después medido y arreglado, 14.14), el de las consultas de contenedor en vuelo y el de un menú dentro de un panel con scroll. Son inferencias y cada una tiene su prueba asignada.

### 14.12 Carga en diferido (auditoría del 2026-11-20)

Jhonny: «audita si on-demand o lazy puede facilitarnos temas de rendimiento en todos los frentes». Cargar más tarde ayuda cuando quita peso de antes del primer pintado. Daña cuando hace que algo llegue tarde y salte. La tabla dice qué va en cada sitio.

| Qué | Cuándo se carga | Por qué |
|---|---|---|
| Tokens, tema del tenant, `layout.css` y CSS del armazón | Con el documento, bloqueante | Si llegan tarde la página cambia de aspecto a la vista |
| CSS de un componente | Con la ruta que lo usa, nunca después del pintado | El empaquetador ya lo parte por ruta; en diferido sería un destello sin estilo |
| Marcado de servidor (`/markup`) | No envía JavaScript | §11 |
| Primitivas pequeñas: press, swap, indicador, morph | Con el componente de cliente que las usa | Pesan entre 0,9 y 3,5 kB cada una (§10.4) y responden al primer toque |
| Motor de células | Después del primer pintado, siempre (`/lazy`) | 14,8 kB que no hacen falta para pintar |
| Lo que solo existe tras una acción: contenido de un diálogo o de un menú, panel de configuración, un editor pesado | A la intención: al posar el puntero o enfocar el disparador | No lo abre todo el mundo, y entre la intención y el clic hay tiempo de traerlo |
| Imágenes y vídeo | Al acercarse a la pantalla, con la caja reservada | Un alto que cambia sin render no se anima (§13.4, límite 4) |

**Reglas para que cargar tarde no rompa el movimiento:**

1. **Una transición espera a su motor; nunca se reproduce sin él.** `layoutTo` ya lo hace (`packages/react/src/cells-base.tsx:381-384`). Un cambio declarativo anterior al motor se aplica en seco (§11.4, límite 1) y una región que monta sin motor no recoge lo que le llega (§13.4, límite 1). Por eso los enlaces del escenario y `LayoutProvider` esperan a `preloadCells()` antes de cambiar nada. El motor se pide al montar el primer `<Cells>` (`cells-base.tsx:169-172`), así que la espera es lo que tarde en bajar.
2. **Lo que llega tarde llega como layout.** Esqueleto con los mismos `id` (§12), nunca un hueco que se rellena.
3. **Nada en diferido cambia el tamaño de una caja ya pintada.** Medios con `aspect-ratio`; tipografías con métrica de reserva.
4. **Las listas de células no se virtualizan.** Lo que no está en el DOM no puede viajar ni relevarse (§8.2). Se paginan. `content-visibility` sobre células queda sin usar hasta probarlo.
5. **Mientras se trae algo a la intención, el disparador ya responde** (`attachPress`): la espera no se ve como falta de respuesta.

**Trabajo a demanda dentro del motor (propuesta, sin programar).** El motor mide y coloca todas las células del contenedor en cada transición; no mira si están en pantalla (no hay ninguna comprobación de ventana en `cells.ts`). En una rejilla larga, las células que empiezan y acaban fuera de la ventana podrían colocarse directamente en su sitio. Hay que medirlo antes: §8.8 solo mide 24 células.

**Lo que no merece la pena.** Partir el motor en dos (geometría y membrana) no mejora la primera carga, porque el motor entero ya queda fuera de ella. Cargar CSS a demanda ahorra poco y cuesta un destello.

**Medido en social-studio** (compilación de producción de una copia, Next 15.5.28, JavaScript en gzip; el marco de Next y React pesa 100,3 kB y es igual en los dos casos):

| Ruta | Hoy, todo de `@fluxus-ui/react` | Con `/lazy`, `/base` y `/markup` |
|---|---|---|
| Portada del panel | 37,8 kB propios, con el motor dentro (16,1 kB) | 23,0 kB; el motor llega después (14,8 kB) |
| Episodios | 38,0 kB | 24,3 kB |
| Ficha de episodio | 40,6 kB | 26,9 kB |
| Editor de workflow | 61,7 kB | 48,3 kB |

Son unos 14 kB menos de JavaScript propio por ruta, entre el 22 % y el 39 %. El cambio son solo las importaciones de 24 ficheros. Límites de la medida: cuatro páginas se sustituyeron por otras con las mismas importaciones y tres del laboratorio faltan (el puente no copia rutas tan profundas), y se compiló sin las tipografías de Google ni el cliente de Prisma. La tabla que imprime Next no sirve para esto: da 123 kB para la portada en los dos casos porque no cuenta lo que carga el layout.

Lo que queda en la primera carga es `@fluxus-ui/react/base` entero, 13,7 kB con todos los controles, porque dos módulos de servidor importan de él y Next no recorta un módulo de cliente importado desde el servidor (§11.3). `@fluxus-ui/ui` lo evita con una subruta por componente (14.2). Sin medir cuánto ahorra.

### 14.13 Tokens: lo construido en la v0.14 y su auditoría (2026-11-20)

**Qué hay.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| Contrato | `packages/ui/src/theme/contract.ts:16` | Los 92 tokens que todo tema cumple, con su tipo. Los pares de contraste (`:114`), las superficies de la membrana (`:146`), los mínimos (`:149`) y los nombres reservados (`:152`) |
| Fuente | `packages/ui/tokens/base.tokens.json`, `tokens/themes/oaf.tokens.json` | Valores. El tema OAF son 13 líneas: sus semillas, dos pasos del acento y el texto sobre el acento |
| Motor | `packages/ui/src/theme/engine.ts` | `validateTheme` (`:341`), `tokensToCss` (`:481`), `themeToCss` (`:530`), `describeTokens` (`:540`). Funciones puras, sin DOM: sirven en el build y en un servidor |
| Hoja | `packages/ui/css/tokens.css` | Generada y versionada. `node packages/ui/scripts/build-tokens.mjs` se detiene si un tema no pasa |
| Cambio de apariencia | `packages/ui/src/appearance.ts:50` | `applyAppearance(el, { mode, theme, accent, radius })` |
| Página | `docs/tokens.html` | Cada token con su valor y su color en claro y en oscuro, los controles en vivo y la tabla de contraste por tema. `node build-tokens-docs.mjs` |

Entradas del paquete: `@fluxus-ui/ui/theme` (servidor y build), `@fluxus-ui/ui/appearance` (navegador) y `@fluxus-ui/ui/tokens.css`.

**Nombres.** La ruta del token es el nombre de la variable: `surface.page` es `--fx-surface-page`. Una semilla pierde su grupo (`seed.accent.h` es `--fx-accent-h`) y un token llamado `default` pierde ese nombre (`accent.default` es `--fx-accent`) (`engine.ts:72`).

**Dónde se ponen los atributos, y por qué.** Una variable CSS se resuelve en el elemento donde se declara, no donde se usa. Si `--fx-accent-9` se declarase solo en `:root`, cambiar la semilla en un elemento de dentro no cambiaría nada. Por eso:

- Todo lo que sigue a una semilla se declara en `:root` y otra vez en cualquier `[data-fx-theme]` (`engine.ts:503`). El acento propio de un usuario se escribe en ese mismo elemento, o en `:root`.
- Cada variante (`data-fx-density`, `data-fx-radius`) vuelve a declarar los tokens que leen lo que cambia (`engine.ts:300`): `--fx-button-h` sigue a `--fx-control-h-md`.
- `data-fx-mode` solo cambia `color-scheme`; los colores con dos valores usan `light-dark()` y se resuelven donde se pintan.
- Un tema dentro de otro funciona entre los temas de la misma hoja: `[data-fx-theme='base']` recupera lo que los otros cambian (`engine.ts:516`).

**El validador rechaza** un tema al que le falta un token del contrato o le sobra uno (salvo los de la app, bajo `app.`: §15.9), con un tipo distinto, con una referencia a algo que no existe o a sí mismo, con un valor mal formado, con un nombre reservado por el motor, con un par por debajo de su contraste en claro o en oscuro, con una tarjeta translúcida sin declararlo (`capabilities.membrane: false`), con el objetivo táctil por debajo de 44 px o con el texto por debajo de 14 px. Avisa, sin rechazar, de los colores que quedan fuera de sRGB. Con `{ seeds }` comprueba el acento que elige un usuario antes de guardarlo.

**Cambiar de apariencia.** `applyAppearance` pone `data-fx-theming` en el elemento, cambia los atributos y lo quita 300 ms después. Mientras está, los colores, las sombras y el radio hacen una transición de `duration.normal`. Un cambio que cae sobre otro sigue desde el color en el que estaba. La densidad no pasa por aquí: mueve cajas y es una transición de layout; en la página de tokens la hace `createCellLayout().to()`.

**Auditoría.** `node build-tokens-docs.mjs && node verify-tokens.mjs`, 53 de 53 en Chromium 1243 (Linux, sin GPU):

- Generador: el CSS versionado es el que sale de la fuente; las capas se declaran primero; ninguna regla lleva `!important`; presupuestos de 14.6.
- Validador: base y OAF pasan sin avisos; once temas rotos se rechazan, cada uno por su regla; la tarjeta translúcida pasa a aviso cuando se declara.
- Pintado: los 64 colores opacos de cada tema, leídos de la página en ocho situaciones (claro, oscuro, modo del sistema, OAF en los dos modos, base dentro de OAF, acento de usuario), coinciden con lo que calcula el motor con un byte de margen por canal. Es lo que garantiza que el contraste que comprueba el validador es el que se ve.
- Variantes: densidad y radio llegan a los tokens que dependen de ellos; el objetivo táctil no cambia; tema y densidad juntos en un elemento; el CSS de la aplicación gana a los tokens aunque vaya antes.
- Movimiento: las variables de duración y curva son las de `@fluxus-ui/core`.
- Apariencia: modo, acento, tema y radio cruzan en vez de saltar (al menos seis valores intermedios, ningún escalón grande), empiezan donde estaban y llegan al valor exacto; un cambio interrumpido da la vuelta sin salto; con `prefers-reduced-motion` no hay transición. **Control:** con `animate: false` el mismo cambio salta, así que la prueba distingue.
- Página: lista todos los tokens, la densidad es una transición de células y no deja restos.

`tsc --noEmit` del paquete, sin errores. El core no se tocó, así que sus suites no se volvieron a ejecutar.

**Límites conocidos.**

1. Probado solo en Chromium. `light-dark()`, OKLCH y las capas se dieron por Baseline sin reverificar (14.7).
2. Una variante puesta en un elemento **dentro** del que lleva el tema vuelve a declarar los tokens que dependen de ella, y ahí se pierde el valor que el tema les hubiera dado directamente. En el mismo elemento no pasa: es donde las pone `AppShell`.
3. El tema de un tenant servido en su propia hoja no se puede deshacer con `data-fx-theme="base"` en un elemento de dentro: la hoja común no sabe qué cambió.
4. Las rampas son proporcionales a la semilla, y el croma que cabe en sRGB depende del tono: un amarillo admite menos que un azul. El tema OAF baja el croma de su semilla a 0,1 y fija a mano el paso 9 con su yema. Un tema que no lo haga recibe el aviso.
5. `[data-fx-theming] *` activa la transición en toda la página durante 300 ms. Su coste no está medido en una página grande.
6. Una célula en vuelo lleva `transition: none` (`cells.ts:968`): si cambia de color en ese momento, salta.
7. Los nombres de las tipografías están en los tokens, pero el paquete no trae las fuentes.
8. El generador escribe el CSS legible, sin minificar: lo minifica quien empaqueta.
9. La suite no se ha ejecutado en el Mac de Jhonny.

### 14.14 Core de la v0.15: un cambio que alcanza a varios contenedores (2026-11-20)

**Lo que pasaba.** Se midió antes de tocar nada, con un armazón cuya célula de contenido lleva una rejilla de siete tarjetas: plegar la navegación da a la rejilla una cuarta columna.

| Quién mide | Qué se veía con el motor de la v0.13 |
|---|---|
| Solo el contenedor exterior (`shell.to(…)`, o un `<Cells>` que renderiza con la región dentro sin renderizar) | La célula crecía bien, las tarjetas se quedaban en tres columnas todo el vuelo y al final saltaban a su sitio: 675 px en un fotograma |
| Los dos, primero el interior (el orden en que React hace los commits) | Las tarjetas viajaban, pero **el layout terminaba roto**: la rejilla se quedaba con su ancho viejo en línea y la célula con su alto viejo |
| Los dos, primero el exterior | Como el primer caso |

La inferencia de 14.11 era cierta, y había además un defecto que no se había visto: el segundo caso.

**Por qué.** Dos motores anidados se estorbaban. El interior, al sacar sus células del flujo, fija el tamaño de su contenedor al de partida; el exterior medía después su destino a través de ese tamaño falso. Y el exterior trataba el contenedor de la región como contenido suyo: le guardaba el ancho en línea (el de partida, que había escrito el otro motor) y se lo devolvía al terminar.

**Lo que hace ahora el motor.**

- **Registro de motores** (`cells.ts:414`). Cada layout vivo de la página está apuntado.
- **Medir juntos.** `snapshot()` de un contenedor hace medir también a los que tiene dentro (`cells.ts:1908`), y su `play()` los reproduce primero, del más interior al más exterior (`cells.ts:1966`). Una transición del armazón arrastra así a sus regiones sin que nadie se lo pida.
- **Ver el destino antes de estorbarse.** Antes de sacar nada del flujo, cada motor hace que los que tiene alrededor anoten dónde acaban (`foresee`, `cells.ts:1920`). El que reproduce después usa esa anotación si otro se le ha puesto en medio (`cells.ts:2008`).
- **El contenedor de una región es suyo.** El motor exterior no le guarda ni le devuelve el ancho (`cells.ts:1304`, `:524`), y no releva al hijo que es, o que contiene, una región en transición (`cells.ts:1936`): lo de dentro ya se mueve solo.
- **`layoutTransaction(mutar, { scheme })`** (`cells.ts:429`). Para un cambio que no es de ningún contenedor en particular, como la densidad: miden todos, se aplica, anotan todos su destino y se reproducen de dentro afuera.
- **Esquema por transición.** `play` y `to` aceptan `{ scheme }` para esa vez; la siguiente vuelve al del layout.

`@fluxus-ui/core` exporta `layoutTransaction` desde la raíz y desde `/cells`. Los bindings de React no cambian: `<Cells>` sigue midiendo en `getSnapshotBeforeUpdate`, y ahora ese mismo camino da el resultado bueno.

**Auditoría.** Chromium 1243, Linux, sin GPU.

- `verify-transaction.mjs`, nueva, 37 de 37. Para cada una de las tres maneras de la tabla: cada caja empieza donde estaba, las tarjetas viajan (su mayor paso entre dos fotogramas es menos del 10 % del recorrido, no el recorrido entero), el armazón no da saltos, la región no se sale de su célula, todo acaba en su sitio y no quedan estilos. Además: la región dentro de un envoltorio; tres niveles (armazón, rejilla y una lista dentro de cada tarjeta) con un cambio de densidad en el que los tres pasan por tamaños intermedios; una transición devuelta a mitad de camino, que da la vuelta sin salto; el esquema de una sola transición (el cuello se rompe hacia los 230 ms en vez de hacia los 400, y la siguiente transición vuelve a los 400); una célula `sticky` con la página desplazada y otra `fixed`, que crecen sin moverse de su sitio y vuelven a estar ancladas; `prefers-reduced-motion`; y una región que desaparece con el cambio.
- **Control:** una región que no pudo medir antes salta 571 px en un fotograma, y la suite lo ve. Sin eso, las medidas de arriba no probarían nada.
- Lo anterior, sin cambios: `verify-cells` 62/62, `verify-regions` 28/28, `verify-components` 80/80, `verify-tokens` 53/53, `verify`, `verify-exit` y `verify-nowaapi` sin errores.
- `examples/next-screens`: 60 de 60 en producción y 60 de 60 en desarrollo, con React 19 y Next 15.5.28. La suite sale con código 1 por un recurso que responde 404; pasa igual con el motor de la v0.13, así que no es de este cambio.
- `tsc --noEmit` de `@fluxus-ui/core` y de `@fluxus-ui/react`, sin errores.

**Coste.**

| | Antes | Ahora |
|---|---|---|
| Entrada `cells`, minificada y en gzip (tsup) | 16,17 kB | 16,73 kB |
| `snapshot()` + `play()` sin cambios, 24 células | 0,43 ms | 0,42 ms |
| Lo mismo con una región de dos células dentro de cada una de las 24 | 0,40 ms (las regiones no se medían) | 1,59 ms |

El último número es el precio de arrastrar a las regiones: unos 0,05 ms por región en cada render del contenedor que las lleva. Con las pocas regiones de una pantalla normal no se nota; no es para una región por fila de una tabla. Las cifras de peso son de `tsup --minify` y no se comparan con las de §10.4, que son de esbuild.

**Límites conocidos.**

1. Los motores exterior e interior usan cada uno su spring. Con el mismo esquema van a la par; con esquemas distintos, la región y su célula llegan con unos fotogramas de diferencia.
2. No hay prueba con React de este caso concreto: el orden de React se reproduce a mano en la suite. La de Next cubre regiones, no una célula que cambia de ancho con una región dentro. Llega con `LayoutProvider`.
3. La anotación del destino da por hecho que el DOM ya no cambia entre que el primer motor reproduce y el último. Dos cambios distintos sobre contenedores anidados en la misma tarea, cada uno con su `play()`, no lo cumplen.
4. La copia de social-studio (`packages/fluxus-core`) sigue en la v0.13: no se ha vuelto a copiar.
5. No se ha ejecutado en el Mac de Jhonny, ni en Safari ni en Firefox.

### 14.15 Layout configurable: lo construido en la v0.15 y su auditoría (2026-11-20)

**Qué hay.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| La configuración | `packages/ui/src/layout/config.ts` | `parseLayoutConfig` (`:82`) lee lo guardado, sea lo que sea, y devuelve una configuración completa y válida. `resolveLayout` (`:103`) aplica las capas: defecto, tenant, usuario y, dentro de cada una, lo propio de la pantalla. `admit` (`:69`) convierte una combinación sin sitio en la más cercana que lo tiene. `layoutAttrs` (`:114`) da los atributos |
| La hoja | `packages/ui/css/layout.css` | Armazones, anchos de contenido, rejillas y primitivas, en `@layer fx.layout`. Escrita a mano; lee los tokens |
| Sin framework | `packages/ui/src/layout/apply.ts` | `writeLayout` (`:14`) escribe los atributos, como hace el servidor. `applyLayout` (`:23`) los cambia dentro de `layoutTransaction` |
| React | `packages/ui/src/react/` | `LayoutProvider` (`provider.tsx:30`) guarda la configuración y la cambia como una transición de toda la página. `AppShell` (`shell.tsx:22`) pinta el armazón con sus zonas como células. `Grid` (`shell.tsx:66`) es una rejilla cuyos hijos son células. `useLayout` (`provider.tsx:55`) |
| Marcado | `packages/ui/src/markup.tsx` | `Stack`, `Cluster` y `Split`, sin `'use client'` |
| Página | `docs/layout.html` | Un armazón al que se le cambia todo en vivo. `node build-layout-docs.mjs` |

Entradas nuevas: `@fluxus-ui/ui/layout` (servidor y navegador), `@fluxus-ui/ui/react` (cliente), `@fluxus-ui/ui/markup` (servidor) y `@fluxus-ui/ui/layout.css`.

**Cómo se usa en React.**

```tsx
<LayoutProvider initial={guardado} tenant={porDefectoDelTenant} onChange={guardar}>
  <AppShell nav={<Navegacion />} header={<Cabecera />} screen={pantalla}>
    {children}
  </AppShell>
</LayoutProvider>

const { settings, setLayout } = useLayout();
await setLayout({ shell: 'rail-compact' });            // para todo
await setLayout({ grid: 'board' }, { screen: 'agenda' }); // solo para esa pantalla
```

`initial` llega tal cual de la base de datos: se valida dentro. `onChange` recibe la configuración entera después de cada cambio. El motor se pide con `import()` en el momento del cambio, así que es el mismo trozo que la página ya carga en diferido (14.12).

**El armazón.** Un `<Cells>` con hasta cuatro células: `fx-nav`, `fx-header`, `fx-main` y `fx-detail`. La barra lateral plegada y el armazón `focus` son el mismo marcado con otro ancho de columna: las etiquetas se recortan, no se quitan, y en `focus` la navegación lleva `inert` (en React 19 no lo llevaba hasta el arreglo de 14.18). La barra inferior es `sticky`. En un contenedor de menos de 48 rem la navegación baja sola, con una container query sobre el anfitrión del armazón (`layout.css:127`).

**Las rejillas.** El estilo viene del atributo del armazón, salvo que la rejilla lleve el suyo. `columns` reparte doce columnas y cada hijo dice cuántas ocupa con `--fx-span`; `auto` no usa ninguna consulta; `board` desplaza el tablero entero; `bento` usa `data-fx-size`. Las dos container queries que hay cambian pistas (`layout.css:182`), nunca el interior de una célula.

**El ancho del contenido** no usa porcentajes: la célula de contenido es una rejilla de tres columnas, dos márgenes que se reparten lo que sobra y la del medio con el ancho máximo (`layout.css:37`). En la primera versión era un `padding` en porcentaje y el contenido se salía por debajo del detalle: el porcentaje no se resolvía contra el ancho de la célula.

**Combinaciones.** Las dos que no caben se corrigen al leer: contenido estrecho con detalle al lado pasa a detalle en página, y tablero con contenido estrecho pasa a contenido fluido. El detalle que no va al lado no ocupa sitio (`layout.css:99`); para verlo salir, se quita del armazón en el mismo cambio, como hace `AppShell`.

**Lo que hubo que arreglar en el core mientras tanto** (los dos defectos ya estaban en la v0.13):

1. **Células ancladas al borde lejano.** La barra inferior salía volando 1.520 px durante una transición que no la tocaba y volvía al terminar. Una célula en vuelo se coloca con `left` y `top`, pero si su CSS le pone además `bottom` y `align-self: end`, el navegador la alinea dentro del hueco que queda entre los dos bordes y gana el de abajo. Ahora el motor anula `right`, `bottom`, `align-self` y `justify-self` mientras dura (`cells.ts:958`, `:478`).
2. **Un cambio de ancho sin render con contenedores anidados.** Al estrechar la ventana, la rejilla se quedaba con un ancho fijo en línea para siempre. Cada contenedor seguía su propio aviso del navegador, y el exterior, que llegaba antes, fijaba el ancho del interior. Ahora el primero que recibe el aviso despierta a los de alrededor que también cambiaron de ancho y van todos en el mismo cambio (`cells.ts:3002`, `:3022`).

**Auditoría.** `node build-layout-docs.mjs && node verify-layout.mjs`, 66 de 66 en Chromium 1243 (Linux, sin GPU), cuatro pasadas seguidas iguales:

- Configuración: nada, basura o una versión futura dan una configuración válida; lo desconocido se descarta y lo que se sale de rango se recorta; las capas se aplican de menos a más específica; lo de una pantalla no llega a las demás.
- Estructura: las 225 combinaciones de armazón, ancho, rejilla y densidad, a 1.280, 900 y 400 px. En ninguna la página se desplaza de lado, ninguna tarjeta se sale del contenido, la navegación no pisa el contenido y mide al menos 44 px, y en estrecho o en `dock` está abajo.
- Sin salto al cargar: con la configuración escrita en el HTML, las cajas no se mueven cuando llegan los scripts.
- Transiciones, fotograma a fotograma: de cada armazón a cada otro (20), entre las tres densidades (6), seis cambios de rejilla y tres de ancho. Cada una empieza donde estaba, pasa por posiciones intermedias, no da ningún paso grande (entre armazones, el mayor es menos del 10 % del recorrido), acaba donde acaba el layout sin animar y no deja estilos.
- **Control:** el mismo cambio escrito sin el motor mueve la navegación 176 px de golpe, y la suite lo ve.
- Devuelta a mitad de camino, da la vuelta sin salto. Con `prefers-reduced-motion` cambia de una vez.
- La barra inferior, con una página más larga que la ventana y desplazada, no se mueve de abajo en ningún fotograma mientras cambia el contenido.
- Al estrechar la ventana, la navegación viaja hasta abajo y no queda ningún estilo en línea.
- **React 18 en StrictMode:** `setLayout` escribe los atributos; el armazón viaja; **la rejilla, que es un elemento que React no vuelve a renderizar, viaja con él** (824 px en 38 fotogramas intermedios); la densidad viaja; `onChange` recibe cada configuración; lo de una pantalla no mueve otra.
- La página: los controles muestran la combinación admitida, y el detalle sale y vuelve como célula.

Lo anterior, con el core modificado: `verify-cells` 62/62, `verify-regions` 28/28, `verify-components` 80/80, `verify-transaction` 37/37 (con la célula anclada al borde lejano añadida), `verify-tokens` 53/53, el ejemplo de Next 60/60 en producción y en desarrollo, y `tsc` de los tres paquetes sin errores.

**Límites conocidos.**

1. La prueba de React es con React 18, el del espacio de trabajo. El ejemplo de Next (React 19) no tiene todavía una pantalla con `LayoutProvider`.
2. El detalle en `page` y en `modal` no está construido: son la pantalla siguiente (§9) y `Dialog` (v0.18). Hoy solo existe el detalle al lado.
3. La barra inferior es `sticky` dentro del armazón: si el armazón no llena la ventana, queda al final del armazón, no de la ventana.
4. `--fx-layout-detail-width` (24 rem por defecto) todavía no es un token del contrato.
5. `Grid` es un componente de cliente, porque es un `<Cells>`. Sus hijos pueden venir del servidor.
6. La medida de un cambio de ancho sin render tiene que leerse sobre lo pintado: en el mismo fotograma, antes del aviso del navegador, el layout nuevo ya está calculado aunque no se llega a ver. La suite lo tiene en cuenta (`painted`).
7. Sin ejecutar en el Mac de Jhonny, ni en Safari ni en Firefox. `:has()`, las container queries y `100dvh` se dieron por Baseline.

### 14.16 Navegación: lo construido en la v0.16 y su auditoría (2026-11-20)

**El diseño, escrito antes que el código.**

Las tres barras son **un solo componente**. La célula de navegación del armazón es la misma cuando el armazón cambia (14.15), así que lo que hay dentro tiene que ser el mismo elemento antes y después: si la barra lateral y la inferior fueran dos componentes, cambiar de armazón desmontaría uno y montaría otro, y nada viajaría. `Nav` toma la forma del armazón en el que está; `NavRail`, `TopBar` y `BottomBar` son el mismo `Nav` con la forma fijada, para usarlo fuera de un armazón.

Contrato de movimiento (14.5): ningún componente trae animación propia.

| Qué se mueve | Primitiva del core |
|---|---|
| La marca del elemento actual, en las tres barras | `attachIndicator` sobre la lista; lee `aria-current` |
| El toque de un elemento | `attachPress` |
| Plegar y desplegar la barra lateral | Es un cambio de layout (`rail` ↔ `rail-compact`): `layoutTransaction`. El estado plegado **es** la configuración guardada, no un estado aparte |
| Pasar de barra lateral a cabecera o a barra inferior | El mismo cambio de layout; el icono y la etiqueta de cada elemento son partes con nombre y viajan |
| La línea de la pestaña seleccionada | `attachIndicator` con `axis: 'x'` |
| El cambio de panel de unas pestañas | `createMorph` (`useMorph` en React) |
| Las migas | Nada: son marcado |

Reglas:

1. **Plegar recorta, no quita.** La etiqueta sigue en el DOM y sigue siendo el nombre accesible del elemento. La barra mide lo que mide su célula en cada fotograma; el elemento recorta su etiqueta y la marca lo sigue.
2. **La forma no depende del ancho de una célula animada.** Depende del atributo del armazón y, para bajar sola en estrecho, de la misma container query sobre el anfitrión que ya usa `layout.css`.
3. **Un elemento es un enlace o un botón de verdad**, con texto. El icono va con `aria-hidden`. El elemento actual lleva `aria-current="page"`.
4. **Objetivo táctil de 44 px** en las tres formas, también plegada.
5. **Pestañas según el patrón de ARIA**: `tablist`, `tab`, `tabpanel`; un solo tabulador entra en la lista, las flechas, Inicio y Fin cambian de pestaña y la seleccionan.
6. **El armazón empieza con un enlace de salto** al contenido, que solo se ve con el foco.
7. `NavItem` y `Breadcrumbs` son marcado sin `'use client'`. `Nav` y `Tabs` son de cliente porque enganchan primitivas. Sin framework, `attachNav` y `attachTabs` hacen lo mismo sobre HTML escrito a mano.

**Qué hay.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| La barra | `packages/ui/src/react/nav.tsx` | `Nav` (`:28`) pinta `<nav aria-label>` con la lista y dos huecos, `start` y `end`, y engancha `attachNav`. `NavRail`, `TopBar` y `BottomBar` (`:50`, `:52`, `:54`) fijan la forma |
| El elemento | `packages/ui/src/markup.tsx` | `NavItem` (`:45`): un `<li>` con un enlace, o con lo que diga `as` (el enlace del enrutador, un botón). Icono con `aria-hidden` y etiqueta, los dos partes con nombre propio (`useId`) |
| Plegar | `nav.tsx` | `NavCollapseButton` (`:73`) cambia `rail` por `rail-compact` con `setLayout`. Lleva `aria-expanded` y el mismo nombre plegada y abierta. Donde no hay barra lateral no pinta nada |
| Pestañas | `nav.tsx` | `Tabs` (`:120`): `items`, `value` o `defaultValue`, `onChange`, `keep`. Monta solo el panel que se ve, salvo con `keep` |
| Migas | `markup.tsx` | `Breadcrumbs` (`:86`): `<nav><ol>`, el último con `aria-current="page"` y sin enlace; `link` para el enlace del enrutador |
| Sin framework | `packages/ui/src/nav/attach.ts` | `attachNav` (`:24`) y `attachTabs` (`:85`) sobre HTML escrito a mano |
| El armazón | `packages/ui/src/react/shell.tsx` | `AppShell` empieza con el enlace de salto (`:43`), y su contenido es ahora `<main id tabindex="-1">` (`:67`) y su cabecera `<header>` |
| Hojas | `packages/ui/css/` | `nav.css`, `tabs.css`, `breadcrumbs.css` en `@layer fx.components`, y `styles.css` con todas, que genera `scripts/build-styles.mjs` |
| Página | `docs/navigation.html` | La barra en un armazón al que se le cambia la forma, las tres formas sueltas, pestañas y migas. `node build-nav-docs.mjs`. `docs/layout.html` usa ya la barra de verdad |

Entradas nuevas: `@fluxus-ui/ui/nav` (navegador, sin framework), `@fluxus-ui/ui/styles.css`, `@fluxus-ui/ui/nav.css`, `@fluxus-ui/ui/tabs.css` y `@fluxus-ui/ui/breadcrumbs.css`. `Nav`, `NavRail`, `TopBar`, `BottomBar`, `NavCollapseButton` y `Tabs` salen de `@fluxus-ui/ui/react`; `NavItem` y `Breadcrumbs`, de `@fluxus-ui/ui/markup`.

**Cómo se usa en React.**

```tsx
<AppShell
  skip="Saltar al contenido"
  nav={
    <Nav label="Principal" start={<Marca />} end={<NavCollapseButton>Menú</NavCollapseButton>}>
      <NavItem as={SeqLink} href="/episodios" icon={<IconoEpisodios />} current={ruta === '/episodios'}>
        Episodios
      </NavItem>
    </Nav>
  }
  header={<Breadcrumbs label="Ruta" link={SeqLink} items={[{ label: 'Episodios', href: '/episodios' }, { label: 'Piloto' }]} />}
>
  <Tabs label="Episodio" items={[{ id: 'guion', label: 'Guion', content: <Guion /> }]} />
</AppShell>
```

**Cómo se pliega sin que nada salte.** El motor coloca el contenido de una célula a su ancho final desde el primer fotograma y es la caja de la célula la que cambia de ancho en cada uno (§8.7). Tres cosas se apoyan en eso:

1. **La barra mide lo mismo abierta que plegada** (`--fx-layout-nav-width`). El icono va centrado en el ancho plegado y la etiqueta empieza justo donde ese ancho acaba, así que plegar no mueve nada: la célula recorta las etiquetas.
2. **La marca y el anillo de foco se recortan a lo que la célula deja ver en cada fotograma**, con unidades de contenedor. La célula de navegación es un contenedor de tamaño (`layout.css:30`), y `--fx-nav-room` vale `100cqi` menos el margen (`nav.css:11`). La marca usa `clip-path` con esquinas redondas (`nav.css:125`) y el anillo de foco es un `::after` de ese ancho (`nav.css:93`). El resultado, plegada, es un cuadrado de 44 px con sus cuatro esquinas (43 en la página, cuya célula lleva un borde de 1 px).
3. **Unidades sí, consultas no.** La regla de 14.4 prohíbe que una consulta cambie el interior de una célula cuyo ancho se anima, porque una consulta salta. Una unidad de contenedor es una función continua del ancho: no cambia el layout que el motor midió, solo recorta. Es la precisión que le faltaba a la regla.

En las formas de fila `--fx-nav-room` vale `100vmax`: no hay nada que recortar.

**Lo que hubo que añadir al core.** Al cambiar de forma, el icono y la etiqueta viajaban y la marca aparecía de golpe en su sitio nuevo. La marca se coloca midiendo su elemento, y medía después de que el motor hubiera leído el layout. Dos cambios:

1. **Aviso antes de medir.** El motor emite `fluxus:measure` sobre su contenedor justo antes de leer dónde quedan sus células (`cells.ts:1916`, en `foresee` `:1922` y en `play` `:1986`). El evento no sube: se escucha en el documento, en captura. La constante es pública, `MEASURE_EVENT` (`tokens.ts:67`, `base.ts:15`).
2. **El indicador lo atiende** (`indicator.ts:197`): si su elemento activo es el mismo y está en otro sitio, la marca se pone sobre él antes de la lectura. Si el activo es otro, no hace nada: eso es un deslizamiento y lo anima después, como siempre. Sin esa distinción, en React la marca habría dejado de deslizarse, porque un clic en un elemento cambia `aria-current` y vuelve a renderizar el armazón en el mismo commit.

Con eso, `attachNav` crea la marca como **parte con nombre** (`attach.ts:26-32`) y el motor la lleva con su elemento. Sirve para cualquier indicador dentro de una célula.

**Auditoría.** `node build-nav-docs.mjs && node verify-nav.mjs`, 111 de 111 en Chromium 1243 (Linux, sin GPU), cuatro pasadas seguidas iguales tras el último cambio. Una pasada anterior dio 110: la prueba de React dejaba pasar un fotograma antes de empezar a mirar y medía 1,4 px de más en el primero; se corrigió la prueba, no el código.

- **Lo que se envía:** las tres hojas pesan 3,26 kB gzip (`nav.css` 2,10; `tabs.css` 0,63; `breadcrumbs.css` 0,52) y `styles.css` entera 6,16; `@fluxus-ui/ui/nav` 1,40 kB; `@fluxus-ui/ui/react` pasa de 2,05 a 4,18 kB. Ninguna entrada importa la raíz de `@fluxus-ui/core` ni de `@fluxus-ui/react`: el motor sigue en diferido. `'use client'` solo en `/react`. Sin `!important`, sin `@keyframes` ni `animation`, y la única `transition` es de `color`. La única container query es la del anfitrión.
- **En servidor** (`react-dom/server`, sin navegador): `NavItem` es un enlace dentro de un `<li>`, solo el actual lleva `aria-current`, las partes de cada elemento tienen nombres distintos, y `Breadcrumbs` no enlaza la página actual.
- **Nombres y papeles, como los recibe un lector de pantalla** (localizadores por papel y nombre): cada navegación tiene su nombre; los enlaces se llaman como su etiqueta; hay una sola página actual; la marca no cuenta como elemento de la lista. **Plegada, los mismos enlaces siguen con los mismos nombres**, las seis etiquetas siguen en el DOM y ninguna se ve. El botón de plegar dice su estado. En las migas el separador se dibuja, no se escribe.
- **Teclado, con teclas de verdad:** el primer tabulador cae en el enlace de salto, que se hace visible, y con Intro el foco va al contenido. El tabulador recorre la barra en orden. Intro sigue un enlace. Intro en el botón pliega la barra y el foco se queda en él. El anillo de foco rodea lo que se ve del elemento: 219 px abierta, 43 px plegada.
- **Objetivo táctil:** lo que se ve de cada elemento mide al menos 44 × 44 px en las cuatro formas y en una ventana de 400 px.
- **Estrecho:** la barra baja sola, en una fila, con todos los elementos del mismo ancho, el icono sobre la etiqueta, sin los huecos `start` y `end` y sin desplazamiento lateral.
- **Formas sueltas:** `NavRail`, `TopBar` y `BottomBar` tienen su forma fuera de un armazón y la conservan cuando el armazón de la página cambia.
- **La marca se desliza** al elemento que pasa a ser el actual: empieza donde estaba, pasa por 22 fotogramas intermedios, se estira 27 px por el camino y acaba sobre el elemento. **Control:** con `prefers-reduced-motion` el mismo clic es un salto y la suite lo ve como tal.
- **Plegar y desplegar, fotograma a fotograma:** el icono y la etiqueta no se mueven ni un píxel; la célula pasa por más de 25 posiciones; la marca la sigue sin asomar nunca fuera de lo que la célula enseña; ninguna etiqueta se quita; no queda ningún estilo en línea. **Como se pinta** (píxeles de una captura): plegada, la marca es un cuadrado con la esquina redonda.
- **Cambiar de forma** (de cada una a cada otra, 10 cambios): icono, etiqueta y marca empiezan donde estaban, viajan juntos (el centro del icono está dentro de la marca en todos los fotogramas) y acaban en su sitio, sin dejar nada. **Control:** una marca a la que se le quita el nombre de parte aparece a 225 px de donde estaba en el primer fotograma, y la suite lo ve.
- **Pestañas:** papeles de ARIA; flechas, Inicio y Fin seleccionan y dan la vuelta en los extremos; solo la seleccionada es parada de tabulador y la siguiente es el panel. La línea se desliza bajo la pestaña; el panel pasa por 23 alturas intermedias y lo que hay debajo baja con él, sin dejar estilos. **Control** con movimiento reducido: salta.
- **React 18 en StrictMode:** una sola marca aunque el efecto corra dos veces; `as` con un componente de enlace; el armazón empieza por el enlace de salto y tiene un solo `<main>`; **la marca se desliza aunque el clic vuelva a renderizar el armazón** (20 fotogramas intermedios); el botón pliega la barra, la configuración guardada es `rail-compact` y `aria-expanded` pasa a `false`; al pasar a cabecera todo viaja y el botón desaparece. Pestañas: sueltas y controladas, la flecha salta la deshabilitada, solo el panel visible está montado y `onChange` llega una vez por cambio.
- Sin errores ni avisos de consola.

Lo anterior, con el core modificado: `verify-cells` 62/62, `verify-regions` 28/28, `verify-components` 80/80, `verify-transaction` 37/37, `verify-tokens` 53/53, `verify-layout` 66/66 (con la barra de verdad en la página), `verify`, `verify-exit` y `verify-nowaapi` sin fallos, y `tsc` de los tres paquetes sin errores. El ejemplo de Next, 60/60 en producción y en desarrollo.

**Lo que la auditoría encontró y se corrigió** antes de dar la fase por buena:

1. La primera versión hacía que la barra midiera el ancho de su célula. Las etiquetas desaparecían en el primer fotograma al plegar: el contenido de una célula se coloca a su ancho final desde el principio. Es la razón del punto 1 de arriba.
2. Un `overflow: hidden` en el elemento recortaba su propio icono y su etiqueta mientras viajaban desde la forma anterior. Quitado; el halo del toque ya se recorta solo (`press.ts:89`).
3. Con la marca limitada por `max-inline-size`, el motor veía que cambiaba de ancho al plegar y la escalaba cinco veces, con las esquinas deformadas. Por eso se recorta con `clip-path` y su caja no cambia.
4. La marca como `<li>` descuadraba `li:nth-of-type()`. Es un `<span>` con `aria-hidden`, como la del core.
5. `hidden` en un elemento no lo ocultaba: `display: flex` de la hoja gana a la regla del navegador. Añadida `.fx-nav-item[hidden]` (`nav.css:82`).

**Límites conocidos.**

1. **De barra plegada a cabecera o a barra inferior, la marca pierde en el primer fotograma su margen con el borde de la célula:** pasa de 43 a 50 px de ancho visible (7 px) y sus esquinas derechas quedan rectas dos o tres fotogramas. En esas formas no se recorta, y hasta que la célula se abre es la célula quien la corta. En sentido contrario no pasa.
2. **Plegada, la caja de un elemento sigue midiendo 220 px** aunque solo se vean 44. El puntero no lo nota, porque la célula también recorta dónde se puede pulsar. Una herramienta de pruebas que pulse el centro de la caja falla (visto con Playwright): que pulse el icono.
3. **Un menú del core abierto dentro de la barra se corta.** Probado con `attachMenu`: el panel se pinta dentro de la célula y no fuera, abierta y plegada. Se colocaba con `position: absolute` (entonces `menu.ts:103`) y la célula recorta (`layout.css:28`). Era la inferencia de 14.5, ya comprobada, y **bloqueaba sustituir el `Sidebar` de social-studio**, cuyo selector de marca es un menú. **Resuelto el mismo día en 14.17.**
4. **Sin `Tooltip` todavía** (v0.18): plegada, quien ve la pantalla no tiene el nombre del elemento, solo el icono.
5. **Un `NavRail` suelto solo se pliega con su caja si la caja es un contenedor de tamaño** (`container-type: inline-size`) y recorta. Lo dice la página.
6. **Un estilo de la aplicación que dé `display` al panel de unas pestañas le quita el `hidden`**: los estilos sin capa ganan a los de `fx.components`. Pasó en la propia página de documentación.
7. `Tabs` selecciona al mover el foco (activación automática). Si el contenido de un panel tarda en cargar, hará falta la manual; no está.
8. El aviso `fluxus:measure` sale una vez por lectura del motor, también cuando nadie escucha. Coste sin medir; cada indicador que escucha hace una búsqueda y dos lecturas de caja.
9. Las pruebas de nombres usan los localizadores por papel de Playwright, que calculan el árbol de accesibilidad de Chromium. No se probó con un lector de pantalla.
10. Sin ejecutar en el Mac de Jhonny, ni en Safari ni en Firefox. Las unidades `cqi`, `clip-path: inset(… round …)`, `outline` en un pseudo-elemento y `:focus-visible` se dieron por Baseline.

**Lo que queda de la v0.16.** Su criterio (14.8) tenía dos mitades. La primera, las barras con sus pruebas de teclado y de nombres, está. La segunda, que social-studio sustituya su `Sidebar`, **no**: falta copiar `@fluxus-ui/ui` al panel. El menú en la capa superior, que también faltaba (límite 3), se adelantó y está en 14.17.

### 14.17 Core: el menú en la capa superior (2026-11-20, adelantado de la v0.18)

Jhonny, ante el bloqueo de 14.16 (límite 3): adelantar esta parte del core y sustituir después el `Sidebar`.

**El diseño, escrito antes que el código.**

El panel de un menú se abre en la **capa superior** del navegador con la Popover API (`popover="manual"` y `showPopover()`). Lo que está en la capa superior no lo recorta ningún antepasado (`overflow`, `contain`, contenedor de tamaño) ni lo tapa ningún `z-index`, y **sigue en su sitio en el DOM**: React no se entera, el foco y la herencia de estilos no cambian. Mover el panel a `<body>` daría lo mismo a la vista y rompería las tres cosas.

1. **El movimiento no cambia.** Es el mismo `createReveal`: el panel nace de la caja de su disparador y vuelve a ella. Solo cambia dónde se pinta.
2. **`manual`, no `auto`.** Cerrar con Escape, con un clic fuera o al elegir sigue siendo del core, porque cerrar es volver al disparador con movimiento; con `auto` el navegador lo cerraría de golpe.
3. **Posición fija a la ventana**, calculada como hasta ahora junto al disparador, y **recolocada mientras está abierto** si algo se desplaza o la ventana cambia de tamaño: un panel fijo no viaja con el scroll de su disparador.
4. **El aspecto del panel no cambia.** El navegador da a todo `[popover]` borde, relleno, fondo, color y `overflow` propios. El core los anula con una regla de especificidad cero en la capa `fx.reset`, insertada al principio de `<head>` para que sea la capa de menor prioridad: cualquier regla de la aplicación, con capa o sin ella, le gana.
5. **Opción `topLayer`** (por defecto sí). Con `topLayer: false`, con `position: false` o en un navegador sin Popover API, el menú se comporta como hasta la v0.16.
6. Los submenús también van a la capa superior; se abren después que su padre, así que quedan encima.

**Qué cambió.** Un solo fichero del core, `packages/core/src/menu.ts`. Los bindings de React no cambian: `useMenu` pasa las opciones tal cual.

| Pieza | Dónde | Qué hace |
|---|---|---|
| Opción | `menu.ts:36` | `topLayer`, por defecto `true`. Solo vale si el motor coloca el panel (`position`) y el navegador tiene `showPopover` (`:99`) |
| Subir y bajar | `menu.ts:118` | `lift`: `showPopover()` al abrir y `hidePopover()` cuando el cierre termina, no antes: el camino de vuelta se ve entero |
| Colocar | `menu.ts:148` | El mismo cálculo junto al disparador, con `position: fixed` en vez de `absolute` (`:149`) |
| Seguir | `menu.ts:183`, `:190` | Mientras está abierto, un desplazamiento de cualquier antepasado o un cambio de tamaño de la ventana lo recoloca en el fotograma siguiente |
| Aspecto | `menu.ts:82` | La regla que anula lo que el navegador da a un `[popover]`, con `:where()` y en `@layer fx.reset`, insertada la primera de `<head>`. El panel lleva `data-fx-top` |

`data-fx-top` es un nombre reservado más (14.3): no coincide con ningún atributo de configuración.

**Auditoría.** `node build-docs.mjs && node verify-menu.mjs`, nueva, 36 de 36 en Chromium 1243 (Linux, sin GPU), tres pasadas iguales:

- **Dentro de la célula de navegación, abierta y plegada** (el caso de 14.16, límite 3): el panel se pinta entero —sus cuatro esquinas, leídas en píxeles de una captura—, sale por fuera de la célula y es él, no el contenido de debajo, quien recibe el puntero.
- **Dentro de una caja que recorta** (`overflow: hidden` y `contain: paint`) **y de una con scroll y `transform`:** entero en las dos. Un `transform` en un antepasado convierte a ese antepasado en referencia de lo que lleva `position: fixed`; de lo que está en la capa superior, no.
- **Sigue a su disparador:** tras desplazar su caja 70 px, tras desplazar la página y tras cambiar el tamaño de la ventana, el panel está junto al disparador con menos de 1 px de diferencia.
- **El aspecto no cambia:** un panel sin estilos propios no tiene borde ni relleno, hereda el color de donde está y no hace scroll; una regla de la aplicación gana, también si va en una capa; el resultado es el mismo que con `topLayer: false`. La regla se inserta una sola vez y es lo primero del documento.
- **El movimiento es el de siempre:** en el primer fotograma se ve la caja del disparador (ya en la capa superior), se abre y se cierra pasando por tamaños intermedios, y al terminar no queda ningún estilo en línea. Con `prefers-reduced-motion` abre de una vez, también en la capa superior.
- **Teclado y cierre:** flechas, Inicio, Fin y escribir la inicial; Escape devuelve el foco al disparador; un clic fuera y elegir cierran; `onOpenChange` recibe cada cambio.
- **Familia:** un submenú se abre junto a su elemento y queda encima de su padre; elegir en él cierra los dos. Dentro de un `<dialog>` modal con `overflow: hidden`, el menú queda encima del diálogo y entero.
- **Sin capa superior:** con `topLayer: false` el panel es el de antes, y **control:** dentro de la caja que recorta sale cortado, así que la prueba de píxeles distingue. Un navegador sin Popover API (se le quita `showPopover` antes de enganchar) recibe el panel de antes y no se inserta la regla. Con `position: false` el panel se queda en el flujo.
- **`destroy`** devuelve el panel como estaba y conserva un atributo `popover` que ya tuviera. Un panel que sale del documento estando abierto no lanza errores.

En `verify-nav` (113 de 113, tres pasadas): en React 18 con StrictMode, un `useMenu` dentro de la barra **plegada** se abre entero sobre el contenido y Escape lo devuelve a su botón. Es el caso del selector de marca de social-studio.

Lo anterior, sin cambios: `verify-components` 80/80 —el menú de la página de documentación va ya por la capa superior y pasa las mismas pruebas de movimiento, submenú y teclado—, `verify-cells` 62/62, `verify-regions` 28/28, `verify-transaction` 37/37, `verify-tokens` 53/53, `verify-layout` 66/66, `verify`, `verify-exit` y `verify-nowaapi` sin fallos. `tsc` de los tres paquetes sin errores y el ejemplo de Next 60/60 en producción y en desarrollo.

Coste: `attachMenu` importado solo pasa de 3,38 a 3,80 kB (esbuild, min+gzip).

**Límites conocidos.**

1. **Probado solo en Chromium.** La Popover API figura como Baseline en web.dev («Popover API lands in Baseline»); el 2026-11-20 solo comprobé ese titular, no el detalle por navegador. En Safari y Firefox no se ha ejecutado nada; sin la API el menú es el de antes, que se corta.
2. **Con una CSP que no deja insertar estilos** (`style-src` sin `'unsafe-inline'`), la regla no se aplica y el panel recibe el borde, el relleno, el fondo y el color que el navegador da a un popover. La posición sí es la buena, porque va en línea. Es el mismo límite que §13.4, 2.
3. **Depende del orden de las hojas.** La regla va la primera del documento para que `fx.reset` sea la capa de menor prioridad. Si una hoja que llega después queda *delante* de ella y estrena capas propias, esas capas quedan por debajo, y sus reglas sobre el borde, el relleno, el fondo o el color del panel pierden contra la anulación. Los estilos sin capa ganan siempre. Sin probar con Next, donde React coloca hojas en `<head>` por su cuenta.
4. **Recolocar cuesta una lectura de layout por fotograma mientras algo se desplaza** con un menú abierto. Sin medir en una página grande.
5. **Si el disparador sale de la vista al desplazar, el panel lo sigue y sale también.** No se cierra solo.
6. Un panel con `popover="manual"` no se cierra con el gesto de «atrás» de Android ni con el cierre ligero del navegador: lo cierra el core (Escape, clic fuera, elegir).
7. Dentro de un antepasado con `inert` (la navegación en el armazón `focus`) el panel también es inerte.
8. `Tooltip`, y `Select` sobre esta misma base, siguen en la v0.18. `attachDialog` ya estaba en la capa superior.
9. Sin ejecutar en el Mac de Jhonny.

**Con esto se levanta el bloqueo de 14.16.** La segunda mitad de la v0.16, sustituir el `Sidebar` de social-studio, está en 14.18.

### 14.18 Adopción en social-studio y lo que encontró (2026-11-20)

social-studio sustituyó su `Sidebar` por `AppShell`, `LayoutProvider` y `Nav` (su `reference/09-ui.md` § Armazón del panel). Era la segunda mitad del criterio de la v0.16 (14.8). Usarlo en una aplicación real, con React 19, Next 15.5.28 y su propio CSS, sacó tres defectos de Fluxus y una regla que faltaba.

**Defectos de Fluxus, arreglados aquí.**

1. **`inert` no llegaba al DOM con React 19 (defecto de la v0.15).** `AppShell` escribía `inert=""` en la navegación del armazón `focus`. React 18 lo pasa tal cual; React 19 trata `inert` como booleano y una cadena vacía la descarta, con un aviso. Comprobado con `renderToStaticMarkup` de cada versión: 19.3.1 da `<div></div>` para `''` y `<div inert="">` para `true`; 18.3.1, al revés. En 14.15 se dio por hecho que «en `focus` la navegación lleva `inert`»: era cierto en HTML y en React 18, no en React 19. Ahora el valor depende de la versión de React (`shell.tsx:9`). `verify-layout` lo comprueba en React 18 (`react.focusMakesTheBarInert`, 67 de 67) y la prueba del panel en React 19, en el HTML del servidor y en vivo.
2. **El icono de cualquier elemento con `aria-expanded` se daba la vuelta (defecto de la v0.16).** La regla que gira la flecha del botón de plegar seleccionaba `.fx-nav-item[aria-expanded='false']`, y un disparador de menú también lleva ese atributo: la «S» del selector de marca salía en espejo. Ahora el botón lleva `fx-nav-collapse` y la regla solo lo mira a él (`nav.css:119`). `verify-nav` comprueba que el icono de un disparador de menú en la barra no gira y el del botón plegado sí (114 de 114).
3. **`@fluxus-ui/ui` no compilaba con los tipos de React 19**, por el mismo `inert`. Visto con `tsc` en la copia del panel.

**La regla que faltaba: una regla de elemento de la aplicación va en una capa.** El panel tenía `a { color: inherit }` sin capa. Lo que no tiene capa gana a cualquier capa, así que la página actual de la barra salía en gris como las demás. Es la cascada funcionando como se diseñó en 14.3 (la aplicación gana siempre), pero una regla de elemento no es una personalización: es un reset. La solución está en la aplicación: sus reglas de elemento van en una capa declarada antes que las de Fluxus (en el panel, `@layer base`). El orden que queda, leído de la página: `fx.reset`, `base`, `fx.tokens`, `fx.layout`, `fx.components`, `fx.utilities`.

**Lo que se probó en el panel** (copia en la nube, build de producción, dos pantallas de prueba sin sesión con la `layout.tsx` del panel y su CSS; 20 de 20, tres pasadas):

- Primera carga: barra de 232 px, seis destinos, la página actual en el color del texto y las demás apagadas, la marca sobre ella, filas de 44 px, un solo `<main>` y el enlace de salto como primera parada del teclado.
- Plegar: la célula pasa por 30 posiciones intermedias y el escenario de pantallas, que es una región dentro de la célula de contenido, viaja con ella (176 px en 36 fotogramas), y sus tarjetas también. La configuración queda en la cookie.
- Recargar: el servidor la escribe plegada; la barra mide 56 px antes y después de que lleguen los scripts.
- Con la barra plegada, el selector de marca se abre entero sobre el contenido y Escape lo devuelve.
- Navegar entre las dos pantallas: cambia el escenario y la barra no se mueve.
- `focus` desde la cookie: `inert` en el HTML del servidor y en vivo, en React 19.
- A 390 px: barra inferior a todo el ancho, seis destinos de 60 × 44 px que caben, sin desplazamiento lateral.
- La CSP de producción del panel deja insertar la regla del menú (`style-src 'self' 'unsafe-inline'`). Sus `upgrade-insecure-requests` hacen fallar, sobre http, la precarga de las rutas protegidas: son 26 errores de consola del entorno de prueba, no del armazón, y la prueba los aparta.

**Peso en el panel** (misma medición que 14.12): el JavaScript propio de la portada pasa de 23,1 a 26,1 kB y el motor sigue llegando después. El CSS del panel pasa de 6,3 kB a 6,3 + 4,3 kB con `styles.css`; el panel importa solo `tokens.css`, `layout.css` y `nav.css`. En total el CSS del panel pasa de 6,3 a 10,4 kB: 4,0 de las tres hojas de Fluxus y 6,4 de `globals.css`.

**La suite de componentes en una máquina lenta.** En el Mac de Jhonny `indicator.slidesToTheNewOne` falló en tres ejecuciones de cuatro y `menu.opensWithoutAJump` en una. Las dos exigían que lo que se mueve no avanzara más de 40 px de una muestra a la siguiente. Hicieron falta tres intentos para dar con la causa:

1. **Por tiempo.** Un spring avanza según el tiempo que pasa, así que en un fotograma que dura el doble avanza el doble sin que sea un salto. Con la CPU frenada (`Emulation.setCPUThrottlingRate`) el paso crecía, y se pasó a medir por tiempo (`paced`: cada cambio dividido por los fotogramas de 1/60 s que duró, con el tope de cuatro del spring, `spring.ts:53`). En el Mac siguió fallando.
2. **Sobre dos fotogramas.** La suite empezó a guardar cada ejecución en `.verify/verify-components.json` (sistema, núcleos, carga, Chromium y, alrededor del paso más grande, el tiempo y el valor de cada muestra). Una ejecución en el Mac (macOS 27.2, 10 núcleos, carga 3,3, Chromium 159) enseñó una muestra con dos pasos de golpe justo después de un fotograma perdido, y se midió sobre dos fotogramas. La siguiente falló igual.
3. **La causa.** Esa última, con el borde izquierdo de la marca:

| ms | 100 | 166,6 | 183,3 | 200 |
|---|---|---|---|---|
| Mac | 353 | 361,3 | 434,9 (+73,6) | 453,2 |
| Nube, misma página | — | 416,1 | 435,8 | 454,3 |

El navegador pasó 66,6 ms sin pintar justo después del clic. La muestra de 166,6 todavía enseña casi la posición de antes; la de 183,3 ya está donde está la de la nube. La suite lee en un callback de `requestAnimationFrame` registrado antes que el del spring, así que cada muestra enseña el estado del fotograma anterior. Mientras los fotogramas duran lo mismo no se nota. Tras un parón, el spring recupera de una vez todo el tiempo que pasó, y la primera muestra de después todavía no lo ve: todo ese recorrido cae en la muestra siguiente. En pantalla no hay salto. La ejecución anterior y la apertura del menú enseñan lo mismo, cada una tras su fotograma perdido.

Ahora las comprobaciones de paso dejan fuera la primera muestra que sigue a un hueco de más de 1,5 fotogramas y miden a través del hueco (`steady`). Con los datos del Mac da 20,5 y 32,5 para los dos bordes de la marca (umbrales 40 y 60), 19,8 en la ejecución anterior y 16,7 en el menú. Se aplica a todas las comprobaciones de paso de la suite: en una máquina que no pierde fotogramas no quita ninguna muestra. Sigue cazando un salto. **Control:** con `prefers-reduced-motion` la marca recorre 199 px en un fotograma y da 199 frente a 40; un salto completo que coincidiera con un parón daría 49,8. Al menú le falta ese control para el paso, porque con movimiento reducido no tiene fotogramas de apertura; falla por la otra condición, la de los fotogramas con recorte.

Se probó también leer cuando el fotograma ya está pintado, con una tarea lanzada desde el callback, como `painted` en `verify-layout`. Con la CPU frenada, las lecturas de varios fotogramas se ejecutaban juntas al final y todas veían el último valor. Se descartó.

`FX_CPU=n` ejecuta la suite con la CPU frenada. Resultados en la nube con la regla nueva: 80 de 80 en dos pasadas a velocidad normal; 79 de 80 seis veces más lenta, y 75 de 80 doce veces más lenta. Lo que falla mide tiempo real o el primer fotograma (cuándo se rompe el cuello de una división, el diálogo, la vuelta del menú). El indicador y la apertura del menú pasan; a doce veces la regla deja fuera 14 muestras del indicador.

**Límites conocidos.**

1. La prueba del panel es en la nube, sin sesión ni base de datos, con dos pantallas de prueba que no se entregan. Las pantallas reales del panel no se han visto con el armazón nuevo.
2. Sin las tipografías del panel (la copia de la nube no puede descargarlas): en el Mac de Jhonny las filas llevan Inter.
3. El orden de capas depende de que `globals.css` llegue antes que las hojas de Fluxus. Es así porque lo importa el layout raíz; si eso cambia, `a { color: inherit }` volvería a ganar.
4. La cookie guarda la configuración entera de Fluxus, no solo si la barra está plegada. Es provisional (decisión D-26 del panel) hasta la fase B.
5. Con la suite frenada doce veces fallan otras comprobaciones de tiempo, como cuánto tarda en romperse el cuello de una división: miden tiempo real. `FX_CPU` sirve para ver qué depende de la máquina, no para aprobar.
6. La regla de `steady` se dedujo de tres ejecuciones en un solo Mac. Si una comprobación de paso vuelve a fallar en otra máquina, `.verify/verify-components.json` dice dónde y con qué tiempos.

### 14.19 Átomos, primera mitad de la v0.17: acciones e indicadores (2026-11-21)

La v0.17 se parte en dos, como la v0.15: primero las acciones y los indicadores (`Button`, `IconButton`, `Icon`, `Badge`, `Spinner`, `Progress`), después los formularios (`Input`, `Textarea`, `Select`, `Checkbox`, `Switch` con aspecto, `Field`).

**El diseño, escrito antes que el código.** Contrato de movimiento (14.5):

| Pieza | Primitiva | Qué se ve |
|---|---|---|
| `Button`, `IconButton` | `attachPress` | Se hunde y vuelve con spring; halo desde el punto del toque |
| Botón que pasa a ocupado (`loading`) | `createSwap` (`<Swap>`) | La etiqueta sale y entra el indicador de carga; el botón toma su ancho nuevo con spring |
| `Badge` cuyo texto cambia | `createSwap` (`<Swap>` dentro) | El valor viejo sale y el nuevo entra; el ancho se ajusta |
| Cambio de tono de un `Badge` | ninguna: pintura | Transición de color de `duration.normal` |
| `Progress` | `spring` | La barra avanza con spring y un valor nuevo a mitad de camino la redirige sin salto |
| `Spinner` | ninguna | La única animación en bucle de CSS (14.5). Con `prefers-reduced-motion` gira mucho más despacio |
| `Icon` | ninguna | Solo marcado |

Reglas:

1. **Marcado de servidor siempre que se pueda.** `Icon`, `Badge` y `Spinner` no llevan `'use client'`. `Button`, `IconButton` y `Progress` sí, porque enganchan una primitiva.
2. **El estado en el DOM.** `data-variant` (`primary`, `secondary`, `ghost`, `danger`), `data-size` (`sm`, `md`, `lg`) y `data-tone` (`neutral`, `accent`, `success`, `warning`, `danger`, `info`). El CSS selecciona por ellos.
3. **Solo pares de color que el validador comprueba** (14.3). El botón principal es texto sobre acento; el de peligro y los tonos del `Badge` son el texto del estado sobre su fondo suave. No hay botón de peligro macizo, porque ese par no está en el contrato.
4. **Objetivo táctil de 44 px aunque el botón mida menos.** Un `::after` con margen negativo agranda la zona que recibe el toque hasta `--fx-target-min` sin cambiar lo que se ve.
5. **`IconButton` exige `label`**, que es su nombre accesible. Un `Icon` sin `label` lleva `aria-hidden`; con él, `role="img"` y `aria-label`.
6. **Un botón ocupado conserva su nombre.** Lleva `aria-busy` y `aria-disabled`, no `disabled`, para no perder el foco, e ignora el clic. El indicador de carga es decorativo y el nombre sigue en una copia oculta de la etiqueta.
7. **`createIcons(mapa)`** devuelve un `Icon` atado a un registro que escribe la aplicación. No hay registro global: funciona igual en servidor y en cliente.
8. **`Progress` se pinta en el servidor con su valor**, mediante una variable CSS, así que no salta al hidratar. Lleva `role="progressbar"` con `aria-valuenow`, `aria-valuemin`, `aria-valuemax` y su `label`. Sin JavaScript, `attachProgress(el)` hace lo mismo sobre HTML.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| Estilos | `css/icon.css`, `css/button.css`, `css/badge.css`, `css/spinner.css`, `css/progress.css` | Una hoja por pieza, en `@layer fx.components`, y todas dentro de `styles.css` |
| `Button` | `src/react/atoms.tsx:28` | `as`, `variant`, `size`, `icon`, `iconEnd`, `press` y `loading`. Engancha `usePress` (`:32`); con `loading` la etiqueta va dentro de un `<Swap>` (`:38`) y, ocupado, lleva `aria-busy` y `aria-disabled` (`:57-58`) e ignora el clic (`:60-62`) |
| `IconButton` | `src/react/atoms.tsx:90` | Un `Button` con `label` como `aria-label` y `title` (`:91`) |
| `Progress` | `src/react/atoms.tsx:107` | Escribe `--fx-progress` en el servidor una sola vez (`:110`) y después engancha `attachProgress` (`:113`) |
| `Icon`, `createIcons` | `src/markup.tsx:114`, `:127` | `aria-hidden` sin `label`; con él, `role="img"` (`:115`). Sin `'use client'` |
| `Badge` | `src/markup.tsx:144` | `tone` y `dot`. Sin `'use client'` |
| `Spinner` | `src/markup.tsx:160` | Decorativo sin `label`; con él, `role="status"` (`:161`) |
| `attachProgress` | `src/atoms/attach.ts:22` | Lee `aria-valuenow`, `-min` y `-max` con un `MutationObserver` (`:49`), mueve `--fx-progress` con un spring `smooth` (`:47`) y un valor nuevo a mitad de camino lo redirige (`:45`). Con `prefers-reduced-motion`, salta (`:42-44`) |
| Entrada | `@fluxus-ui/ui/atoms` (`tsup.config.ts`, `package.json`) | `attachProgress` sin React: 504 B minificado y en gzip |
| Documentación | `build-atoms-docs.mjs` → `docs/atoms.html` | Cada pieza en vivo: botón que pasa a ocupado, insignia cuyo valor cambia, barra con cuatro valores |

Detalles que cuentan:

- **Variantes con variables locales.** Cada variante solo cambia `--fx-button-surface`, `-ink`, `-edge` y `-over` (`button.css:7`, `:59`, `:65`, `:69`); la regla del botón es una sola.
- **El objetivo táctil** sale de `inset: min(-1px, (var(--fx-button-size) - var(--fx-target-min)) / 2 - 1px)` (`button.css:40`). El `-1px` es el borde: el `::after` empieza dentro de él y sin ese píxel la zona medía 42.
- **El ancho de la barra es `scale`, no `width`** (`progress.css:19`): no recalcula el layout en cada fotograma. En RTL crece desde la derecha (`progress.css:21`).
- **El indicador de carga** gira en 0,8 s; con `prefers-reduced-motion`, en 2,4 s (`spinner.css:14`, `:27`). Es la única animación en bucle de CSS y no se para del todo porque entonces no diría que algo está pasando.
- **`.fx-visually-hidden`** (`button.css:98`) va en `fx.utilities` y la usa cualquier pieza que necesite un nombre que no se ve.

**Auditoría** (`verify-atoms.mjs`, 49 comprobaciones; 49 de 49 tres veces. Aquí decía también «49 de 49 con la CPU seis veces más lenta», y no era cierto: ver 14.20):

1. **Peso en gzip:** `button.css` 1000 B (presupuesto 1024), `badge.css` 698, `spinner.css` 462, `progress.css` 385, `icon.css` 281; `@fluxus-ui/ui/markup` 1002 B. `@fluxus-ui/ui/react` pasa a 5506 B. `@fluxus-ui/ui/atoms`, minificado como pide el presupuesto de JavaScript propio de un componente de cliente (14.6, ≤ 0,5 kB), 504 B. La primera versión daba 515: la comprobación medía sin minificar contra 1 kB, más flojo que 14.6, y se corrigió la comprobación y se recortó `attachProgress`.
2. **Marcado de servidor:** `Icon`, `Badge` y `Spinner` se pintan con `renderToStaticMarkup` y salen con sus atributos de accesibilidad.
3. **Nombres:** los 18 botones de la página tienen nombre; los tres botones de icono, `aria-label` y `title`; los iconos decorativos, `aria-hidden`; el enlace con aspecto de botón sigue siendo un `<a>`.
4. **Contraste tal como se pinta**, leído del navegador después de que terminen las transiciones de color: en claro, el mínimo es 4,92 (texto sobre el botón principal) y en las insignias 6,15; en oscuro, 6,99 y 8,09.
5. **Objetivo táctil:** el botón pequeño (28 px), el de icono pequeño (28 px) y el mediano (36 px) reciben el toque a 44 px en vertical y en horizontal, y no fuera. Se mide sobre una copia aislada de cada botón (ver límite 1).
6. **Teclado:** Tab llega al primer botón con el anillo de foco; Intro y Espacio lo activan.
7. **Pulsar:** se hunde a 0,969 y vuelve a 1.
8. **Ocupado:** el botón pasa de 76,2 a 39 px de ancho en 29 fotogramas, con un paso máximo de 3,1 px; conserva el foco y su nombre, y un segundo clic no cuenta. Al acabar vuelve a 76,2.
9. **Insignia:** el valor releva al anterior y el ancho pasa de 69,7 a 105,8 px en 28 fotogramas, paso máximo 2,9.
10. **Progreso:** empieza en el 25 % que escribió el servidor; un valor nuevo llega en 30 fotogramas con un paso máximo de 6,1 puntos; un cambio a mitad de camino la redirige con un paso máximo de 6,8. Con `prefers-reduced-motion`, llega en un fotograma. **Control:** sin el spring (escribiendo la variable directamente) la barra salta 75 puntos en el primer fotograma, así que la prueba distingue.
11. **React:** con React 18 y `StrictMode`, `Button` (también como `<a>`), `IconButton`, `Icon` con registro, `Progress` y `Badge` con `<Swap>` se comportan igual que el HTML: el ocupado mueve el ancho y conserva el nombre, la barra arranca en su valor aunque React vuelva a pintar.
12. **Tipos con React 19:** el paquete compila con `@types/react` 19 en la copia de social-studio (`tsc`, salida 0).
13. **Nada de lo anterior se rompe:** navegación 114/114, layout 67/67, tokens 53/53, menú 36/36 y componentes 80/80.

**Límites conocidos.**

1. Dos botones a menos de unos 16 px comparten la zona que agranda el toque: el de después gana. La auditoría mide cada botón aislado; en una fila apretada el objetivo de 44 px no está garantizado.
2. Para que el paso a ocupado se anime, `loading` tiene que valer `false` y no faltar: sin la propiedad, la etiqueta no va dentro de un `<Swap>` (`atoms.tsx:35`).
3. El texto de un `Badge` cambia sin movimiento salvo que la aplicación lo meta en un `<Swap>`; `Badge` es marcado de servidor y no lo lleva dentro.
4. No hay progreso indeterminado: para eso está `Spinner`.
5. `button.css` está a 24 bytes de su presupuesto. Una variante más obliga a recortar o a subir el presupuesto, y eso se decide aquí antes.
6. Solo Chromium. Con React 19 al principio solo se comprobó que compilaban; desde 14.20 la suite pasa también con el arnés empaquetado con React 19 (49 de 49).
7. `@fluxus-ui/ui/atoms` está a 8 bytes del presupuesto de 0,5 kB. El JavaScript de `Button`, `IconButton` y `Progress` dentro de `@fluxus-ui/ui/react` no se mide por separado: solo la entrada entera.

### 14.20 Formularios, segunda mitad de la v0.17 (2026-11-21)

**El diseño, escrito antes que el código.** Lo que necesita el editor de workflow de social-studio, que es el criterio de la v0.17 (14.8), leído en sus ficheros: campos de texto y de número, con y sin `datalist` (`apps/web/components/workflow/fields.tsx:179`, `:259`); áreas de texto en monoespaciada cuya altura sigue al número de líneas (`fields.tsx:84`, `:127`); `<select>` nativos de dos tamaños (`fields.tsx:167`, `:286`); casillas sueltas y en grupo (`fields.tsx:274`, `:320`); y campos con etiqueta y varios mensajes de error o de aviso debajo, que aparecen y desaparecen mientras se escribe (`StepCard.tsx:154-170`, `fields.tsx:140`).

Contrato de movimiento (14.5):

| Pieza | Primitiva | Qué se ve |
|---|---|---|
| `Input`, `Textarea`, `Select` | ninguna: pintura | Borde y anillo en foco, borde de error; transición de color de `duration.fast` |
| Marca de `Checkbox` | `createSwap` con `effect: 'scale'` | La marca vieja encoge y se va, la nueva crece; el fondo de la caja cambia de color |
| `Switch` con aspecto | `attachSwitch` (el `Switch` de `@fluxus-ui/react`) | El del core: el pulgar cruza con peso y se arrastra. Aquí solo se le da aspecto |
| Mensajes de `Field` | `createSwap` | El conjunto de mensajes es un valor: el viejo sale, el nuevo entra y la caja toma su alto nuevo con spring; lo de debajo baja o sube con ella |
| Etiqueta y ayuda de `Field` | ninguna | Marcado |

**Un cambio en el contrato de 14.5: `Select` deja de ir con `attachMenu`.** En la v0.17 `Select` es el `<select>` nativo con aspecto. Su lista la pinta el sistema (en móvil, la rueda o la hoja del sistema), no la página, así que no hay nada que mover; el control cerrado solo pinta. Es lo que usa el editor, y conserva el teclado, el envío del formulario y la lista nativa en móvil. Una lista propia que nazca de su campo (`role="listbox"` sobre `attachMenu`) es otro componente y va con `Menu` en la v0.18, como ya decía 14.17 (límite 8). La lista personalizable de CSS (`appearance: base-select`) no se usa: no está en todos los navegadores.

Reglas:

1. **Los controles son los nativos.** `<input>`, `<textarea>`, `<select>` y `<input type="checkbox">` de verdad: el foco, el teclado, el envío del formulario, `required` y el autocompletado son del navegador. La casilla nativa queda encima de su caja dibujada, transparente, para que el clic, el foco y el lector de pantalla sean suyos.
2. **`Field` cablea, no envuelve.** Da al control su `id`, `aria-describedby` (la ayuda y los mensajes), `aria-invalid` si hay un mensaje de error, `required` y `disabled`, mediante un contexto de React. Un grupo de casillas va en `<fieldset>` con `<legend>` (`group`) y entonces la descripción la lleva el `fieldset`. Sin React, el HTML lleva esos atributos escritos a mano y `createSwap` mueve los mensajes.
3. **Los mensajes se descubren, no se pisan.** Su caja recorta (`overflow: clip`) mientras cambia de alto: el mensaje que entra aparece porque la caja crece, igual que el contenido de una célula (§8.4), y nunca se pinta encima de lo que hay debajo.
4. **Un `Textarea` que crece al escribir crece de golpe.** Una línea nueva es la respuesta a una tecla: animarla haría que el texto fuera por detrás del dedo. Es la única excepción a «nada salta», y es del usuario, no de la interfaz.
5. **Solo pares de color que el validador comprueba** (14.3): texto sobre `input.bg`, `input.border` sobre `input.bg` (3:1), el texto de error y de aviso sobre `surface.base`, la marca y el pulgar encendido en `text.on-accent` sobre `accent.default`, y el pulgar apagado en `border.control` sobre `input.bg`.
6. **Objetivo táctil de 44 px.** Casilla e interruptor agrandan su zona con un `::after`, como el botón (14.19, regla 4). Un `<input>` no admite pseudoelementos: con puntero grueso (`pointer: coarse`) todos los campos miden al menos `--fx-target-min`.
7. **Estado en el DOM:** `data-size` (`sm`, `md`, `lg`), `aria-invalid`, `:disabled`, `:read-only`, `:checked`, `:indeterminate`. El CSS selecciona por ellos.
8. **Los campos son de cliente, y su JavaScript es solo leer el contexto.** `Input`, `Textarea` y `Select` no mueven nada, pero leen el contexto de `Field`, y un componente de servidor no puede. En HTML escrito a mano, o en un componente de servidor, basta la clase (`fx-input`, `fx-select`).

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| Estilos | `css/input.css`, `css/checkbox.css`, `css/switch.css`, `css/field.css` | En `@layer fx.components` y dentro de `styles.css` |
| `Field` | `src/react/forms.tsx:95` | `label`, `hint`, `error`, `messages` (`{ text, tone }`), `group`, `required`, `disabled`, `invalid`, `controlId`. Da al control su cableado por contexto (`useWiring`, `:41`); los mensajes van en una caja que mueve `useSwap` (`:104`). Con `group`, `<fieldset>` y `<legend>`, y no pasa `required` a cada casilla (`:106`) |
| El `id` del control | `forms.tsx:99` | Si el control es el único hijo y trae su `id`, la etiqueta apunta a él; si no, a uno propio de `Field` |
| `Input`, `Textarea`, `Select` | `forms.tsx:150`, `:159`, `:172` | Los nativos con `fx-input`, `size` (`data-size`) y `ref`. `Textarea` con `mono`. `Select` dentro de `.fx-select` con su flecha (`aria-hidden`); `className` y `style` van a esa caja |
| `Checkbox` | `forms.tsx:198` | La casilla nativa y la caja dibujada. La marca se pinta en el servidor según `checked`, `defaultChecked` o `indeterminate`, y `useSwap` la releva (`:203`). Controlada o no (`:218`); `indeterminate` se escribe en la propiedad antes de pintar (`:205`) y como `data-indeterminate` (`:216`) para que la caja se rellene sin esperar al script |
| `Switch` | `forms.tsx:245` | El `Switch` de `@fluxus-ui/react` con `fx-switch`, `size`, controlado o no, `children` como etiqueta y `name`/`value`: un `<input type="hidden">` mientras está encendido (`:264`) |
| `attachCheckbox` | `src/forms/attach.ts:27` | Sin React: sigue `change` (`:40`) y releva la marca con `createSwap` (`:29`); `update()` para un cambio hecho desde un script, que no lanza evento |
| Entrada | `@fluxus-ui/ui/forms` | `attachCheckbox`: 499 B minificado y en gzip |
| Documentación | `build-forms-docs.mjs` → `docs/forms.html` | Un campo que se valida al escribir, los tamaños, los estados, casillas sueltas y en grupo, e interruptores |

Detalles que cuentan:

- **El interruptor está en su sitio antes del script.** `--fx-on` vale 1 con `aria-checked="true"` (`switch.css:29`) y el pulgar se coloca con `translate` a partir de él (`switch.css:49`): es la misma cuenta que hace `attachSwitch`, así que cuando el core escribe su `translate` en línea el pulgar no se mueve. El color del carril y del pulgar mezcla los dos estados con `--fx-on` (`switch.css:19`, `:21`, `:47`); en reposo son los colores validados.
- **Casilla e interruptor agrandan su zona con un `::after`** (`checkbox.css:17`, `switch.css:35`). En la casilla cubre la etiqueta entera: un clic en el texto también la cambia.
- **Los campos con puntero grueso miden 44 px** (`input.css:97`).
- **La flecha del `Select` está en el lado final** (propiedades lógicas) y el `<select>` lleva `appearance: none` (`input.css:76`).
- **La caja de mensajes recorta** (`field.css:27`) y solo tiene relleno cuando hay algo dentro (`field.css:33`): vacía no ocupa nada.

**Auditoría** (`verify-forms.mjs`, 60 comprobaciones; 60 de 60 tres veces, 60 de 60 con la CPU seis veces más lenta y 60 de 60 con el arnés empaquetado con React 19):

1. **Peso en gzip:** `input.css` 969 B, `checkbox.css` 815, `switch.css` 814, `field.css` 528 (presupuesto 1024 cada una); `@fluxus-ui/ui/forms` minificado, 499 B (presupuesto 512); `@fluxus-ui/ui/react` pasa a 7143 B y `styles.css` entera a 8772 B.
2. **Contrato:** nada en bucle, solo transiciones de pintura, sin `!important`, y la caja de mensajes recorta.
3. **Servidor** (`renderToStaticMarkup`): la etiqueta apunta al control; la ayuda y los mensajes lo describen; un error lo marca inválido y un aviso no; un control con su propio `id` lo conserva; la marca de una casilla y el estado de un interruptor, con su valor de formulario, salen en el HTML; un grupo es un `fieldset` y sus casillas no salen obligatorias.
4. **Sin script, nada se mueve después:** con JavaScript desactivado, el pulgar encendido y el apagado están en la misma posición que con él, y la marca de la casilla marcada ya está.
5. **Nombres:** cada campo se encuentra por su etiqueta; siete casillas y cinco interruptores con nombre; el grupo tiene nombre; cada `aria-describedby` apunta a algo que existe; las cajas dibujadas y la flecha están ocultas al lector de pantalla.
6. **Contraste tal como se pinta**, en claro y en oscuro: el texto, el marcador, la ayuda, los mensajes y la marca no bajan de 4,92; los bordes, la caja de la casilla y el pulgar en los dos estados no bajan de 3,57.
7. **Objetivo táctil:** la casilla (18 px) y los dos interruptores (36 × 20 y 44 × 24) reciben el toque a 44 px en las cuatro direcciones y no fuera. Con pantalla táctil (`pointer: coarse`), los campos de 28 y 36 px pasan a 44.
8. **Teclado:** Tab llega a la casilla con el anillo dibujado en su caja y Espacio la marca; Espacio enciende el interruptor; escribir el principio de una opción la elige en el `<select>` nativo (la primera versión usaba la flecha, que en macOS abre la lista en vez de cambiar el valor: falló en el Mac de Jhonny, 59 de 61); los desactivados no reciben el foco; la etiqueta de un campo lo enfoca y la de una casilla o un interruptor lo cambia.
9. **La marca:** la nueva crece desde 0 en 9 fotogramas intermedios; la vieja sale y desaparece. Con `prefers-reduced-motion`, solo un fundido (5). **Control:** escrita sin `createSwap`, está entera en el primer fotograma.
10. **Los mensajes:** vacía, la caja mide 0. Un error entra en 26 fotogramas, con un paso máximo de 1,8 px, hasta 22 px; un segundo mensaje la lleva a 44 px; cuando se arreglan, sale todo hasta 0 y el campo deja de estar inválido. En cada fotograma lo de debajo se mueve exactamente lo mismo que la caja. Con `prefers-reduced-motion`, de una vez. **Control:** sin `createSwap`, los 22 px llegan en el primer fotograma.
11. **React 18 con `StrictMode`:** `Field` cablea, `Textarea` pasa su `ref`, `Select` sale inválido con `error`, los mensajes que cambia React se relevan (29 fotogramas, paso máximo 3,1 px) y lo de debajo los sigue, la casilla controlada releva su marca y la aplicación puede desmarcarla, la no controlada también, `indeterminate` llega a la propiedad, y un interruptor con `name` aparece en `FormData` solo encendido.
12. **React 19:** el mismo arnés empaquetado con React 19.3.1 (`FX_HARNESS`, solo en la nube: Fluxus trabaja con React 18) pasa las mismas comprobaciones, también el de `verify-atoms` (49 de 49), y el paquete compila con sus tipos.
13. **Nada de lo anterior se rompe:** átomos 49/49, navegación 114/114, layout 67/67, tokens 53/53, menú 36/36 y componentes 80/80.

**Un error mío en 14.19.** Allí decía «49 de 49 con la CPU seis veces más lenta». `verify-atoms.mjs` no frenaba la CPU: `FX_CPU` solo lo leía `verify-components.mjs`, y la pasada «frenada» fue una pasada normal. Ahora `verify-atoms` y `verify-forms` la frenan igual. Con la CPU de verdad seis veces más lenta, `verify-atoms` da 47 de 49: fallan `busy.widthTravels` y `badge.valueHandsOverAndWidthTravels`, en la condición del primer fotograma. Esa condición compara la primera muestra con un valor leído antes del clic, sin contar el tiempo que pasa entre los dos, y con la CPU frenada pasan varios fotogramas (5,8 y 6,8 px frente a un paso de 3). Es la misma clase de fallo que 14.18 (límite 5). El paso y los fotogramas intermedios pasan.

**Límites conocidos.**

1. Un `Field`, un control. Con varios controles dentro sin `group`, todos recibirían el mismo `id`.
2. El `id` propio del control solo se ve si el control es el hijo directo de `Field`; si va envuelto, hace falta `controlId`.
3. Una casilla no controlada no se entera de un `reset` del formulario, que no lanza `change`: la marca se queda como estaba.
4. Los mensajes no se anuncian solos (no son una región viva): llegan al lector de pantalla como descripción del campo cuando tiene el foco.
5. El contraste de los mensajes solo está validado sobre `surface.base` (14.3); en la página se midió sobre `surface.page`. Sobre una tarjeta de otro color no está comprobado.
6. El interruptor no se refleja en RTL (§10.3, límite 6). La flecha del `Select` y la zona ampliada de la casilla sí son lógicas, pero no se ha probado RTL.
7. `input.css` está a 55 bytes de su presupuesto y `@fluxus-ui/ui/forms` a 13.
8. Solo Chromium.

### 14.21 Los campos en el editor de workflow de social-studio (2026-11-21)

Era el criterio de la v0.17 (14.8): que el editor de workflow de social-studio use solo estos campos. Lo usa desde este día (su `reference/09-ui.md` § Campos del editor de workflow). Cada campo de cada tipo de paso es un `Field` con su control de Fluxus: `ConfigField` (`apps/web/components/workflow/fields.tsx:189`) pinta el `Field` entero, y `StepCard.tsx:122-141` hace lo mismo con nombre, clave y `forEach`. Los problemas de validación de un campo son sus mensajes, y los de la clave ya no van arriba de la ficha sino debajo de la clave. Los booleanos pasan a `Switch` (`fields.tsx:256`). Las imágenes y los pasos de los que depende uno son grupos (`fields.tsx:286`, `:306`), con un nombre para cada control (`fields.tsx:138-174`), que antes no tenían. Las hojas de los campos las importa el editor (`WorkflowEditor.tsx:23-26`): solo esa ruta las carga.

Quedan fuera los botones y las insignias del editor, que siguen siendo los del panel: no son campos, y la insignia del panel pinta el color en el punto y deja el texto neutro, que no es el diseño de la de Fluxus (14.19). Eso es una decisión de Jhonny, no de este criterio.

**Lo que encontró, arreglado en Fluxus.**

1. **La ayuda y los mensajes eran párrafos, y el panel tiene `.ui-card p` sin capa** (`apps/web/app/globals.css:139`): color apagado y 14 px. Los mensajes de error salían en gris, dentro de la ficha del paso. Es la misma cascada que 14.18 (lo que no tiene capa gana), pero aquí la regla no es un reset del panel: es de un componente suyo, y cambiarla de capa movería otros márgenes. Ahora `Field` pinta la ayuda y los mensajes en `<div>` (`forms.tsx`); un selector de elemento de la aplicación tiene así menos con qué tropezar. `verify-forms` lo comprueba con una regla `form p` sin capa en la página de React (`react.anAppRuleOnParagraphsDoesNotReachTheField`, 61 de 61).
2. **El puente del panel bajaba el pie a 10,5 px** (`--fx-type-caption-size`, puesto para la barra en 14.18), por debajo del suelo de 12 px que el validador exige a un tema (14.13). El puente no pasa por el validador. Ahora el panel lo devuelve a 12 dentro de `.fx-field` (`globals.css:1315`) y la prueba del panel lo mide.

**El puente crece** (`globals.css:1302`): el acento, el texto sobre el acento, el fondo de los campos, el fondo de solo lectura, los tres colores de estado y la monoespaciada son los del panel. El borde de los campos se queda en el de Fluxus (`border.control`): el del panel (7 % de blanco) no llega a 3:1.

**La prueba del panel** (copia en la nube, compilación de producción, una pantalla de prueba sin sesión con un paso de cada uno de los once tipos; 11 de 11, tres pasadas):

- En los once pasos, todos los controles del editor son de Fluxus (entre 5 y 12 por paso), todos tienen nombre y cada `aria-describedby` apunta a algo que existe. No queda ningún `.ui-input`, `.ui-check` ni `.ui-field`.
- Contraste tal como se pinta, con los colores del panel: texto 13,97; etiqueta 15,05; mensaje 6,46 sobre la ficha; borde 3,59 sobre el campo y 3,87 sobre la ficha; borde de error 6.
- Los mensajes salen en el rojo del panel y a 12 px.
- Elegir un origen válido hace salir el error: la caja pasa de 18,4 px a 0 por 24 fotogramas intermedios y el campo deja de estar inválido.
- Una clave repetida se dice debajo de la clave, mientras se escribe, y el campo pasa a inválido.
- Un JSON que no se puede leer no se aplica y el campo lo dice (24 fotogramas); al arreglarlo, el mensaje se va.
- Un interruptor cambia el paso y el borrador pasa a tener cambios.
- Añadir una imagen da una fila de controles con nombre dentro de un grupo con nombre.
- Sin errores de página. Los de consola de la precarga de rutas protegidas sobre http son del entorno de prueba (14.18) y la prueba los aparta.

`tsc` del panel en la nube: ningún error en los ficheros tocados; los que da son del cliente de Prisma, que no existe en la copia de la nube.

**Lo que cambió a la vista:** los campos miden 36 px (28 los estrechos) en vez de unos 44; el borde se ve más; los booleanos son interruptores en vez de una casilla con «Sí»; los mensajes de un campo entran y salen moviendo lo de debajo.

**Límites conocidos.**

1. La prueba es en la nube, sin sesión ni base de datos y con un editor lleno de valores iniciales. La pantalla real, con un workflow guardado, no se ha visto.
2. El resto de formularios del panel (acceso, MFA, agenda, canales, kit, episodio) sigue con `.ui-input`.
3. Los problemas que no tienen campo, o que vienen del esquema antes de saber de qué paso son, siguen arriba de la ficha o del editor, con las clases del panel.
4. En un campo de plantilla, el mensaje va debajo de «Insertar variable», que forma parte del control.

### 14.22 La insignia «punto», y el botón y la insignia del panel (2026-11-21)

Jhonny eligió que el panel use el `Button` y el `Badge` de Fluxus conservando el aspecto de su insignia: el color solo en el punto y el texto neutro, para que diez estados seguidos no sean diez colores (su `reference/09-ui.md` § Bandeja). Fluxus no lo tenía: su insignia colorea el fondo y el texto (14.19).

**`look="dot"`** (`src/markup.tsx`, `Badge`; `css/badge.css`). Fondo `surface.sunken`, borde `border`, texto `text` (`text.muted` en la neutra), y el color del tono solo en el punto, el mismo que ya llevaba con `dot`. Los dos pares de texto los comprueba el validador (`text.default` y `text.muted` sobre `surface.sunken`, 14.3). El punto no lleva información que no diga el texto, así que no se le exige contraste. `badge.css` pasa a 783 B en gzip.

**Auditoría** (`verify-atoms.mjs`, 51 comprobaciones; 51 de 51 dos veces): el marcado de servidor de `look="dot"`; en la página, las seis insignias «punto» tienen el mismo fondo y el mismo color de texto (salvo la neutra), y su punto es el mismo de la insignia tintada de su tono; contraste del texto 16,77 en claro y 16,26 en oscuro.

**En el panel** (copia en la nube, compilación de producción):

- `components/ui/Button.tsx` envuelve el `Button` de Fluxus y `components/ui/Badge.tsx` usa `Badge` con `look="dot"`; la API del panel no cambia. Se quitan de `globals.css` las reglas de `.ui-button` y `.ui-badge`. Los botones de subir y bajar un paso pasan a `size="sm"`.
- El primario conserva el degradado yema: el puente da a `--fx-button-bg` un `linear-gradient`, que `button.css` pinta con `background`. El paso de color al posar el puntero no se anima entre un degradado y un color: cambia de golpe. Es pintura, no movimiento. **Error, corregido en §14.38:** no cambiaba de golpe, el botón se quedaba sin pintar unos 150 ms; no lo medí.
- Los botones también están en el acceso, fuera del armazón: `tokens.css`, `button.css` y `badge.css` los importa el layout raíz después de `globals.css`, y el puente se declara también en `:root`.
- El pie de 10,5 px del puente pasa de todo el panel a la célula de navegación (`.fx-shell__nav`), que es para lo que se puso (14.18). Con eso la insignia y los mensajes de los campos vuelven a 12 px sin regla propia.
- **Prueba del editor** (15 de 15): no queda ningún `.ui-button` ni `.ui-badge`; el secundario da 13,97 de contraste y el texto del primario 12,18 y 9,32 sobre los dos extremos del degradado; las insignias tienen un solo color de texto, el punto en los colores del panel y 12 px; el botón de «Entrar» del acceso es el de Fluxus, con su degradado.
- **Prueba del armazón** (20 de 20): sin cambios. Aparta ahora también un 404 de `/favicon.ico`: el panel no tiene icono, y el Chromium de esta prueba lo pide.

**Límites conocidos.**

1. El botón mide 36 px en vez de los unos 44 del botón del panel. Recibe el toque a 44 (14.19, regla 4), pero se ve más pequeño.
2. El hover del primario salta del degradado al naranja.
3. Las pantallas reales del panel no se han visto con el botón nuevo: la prueba es sin sesión.

### 14.23 Core de la v0.18: el tooltip (2026-11-21)

La v0.18 empieza por el core (14.8): `Tooltip` no tenía primitiva (14.5). Jhonny eligió empezar por aquí el 2026-11-21.

**El diseño, escrito antes que el código.**

`attachTooltip(trigger, tip, options)` en `@fluxus-ui/core` (y `/base`), con `useTooltip` en `@fluxus-ui/react/base`. Devuelve `{ isOpen, open, close, destroy }`.

| Qué | Cómo |
|---|---|
| Movimiento | `createReveal`, como el menú y el diálogo (§10.2): lo que se ve del tooltip empieza siendo la caja del disparador y se abre hasta el tooltip entero; al cerrarse vuelve a ella. Un cierre a mitad de apertura da la vuelta con el impulso que llevaba |
| Dónde se pinta | En la capa superior, como el menú (14.17): `popover="manual"`, posición fija y recolocado si algo se desplaza o la ventana cambia. La regla que anula el aspecto que el navegador da a un popover pasa a un módulo compartido (`toplayer.ts`) |
| Dónde va | `placement`: `top` (por defecto), `bottom`, `left` o `right`, a `gap` px (6). Centrado sobre el disparador en el otro eje y sin salirse de la ventana (8 px de margen). Si no cabe en su lado y sí en el contrario, se da la vuelta |
| Cuándo se abre | Con el ratón o el lápiz encima, tras `delay` ms (400). Con el foco del teclado (`:focus-visible`), en el acto. Si otro tooltip se cerró hace menos de `delay` ms, en el acto: recorrer una barra de iconos no hace esperar en cada uno |
| Cuándo se cierra | Al salir el puntero del disparador y del tooltip, tras 120 ms de gracia; al perder el foco; con Escape; al pulsar el disparador |
| Táctil | No se abre: no hay puntero encima. Con el teclado en un móvil, sí |

Reglas:

1. **Patrón de ARIA de tooltip.** El tooltip lleva `role="tooltip"` y un `id`, y el disparador `aria-describedby` con él. Con `describes: false` no describe a nadie y lleva `aria-hidden`: es para cuando repite el nombre del disparador (la barra plegada, cuyo elemento ya se llama como su etiqueta) y un lector lo diría dos veces.
2. **WCAG 1.4.13, contenido al pasar el puntero o con el foco.** Se puede descartar sin mover el puntero ni el foco (Escape). Se puede pasar el puntero al tooltip sin que se cierre (la gracia de 120 ms y el puntero encima lo mantienen). Persiste hasta que se va el puntero, se va el foco o se descarta.
3. **No es interactivo.** Un tooltip no contiene botones ni enlaces: para eso está el menú. No recibe el foco.
4. **El movimiento es del core.** `prefers-reduced-motion` lo deja en el fundido corto de `createReveal`. Ninguna animación de CSS.
5. **`createReveal` sigue siendo interna.** La primitiva pública es `attachTooltip`. Tooltip, menú y diálogo son los tres usos de `createReveal`, y todavía no hay un cuarto que la pida.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| `attachTooltip` | `packages/core/src/tooltip.ts:53` | `role="tooltip"`, `id` y `aria-describedby` (o `aria-hidden` con `describes: false`); `createReveal` desde el disparador; colocación con vuelta y sin salirse de la ventana (`:94`); espera, gracia de 120 ms (`:45`) y apertura sin espera tras otro (`:50`, `:178`); Escape mientras está abierto (`:146`); `destroy` devuelve los atributos que tenía |
| Capa superior | `packages/core/src/toplayer.ts` | `TOP_ATTR`, la regla de `fx.reset` y `lift`, sacados de `menu.ts`, que ahora los importa |
| Entradas | `packages/core/src/base.ts` | `attachTooltip`, `TooltipOptions`, `TooltipHandle`, `TooltipPlacement` en `@fluxus-ui/core` y `/base` |
| React | `packages/react/src/hooks.ts`, `base.ts` | `useTooltip()` devuelve `triggerRef`, `tipRef`, `open`, `close` y `handle`, como `useMenu` |
| Página | `docs/index.html` § Tooltip | Tres botones con tooltip, uno debajo; opciones y código |

El tooltip lleva `data-fx-side` (`top`, `bottom`, `left` o `right`) con el lado donde quedó, para que el CSS ponga una flecha si quiere. Es un nombre reservado más (14.3).

**Auditoría** (`verify-tooltip.mjs`, 28 comprobaciones; 28 de 28 tres veces, 28 de 28 con la CPU seis veces más lenta y 28 de 28 con el arnés de React 19):

1. **Peso** (esbuild, min+gzip): `attachTooltip` solo, 3235 B; en una página que ya tiene el menú añade 971 B, porque comparten `createReveal` y la capa superior.
2. **ARIA:** rol, `id` y `aria-describedby` añadido a los que ya hubiera; con `describes: false`, oculto y sin describir; `destroy` lo devuelve todo. Chromium da al disparador el nombre «Duplicar» y la descripción «Duplica el episodio» (árbol de accesibilidad por CDP).
3. **Puntero:** cerrado a los 250 ms, abierto a los 550; se puede pasar el puntero al tooltip y sigue abierto; al irse de los dos, sigue abierto 60 ms después (la gracia) y cerrado al final; el siguiente, justo después, se abre sin esperar.
4. **Teclado:** Tab lo abre en el acto; Escape lo cierra sin mover el foco; perder el foco lo cierra; un clic enfoca el botón pero no lo abre, y pulsarlo cierra uno abierto. Un `pointerenter` táctil no lo abre.
5. **Colocación:** encima, centrado y a 6 px; junto al borde de arriba se da la vuelta; junto al borde izquierdo se queda a 8 px; a la derecha cuando se pide, centrado en vertical.
6. **Capa superior:** dentro de una caja con `overflow: hidden`, `contain: paint` y `transform`, se pinta fuera de ella y recibe el puntero; al desplazar lo de dentro, sigue a 6 px de su disparador.
7. **Movimiento:** empieza sin enseñar nada (la caja del disparador está fuera de la suya), se abre con 47 fotogramas de recorte y termina sin estilos; se cierra de vuelta y queda oculto; devuelto a mitad de camino, da la vuelta con un paso máximo de 0,037 del área por fotograma. **Control:** con `prefers-reduced-motion` no hay ningún fotograma con recorte: solo el fundido.
8. **React 18 en StrictMode:** un solo tooltip y un solo `id` en la descripción aunque el efecto corra dos veces; se abre y se cierra una vez; al desmontar no queda ningún popover.
9. **Nada de lo anterior se rompe:** menú 36/36 (la capa superior pasó a `toplayer.ts`), componentes 80/80, células 62/62, regiones 28/28, transacciones 37/37, navegación 114/114, layout 67/67, tokens 53/53, átomos 51/51 y formularios 61/61. `tsc` del core y de React, sin errores. El ejemplo de Next no se ha ejecutado.

**Un arreglo de las herramientas.** `build-tokens-docs.mjs` compilaba el core y `@fluxus-ui/ui`, pero no `@fluxus-ui/react`: el arnés de las suites de React importa `@fluxus-ui/react/base` desde su `dist`, y no veía `useTooltip`. Ahora lo compila también. Hasta hoy no había pasado porque ninguna fase cambiaba `@fluxus-ui/react`.

**Límites conocidos.**

1. Un botón `disabled` probablemente no abre su tooltip con el puntero: los navegadores no entregan todos los eventos del ratón a un control desactivado. Sin probar. Para explicar por qué está desactivado, `aria-disabled` en vez de `disabled`.
2. Escape cierra el tooltip y no detiene el evento: dentro de un `<dialog>`, el mismo Escape cerraría también el diálogo. Es inferencia del código, sin probar.
3. En una pantalla táctil no hay tooltip. Lo que solo explica un icono necesita otra salida allí (una etiqueta visible o un menú).
4. Abre y cierra con el spring `smooth`: cerrar tarda unos 800 ms en quedar oculto del todo, aunque a la vista se va antes.
5. Solo Chromium.

### 14.24 Componentes de la v0.18, primera mitad: lo que se abre (2026-11-21)

La v0.18 se parte en dos, como la v0.17: primero lo que se abre y se cierra (`Tooltip`, `Menu`, `Dialog`, `Disclosure`), que ya tiene su primitiva en el core; después `Card`, `LinkCard`, `EmptyState`, `DataList`, `Toast` y las plantillas `ListDetail` y `ThreePanel`.

**El diseño, escrito antes que el código.** Contrato de movimiento (14.5), sin cambios:

| Pieza | Primitiva | Qué se ve |
|---|---|---|
| `Tooltip` | `attachTooltip` (14.23) | Nace de lo que explica y vuelve a ello |
| `Menu`, `MenuItem`, `MenuSeparator` | `attachMenu` | El panel nace de su disparador y sus elementos entran en cascada; un `Menu` dentro de otro es un submenú |
| `Dialog` | `attachDialog` | Crece desde lo que lo abrió y el fondo se oscurece con él |
| `Disclosure` | `createMorph` sobre el cuerpo; `createSwap` en el icono | El cuerpo toma su alto nuevo con spring y lo de debajo se desliza; el contenido sale con trayectoria o entra en cascada; la flecha se releva |

Reglas:

1. **El disparador es el elemento del autor.** `Tooltip`, `Menu` y `Dialog` reciben su disparador como hijo o como `trigger` (un `Button`, un `IconButton`, un enlace) y lo envuelven en un `<span>` con `display: contents`: la primitiva se engancha a su primer elemento. Así ningún componente tiene que reenviar su `ref`, y el envoltorio no cambia el layout. El envoltorio no tiene papel de ARIA.
2. **Marcado de servidor sin salto.** El tooltip, el panel del menú y el diálogo salen del servidor ocultos (`hidden`, o `<dialog>` cerrado); el `Disclosure`, abierto o cerrado según `defaultOpen`, con `aria-expanded` y `hidden` escritos.
3. **`Disclosure` es el patrón de ARIA de disclosure,** no `<details>`: un `<button aria-expanded aria-controls>` y una región. `<details>` abre y cierra de golpe por sí solo (14.5). Solo se anima el cuerpo: el botón no se mueve. La flecha no gira con una transición de CSS: es un icono que cambia, y lo releva `createSwap` (14.5).
4. **Un `Menu` dentro del panel de otro es un submenú.** El padre se lo dice por contexto (`parent` de `attachMenu`). Solo entran en cascada los elementos (`[role="menuitem"]`, `[role="separator"]`), no el panel de un submenú.
5. **Pares de color validados** (14.3): el tooltip es `text.inverse` sobre `surface.inverse`; menú y diálogo, `text` sobre `surface.raised`; los elementos del menú al pasar, sobre `surface.hover`.
6. **Objetivo táctil.** Los elementos del menú miden `--fx-control-h-md` y, con puntero grueso, `--fx-target-min`. El botón de un `Disclosure` ocupa todo el ancho y al menos `--fx-target-min` de alto.
7. **Sin framework:** `attachTooltip`, `attachMenu` y `attachDialog` son del core; `attachDisclosure(boton, cuerpo)` es nuevo, en `@fluxus-ui/ui/disclosure`.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| Estilos | `css/tooltip.css`, `css/menu.css`, `css/dialog.css`, `css/disclosure.css` | En `@layer fx.components` y dentro de `styles.css`. `.fx-anchor` (`display: contents`) va en `tooltip.css` |
| El envoltorio | `src/react/overlays.tsx:34` | `useAnchored` engancha la primitiva al primer elemento del envoltorio. Un submenú espera a que su padre esté enganchado (`:51`) |
| `Tooltip` | `overlays.tsx:82` | `content`, el disparador como hijo, `placement`, `delay`, `describes` |
| `Menu`, `MenuItem`, `MenuSeparator` | `overlays.tsx:114`, `:151`, `:181` | `trigger`, `label`, `placement`, `onOpenChange`; solo los elementos entran en cascada (`:123`). `MenuItem` es un botón o lo que diga `as`, con `role="menuitem"` y `tabindex="-1"`; desactivado, el botón lleva `disabled` y un enlace `aria-disabled` (`:157`) |
| `Dialog` | `overlays.tsx:200` | `trigger`, `title` (lo nombra), cuerpo, `actions`; un botón con `data-fx-close` lo cierra |
| `Disclosure` | `overlays.tsx:242` | `summary`, `defaultOpen` o `open` con `onOpenChange`; el cuerpo con `useMorph` y la flecha con `<Swap>` |
| `attachDisclosure` | `src/disclosure/attach.ts:27` | Lo mismo sin React: la flecha es la misma figura con otro trazado (`:40`) |
| Página | `build-overlays-docs.mjs` → `docs/overlays.html` | Tooltips, un menú con submenú y un elemento desactivado, un diálogo y un desplegable |

`@fluxus-ui/ui` pasa a la versión 0.18.0.

**Lo que la auditoría encontró y se corrigió:**

1. El panel cerrado del menú se veía y tapaba lo de debajo. `.fx-menu { display: grid }` está en una capa, y una regla de autor gana a la del navegador para `[hidden]`. Es el mismo caso que `.fx-nav-item[hidden]` en 14.16 (corrección 5). Ahora `.fx-menu[hidden]` lleva `display: none` (`menu.css:17`), y la suite comprueba que nada cerrado ocupa sitio.
2. `attachDisclosure` pesaba 580 B. Escribía la flecha entera en cada cambio; ahora solo le cambia el trazado: 484 B.

**Auditoría** (`verify-overlays.mjs`, 33 comprobaciones):

1. **Peso en gzip:** `tooltip.css` 411 B, `menu.css` 734, `dialog.css` 556, `disclosure.css` 494; `@fluxus-ui/ui/disclosure` minificado, 484 B. `@fluxus-ui/ui/react` pasa a 8404 B y `styles.css` entera a 9513 B.
2. **Servidor:** el tooltip y el panel del menú salen con `hidden` y su papel; los tres elementos del menú con `menuitem` y `tabindex="-1"`, el desactivado con `disabled` y el enlace como `<a>`; el diálogo, cerrado y nombrado por su título; el desplegable, con `aria-expanded`, `aria-controls` y la región oculta o no según `defaultOpen`.
3. **Cerrado, nada ocupa sitio,** y el envoltorio del disparador es `display: contents` sin caja.
4. **Nombres:** el tooltip describe su botón; el menú tiene nombre y sus elementos; el diálogo se llama como su título.
5. **Contraste tal como se pinta:** el mínimo es 6,84 en claro (el cuerpo del diálogo, `text.muted`) y 7,72 en oscuro.
6. **Teclado:** flecha abajo entra en el menú; flecha derecha abre el submenú y pone el foco en su primer elemento; Intro elige, cierra los dos y devuelve el foco al botón; un elemento desactivado no hace nada; el desplegable se abre con Intro y se cierra con Espacio.
7. **Objetivo táctil:** el botón del desplegable mide 44 px; los elementos del menú, 36, y 44 con pantalla táctil.
8. **El desplegable, fotograma a fotograma:** cerrado mide 0; se abre hasta 63 px en 33 fotogramas, con un paso máximo de 5,1 px, y lo de debajo se mueve exactamente lo mismo en cada uno; la flecha cambia; se cierra igual, hasta 0, sin estilos. Con `prefers-reduced-motion`, de una vez. **Control:** sin el morph, los 63 px llegan en el primer fotograma.
9. **React 18 en StrictMode:** un solo tooltip con su descripción, que se abre con el foco; el submenú se engancha aunque su efecto corra antes que el del padre, y elegir en él llega una vez; el menú avisa una vez al abrirse; el diálogo se abre y se cierra; los dos desplegables, libre y controlado, toman su alto con spring aunque React vuelva a pintar.
10. **Más pasadas:** 33 de 33 tres veces, con la CPU seis veces más lenta y con el arnés de React 19.
11. **Nada de lo anterior se rompe:** átomos 51/51, formularios 61/61, navegación 114/114, layout 67/67, tokens 53/53, menú del core 36/36, tooltip 28/28 y componentes 80/80.

**Límites conocidos.**

1. Las opciones de `Tooltip`, `Menu` y `Dialog` se leen al montar. Cambiar `placement` después no hace nada.
2. El envoltorio engancha el primer elemento: un disparador que sea un fragmento con varios elementos usa el primero.
3. `Dialog` se abre desde su disparador. Para abrirlo desde otra cosa (el enlace que se pulsó, como hace el editor de workflow al salir sin guardar) sigue haciendo falta `attachDialog` con las clases `fx-dialog`.
4. Un `Menu` tiene que estar en el panel de otro para ser su submenú. Fuera, es un menú suelto.
5. El cuerpo de un desplegable hace un fundido cruzado de todo su contenido (`createMorph`); un desplegable con cientos de elementos clona todos al cerrarse.
6. Solo Chromium.

### 14.25 Core: el diálogo es el botón que lo abrió (2026-11-21)

Jhonny, al ver `docs/overlays.html`: «el diálogo si vienes de un botón debe transformar el botón a modal».

**Lo que pasaba.** El diálogo usaba `createReveal`, como el menú (§10.2): se coloca donde acaba y lo que se ve de él empieza siendo la caja del disparador, en coordenadas del diálogo. Junto a su disparador, como un menú, eso se lee como nacer del botón. Un diálogo está centrado en la ventana y su botón casi nunca está dentro de él: la caja del botón cae fuera del diálogo, al principio no se ve nada y después el diálogo aparece desde su propio borde. El botón se quedaba quieto detrás. La suite lo daba por bueno: `verify-components.mjs` comprobaba justo eso («el disparador está lejos de donde se coloca el diálogo: al principio no se ve nada de él»). Ese es el error, y está en §10.2 desde la v0.11.

**El diseño, escrito antes que el código.** Transformación de contenedor: la superficie del botón se convierte en la del diálogo.

1. **Geometría real**, como las células (§8.4): el diálogo pasa del rectángulo del botón al suyo con `left`, `top`, `width` y `height` sobre un spring, no con `scale`, que deforma el texto y el radio.
2. **La superficie se mezcla**: fondo, color y grosor del borde, radio y relleno van del botón al diálogo con el mismo progreso (`color-mix()` para los colores).
3. **El botón se va de su sitio**: mientras el diálogo está abierto, el botón tiene `visibility: hidden`. Lo que sale de él es él.
4. **El contenido se releva**: una copia del botón (sin `id`, `aria-hidden`, `inert`) se queda arriba a la izquierda del diálogo con su tamaño y se desvanece en el primer 30 % del camino; el contenido del diálogo aparece entre el 35 % y el 80 %. Para que su texto no cambie de líneas mientras crece, se coloca desde el principio a su ancho final y el diálogo lo va descubriendo (`overflow: clip`), como el contenido compuesto en destino de §8.4.
5. **Cerrar es el camino de vuelta**, hasta donde esté el botón entonces. En el fotograma en que el diálogo llega al botón, el botón vuelve a verse y el diálogo se cierra: no hay ningún fotograma con los dos ni sin ninguno.
6. **Interrumpible**: cerrar a mitad de apertura da la vuelta con el impulso que llevaba.
7. **El fondo** sigue saliendo de `--fx-open`, que va con el progreso.
8. **`prefers-reduced-motion`**: sin transformación, un fundido corto, y el botón no se oculta.
9. **Menú y tooltip siguen con `createReveal`**: nacen junto a su disparador y eso ya se ve como salir de él. Lo nuevo es un módulo aparte, `grow.ts`, que solo usa el diálogo.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| `createGrow` | `packages/core/src/grow.ts:69` | Prepara el panel como acaba, fija el ancho de su contenido y le mete una copia del origen (`:96`, `:107`); en cada fotograma escribe la geometría, el radio, el relleno, el borde y los colores mezclados (`:123`, `:136`), la copia se desvanece en el primer 30 % (`:142`) y el contenido aparece entre el 35 % y el 80 % (`:144`). Al volver a 0, el origen se ve y el panel se cierra en la misma llamada (`:158`, `:162`) |
| `attachDialog` | `packages/core/src/dialog.ts:42` | Usa `createGrow` en vez de `createReveal`. Pierde las opciones `items`, `staggerItems` y `shadow`, que eran del revelado |
| Página | `docs/index.html` § Dialog | El texto y las opciones, al día |

El botón no se mueve de su sitio en el DOM ni cambia de tamaño: solo pasa a `visibility: hidden` mientras el diálogo está abierto. `showModal()` lleva el foco dentro como siempre, y al cerrar el navegador lo devuelve al botón.

**Auditoría.**

1. **`verify-components.mjs`**, con la prueba del diálogo rehecha (81 comprobaciones, una más): en el primer fotograma el diálogo tiene exactamente la caja del botón y el botón está oculto; crece en ancho y en alto sin bajar nunca, con un paso máximo de 22 px por fotograma hasta 420 px; el fondo llega con él; en reposo no le queda geometría en línea y el foco está dentro; con Escape vuelve encogiendo hasta la caja del botón, se cierra y el foco vuelve al botón. **En ningún fotograma se ven los dos ni ninguno.** 81 de 81.
2. **Control:** la misma prueba con el `dialog.ts` anterior da 76 de 81. Fallan justo las cinco que describen la transformación.
3. **`verify-overlays.mjs`** (34 comprobaciones, una más): el `Dialog` de `@fluxus-ui/ui` empieza en la caja de su botón, con 1 px de margen, leído en la misma tarea que el clic, y el botón vuelve a verse al cerrarse. 34 de 34 tres veces, con la CPU seis veces más lenta y con React 19.
4. **Con la CPU seis veces más lenta**, `verify-components` da 77 de 81. Las cuatro que fallan son de tiempo real y ya fallaban así (14.18): el relevo interrumpido, la vuelta del menú y los dos esquemas de división. Las del diálogo pasan.
5. **Nada de lo anterior se rompe:** menú 36/36, tooltip 28/28, átomos 51/51, formularios 61/61, navegación 114/114 y layout 67/67.
6. **Peso:** `attachDialog` importado solo pasa de 2,2 a 2,9 kB (esbuild, min+gzip -9).

**Una corrección de la propia prueba.** La primera versión de la comprobación de `verify-overlays` leía la caja un fotograma después del clic. Con la CPU frenada, entre el clic de Playwright y ese fotograma pasaba tanto tiempo que el diálogo ya iba por la mitad: medía la lentitud de la máquina, no un salto. Ahora lee en la misma tarea que el clic, que es de donde parte el primer fotograma.

**Límites conocidos.**

1. La copia del botón es un clon: si su aspecto depende de dónde está (un selector del tipo `.barra .fx-button`), dentro del diálogo se ve distinta mientras se desvanece.
2. Durante el camino, el contenido del diálogo está fijado a su ancho final y sus hijos llevan `width` en línea: un hijo con margen lateral propio se sale por ese margen hasta que termina.
3. El tamaño final se mide al abrir. Un diálogo cuyo contenido cambia mientras se abre termina con el tamaño de antes y salta al soltar la geometría.
4. Un disparador sin fondo (un enlace en un texto) empieza transparente: la superficie aparece en vez de transformarse.
5. La sombra es la del diálogo durante todo el camino, también cuando todavía tiene el tamaño del botón.
6. Solo Chromium.

### 14.26 Componentes de la v0.18, segunda mitad: lo que muestra contenido (2026-11-21)

La segunda mitad de la v0.18 se parte otra vez en dos. Primero lo que muestra contenido y se mueve con las células, que ya existen en el core: `Card`, `LinkCard`, `EmptyState` y `DataList` con `DataRow`. Después, en 14.28, `Toast`, que todavía no tiene primitiva (14.5), y las plantillas `ListDetail` y `ThreePanel`, que se apoyan en estas piezas.

**Lo que hay hoy en social-studio**, leído antes de diseñar:

- `Card` (`apps/web/components/ui/Card.tsx:12`) es un `div` con `.ui-card`. Con `onClick` pasa a ser `role="button"` con `tabIndex={0}` y `Press`.
- `LinkCard` (`LinkCard.tsx:13`) es un `Press` sobre el `Link` de Next. Lleva `data-pending` mientras navega, `data-fx-cell` y `aria-current`.
- Las listas son filas `.ui-row-item` de una línea dentro de un `<Cells>` (`components/kit/KitList.tsx:49`). Cada carril es una superficie con filetes entre filas y esquinas redondas arriba y abajo, y eso se consigue con `:has(+ :not(.ui-row-item))` y `:last-child` (`app/globals.css:2112-2121`). La fila elegida lleva fondo y una raya de acento (`globals.css:2128`), y la atenuada `data-muted` (`globals.css:2133`).
- No hay estado vacío como componente: es una `Card` con un `h3` y un párrafo (`app/(panel)/episodios/page.tsx:167-170`).

**Contrato de movimiento.** Dos cambios sobre 14.5:

| Pieza | Primitiva | Qué se ve |
|---|---|---|
| `Card` | células, si es una | Viaja, cambia de tamaño, se divide o se funde con su contenedor. Sola, no se mueve |
| `LinkCard` | `attachPress`; células si es una | Se hunde al pulsarla. Si es una célula, se transforma en el bloque con su mismo `id` en la pantalla siguiente (§9) |
| `DataList` | células: es un `<Cells>` | Las filas que entran lo hacen en su sitio, las que salen se disuelven y las que quedan viajan al hueco. Una fila que pasa a otra lista viaja hasta ella (regiones, §13) |
| `DataRow` | ninguna propia | Es una célula de su lista. Pasar el puntero solo pinta |
| `EmptyState` | células | **Cambio:** 14.5 decía `staggerIn` y `staggerOut`. Pero un estado vacío casi siempre sustituye a una lista: es una célula más de su contenedor, que entra cuando sale la última fila y sale cuando llega la primera. Fuera de un contenedor de células no se mueve |
| Listas que llegan | células, con `stagger` o `appear` | **Cambio:** igual que el anterior. Un `staggerIn` al montar escondería lo que el servidor ya pintó. La entrada de una pantalla es `appear` (§9.2) |

Reglas:

1. **Marcado de servidor siempre que se pueda.** `Card`, `EmptyState` y `DataRow` no llevan `'use client'`. `LinkCard` sí, porque engancha `attachPress`. `DataList` también, porque es un `<Cells>`, pero sus filas pueden venir del servidor.
2. **Una tarjeta es una superficie, no un botón.** `Card` no tiene `onClick`. Lo que se pulsa es un enlace (`LinkCard`) o tiene un botón dentro. La `Card` del panel, `role="button"` sobre un `div`, no se lleva.
3. **Ser una célula es cosa del contenedor.** Ni `Card` ni `LinkCard` tienen una propiedad para eso: `<Cell as={Card} id="…">`, o `data-fx-cell` en el HTML, como cualquier elemento. Pasan sus atributos al elemento.
4. **La superficie de una lista la pinta la lista.** El fondo, el borde y el radio son de `DataList`, que recorta (`overflow: clip`). Las filas son transparentes y el filete entre dos es una sombra de un píxel hacia arriba, que la lista recorta en la primera. Así no hace falta `:first-child` ni `:last-child`, que cambian de destinatario mientras hay fantasmas en el contenedor (§8.6, límite 10).
5. **El enlace de una fila es su título.** Su `::after` cubre la fila entera, así que se pulsa en cualquier sitio, pero el nombre del enlace es solo el título. Las acciones de la fila quedan por encima y son botones de verdad. Un enlace no puede contener botones, y así no hace falta. El anillo de foco del enlace rodea la fila.
6. **El título de una fila es una parte con nombre** (`data-fx-part="title"`). Si la fila se convierte en la cabecera de la pantalla siguiente, con el mismo `id` (§9.1), el título viaja y crece en vez de disolverse.
7. **La fila actual** lleva `aria-current` en su enlace, fondo `surface.hover` y una raya de `accent.default` al inicio. La atenuada (`muted`) baja la opacidad del texto, no la de la fila, para no tocar la membrana.
8. **Grupos.** Una lista por grupo, cada una con su encabezado y su nombre (`aria-labelledby`). Una fila que cambia de grupo pasa de una región a otra y viaja (§13). No hay encabezados mezclados con las filas: dentro de una lista solo hay elementos de la lista.
9. **La lista vacía.** `DataList` recibe `empty`. Cuando no tiene filas lo pinta como una célula más de la lista, así que el cambio entre filas y vacío es una transición.
10. **Pares de color validados** (14.3). Texto y texto apagado sobre `card.bg`, que hoy no están en el contrato, y texto apagado sobre `surface.hover`, para el detalle de una fila con el puntero encima. Los tres pares entran en el contrato, y los temas base y OAF tienen que pasarlos.
11. **Objetivo táctil.** Una fila mide al menos `--fx-target-min`. Una `LinkCard` es más grande que eso.
12. **Sin framework.** Una `Card` es la clase `fx-card`, y una lista es un `ul.fx-data-list` con filas `li.fx-row`. Lo mueve `createCellLayout` y la pulsación `attachPress`, que son del core: no hace falta nada nuevo.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| Estilos | `css/card.css`, `css/data-list.css`, `css/empty.css` | En `@layer fx.components` y dentro de `styles.css` |
| `Card` | `src/markup.tsx:176` | `fx-card` sobre el elemento que diga `as`; pasa sus atributos, así que `<Cell as={Card} id>` es una célula |
| `EmptyState` | `src/markup.tsx:195` | `title` (un `h3`, o lo que diga `titleAs`), el texto, `icon` con `aria-hidden` y `action` |
| `DataRow` | `src/markup.tsx:233` | Un `<li>` que es una célula (`id`, `from`). Con `href` el título es el enlace, con `as` el del enrutador, `data-fx-part="title"` y `aria-current` (`:246`); sin `href`, un `span` con el mismo nombre (`:250`). `lead`, `meta`, `actions` y `muted` |
| `LinkCard` | `src/react/content.tsx:21` | `fx-card` con `data-link` sobre el enlace que diga `as`, con `attachPress` a 0,98 (`:24`), `current` como `aria-current` y `pending` como `data-pending` y `aria-busy` |
| `DataList` | `src/react/content.tsx:48` | Un `<Cells as="ul" role="list">` con el esquema `standard` y sin gemación (`:52`); sin filas, pinta `empty` dentro de un `<li>` que es una célula (`:56`) |
| Contrato | `src/theme/contract.ts:120-122` | Los tres pares nuevos |
| Página | `build-content-docs.mjs` → `docs/content.html` | Tarjetas, dos listas entre las que se aprueban filas y un estado vacío. El marcado lo genera la propia página con `renderToStaticMarkup` de los componentes, así que no puede separarse de ellos |

Detalles que cuentan:

- **El filete entre filas es una sombra** de un píxel hacia arriba (`data-list.css:25`), y la lista recorta (`:14`): la de la primera fila queda fuera. La fila actual suma la raya de acento a la misma sombra (`:33`).
- **El enlace cubre la fila** con su `::after` (`data-list.css:61`). Las acciones van después en el DOM y con `position: relative`, así que quedan encima sin `z-index`.
- **El anillo de foco es de la fila** (`data-list.css:35`), hacia dentro, para que el recorte de la lista no lo corte.
- **Una fila es `flex`, no una rejilla.** Con rejilla, una fila sin `meta` o sin acciones deja una pista vacía y un hueco al final. Para que los títulos de todas las filas empiecen a la misma altura está `--fx-row-lead`, el ancho de lo que va delante.

**Auditoría** (`verify-content.mjs`, 30 comprobaciones; 30 de 30 tres veces, con la CPU seis veces más lenta y con el arnés empaquetado con React 19):

1. **Peso en gzip:** `card.css` 609 B, `data-list.css` 950, `empty.css` 483 (presupuesto 1024 cada una). `LinkCard` y `DataList` juntos, minificados y sin sus dependencias, 494 B (presupuesto 512). `@fluxus-ui/ui/markup` pasa a 1421 B, `@fluxus-ui/ui/react` a 8681 y `styles.css` a 10262.
2. **Contrato:** nada en bucle, solo transiciones de pintura, ninguna regla que dependa de la posición entre hermanos (`:first-child`, `:last-child`, `:nth-child`), sin `!important`. El motor sigue en diferido y `/markup` sin `'use client'`.
3. **Los tres pares nuevos** están en el contrato, y los temas base y OAF los pasan sin avisos.
4. **Servidor** (`renderToStaticMarkup`): `Card` es una superficie y, con `<Cell as={Card}>`, una célula; el estado vacío con su título, su icono oculto y su acción; la fila es un `<li>` célula cuyo título es su enlace, con nombre de parte y `aria-current`; sin `href`, sin enlace; la lista con su papel y su nombre, y sin filas, su estado vacío dentro de un `<li>` célula; `LinkCard` con `data-link`, `aria-current`, `data-pending` y `aria-busy`.
5. **Nombres:** cada lista tiene el de su encabezado; el enlace de una fila se llama como su título y nada más; las tres acciones se llaman «Aprobar»; el icono del estado vacío está oculto.
6. **Puntero:** la fila mide 44 px; un clic sobre el detalle o sobre el borde de la fila cae en su enlace, y uno sobre la acción, en la acción.
7. **Teclado:** el tabulador llega al enlace de la primera fila con el anillo alrededor de la fila (2 px), Intro lo sigue y el siguiente tabulador va a su acción.
8. **Contraste tal como se pinta:** el mínimo es 6,84 en claro y 8,52 en oscuro; con el puntero encima de la fila, 5,99 y 7,72.
9. **`LinkCard`** se hunde a 0,979 y vuelve a 1.
10. **Una fila pasa a la otra lista:** recorre 442 px y en el primer fotograma está donde estaba. Pasa por 44 posiciones intermedias, con un paso máximo de 35,7 px (el 8 % del recorrido). La otra lista cambia de alto por 36 alturas intermedias, su estado vacío se va y no queda ningún estilo en las filas. **Control:** la misma fila movida sin el motor está en su destino en el primer fotograma, y la suite lo ve. Con `prefers-reduced-motion`, de una vez.
11. **La lista se vacía:** su estado vacío entra con opacidad 0, pasa por 11 valores intermedios hasta 1, y la lista cambia de alto por 36 alturas intermedias.
12. **React 18 con `StrictMode`:** `<Cell as={LinkCard}>` es una célula y se hunde; `LinkCard` con el enlace de un enrutador lleva su `aria-current`; una fila que React pasa de una lista a otra viaja desde donde estaba (45 posiciones intermedias); cuando React quita la última fila, entra el estado vacío; cada acción llega una vez.
13. **Nada de lo anterior se rompe:** lo que se abre 34/34, átomos 51/51, formularios 61/61, navegación 114/114, layout 67/67, menú 36/36, tooltip 28/28, componentes 81/81 y tokens 53/53, este último con un cambio en la prueba que va justo debajo. El core no se tocó.

**Lo que encontró en la suite de tokens.** `validator.translucentAllowedWhenDeclared` falló con los pares nuevos. Su tema de prueba era una tarjeta de cristal blanco al 60 % también en modo oscuro, con el texto claro de ese modo encima: 1,16:1. Hasta hoy el contrato no miraba el texto sobre una tarjeta y lo daba por bueno. El validador tiene razón. La prueba ahora le da al cristal un valor oscuro y vuelve a comprobar lo que quería: que una tarjeta translúcida declarada pasa con un aviso.

**Límites conocidos.**

1. Una fila atenuada (`muted`) pinta su texto al 60 %, y ese contraste no está validado. En el panel es una referencia tapada, que no está desactivada.
2. Las acciones de una fila deben ser pocas y cortas: el título se corta con puntos suspensivos para dejarles sitio.
3. Arrastrar una fila para reordenarla no existe: los gestos siguen pendientes en el core (§6).
4. Que el título viaje hasta la cabecera de la pantalla siguiente es cosa del motor (§8.4 y §9.3). Aquí solo se comprueba que la fila lo nombra.
5. El estado vacío de `DataList` tiene un `id` de célula propio de cada lista (`useId`): si la lista se vuelve a montar con otra clave, entra como nuevo.
6. Una `LinkCard` con `pending` no ignora un segundo clic: eso lo decide quien navega.
7. Solo Chromium.

### 14.27 Core: el tooltip que brota y no se suelta (2026-11-21)

Jhonny: «el tooltip puede tener la animación de las cards que se separan (pero sin separarse del todo)». El diseño se acordó en la conversación antes del código: un prototipo con un selector en la página para comparar los dos con sus propios ojos, y que el tooltip normal no cargue con el peso del nuevo. Esta sección lo deja escrito. **Que sea el efecto por defecto lo decide Jhonny después de verlo.**

**El diseño.**

1. **Es la gemación de §8.4 sin la rotura.** Sobre el borde del botón que da al tooltip aparece una gota, de ella crece la caja del tooltip hasta su tamaño, y entre las dos queda un cuello que se afina hasta el 60 % del pinzamiento y no se rompe. En reposo ese cuello es la flecha del tooltip.
2. **El cuello es solo del tooltip.** Se pinta del color del tooltip y la gota se queda 2 px por fuera del borde del botón: lo toca, pero no lo mancha. El botón no se deforma.
3. **No se puede reutilizar la membrana.** La membrana une células del mismo contenedor, y el tooltip está en la capa superior (§14.17). Así que el tooltip lleva dentro su propio trazado SVG, detrás de su texto, con su color de fondo. Mientras está abierto, el fondo y la sombra del tooltip se quitan y su contenido se recorta a ese trazado (`clip-path: path()`): el texto, colocado desde el principio a su tamaño final, se va descubriendo a medida que crece la forma, como el contenido compuesto en destino de §8.4.
4. **La geometría es la del motor.** Las curvas del cuello (`neckOf`) y los rectángulos redondeados (`roundRect`) pasan de `cells.ts` a un módulo compartido, `liquid.ts`. El motor las importa de ahí, sin ningún cambio.
5. **Se importa aparte.** `attachTooltip(t, tip, { effect: budEffect })`. Un tooltip sin `effect` no carga ni la geometría ni el brote.
6. **Corto**, porque un tooltip sale muy a menudo: un solo spring de 260 · 25, sin la fase de tensión con reloj, sin gotitas y sin rebote al asentarse.
7. **Sigue a su botón.** Si algo se desplaza, el tooltip se recoloca y el cuello se vuelve a dibujar hasta el borde del botón.
8. **Con movimiento reducido**, la forma entera, cuello incluido, aparece de una vez con un fundido.
9. **Sin sombra.** Una sombra en caja dibujaría el tamaño final antes que la forma. Lo que separa al tooltip de la página es el contraste de `surface.inverse` y el cuello que lo ata a su botón.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| Geometría | `packages/core/src/liquid.ts` | `Rect`, `Shape`, `Point`, `neckOf`, `neckPath`, `roundRect` y sus ayudantes, sacados tal cual de `cells.ts`, que ahora los importa (`cells.ts:25`) |
| El brote | `packages/core/src/bud.ts:42` | `createBud(panel)`: monta el SVG (`aria-hidden`, `pointer-events: none`) y quita el fondo y la sombra; en cada fotograma dibuja la gota, la caja y el cuello y recorta el contenido; al cerrar del todo lo devuelve todo. `budEffect` (`:199`) |
| Tooltip | `packages/core/src/tooltip.ts` | La opción `effect` (`TooltipEffect`). Con ella, la distancia por defecto pasa de 6 a 10 px para que se vea el cuello, y el redibujado acompaña a cada recolocación |
| Página | `docs/index.html` § Tooltip | Un selector «Revelado / Brote» con los mismos tres tooltips |

**Auditoría** (`verify-tooltip.mjs`, 35 comprobaciones, 7 nuevas; 35 de 35, también con la CPU seis veces más lenta):

1. **Peso** (esbuild, min+gzip): `attachTooltip` solo, 3270 B, igual que antes. Con `budEffect`, 5415 B: el brote añade 2145 B.
2. **Empieza siendo una gota en el borde del botón:** en el primer fotograma la forma ocupa el 3,7 % del tooltip, a 2,3 px del borde y centrada sobre el botón.
3. **Crece con un spring recortando su contenido:** pasa por 11 tamaños intermedios y el texto va recortado a la forma en todos los fotogramas.
4. **Siempre atado:** en todos los fotogramas la forma llega al borde del botón. En reposo hay 10 px entre los dos, y el cuello los cruza.
5. **Vuelve y lo devuelve todo:** se recoge por 9 tamaños intermedios. Al final queda oculto, sin SVG, con su atributo `style` vacío y sin cambios en `aria-describedby`.
6. **Control:** con movimiento reducido aparece entero en el primer fotograma, sin tamaños intermedios, y también atado.
7. **El cuello sigue a su botón** al desplazar lo que lo contiene.
8. **Mover la geometría a `liquid.ts` no cambia el motor:** células 62/62, regiones 28/28, transacciones 37/37, componentes 81/81, menú 36/36, y `verify`, `verify-exit` y `verify-nowaapi` sin errores.

**Límites conocidos.**

1. **En prueba:** no es el efecto por defecto. Si lo pasa a ser, los 2,1 kB los paga todo tooltip, y `@fluxus-ui/ui` tendrá que exponerlo en `Tooltip`, que hoy no lo hace.
2. Pasar de un botón al siguiente cierra uno y abre el otro. Que el cuello se deslice de un botón a otro no está hecho.
3. Un tooltip con borde propio lo pierde mientras está abierto: el trazado solo pinta el fondo.
4. `clip-path: path()` no admite unidades relativas, así que el trazado se vuelve a escribir en cada fotograma. En un tooltip son unos pocos nodos.
5. Solo Chromium.

**Decisión (2026-11-21).** Jhonny vio los dos efectos en la página y eligió el brote por defecto. Lo que cambió:

1. `attachTooltip` usa `budEffect` cuando no se le da ninguno (`tooltip.ts`). El revelado pasa a ser una opción más, `revealEffect` (`reveal.ts`), exportada por `@fluxus-ui/core` y `/base`.
2. Cada efecto dice su distancia por defecto (`gap`): 10 px el brote, para que se vea el cuello, y 6 el revelado.
3. **Peso:** `attachTooltip` pasa de 3270 a 4818 B. El revelado ya no va con él, así que pesa menos que el tooltip de prueba con `budEffect` (5415 B). Con el menú en la misma página, los dos suman 6968 B, porque ya no comparten el revelado.
4. `@fluxus-ui/ui` no cambia: su `Tooltip` usa `attachTooltip` sin efecto, así que brota.
5. **La suite** (`verify-tooltip.mjs`, 34 comprobaciones; 34 de 34, también con la CPU seis veces más lenta). Las comprobaciones de colocación esperan ahora 10 px. La prueba del revelado pide `revealEffect`, y la del brote ya no pide nada, así que comprueba el efecto por defecto. La de que nada lo recorta pulsa en el centro del tooltip, porque en las esquinas el recorte redondeado deja pasar el puntero. Las dos comprobaciones de peso se sustituyen por una: el brote va con el tooltip y el revelado no. Lo que se abre 34/34, componentes 81/81, menú 36/36 y navegación 114/114.

El límite 1 de arriba ya no aplica.

### 14.28 Lo que queda de la v0.18: avisos y plantillas (2026-11-21)

`Toast`, `ListDetail` y `ThreePanel`. Las tres se construyen con las células: ninguna trae un movimiento propio.

**Lo que hay hoy en social-studio**, leído antes de diseñar:

- **Avisos:** no hay. Los mensajes van dentro del formulario que los produce: `role="alert"` para un error (`components/channels/ChannelForm.tsx:77`) y `role="status"` para un aviso (`components/workflow/WorkflowEditor.tsx:306`, `components/channels/AccountsBoard.tsx:194`).
- **Lista y detalle:** el mismo patrón en episodios, kit, workflow y cuentas (`reference/09-ui.md` § Kit, workflow y cuentas). En el DOM, el detalle va antes que la lista (`app/(panel)/episodios/page.tsx:147`, `components/kit/KitList.tsx:31`). Nace de su fila (`data-fx-from`) y lleva el id de lo elegido como versión (`KitList.tsx:34-36`). En ancho ocupa las columnas 8 a 12, `sticky` (`app/globals.css:2070-2081`), y el escenario usa `grid-auto-flow: dense` para que quede a la derecha (`globals.css:2062`). Por debajo de 1100 px va encima de la lista, sin `sticky` (`globals.css:2233-2241`).
- **Tres paneles:** la pantalla del episodio (`reference/09-ui.md` § Episodio). Cabecera; pasos en las columnas 1 a 3; trabajo en las 4 a 9, con la pestaña como versión; propiedades en las 10 a 12. Pasos y propiedades son `sticky`, y pasos tiene su propio scroll. En el DOM el trabajo va antes. Por debajo de 1100 px las propiedades bajan bajo el trabajo, y por debajo de 760 px todo va a lo ancho en el orden del DOM.

**Contrato de movimiento.** Sin primitivas nuevas:

| Pieza | Primitiva | Qué se ve |
|---|---|---|
| `Toast` | células: la pila es un contenedor | Un aviso nuevo brota del anterior (gemación, §8.3), y el primero entra en su sitio. El que se va se disuelve y los demás viajan al hueco. Es 14.5, que lo dejaba «por probar» |
| `ListDetail` | células, con regiones (§13) | El detalle nace de la fila elegida, aunque la fila esté dentro de la lista. Al elegir otra fila cambia su versión y el contenido se releva. La lista se estrecha con el mismo movimiento |
| `ThreePanel` | células | Sus cuatro zonas son células. Un cambio de ancho sin render, como plegar la barra o la ventana, las lleva a su sitio nuevo (`followWidth`, §13.3) |

Reglas del aviso:

1. **Una pila por página, en la capa superior.** Abajo al final de la línea, y a lo ancho en una pantalla estrecha. Se sube a la capa superior al primer aviso y se baja cuando sale el último.
2. **Lo nuevo, más cerca del borde.** El último aviso es el de abajo, y brota del de encima. Como mucho hay tres: el cuarto hace salir al más viejo.
3. **Se anuncia aparte.** La pila es una región con nombre, y sus botones se alcanzan con el teclado. Lo que se anuncia va a dos regiones vivas ocultas, una `role="status"` y otra `role="alert"` para el tono `danger`. Una región viva cuyos nodos el motor mueve y clona podría anunciar dos veces lo mismo (es una inferencia, sin probar), y así no hace falta averiguarlo.
4. **WCAG 2.2.1, el tiempo ajustable.** Un aviso se va solo a los 5 s. El reloj se para mientras el puntero está sobre la pila o el foco está dentro, y vuelve a contar entero al salir. Un aviso con acción, o con tono `danger`, no se va solo. Todos tienen un botón para cerrar.
5. **El motor se espera.** La pila importa el motor de células (`import()`) al primer aviso, y ese aviso espera a que llegue (14.12, regla 1). No va en la primera carga.
6. **Solo texto.** Título, texto opcional, tono y una acción opcional. Así la pila es DOM propio, sin depender de React, y `useToast` es una envoltura.
7. **Pares de color validados:** `text.default` y `text.muted` sobre `surface.raised`, que es opaca y lisa (§8.6, límite 4). El tono va en una raya de su color sólido, que no lleva texto.

Reglas de las plantillas:

1. **Sus zonas son células del escenario.** Cada plantilla es un `<Cells>`: dentro de un `AppShell`, una región más (§13).
2. **El ancho decide las pistas, nunca el interior** (14.4). Las dos usan una consulta de contenedor sobre su anfitrión, en 68,75 rem (1100 px) y 47,5 rem (760 px), que son los cortes del panel.
3. **El orden del DOM es el de lectura en estrecho.** `ListDetail` pone el detalle antes que la lista y `ThreePanel` pone el trabajo antes que los pasos. En ancho, `grid-auto-flow: dense` los coloca.
4. **Los paneles laterales son `<aside>` con nombre** y van `sticky` en ancho. Los pasos de `ThreePanel` tienen su propio scroll si no caben.
5. **El detalle de `ListDetail` es el detalle al lado.** Los otros dos modos de `LayoutConfig` (`page` y `modal`, 14.4) no se construyen aquí: `page` es una navegación que hace la aplicación, y `modal` necesita un diálogo que crezca desde una fila, que es otra pieza.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| La pila | `src/toast/toaster.ts:49` | `createToaster({ label, closeLabel, max, duration })` devuelve `show`, `dismiss` y `destroy`. Las dos voces ocultas van fuera de la pila (`:58`), para que sigan en el árbol de accesibilidad cuando la pila se baja. El motor se pide al primer aviso (`:76`). El más viejo sale si hay más de `max` (`:134`). Lo dicho se escribe 50 ms después de vaciar la voz (`:141`). Solo cuentan el tiempo los avisos sin acción y sin `danger` (`:143`). El reloj se para y vuelve a empezar (`:85`). La pila se baja cuando sale el último (`:156`) |
| React | `src/react/toast.tsx:9`, `:20` | `ToastProvider` crea la pila al montar y la destruye al desmontar; `useToast()` devuelve `show` y `dismiss` |
| `ListDetail` | `src/react/templates.tsx:23` | El detalle (`<aside>` célula, con `from` y `version`) y después la lista (célula), en un `<Cells>` dentro de un anfitrión `fx-template` |
| `ThreePanel` | `src/react/templates.tsx:58` | Cabecera, trabajo con su `version`, pasos y propiedades, en ese orden de DOM |
| Estilos | `css/toast.css`, `css/templates.css` | Las plantillas en `@layer fx.layout`. La lista se estrecha solo si hay un detalle que no sea un fantasma (`templates.css:21`). Dos consultas sobre el anfitrión (`:48`, `:71`). Los pasos llevan scroll propio (`:36`) |
| Entrada | `@fluxus-ui/ui/toast` | La pila sin React |
| Página | `build-templates-docs.mjs` → `docs/templates.html` | Tres botones de aviso; una lista con su detalle; tres paneles; y botones que cambian el ancho del anfitrión sin volver a pintar |

**Auditoría** (`verify-templates.mjs`, 33 comprobaciones; 33 de 33, también con la CPU seis veces más lenta y con el arnés empaquetado con React 19):

1. **Peso en gzip:** `toast.css` 741 B, `templates.css` 722 (presupuesto 1024 cada una). `ListDetail` y `ThreePanel` juntos, minificados y sin sus dependencias, 494 B, y `useToast` 298 (presupuesto 512). **La pila sin React, 1382 B: casi el triple del presupuesto de 14.6.** Trae su propio DOM, sus relojes, el control del puntero y del foco, y sus voces. La suite comprueba que no pase de 1,4 kB. **Jhonny decidió el mismo día que ese es su presupuesto** (14.6). `@fluxus-ui/ui/react` pasa a 10638 B y `styles.css` a 10972.
2. **Contrato:** ni bucles ni transiciones (lo mueven las células), sin `!important` y sin selectores por posición. El motor no está en ninguna importación estática de `/toast` ni de `/react`: solo en el `import()` del primer aviso.
3. **Servidor:** la lista sola ocupa todo el ancho; con detalle, el `<aside>` va antes, nombrado, con su procedencia y su versión; `ThreePanel` sale en el orden cabecera, trabajo, pasos y propiedades, con nombres y versión.
4. **El primer aviso** entra en su sitio sin membrana (11 opacidades intermedias), en una pila `fixed` que está en la capa superior. **El segundo brota del anterior:** hay membrana en 56 fotogramas. **Control:** con movimiento reducido no hay membrana.
5. **Se dice aparte:** el segundo aviso está en la voz `status`, y la voz `alert` está vacía.
6. **El tiempo:** con 400 ms, el normal se va y el de `danger` y el que tiene acción se quedan; el de `danger` va a la voz `alert`. La acción se ejecuta y cierra su aviso; «Cerrar» cierra el otro, y la pila se baja de la capa superior. Con cuatro seguidos quedan los tres últimos. **Con el puntero encima** un aviso de 900 ms sigue ahí 1,2 s después; al salir el puntero, se va.
7. **Nombres y contraste:** la pila se llama «Avisos» y su botón «Cerrar». Contraste mínimo de 6,84 en claro y 7,72 en oscuro.
8. **El detalle nace de su fila:** en el primer fotograma está a la altura de la fila y con su alto (44 px); viaja por 30 posiciones intermedias hasta quedar al lado de la lista. La lista se estrecha por 45 anchos intermedios hasta el 58 % (7 de 12 columnas). Elegir otra fila no mueve el detalle y su contenido se releva (13 fotogramas con fantasma). Al cerrar, la lista recupera su ancho por 45 anchos intermedios y no queda ningún estilo. **Control:** con movimiento reducido, de una vez.
9. **Tres paneles:** en ancho, pasos, trabajo y propiedades de izquierda a derecha, `sticky` y con nombre. A 1000 px las propiedades bajan bajo el trabajo, en su columna. A 600 px todo va en el orden de lectura y nada es `sticky`. **Cambiar el ancho sin volver a pintar mueve las zonas** (40 posiciones intermedias de las propiedades). Con la lista, el detalle sube encima de ella y la lista viaja hasta debajo.
10. **React 18 con `StrictMode`:** una sola pila y un solo aviso aunque el efecto corra dos veces; el detalle nace de la fila que elige React (29 posiciones intermedias); otra pestaña releva el trabajo.
11. **Nada de lo anterior se rompe:** contenido 30/30, lo que se abre 34/34, átomos 51/51, formularios 61/61, navegación 114/114, layout 67/67, tokens 53/53, menú 36/36, tooltip 35/35, componentes 81/81, células 62/62, regiones 28/28 y transacciones 37/37.

**Lo que encontró la suite.**

1. **Un cambio de ancho a mitad de una transición salta al final.** La primera versión de la prueba cambiaba el ancho 1 s después de abrir el detalle, cuando las regiones anidadas aún no habían terminado, y la lista no se movía. Es el límite 4 de §13.4. La prueba ahora espera a que termine, y el límite sigue ahí.
2. **La primera muestra de un cambio de ancho sin render ya enseña el destino:** se lee en el mismo fotograma, antes del aviso del navegador (§14.15, límite 6). Por eso la prueba cuenta posiciones intermedias y no el paso máximo.

**Límites conocidos.**

1. La pila tiene un presupuesto propio de 1,4 kB (14.6). Una función más tiene que caber en él, o se decide aquí antes.
2. Un aviso solo lleva texto. La acción es una, y es un botón.
3. Si el aviso que tiene el foco se va, el foco vuelve al `<body>`.
4. Con un diálogo modal abierto encima, la pila queda debajo del diálogo y la página está inerte: no se puede cerrar un aviso hasta cerrar el diálogo. Es inferencia de la capa superior y de `showModal()`, sin probar.
5. El primer aviso espera a que llegue el motor. En local es inmediato; en una red lenta, lo que tarde ese trozo.
6. `ListDetail` solo hace el detalle al lado (diseño, regla 5). Que el detalle vuelva a su fila al cerrarse depende de la reabsorción entre contenedores, que esta suite no mide: solo mide que la lista recupera su ancho.
7. Cambiar el ancho mientras una transición está en marcha salta al terminar (§13.4, 4).
8. Solo Chromium.

### 14.29 `Segmented` y `MorphPanel` (2026-11-21)

Son las dos piezas que quedaban en `apps/web/components/ui` de social-studio y que Fluxus no tenía (su `reference/17-componentes.md` § Vaciar `components/ui`). La regla del panel es que un componente se crea en Fluxus, no allí.

**Lo que hay hoy en el panel**, leído antes de diseñar:

- `Segmented` (`apps/web/components/ui/Segmented.tsx:14`) es un `<nav aria-label>` de enlaces. El actual lleva `aria-current="page"`, la marca se desliza a él (`useIndicator`), cada enlace puede llevar una cifra y el `nav` puede ser una célula (`data-fx-cell`). Lo usan los filtros de Episodios, las pestañas del episodio y las de la bandeja. No son pestañas de ARIA: cada opción es una URL.
- `MorphPanel` (`MorphPanel.tsx:11`) es un contenedor que cambia de vista con `useMorph`: `initial` y `render(view, go)`. Lo usan el segundo factor del acceso y la ficha de una referencia del kit (ver y editar).

**Contrato de movimiento:**

| Pieza | Primitiva | Qué se ve |
|---|---|---|
| `Segmented` | `attachIndicator` | La marca, una píldora detrás de la opción actual, se desliza a la nueva y se estira por el camino |
| `MorphPanel` | `createMorph` (`useMorph`) | El contenedor toma el tamaño de la vista nueva, la vieja sale con trayectoria y la nueva entra en cascada (§5.1) |

Reglas:

1. **`Segmented` no es `Tabs`.** `Tabs` (14.16) es el patrón de pestañas de ARIA, con sus paneles y las flechas. `Segmented` es navegación: enlaces de verdad en un `<nav>` con nombre, el actual con `aria-current="page"` y el tabulador que los recorre todos.
2. **La marca es una parte con nombre**, como la de `attachNav` (14.16). Si el `Segmented` es una célula, o está dentro de una, y cambia de sitio, la marca viaja con su opción.
3. **El enlace del enrutador** se pasa con `link`, como en `Breadcrumbs`. Los atributos que sobran van al `<nav>`, así que `data-fx-cell` lo convierte en una célula.
4. **Objetivo táctil:** las opciones miden `--fx-control-h-md`, y un `::after` agranda la zona del toque hasta `--fx-target-min`, como el botón (14.19, regla 4).
5. **Pares de color validados:** la opción actual y la cifra van sobre `surface.hover` (texto y texto apagado, 14.26), y las demás en `text.muted` sobre la superficie de alrededor.
6. **`MorphPanel` no tiene aspecto.** Es el elemento que diga `as` con las clases que se le den. La vista se controla desde fuera (`view` y `onViewChange`) o la lleva él (`initial`). `render(view, go)` recibe la vista y la función que cambia a otra.
7. **Sin framework**, `Segmented` es el marcado de `fx-segmented` más `attachIndicator` con una marca creada a mano, y `MorphPanel` es `createMorph`. No hace falta nada nuevo.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| `Segmented` | `src/react/segmented.tsx` | Un `<nav aria-label>` con una lista de enlaces (`link`, o `<a>`). El actual lleva `aria-current="page"` y cada enlace puede llevar su cifra. Al montar crea la marca como parte con nombre (`useId`) y le engancha `attachIndicator` |
| `MorphPanel` | `src/react/morph-panel.tsx` | `initial` o `view` con `onViewChange`, `render(view, go)` y `as`. `go` cambia de vista dentro de `morphTo` |
| Estilos | `css/segmented.css` | Las opciones, la zona del toque y la marca (`surface.hover`) |
| Página | `docs/content.html` § Segmentado y § Panel que cambia de vista | Las dos piezas sin React: la marca hecha a mano con `attachIndicator`, y `createMorph` entre dos vistas |

**Auditoría** (`verify-content.mjs`, 39 comprobaciones, 9 nuevas; 39 de 39 dos veces y con el arnés de React 19; con la CPU seis veces más lenta, 39 de 39 dos veces y 38 de 39 una, en una comprobación de 14.26):

1. **Peso** (minificado y en gzip, cada pieza sola, sin sus dependencias): `Segmented` 507 B y `MorphPanel` 269 (presupuesto 512); `segmented.css` 678 B (presupuesto 1024). `@fluxus-ui/ui/react` pasa a 11110 B y `styles.css` a 11168. La primera versión daba 586 B: estaban las dos en un fichero, la medida arrastraba los imports de la otra, y la marca se creaba atributo a atributo. Ahora es un fichero por pieza, y la marca se crea con `dataset` y `ariaHidden`.
2. **Servidor:** `Segmented` es un `<nav>` con nombre, con su lista de enlaces, el actual con `aria-current="page"`, la cifra en su `span` y el `data-fx-cell` que se le dé. `MorphPanel` pinta su primera vista en el elemento que diga `as`.
3. **La marca** es una parte con nombre, está oculta al lector de pantalla y empieza sobre la opción actual. Al elegir la cuarta opción se desliza 297 px por 25 posiciones intermedias, se estira por el camino y llega a su sitio. El `nav` se llama «Estado», con sus cuatro enlaces de 36 px.
4. **Contraste tal como se pinta:** la opción actual sobre la marca da 15,47 en claro y 13,72 en oscuro; su cifra, 5,99 y 7,72; las demás opciones sobre la página, 6,72 y 9,16.
5. **`MorphPanel`** pasa de 91 a 219 px por 37 alturas intermedias, lo de debajo se mueve exactamente lo mismo, y al final no le queda ningún estilo.
6. **React 18 con `StrictMode`:** una sola marca aunque el efecto corra dos veces; el enlace del enrutador; el `data-fx-cell`; la marca se desliza cuando React cambia la opción actual (24 posiciones intermedias). `MorphPanel` libre y controlado, este último como `<section>`: los dos cambian de alto con el spring, y `onViewChange` llega una vez.
7. **Nada de lo anterior se rompe:** plantillas 33/33, navegación 114/114, lo que se abre 34/34, átomos 51/51, formularios 61/61 y layout 67/67.

**Límites conocidos.**

1. `Segmented` no tiene variante de subrayado: la marca es siempre la píldora. Para una línea bajo la opción está `Tabs`.
2. Si cambian las opciones y no cambia la actual, la marca no se entera: `attachIndicator` sigue los atributos, no el texto (§10.3, límite 8).
3. `MorphPanel` releva todo su contenido (`createMorph`): para una lista larga dentro de él, mejor células.
4. La comprobación de la fila que viaja (14.26, `travel.theRowStartsWhereItWasAndTravelsToTheOtherList`) falló una vez de tres con la CPU seis veces más lenta. Es de tiempo, como las de 14.18, límite 5.
5. Solo Chromium.

### 14.30 El criterio de la v0.18 en social-studio (2026-11-21)

El criterio de la v0.18 (14.8) era que `apps/web/components/ui` de social-studio quedara vacía. Ya no existe: Jhonny borró la carpeta el 2026-11-21. El reparto pieza a pieza está en su `reference/17-componentes.md` § Vaciar `components/ui`.

- **De Fluxus, importados directamente:** `Button`, `LinkCard`, `Disclosure`, `Segmented` y `MorphPanel` de `@fluxus-ui/ui/react`, y `Card`, `Badge` (con `look="dot"`) y `Breadcrumbs` de `@fluxus-ui/ui/markup`. Para que `/react` pudiera importarse sin envoltorio, su fuente lleva ahora `'use client'` además del banner de `dist` (`packages/ui/src/react/index.ts:1`): una aplicación que compila la fuente copiada, como el panel, no ve el banner.
- **Del panel, porque conocen sus datos:** `StatusBadge`, `StepStateBadge` y `STATUS_LABEL` (`components/episode/status.tsx`), `SeqLinkCard`, la `LinkCard` de Fluxus con la navegación en secuencia (`components/motion/SeqLinkCard.tsx`), y `Stagger`, la espera de 140 ms de sus pantallas (`components/motion/Stagger.tsx`).
- **La copia** de `packages/fluxus-*` es la de la v0.18, con §14.27 y §14.29.

**Auditoría.** `tsc` del panel y de las tres copias, sin errores, en el Mac de Jhonny. Ningún fichero importa de `components/ui`. Jhonny ejecutó `pnpm type-check` y `pnpm dev` y no informó de fallos: no hay prueba de fotogramas del panel tras el cambio.

**Lo que encontró.** El primer `git rm` que se le dio a Jhonny no borró nada: dos de los ficheros tenían cambios preparados de la adopción de la v0.17, y git se niega a borrar en ese caso, sin tocar los demás. Hizo falta `git rm -r -f`.

**Límites conocidos.**

1. La compilación de producción del panel no se ha hecho tras el cambio: la copia de la nube no tiene cliente de Prisma.
2. Las tarjetas conservan la clase `ui-card` mientras las reglas de `globals.css` la miren.
3. Las pantallas todavía no usan `DataList`, `ListDetail`, `ThreePanel` ni los avisos: siguen con sus clases `ui-*`.

### 14.31 Una región que vuelve a medir con su célula en vuelo (2026-11-21)

**El fallo.** En los Episodios del panel, al pasar de lista a tablero, las tarjetas de cada columna volaban con el ancho del carril de la lista (1216 px) y saltaban a su ancho de columna (295 px) al terminar. Jhonny lo vio. La nota de `reference/09-ui.md` § Episodios decía que el paso funcionaba: solo se midieron las posiciones de las filas, no sus anchos.

**La causa.** Un fotograma después del cambio, la región de cada columna vuelve a jugar: medido en Chrome, su contenedor pasa de 295 px a 1216 px en el segundo fotograma. Que lo provoque un render de React de la región sin el escenario es inferencia: no se ha identificado qué componente vuelve a pintarse. La región toma su foto, suelta su transición y mide dónde acaba. Pero la columna que la contiene sigue fuera del flujo, con el ancho de su vuelo, que en ese fotograma es todavía el del carril. La región mide su destino a 1216 px, no puede reanudar (`canResume` ve otro tamaño) y empieza otra transición hacia ese ancho. Cuando el escenario suelta la columna, la región salta. Con el escenario pintándose a la vez no pasa: su foto devuelve la columna al flujo antes de que la región mida.

**El arreglo.** Dónde acaba una disposición se lee con las células que la rodean en el tamaño con que acaban, no en el de su vuelo. Antes de medir (`play` y `foresee`), cada motor pide a los motores que lo contienen que pongan la célula que lo lleva en su tamaño final, y lo devuelve al acabar de medir, en el mismo fotograma (`packages/core/src/cells.ts:1780`, `:1793`, `:1805`, `:1736`; `settle` en la interfaz de los motores, `:394`). Solo se toca el ancho y el alto de esa célula: su posición no cambia la medida.

**Comprobación.** `verify-regions.mjs` caso I: la región vuelve a pintarse sola, o con todo el escenario, un fotograma después del cambio. La tarjeta se estrecha todo el camino hasta su sitio, sin pasos de más de 200 px, y a un tercio del vuelo está más cerca de su ancho final que del inicial. Con el `cells.ts` anterior fallan `inFlightAloneNoJump` y `inFlightAloneHeadsForTheEnd`; con el nuevo pasan los 36. Regresión con el arreglo: `verify-cells` 62/62, `verify-transaction` 37/37, `verify-layout` 67/67, `verify-templates` 33/33, `verify-content` 39/39, `verify-nav` 114/114, `verify-overlays` 34/34, `verify-menu` 36/36, `verify-tooltip` 34/34, y `verify`, `verify-exit` y `verify-nowaapi` sin fallos.

**Lo que encontró.** `verify-components` falla dos o tres comprobaciones de tiempos (`schemes.*`, `swap.interruptedEndsRight`, `menu.turnsAroundInFlight`) con `FX_CPU=6` en esta máquina, que tiene dos núcleos, y falla igual con el `cells.ts` anterior. Con `FX_CPU=4` pasa 81/81 dos veces seguidas.

**Límites conocidos.** Si la célula que rodea la región está escalada o tiene partes escaladas en ese fotograma, la medida sigue viendo la escala.

### 14.32 La marca que se desliza dentro de una célula en vuelo (2026-11-21)

**El fallo.** En los Episodios del panel, al pasar de lista a tablero, la píldora de «Vista» llegaba a «Tablero» con el ancho de «Lista»: el texto se salía por la derecha. Lo vio Jhonny. Medido en Chrome: en lista, la marca mide 66,5 px sobre un «Lista» de 52, y en tablero, el ancho de la opción anterior.

**La causa.** El mismo render quita el filtro «Estado» de la célula de los filtros y cambia la opción actual. La célula entra en una transición y la marca, que es una parte con nombre (14.16, 14.29), entra en ella como parte. Al empezar, el motor guardaba el `width` en línea de cada parte y lo devolvía al terminar (`PART_PROPS`), aunque no lo hubiera tocado: solo fija el ancho de una parte que lleva texto que se releva (`hold`). Mientras tanto, el indicador había llevado la marca a su ancho nuevo, y el motor le devolvía el viejo.

**El arreglo.** Una parte cuyo ancho el motor no fija se trata como el contenedor de otra transición: solo se guardan y devuelven `translate`, `scale` y `display`, que son lo que el motor sí escribe (`packages/core/src/cells.ts:1117`, `:276`).

**Comprobación.** `verify-regions.mjs` caso J: una célula pierde un hijo y, en el mismo cambio, la opción actual pasa a otra más larga; al terminar, la marca tiene la caja de la opción nueva. Con el `cells.ts` anterior falla `markEndsOnTheNewLink` (55 px frente a 128); con el nuevo pasan las 38. Regresión con `FX_CPU=4`: `verify-cells` 62/62, `verify-transaction` 37/37, `verify-layout` 67/67, `verify-templates` 33/33, `verify-content` 39/39, `verify-nav` 114/114, `verify-menu` 36/36, `verify-overlays` 34/34, `verify-tooltip` 34/34, `verify`, `verify-exit` y `verify-nowaapi` sin fallos. `verify-components` 81/81 sin frenar la CPU; frenada, falla una comprobación de tiempos distinta en cada pasada (14.31).

**Lo que encontró en el panel.** Todo el panel se pintaba en Times: su `app/layout.tsx` tenía las tipografías de `next/font` sustituidas por `{ variable: '' }`, que es como se compila la copia de la nube, sin acceso a Google Fonts (14.18, límite 2). Esa versión del fichero llegó al Mac de Jhonny con la entrega de 14.22 y siguió en las siguientes. Las medidas del panel en Chrome desde entonces (14.30, 14.31) se hicieron con Times. Devuelto a `Inter` y `Geist_Mono` el 2026-11-21.

### 14.33 La marca sigue el tamaño de su elemento (2026-11-22)

**El fallo.** `attachIndicator` recolocaba la marca cuando cambiaba el elemento activo o el tamaño del contenedor, no cuando cambiaba el tamaño del propio elemento. Una tipografía que llega después del primer pintado (`display: swap`), una cifra que crece o un texto que cambia dejaban la marca con el ancho de antes. Lo encontré al cambiar las tipografías de social-studio: medido en su panel, con 2 px más de espaciado entre letras el enlace actual pasa de 95 a 115 px y la marca se queda en 95.

**El arreglo.** El mismo `ResizeObserver` que mira el contenedor mira también el elemento activo, y cambia de elemento cuando cambia el activo (`packages/core/src/indicator.ts:71`, `:129`). Un cambio de tamaño del mismo elemento lleva la marca a él, sin deslizarla, como ya hacía un cambio del contenedor.

**Comprobación.** `verify-regions.mjs` caso K: el elemento activo se ensancha sin que nada más cambie, y la marca acaba con su ancho. Con el `indicator.ts` anterior falla `indicator.followsItsItemSize`; con el nuevo pasan las 39. Regresión con `FX_CPU=4`: `verify-cells` 62/62, `verify-transaction` 37/37, `verify-layout` 67/67, `verify-templates` 33/33, `verify-content` 39/39, `verify-nav` 114/114, `verify-menu` 36/36, `verify-overlays` 34/34, `verify-tooltip` 34/34, `verify-forms` 61/61, `verify`, `verify-exit` y `verify-nowaapi` sin fallos. `verify-components` 81/81 y `verify-atoms` 51/51 sin frenar la CPU; frenada, `verify-atoms` falla las dos comprobaciones de primer fotograma de 14.20.

### 14.34 `false` en una ranura es nada (2026-11-22)

**El fallo.** Las ranuras opcionales de los componentes de `@fluxus-ui/ui` (el detalle de `ListDetail`, la cabecera y los paneles de `ThreePanel`, `lead`, `meta` y `actions` de `DataRow`, `empty` de `DataList`, los iconos de `Button`, `EmptyState`, `MenuItem` y `NavItem`, y el detalle de `AppShell`) solo trataban `undefined` y `null` como «no hay». La forma habitual en React, `cond && <X />`, da `false`, y entonces se pintaba la caja vacía. Lo encontré en social-studio: sin serie elegida, `ListDetail` pintaba un detalle vacío de 497 px de ancho y la lista se quedaba estrecha.

**El arreglo.** Todas esas condiciones pasan a `x != null && x !== false` (`packages/ui/src/markup.tsx`, `react/templates.tsx`, `react/content.tsx`, `react/atoms.tsx`, `react/overlays.tsx`, `react/shell.tsx`). La cadena vacía sigue contando como contenido, como en React.

**Comprobación.** `verify-content.mjs` (`server.falseIsNothing`: una fila con `lead`, `meta` y `actions` a `false` es solo su título, y una lista con `empty={false}` no pinta ninguna fila) y `verify-templates.mjs` (`server.falseIsNoZone`: `detail={false}` es la lista sola, y un `ThreePanel` con sus tres ranuras a `false` solo tiene el trabajo). Con las fuentes anteriores fallan las dos; con las nuevas, 40/40 y 34/34. Lo demás de `@fluxus-ui/ui`, sin cambios: átomos 51/51, formularios 61/61, lo que se abre 34/34, navegación 114/114 y layout 67/67, con los pesos dentro de su presupuesto.

### 14.35 La espera nace del dedo: `attachPending` (2026-11-22)

Jhonny: «cuando doy click a un botón o enlace o tab que hace un llamado hay que hacer un load state moderno innovador». Aprobó la propuesta el mismo día. Esta sección es el diseño, escrito antes que el código.

**La idea.** Al pulsar, `attachPress` ya lanza un halo desde el punto del toque (§5.3). Si lo pulsado se queda esperando, ese halo se queda dentro del elemento y lo llena despacio, como un líquido, sin llegar nunca al todo por sí solo: no finge un progreso que no conoce. Cuando llega la respuesta se llena del todo y se va; si lo pulsado se convierte en lo siguiente (una tarjeta que es la pantalla, §9), la transición sale de ahí. Tocar, esperar y llegar son un solo movimiento que empieza en el dedo.

**La primitiva.** `attachPending(root, options)` vigila `root` y lo que tiene dentro. No hay que llamarla por elemento: lee el estado del DOM, como el indicador (§10.2).

| Qué | Cómo |
|---|---|
| Qué espera | Un elemento con `data-pending` (lo que ya ponen el enlace del escenario, §9.2, y `LinkCard`, §14.26). `selector` lo cambia. `aria-busy` no, por defecto: lo llevan también las regiones que cargan (§12), y no se llenan |
| Desde dónde | El último `pointerdown` dentro del elemento; con el teclado, o si no lo hubo, el centro |
| Cuándo se ve | Tras `delay` ms (150): una espera más corta no enseña nada. Una vez visto, dura al menos `minVisible` ms (400), para que no parpadee |
| Cómo crece | Un círculo de color (`--fx-pending-fill`, por defecto `currentColor` al 14 %) con el borde difuminado, cuyo radio va hacia el de la esquina más lejana: `0,9 · (1 − e^(−t/1,2 s))`. Nunca lo cubre entero mientras espera |
| Cuando acaba | Se llena del todo en `duration.fast` y se desvanece en otro tanto |
| Si falló | Si al acabar el elemento lleva `data-fx-failed`, el líquido vuelve a su punto y desaparece. Lo pone la aplicación, que es quien sabe que falló |
| Si tarda | Pasados `slowAfter` ms (2500) el elemento lleva `data-fx-slow`, para que la aplicación enseñe un texto («Generando el guion…»). El motor no escribe texto |
| Movimiento reducido | Un tono fijo, sin crecer, mientras espera |
| Accesibilidad | El líquido es solo fondo: el elemento sigue enfocable, con su nombre y sin nodos nuevos. `aria-busy` lo pone quien inicia la espera |

**Cómo se pinta.** El líquido es una imagen de fondo más del elemento, un `radial-gradient` delante de las suyas (`background-image` en línea, que se reescribe por fotograma): queda sobre su color de fondo, bajo su contenido y recortado por su radio, sin añadir ningún nodo. Al acabar se le devuelve el `background-image` que tenía en línea. (La primera versión era una capa `span` añadida al final del elemento; ver «Lo que encontró».)

**Pestañas y navegación.** La marca de `attachIndicator` va al elemento que espera en cuanto empieza a esperar, sin aguardar a que cambie `aria-current`: la pestaña pulsada se marca en el acto y su líquido la llena. Si la espera se cancela sin que cambie `aria-current`, la marca vuelve al actual. Es un cambio en `indicator.ts`: un elemento con `data-pending` cuenta como activo antes que el resto.

**Límites conocidos desde el diseño.** `Button` con `loading` sigue con su indicador de carga (§14.19) y no lleva `data-pending`: el líquido es para enlaces, pestañas y tarjetas que navegan. Un elemento con `overflow: visible` y contenido que sobresale no recorta el líquido a ese contenido: lo recorta a su propia caja.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| `attachPending` | `packages/core/src/pending.ts:55` | Vigila con un `MutationObserver` lo que lleva `data-pending` dentro de `root` (`:178`); recuerda el último `pointerdown` (`:64`); empieza a pintar tras `delay` (`:145`); el radio sigue `0,9 · (1 − e^(−t/1,2 s))` (`:34`, `:104`); al acabar espera lo que falte de `minVisible` y se llena o, con `data-fx-failed`, vuelve a su punto (`:150`, `:157`); `data-fx-slow` a los 2,5 s (`:146`) |
| Entradas | `packages/core/src/base.ts` | `attachPending`, `PendingOptions` y `PendingHandle` en `@fluxus-ui/core` y `/base` |
| Indicador | `packages/core/src/indicator.ts:116`, `:199` | Un elemento con `data-pending` cuenta como activo antes que el resto, y su cambio despierta al observador |
| Pestañas | `packages/ui/css/segmented.css` | La opción que espera lleva el color de la actual |
| Página | `build-pending-docs.mjs` → `docs/pending.html` | Tarjetas, pestañas y enlaces con aspecto de botón; cuánto tarda (0,1, 1,8 o 4 s) y si falla |

**Auditoría** (`verify-pending.mjs`, 21 comprobaciones; 21 de 21 dos veces y con la CPU cuatro veces más lenta):

1. **Peso:** `attachPending` solo, 1,61 kB (esbuild, min+gzip -9). Más que el kilobyte que pedía la primera versión de la prueba: lleva su propio bucle de fotogramas y los tokens de duración. Es del orden de `attachPress` (2,0 kB, §10.4). La prueba pide ≤ 2 kB.
2. **Espera corta:** con 0,1 s no aparece nada en ningún fotograma.
3. **Espera de 1,8 s:** la capa aparece entre 120 y 320 ms después del clic, empieza en el punto del clic (±2 px), crece en todos los fotogramas mientras espera, nunca pasa del 90 % del radio de la esquina más lejana y no añade ningún nodo al elemento; al acabar llega al borde, se desvanece y desaparece, y el elemento queda sin `style` ni `data-fx-slow`.
4. **Visible un mínimo:** una espera de 220 ms se ve al menos 380 ms.
5. **Si falló:** el radio baja en todos los fotogramas hasta menos de 10 px y la capa desaparece.
6. **Si tarda:** `data-fx-slow` no está a los 1,5 s, está a los 2,8 s (y el texto de la página se ve) y se quita al acabar.
7. **Teclado:** Intro sobre una tarjeta la llena desde su centro.
8. **Una región con `aria-busy`** no se llena.
9. **Pestañas:** la marca está sobre la pestaña pulsada antes de 700 ms, cuando todavía no es la actual; se queda cuando llega; si falla, vuelve a la actual. **Control:** con el `indicator.ts` anterior falla la primera.
10. **`destroy`** devuelve los estilos.
11. **Movimiento reducido:** un tono fijo, el mismo radio en todos los fotogramas.
12. Sin errores de consola.

**Lo que encontró en social-studio.** La primera versión pintaba en una capa añadida al final del elemento. En el tablero del panel la tarjeta no se llenaba y le aparecía la insignia de estado: el panel oculta el último hijo de la tarjeta (`.ui-episode--uniform > :last-child { display: none }`), y la capa pasó a ser ese último hijo. Era el límite que la primera redacción de esta sección daba por aceptable. Ahora no se añade nada y la prueba lo comprueba (`wait.addsNoNodes`).

Lo anterior, con el indicador y `segmented.css` cambiados: `verify-regions` 39/39, `verify-cells` 62/62, `verify-content` 40/40, `verify-nav` 114/114, `verify-layout` 67/67, `verify-templates` 34/34, `verify-components` 81/81, `verify-tooltip` 34/34 y `verify-menu` 36/36.

**Límites conocidos.**

1. El observador mira todo `root` y vuelve a buscar `[data-pending]` en cada tanda de cambios del DOM. Con `root = document.body` en una página que se anima mucho, es una búsqueda por tanda; no está medido en una página grande.
2. Mientras espera, el `background-image` en línea gana a las reglas del elemento: si su imagen de fondo cambia con `:hover` (un degradado), no cambia hasta que acaba.
3. No hay `fail()` en React: la aplicación pone `data-fx-failed` en el elemento antes de quitarle `data-pending`.
4. Solo Chromium.

### 14.36 Iconos vivos: `@fluxus-ui/icons` (2026-11-22)

Jhonny: «hagamos el paquete de iconos, quiero que creemos iconos de microinteracciones al estilo lottie». La investigación está en `docs/investigacion-iconos-2026-11.md`; aprobó sus tres recomendaciones el mismo día (rejilla de 16 px con trazo de 1,5, gesto leve al posar el puntero, y la primera tanda). Esta sección es el diseño, escrito antes que el código.

**Por qué no Lottie.** Un motor de Lottie, dotLottie o Rive pesa entre 40 y 100 kB; una película no se interrumpe con impulso; y no sigue al tema. Lo que se toma de Lottie es el resultado, no el formato. El modelo es el de SF Symbols: un vocabulario corto de efectos que trae el motor, y cada icono es un **dato** anotado.

**Paquete.** `packages/icons`, `@fluxus-ui/icons`. Depende solo de `@fluxus-ui/core` (el spring y la consulta de movimiento reducido). `@fluxus-ui/ui` no depende de él: su `Icon` (§14.19) sigue aceptando cualquier SVG, también estos. Es un cambio sobre §14.5, que decía «sin iconos propios»: sigue siendo cierto para `@fluxus-ui/ui`.

**Un icono es un dato** (`IconDef`): nombre, partes y gestos.

| Campo de una parte | Qué es |
|---|---|
| `id`, `d` | Su nombre y su trazado en reposo, en una rejilla de 16 × 16 |
| `c` | El pivote de sus giros y escalas; por defecto, el centro (8, 8) |
| `rest` | Su pose en reposo, si no es la neutra (por ejemplo, sin dibujar) |
| `on` | Su pose en cada otro estado, sobre la de reposo |
| `lag` | Cuánto más tarde empieza que las demás (0–0,5 del camino): el «por capas» de Apple |
| `fill` | Que además del trazo lleva relleno |

Una **pose** es: `d` (otro trazado con los mismos comandos), `x`, `y`, `r` (grados), `s` (escala), `draw` (cuánto del trazo está dibujado, de 0 a 1, o `'p'` para seguir el progreso del icono) y `o` (opacidad).

**Los efectos**, que salen todos de interpolar poses con un spring:

| Efecto | Con qué | Ejemplo |
|---|---|---|
| Deformar | `d` distinto en dos estados | menú ↔ cerrar, play ↔ pausa |
| Mover | `x`, `y`, `r`, `s` | la flecha de desplegar, la línea de la barra lateral |
| Dibujar | `draw` | el visto bueno, la hoja de «copiar» que se va |
| Sustituir | Unas partes se desdibujan y otras se dibujan; lo que comparten se queda | copiar → hecho |
| Progreso | `draw: 'p'` | la subida que avanza |
| Gesto | Un impulso a una parte, que un spring devuelve a su sitio | la campana, la tapa de la papelera, el error que se sacude |

**Estados.** El de reposo se llama `rest` y es el icono tal cual. Los demás los nombra el icono. El motor lee el estado del DOM, sin llamadas: `data-state` en el `<svg>`; si no lo lleva, el control que lo contiene (`aria-pressed`, `aria-expanded` o `aria-checked` a `true`) lo pone en `on`. El progreso es `data-progress` (0–1) en el `<svg>`.

**Gestos** (`kicks`): por nombre de disparo, una lista de impulsos `{ p, k, v, to, wait }`: a qué parte (`'*'` para todas), en qué propiedad (`x`, `y`, `r`, `s`), con qué velocidad inicial, hasta dónde (por defecto vuelve a 0; `to: 360` es una vuelta entera) y tras cuántos milisegundos. Los disparos son `hover` (el puntero entra en el control, solo con ratón), `press` (clic o teclado) y el nombre de un estado (al entrar en él). Un impulso se suma a la pose: no cambia el estado.

**Interrupción.** Un cambio de estado a mitad de otro: si vuelve al de partida, el mismo spring da la vuelta con su velocidad (`retarget`); si va a un tercero, sale de la pose en la que está. Nunca salta.

**Tiempos.** Spring de 320 de rigidez y 26 de amortiguación para los estados: se percibe en unos 250 ms con un rebote leve. Los gestos, 180 y 12, con rebote; una vuelta entera, 120 y 20, sin él.

**Sin JavaScript y en el servidor.** `iconMarkup(def, { state, progress, label })` devuelve el SVG del icono en ese estado, y el motor, al llegar al reposo, deja exactamente esos mismos atributos: el reposo es idéntico al estático, que es lo que la prueba compara. El `<svg>` mide `1em`, usa `currentColor` y el trazo es `--fx-icon-stroke` (1,5 por defecto). Decorativo por defecto (`aria-hidden`); con `label`, `role="img"`.

**React.** `Icon` en `@fluxus-ui/icons/react`: pinta el SVG estático del primer estado y engancha el motor; `state` y `progress` pasan como atributos y los lee el motor, así que React no vuelve a tocar los trazados.

**Movimiento reducido.** Los estados cambian sin recorrido y no hay gestos.

**Reglas de dibujo**, que comprueba `validateIcon` al construir: comandos absolutos y separados por espacios (un optimizador los compactaría y rompería los morphs), la misma secuencia de comandos en todos los estados de una parte, las banderas de los arcos iguales entre estados, ids únicos y gestos que apuntan a partes que existen. Que ningún trazo se salga de la rejilla lo comprueba la suite, en el navegador.

**Primera tanda.** Trece con movimiento: `menu`, `chevron`, `sidebar`, `copy`, `trash`, `upload`, `refresh`, `check`, `error`, `bell`, `play`, `mic` y `wand`. Siete de la navegación de social-studio, sin movimiento propio: `inbox`, `list`, `stack`, `calendar`, `image`, `user` y `logout`. Dibujos propios.

**Lo que no hace, desde el diseño.** Ningún bucle. No vuelve solo de un estado (el «copiado» lo quita la aplicación a los 2 s). No importa ficheros de Lottie. No dibuja en dirección contraria a la del trazado: el trazado se escribe en la dirección en que se dibuja.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| El dato | `packages/icons/src/pose.ts` | `IconDef`, `IconPart`, `Pose` y `Kick`; `poseOf` da la pose de una parte en un estado; `attrsOf` (`:78`) la convierte en atributos, los mismos para el motor y para el marcado. Una parte sin dibujar no se pinta con un guion de 0 (con extremos redondos dejaría un punto): lleva `visibility="hidden"` (`:90`) |
| Marcado | `pose.ts:120` | `iconMarkup(def, { state, progress, label, className })` y `partsMarkup`: el SVG en un estado, sin DOM |
| Reglas | `pose.ts:159` | `validateIcon`: comandos absolutos separados por espacios, la misma secuencia y las mismas banderas de arco en todos los estados, ids únicos, `lag` de 0 a 0,5, `draw` y `o` de 0 a 1, y gestos que apuntan a partes que existen. `scripts/validate.mjs` para la construcción si un icono no las cumple |
| Motor | `packages/icons/src/attach.ts:38` | `attachIcon(svg, def)`: lee el estado (`data-state`, o el `aria-*` del control) con un `MutationObserver` (`:180`); un cambio interpola las poses con un spring de 320 · 26 (`:96`); volver al estado de partida a mitad de camino le da la vuelta al mismo spring (`retarget`, `:112`); los gestos (`:140`) son un spring por parte y propiedad que se suma a la pose, y uno nuevo hereda la velocidad del anterior; el puntero y el clic se escuchan en el control entero (`:35`), y el puntero solo si es un ratón (`:187`) |
| React | `packages/icons/src/react.tsx` | `Icon`: pinta los trazos una vez con el marcado, y `state` y `progress` como atributos; el motor hace el resto |
| Iconos | `packages/icons/src/icons/*.ts` | Los veinte de la primera tanda, un módulo cada uno |
| Página | `build-icons-docs.mjs` → `docs/icons.html` | Los trece vivos en botones, los siete quietos, los veinte a 16, 24 y 48 px, y treinta a la vez |

**Auditoría** (`verify-icons.mjs`, 43 comprobaciones; 43 de 43 tres veces y con la CPU cuatro veces más lenta, en Chromium 1243):

1. **Peso** (esbuild, min+gzip -9): el motor solo, 1,83 kB, por encima de los 1,5 kB que se pedían; con el spring y la consulta de movimiento reducido del core, 2,54 kB. El marcado, 0,79 kB. Cada icono, de media 190 B y el que más, la varita, 274 B. La suite pide ≤ 2 kB, ≤ 1 kB y ≤ 400 B.
2. **Reglas:** los veinte las cumplen; un morph con otros comandos, un trazado relativo o compactado, unas banderas de arco distintas, un id repetido y un gesto a una parte que no existe se rechazan; uno bien hecho pasa.
3. **Marcado:** decorativo por defecto y con nombre si lo lleva; en reposo solo el trazado; lo que no está dibujado, oculto.
4. **Reposo:** en cada estado de cada icono (31 en total), una vez quieto, los trazos que deja el motor son exactamente los del marcado de ese estado, y ninguno se sale de la rejilla. **Control:** una línea hasta el borde se ve salir 0,25 px de la rejilla, la mitad del trazo menos el medio píxel que guarda.
5. **Deformar:** el menú lee el `aria-expanded` de su botón sin que nadie le ponga atributos, pasa por 14 formas, con pasos de menos de 4 unidades por fotograma, y acaba en la cruz. Devuelto a los 70 ms, da la vuelta sin salto desde donde estaba.
6. **Dibujar y sustituir:** en «copiar», la hoja de detrás se desdibuja por 13 valores y el visto bueno se escribe después por 11; a los 2 s todo vuelve. El visto bueno con su círculo: primero el círculo, después el trazo.
7. **Gestos:** la campana oscila con el puntero (hasta 8°, 49 valores) y vuelve a 0; el badajo empieza después; no deja ningún `transform`. Un dedo no es un puntero. Refrescar da una vuelta entera y acaba sin girar.
8. **Progreso:** a mitad de la subida, el relleno de la bandeja va con el progreso y la bandeja está atenuada; al acabar, la flecha da paso al visto bueno, y a los 2 s vuelve la flecha.
9. **Treinta a la vez:** el intervalo entre fotogramas, en el percentil 95, es de 16,8 ms (la suite pide 34), y todos llegan a su estado.
10. **Montado en un control ya abierto:** la barra lateral dentro de un botón con `aria-expanded="true"` se ve abierta en cuanto se monta, aunque su marcado sea el de reposo.
11. **React 18 en StrictMode:** el marcado del servidor es el de `iconMarkup`; un solo motor aunque el efecto corra dos veces; `state` se anima, no se repinta.
12. **Movimiento reducido:** un estado cambia de una vez y nada oscila.
13. **Sin JavaScript:** los iconos están, en su estado, a su tamaño.
14. Sin errores de consola.

**Lo que encontró la suite.**

1. Comparar el reposo con el marcado dentro de un `<span>` daba siempre distinto: un `<path>` fuera de un `<svg>` es un elemento de HTML. La prueba compara dentro de un `<svg>`.
2. Pulsar el botón de refrescar no lo giraba. El motor escuchaba el clic en el propio `<svg>`, y el clic en el botón fuera del dibujo no llega a él. Ahora escucha el control que lo contiene (`a`, `button`, `summary`, `label` o un papel de botón, menú, pestaña, interruptor o casilla).
3. (Al llevarlo al panel, 2026-11-22.) Montado en un control que ya estaba abierto, el icono seguía pintado en reposo: el motor tomaba el estado del control pero no lo pintaba hasta el siguiente cambio, y entonces saltaba. Con la barra lateral, que arranca abierta, se habría visto plegada. El motor pinta al montarse (`attach.ts`, antes del `MutationObserver`).

**Límites conocidos.**

1. Solo Chromium. El morph escribe el atributo `d` desde JavaScript, que es lo que funciona en Safari; no se ha probado allí.
2. El trazado se dibuja en la dirección en que está escrito.
3. Un trazado con varios `M` se dibuja como uno solo (de `pathLength` total), no subtrazado a subtrazado.
4. El motor está por encima del objetivo de peso de la investigación (1,83 frente a 1,5 kB).
5. ~~`@fluxus-ui/ui` no lo usa todavía.~~ Desde §14.37, sí. social-studio lo usa desde el 2026-11-22 (copia en `packages/fluxus-icons`; su `reference/09-ui.md` § Iconos).
6. Los dibujos son propios y de primera mano: un diseñador tiene que revisarlos, sobre todo a 16 px.

### 14.37 Todos los iconos, de `@fluxus-ui/icons` (2026-11-22)

Jhonny: «todos los iconos que usa social studio deben estar en fluxus, agrega mas iconos animados en fluxus y ponlos en social studio». Eligió, el mismo día, poner icono a los glifos de texto del panel y a sus acciones de verbo claro (Cancelar y Guardar se quedan sin icono), y pasar ya a `@fluxus-ui/icons` los iconos que `@fluxus-ui/ui` dibujaba a mano. Esta sección es el diseño, escrito antes que el código; lo del panel está en su `reference/09-ui.md` § Iconos.

**Segunda tanda: once iconos.** Salen de lo que el panel necesita; el gesto de cada uno dice qué hace el botón, sin cambiar de estado.

| Icono | Para qué | Cómo se mueve |
|---|---|---|
| `close` | Quitar, rechazar, cerrar un aviso | Con el puntero, gira un poco y vuelve; al pulsar, encoge y vuelve |
| `plus` | Añadir, nuevo | Con el puntero, se balancea; al pulsar, un cuarto de vuelta (una cruz girada 90° es la misma: el gesto acaba como empezó) |
| `arrow-left`, `arrow-right`, `arrow-up`, `arrow-down` | Ir y volver, cambiar de semana, mover un paso | Con el puntero, un empujón hacia donde apunta |
| `pencil` | Editar | Con el puntero, oscila desde la punta |
| `tick` | Aprobar; la marca del `Checkbox` | Estados `off` (sin dibujar) y `mixed` (el trazo se deforma en guion). Con el puntero y al pulsar, late |
| `lock` | Reabrir | Estado `open`: el arco sube. Con el puntero, el arco sube un poco y vuelve |
| `login` | Entrar | Con el puntero, la flecha entra |
| `shield` | Verificar | Con el puntero, late |

**`@fluxus-ui/ui` usa `@fluxus-ui/icons`.** Cambia lo que decía §14.36 («`@fluxus-ui/ui` no depende de él»): ahora sí, y los cinco dibujos a mano desaparecen.

| Pieza | Antes | Ahora |
|---|---|---|
| `Select` | Una flecha dibujada en `forms.tsx` | `chevron`, quieto |
| `Disclosure` y `attachDisclosure` | Dos flechas, abajo y arriba, que `createSwap` cambiaba con una escala | `chevron`, que lee el `aria-expanded` del botón y gira hacia arriba |
| `Checkbox` y `attachCheckbox` | La marca la cambiaba `createSwap` | `tick`: se dibuja al marcar, se desdibuja al desmarcar y se deforma en guion si está indeterminado. El estado lo pone el componente en `data-state` |
| Aviso (`createToaster`) | Una X dibujada en `toaster.ts` | `close`, con su gesto |
| `NavCollapseButton` | Una flecha que `nav.css` volteaba con la barra plegada | `sidebar`, que ya dice su estado. `nav.css` solo voltea un icono propio que no sea vivo |

**El trazo.** §14.36 decía que el trazo es `--fx-icon-stroke` (1,5), pero no estaba hecho: el marcado escribe `stroke-width="1.5"` y nada lo cambiaba. Lo hace `icon.css`: `.fx-i` toma `--fx-icon-stroke`, 1,5 si no se dice otra cosa. El `Checkbox` pone 2, como tenía su marca. Las flechas y la X de `@fluxus-ui/ui` tenían 1,75 y pasan a 1,5, como todos los iconos: es el único cambio a la vista fuera del movimiento.

**Lo que se quita.** `CHEVRON_DOWN` y `CHEVRON_UP` (`./disclosure`) y `CHECK_PATH` y `MIXED_PATH` (`./forms`): eran los trazados que se cambiaban, y ahora son estados de un icono. `createSwap` sigue en el core.

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| Los once | `packages/icons/src/icons/` | `close`, `plus`, `arrow-left`, `arrow-right`, `arrow-up`, `arrow-down`, `pencil`, `tick`, `lock`, `login` y `shield`, un módulo cada uno. Se exportan en camelCase (`arrowLeft`) y se llaman en kebab-case (`arrow-left`): quien busca un icono por su nombre construye el mapa con `def.name`, como la página |
| `Select` | `packages/ui/src/react/forms.tsx:167` | El marcado de `chevron`, sin motor: no tiene estado ni gesto |
| `Checkbox` | `forms.tsx:211` | `Icon` de `@fluxus-ui/icons/react` con `tick`, y `state` `off`, `mixed` o ninguno |
| `attachCheckbox` | `packages/ui/src/forms/attach.ts:30` | Engancha el motor al `tick` de la caja (si la caja no lo trae, lo pinta, `:27`) y pone `data-state` cuando cambia la casilla |
| `Disclosure` | `packages/ui/src/react/overlays.tsx:253` | `chevron`, que lee el `aria-expanded` del botón |
| `attachDisclosure` | `packages/ui/src/disclosure/attach.ts:29` | Lo mismo sin framework |
| Avisos | `packages/ui/src/toast/toaster.ts:40` y `:133` | La X es el marcado de `close` y cada aviso engancha su motor; se suelta al quitar el aviso (`:104`) |
| `NavCollapseButton` | `packages/ui/src/react/nav.tsx:59` | `sidebar` por defecto |
| El trazo | `packages/ui/css/icon.css:6` | `.fx-i { stroke-width: var(--fx-icon-stroke, 1.5) }`; `checkbox.css:51` pone 2 |
| El volteo | `packages/ui/css/nav.css:119` | Solo si el icono del botón no es vivo (`:not(:has(> .fx-i))`) |

**Auditoría** (Chromium 1243):

1. **`verify-icons.mjs`, 49 comprobaciones; 49 de 49 tres veces y con la CPU cuatro veces más lenta.** Seis son nuevas:
   - **Las cuatro flechas:** con el puntero se empujan hacia donde apuntan, como mucho 1,09 unidades, y vuelven a 0 pasando por 30 posiciones.
   - **`plus`:** al pulsar llega a 90° y acaba sin `transform`.
   - **`close`:** al pulsar encoge hasta 0,9 y vuelve a 1.
   - **`tick`:** de `off` se escribe pasando por 6 valores o más y acaba entero; de ahí a `mixed` se deforma en guion sin dejar de estar dibujado; y vuelve a no estar.

   Los 45 estados de los 31 iconos, en reposo, son su marcado y no se salen de la rejilla.
2. **Peso:** el motor sigue en 1837 B. El icono medio pesa 179 B; el que más, la varita, 274.
3. **Las suites de `@fluxus-ui/ui` que cambian:**
   - **`verify-forms.mjs`, 61 de 61.** La marca del `Checkbox` se comprueba por el `tick`:
     - en el servidor, entero, sin dibujar o en guion según la casilla;
     - al marcar, se escribe pasando por 5 valores o más;
     - al desmarcar, se desdibuja;
     - con movimiento reducido, de una vez;
     - **Control:** sin el motor, el `tick` está entero en el primer fotograma.
   - **`verify-overlays.mjs`, 34 de 34.** La flecha del `Disclosure` acaba en `rotate(-180 8 8)` al abrir y sin `transform` al cerrar.
   - **`verify-nav.mjs`, 115 de 115, una más.** Con la barra plegada, el `sidebar` de React no se voltea y dice «plegada». Un icono propio que no es vivo, el de la página, sí se voltea.
   - **`verify-templates.mjs`, 34 de 34.** La pila de avisos se mide, como las demás piezas, sin sus dependencias, ahora también sin `@fluxus-ui/icons`: 1374 B, por debajo de los 1382 de antes, porque la X ya no va dentro.
4. **El resto de suites, sin cambios en su código, en verde:**
   - **Con recuento:** `verify-atoms` 51, `verify-cells` 62, `verify-components` 81, `verify-content` 40, `verify-layout` 67, `verify-menu` 36, `verify-pending` 21, `verify-regions` 39, `verify-tokens` 53, `verify-tooltip` 34 y `verify-transaction` 37.
   - **Las que imprimen JSON, sin errores:** `verify`, `verify-exit` y `verify-nowaapi`.
5. **Peso de `@fluxus-ui/ui`:** `@fluxus-ui/ui/react`, 10925 B en gzip; `styles.css`, 11250.

**Límites conocidos.**

1. Solo Chromium.
2. Los once dibujos son propios: un diseñador tiene que revisarlos, como los veinte primeros.
3. Un `Select` no sabe si su lista está abierta (es la del sistema): su flecha no gira.

### 14.38 El hover de un botón, encima de su superficie (2026-11-22)

Jhonny: «los botones parpadean al hover».

**La causa**, medida en su panel con el botón «Aprobar la semana»:
- `button.css` pintaba el hover con `background: var(--fx-button-over)`: el color sustituía a la superficie.
- El panel da al primario un degradado (`--fx-button-bg`, el puente de §14.22).
- Al entrar el puntero, el degradado se iba de golpe y el color de fondo se animaba desde lo que había debajo, que era transparente.
- En el primer fotograma con el puntero, `background-image: none` y `background-color: rgba(255, 159, 28, 0)`: el botón sin pintar. Llegaba al color entero a los 140 ms.
- Los secundarios no parpadeaban: su superficie es un color, y entre dos colores sí hay animación.

**Error mío, de §14.22** (2026-11-21). Escribí que el cambio era «de golpe» y que era «pintura, no movimiento». No lo medí: era un vacío seguido de un fundido.

**El arreglo.**
- El hover se pinta encima de la superficie, no en su lugar: una sombra interior que cubre el botón (`box-shadow: inset 0 0 0 100vmax`). Es transparente en reposo, del color de `--fx-button-over` con el puntero, y se anima.
- La superficie ya no cambia, así que un degradado nunca se queda sin pintar.
- Se quita la transición de `background-color`, que ya no cambia con el puntero.
- Con superficies y colores de hover opacos, como los de los temas de Fluxus, el color final es el mismo que antes. Un color de hover con transparencia se vería ahora mezclado con la superficie, no en su lugar.

**El presupuesto.** `button.css` pasaba a 1039 B en gzip, y §14.19 avisaba de que estaba a 24 B de su límite de 1024. Acorté el comentario del objetivo táctil y no puse uno nuevo: el porqué del hover está aquí. Queda en 1005 B.

**Auditoría** (`verify-atoms.mjs`, 54 comprobaciones; 54 de 54 dos veces y con la CPU cuatro veces más lenta). Tres son nuevas:
1. **Un primario con degradado nunca se queda sin pintar.** En cada fotograma desde que entra el puntero, el botón está pintado entero: por su degradado, su color o el que se le pone encima. El mínimo es 1.
2. **El color del hover va encima del degradado.** Al final, el degradado sigue y la sombra interior tiene el color del hover.
3. **Control:** el CSS de antes (el fondo en lugar de la superficie, con su transición) deja el botón sin pintar: el mínimo es 0.

### 14.39 El botón que pide confirmación se divide: `ConfirmButton` (2026-11-22)

Jhonny: «los botones que requieren confirmacion deben dividirse como en Cells». Esta sección es el diseño, escrito antes que el código.

**Qué pasa hoy.** En social-studio, un paso de pago pide un segundo clic con el coste (`RunButton` y `GeneratePanel`). Al pulsar, el botón desaparece y en su sitio aparecen dos, «Confirmar …» y «Cancelar», sin transición; a los 8 s vuelve el primero, también de golpe. El resto de la fila salta.

**Qué pasa con `ConfirmButton`.** El botón es una célula (§8). Al pulsarlo se divide en dos hijas, «Confirmar» y «Cancelar», que nacen de él con la mitosis del motor. Cancelar, Escape o el tiempo las funden de nuevo en el botón. Confirmar llama a la acción y también vuelve a un solo botón. El contenedor es el escenario: la fila se abre y se cierra con él, sin saltos.

**API** (`@fluxus-ui/ui/react`):

| Prop | Qué es |
|---|---|
| `children` | Lo que dice el botón: «Repetir · ≈ 0,54 US$» |
| `confirm` | Lo que dice la mitad que confirma: «Confirmar ≈ 0,54 US$» |
| `cancel` | Lo que dice la otra mitad. Por defecto, `'Cancel'` |
| `onConfirm` | La acción. Solo la llama la mitad que confirma |
| `icon` | El icono del botón. La mitad que confirma lleva el mismo, y es el mismo elemento: vuela de la madre a la hija (§8.4, elementos con nombre) |
| `variant`, `size`, `disabled` | Los del botón. La mitad que confirma es `primary` (`confirmVariant`, `'danger'` para borrar); la que cancela, `secondary` |
| `timeout` | Milisegundos sin atención hasta que se funde solo. Por defecto 8000; 0, nunca |

**Reglas.**
1. **Cuándo cuenta el tiempo.** Solo mientras el puntero no está encima y el foco no está dentro. Leer el coste con el ratón encima no lo cierra.
2. **El foco.** Al dividirse pasa a «Confirmar», para que el teclado siga donde estaba. Al fundirse vuelve al botón, si estaba dentro.
3. **El doble clic no confirma.** La mitad que confirma nace donde estaba el botón: un doble clic, o un Enter mantenido, caería en ella. Durante sus primeros 400 ms ignora clics y teclas. No se marca como deshabilitada, porque eso se vería parpadear.
4. **Escape** funde, desde cualquiera de las dos mitades.
5. **Movimiento reducido:** el cambio es inmediato, como toda célula (§8.4).
6. **Sin JavaScript** es un botón que no hace nada, como cualquier botón de React antes de hidratarse.
7. Las ids de las tres células las da `useId`: varias en la misma página no se cruzan.

**Lo que el motor ya hace y lo que no.** La membrana solo vierte envolturas de color liso (`cells.ts:812`). Con una superficie en degradado, como el primario de social-studio, esa célula conserva su envoltura: viaja y crece como caja, sin cuello. La que cancela, de color liso, sí sale como bulbo. No se cambia el motor para esto.

**Peso.** `ConfirmButton`, minificado y sin sus dependencias, ≤ 0,5 kB (14.6). El motor de células es el de `@fluxus-ui/react/lazy`: llega con la primera célula de la página. Su hoja, `confirm.css`, ≤ 1 kB.

**Página y pruebas.**
- **Página:** `docs/confirm.html`, con un React de producción dentro.
- **Suite:** `verify-confirm.mjs`, sobre esa página. Comprueba:
  - las hijas nacen de la caja del botón;
  - en ningún fotograma desaparecen todas;
  - lo que va después en la fila se mueve sin salto;
  - el foco;
  - el doble clic;
  - Escape;
  - el tiempo, con y sin el puntero encima;
  - confirmar llama una sola vez;
  - React en StrictMode;
  - movimiento reducido.

**En social-studio:** `RunButton` (`StepPanel.tsx`) y `GeneratePanel` usan `ConfirmButton`, y se quitan sus `confirming`, sus temporizadores y sus «Cancelar».

**Lo construido.**

| Pieza | Dónde | Qué hace |
|---|---|---|
| `ConfirmButton` | `packages/ui/src/react/confirm.tsx` | Un contenedor de células (`useCellLayout` de `@fluxus-ui/react/lazy`, esquema `standard`) con un botón, o con sus dos mitades. Las ids salen de `useId` (`:34`). `to` (`:43`) cambia de uno a otro dentro de `layoutTo` y apunta adónde debe ir el foco, que se mueve en un efecto de layout (`:65`). `arm` (`:49`) programa el tiempo, salvo con el puntero encima o el foco dentro. La mitad que confirma ignora lo que llega en sus primeros 400 ms (`:95`). Al posar el puntero pide el motor (`preloadCells`), para que el primer clic no lo espere |
| Hoja | `packages/ui/css/confirm.css` | `.fx-confirm`: una fila en línea, con el hueco de los botones |
| Página | `build-confirm-docs.mjs` → `docs/confirm.html` | Cinco casos con React de producción en StrictMode, empaquetados desde las fuentes (`scripts/confirm-demo.tsx`) |

**Auditoría** (`verify-confirm.mjs`, 27 comprobaciones; 27 de 27 tres veces, una con la CPU cuatro veces más lenta, en Chromium 1243):
1. **Se divide:**
   - en el primer fotograma con dos células, «Confirmar» es el cuerpo del botón (misma izquierda, 9 px más ancha) y «Cancelar» es un brote de 26 px junto a su borde;
   - hay membrana;
   - en ningún fotograma falta todo;
   - lo que va después en la fila pasa por 34 posiciones, con un paso máximo de 10,5 px.
   - **Al final:** «Confirmar ≈ 0,54 US$» y «Cancelar», el icono `refresh` dentro de «Confirmar», el foco en «Confirmar» y ningún estilo del motor.
2. **Cancelar** funde las dos mitades en el botón, con membrana; el foco vuelve a él y no se confirma nada.
3. **El doble clic** sobre el botón lo divide y no confirma.
4. **Confirmar** llama una vez, funde y deja el foco en el botón.
5. **Escape** funde.
6. **Con el teclado:** Enter divide y un segundo Enter a los 60 ms no confirma; uno después, sí.
7. **El tiempo:** con el puntero encima sigue abierto pasado su plazo; al irse, se funde solo.
8. **Con un degradado** también se divide, y la mitad que confirma conserva su degradado.
9. **Mientras trabaja:** al confirmar, el botón vuelve deshabilitado con «Ejecutándose…» y se habilita al terminar.
10. **React en StrictMode:** un contenedor por caso.
11. **Movimiento reducido:** el cambio es inmediato, sin membrana y sin que se mueva lo de después.
12. Sin errores de consola.
13. **Las demás suites de Fluxus, en verde con la hoja nueva en `styles.css`.**

**Pendiente de decisión: el peso** (resuelto en §14.41 con una propuesta de excepción y la optimización a 747 B). `ConfirmButton`, minificado y sin sus dependencias, pesa 954 B, casi el doble del presupuesto de 0,5 kB de 14.6. La suite comprueba que no pase de 1 kB.
- **Qué lo hace pesar:** el tiempo que se detiene con la atención, el foco que viaja, la protección del doble clic, Escape y que el icono viaje.
- **Opciones:** subir su presupuesto a 1 kB, como se hizo con la pila de avisos (14.28), o quitar alguna de esas piezas.

### 14.40 El contenido pierde el foco también sin membrana (2026-11-22)

Jhonny, viendo `ConfirmButton`: «el texto puede hacer un blur in o blur out también».

**Lo que pasaba**, medido en `docs/confirm.html`:
- **Con membrana** (un botón de color liso), el texto ya se desenfocaba hasta 6 px al irse y condensaba desde 6 px al llegar, al dividirse y al fundirse.
- **Con un degradado** (el primario de social-studio, el que él ve), solo se fundía en opacidad: el desenfoque era 0 en todos los fotogramas.
- **Causa:** el motor solo desenfocaba dentro del camino de la membrana. Con una envoltura que no se vierte (`cells.ts:812`), la familia se salta (`continue`) y:
  - las recién nacidas entraban con un fundido de opacidad;
  - la madre se iba como un fantasma entero que solo se desvanecía.
- Eso contradice §8.4, que dice que el contenido de lo que se divide o se funde se disuelve con desenfoque y el de las recién nacidas condensa, sin excepción para la membrana. Era un fallo del motor, no del componente.

**El arreglo**, en el core:
1. **Toda célula que nace de otra condensa:** por división, fusión o gemación, con o sin membrana. Con membrana conserva su retraso; sin ella, el de siempre (`fadeInDelay`).
2. **Al irse sin membrana**, un fantasma que viaja hacia sus herederas desenfoca lo que lleva dentro mientras su envoltura se desvanece. Pierde el foco desde el principio (`decelerate`), como el contenido con membrana. La envoltura no se desenfoca: solo su contenido.

**Auditoría:**
- **`verify-confirm.mjs`, 29 comprobaciones, dos nuevas.** Al dividirse y al fundirse, con membrana y con degradado, se cumplen tres cosas:
  - el texto que se va llega a un desenfoque de 3 px o más (6 en la práctica);
  - el que llega empieza desenfocado 4 px o más (6);
  - el texto acaba nítido.
- **Antes del arreglo**, el caso con degradado daba 0 en los cuatro fotogramas medidos.

### 14.41 Presupuesto: excepciones con nombre, sin tocar los 512 B (2026-11-22)

Jhonny: «tratemos de optimizarlo e investigar si es valido hacer excepciones conservando el presupuesto de 512».

**Lo que hacen otros**, leído el mismo día:
- **Angular CLI:** combina un presupuesto por tipo para todas las piezas (`anyComponentStyle`, `anyScript`) con presupuestos para una pieza con nombre (`type: bundle` y `name`). Tiene dos umbrales, aviso y error. Por defecto, `anyComponentStyle` avisa a 2 kB y falla a 4 kB.
- **size-limit:** un límite por entrada, con nombre y con `import` de exportaciones concretas. Para librerías pequeñas recomienda de margen «solo un poco».
- **Kibana:** límite por plugin en un fichero (`limits.yml`). Ante un exceso, lo primero es sacar código a un `import()` diferido. Si no basta, se sube el límite en ese fichero, y ese cambio lo revisa el equipo de Operaciones.
- **El contrato de tamaño de `wts-data-table`:** cada subida es una revisión con fecha y motivo («an explicit code-size trade-off»), y la suite falla si una entrada empeora.
- **Ninguno tiene un proceso formal de excepciones.** Todos tienen lo mismo: una regla general, límites por pieza con nombre, y subir un límite es un cambio explícito y revisado, nunca silencioso.

**Conclusión: sí es válido**, y es lo habitual, con cuatro condiciones:
1. **La regla general no cambia:** 512 B para el JavaScript propio de un componente (14.6).
2. **Una excepción es de una pieza con nombre, no de un tipo.** Tiene un límite propio, medido con poco margen, nunca redondeado al alza. La suite de esa pieza falla si lo pasa.
3. **Queda escrita en la tabla de 14.6** con motivo, fecha y el visto bueno de Jhonny. La pila de avisos (14.28) ya es una.
4. **Antes de pedirla se intenta, por este orden:**
   - optimizar sin perder nada;
   - llevar al core lo que sea de verdad común a varias piezas: 14.6 ya excluye «su primitiva del core». No vale crear una primitiva que solo usa una pieza para sacarla de la cuenta: eso es esconder el peso;
   - diferir lo que no hace falta en la primera pintura;
   - quitar funciones, solo si se decide que no valen lo que pesan.

**Aplicado a `ConfirmButton`.**
- **Optimizado de 954 a 747 B sin quitar nada:**
  - el foco va con `autoFocus`, no con un efecto de layout y una búsqueda en el DOM;
  - el tiempo mira `:hover` y `:focus-within` cada 250 ms, en vez de cuatro manejadores;
  - `disabled` pasa a las dos mitades, en vez de cerrarlas con un efecto;
  - las tres células salen de una sola función.
- **Lo que cuesta cada pieza** (lo que baja al quitarla):

| Pieza | B |
|---|---|
| El tiempo que se detiene con la atención | 99 |
| Devolver el foco al fundirse | 33 |
| El icono que vuela | 33 |
| Escape | 29 |
| La protección del doble clic | 28 |
| Pedir el motor al posar el puntero | 23 |
| `className` | 14 |

- **Llegar a 512** obliga a quitar casi todas (−235 B).
- **El core no ayuda hoy:** el tiempo es lo único común, con la pila de avisos, y la pila no lo usa así. Llevarlo al core solo para esta pieza sería esconder el peso.
- **Diferir tampoco:** el motor de células ya llega diferido (`@fluxus-ui/react/lazy`), y lo que queda es lo que hace falta al primer clic.

**Decisión:** una excepción de 768 B para `ConfirmButton` (747 medidos, un 3 % de margen), con el motivo escrito en 14.6. Propuesta y aprobada por Jhonny el 2026-11-22 («si»). Las condiciones de arriba quedan como la forma de conceder cualquier otra.

**Un cambio de comportamiento de la optimización:** si el botón se deshabilita mientras está dividido, ya no se funde solo. Sus dos mitades se deshabilitan y se funde cuando pase el tiempo. Antes se fundía al instante.

**Auditoría:** `verify-confirm.mjs`, 29 de 29, tres veces y con la CPU cuatro veces más lenta. La comprobación de peso pasa de «≤ 1 kB» a la excepción, «≤ 768 B».

### 14.42 Lo básico, primera tanda: `RadioGroup`, `Message`, `Avatar` y `FileDrop` (2026-11-22)

Jhonny: «empieza, audita al final». Fue la respuesta a la comparación con Material 3, Fluent 2, Radix y Carbon. La primera tanda es lo que social-studio hoy hace a mano:
- radios sueltos en `NewEpisode.tsx` y `StepPanel.tsx`;
- `.ui-error` en 11 ficheros y `.ui-notice` en 2;
- `className="ui-input"` en 9 ficheros;
- un `<input type="file">` en `ReferenceForm.tsx`;
- la inicial del usuario en la barra.

Esta sección es el diseño, escrito antes que el código.

**`RadioGroup`** (cliente, `@fluxus-ui/ui/react`). Radios nativos con aspecto; el sistema les da el teclado y el formulario.
- **API:**
  - `options` (`value`, `label`, `hint`, `disabled`);
  - `value` o `defaultValue`, con `onChange(value)`;
  - `name` (por defecto, uno propio);
  - `look`: `'list'`, la lista de siempre, o `'cards'`, cajas para opciones con imagen.
  - Dentro de un `Field` con `group` recibe la leyenda y los mensajes.
- **Movimiento:** la marca de la opción elegida es una sola y viaja de una a otra con `attachIndicator` (§10, la misma que la navegación y `Segmented`).
  - En `list` es el punto, que va de un círculo al siguiente estirándose por el camino.
  - En `cards` es el contorno de la caja.
- **Sin JavaScript** los radios funcionan, y el elegido se marca con CSS (`:checked`).
- **Peso:** ≤ 512 B propios; `radio.css` ≤ 1 kB.

**`Message`** (servidor, `@fluxus-ui/ui/markup`). Un aviso en su sitio, no flotante como `Toast`.
- **API:**
  - `tone`: `neutral`, `info`, `success`, `warning` o `danger`;
  - `title` opcional y el texto;
  - `action` opcional;
  - `mono` para un error en bruto, como el JSON de una API: va en `<pre>`, con su propio scroll en vez de ensanchar la columna.
- **Aspecto:** la franja de color de `Toast` y su tipografía, sobre el fondo suave del tono.
- **Lo anuncia** como `alert` si es `danger` y como `status` si no; `live={false}` para que no lo anuncie.
- **Sin movimiento propio:** quien lo pone y lo quita lo anima, como hasta ahora.
- **Peso:** 0 B de JavaScript; `message.css` ≤ 1 kB.

**`Avatar`** (servidor, `@fluxus-ui/ui/markup`).
- **API:**
  - `name` da las iniciales (hasta dos palabras) y el color, que sale de uno de los tonos del tema elegido por el nombre: el mismo nombre, el mismo color;
  - `src` pone una imagen encima;
  - `size`: `sm`, `md` o `lg`.
- **Accesibilidad:** con `label` es `role="img"`; sin él es decorativo, como cuando el nombre ya está escrito al lado.
- **Peso:** 0 B de JavaScript; `avatar.css` ≤ 1 kB.

**`FileDrop`** (cliente, `@fluxus-ui/ui/react`).
- **Qué es:** el `<input type="file">` de siempre, que sigue siendo el control del formulario (`FormData` lo lee igual), dentro de una zona donde también se suelta.
- **API:**
  - `name`, `accept`, `multiple`, `required`;
  - `label` (lo que dice la zona) y `hint`;
  - `onFiles(files)`.
- **Movimiento:**
  - al arrastrar encima, la zona se marca y su borde respira;
  - al soltar o elegir, el texto deja paso a la lista de ficheros (nombre y tamaño) con `createSwap`.
- **Lo que no deja pasar:** al soltar, comprueba `accept`. Lo que no encaja no entra, y la zona lo dice en su lista.
- **Sin JavaScript** es el control de fichero de siempre, con aspecto.
- **Peso:** ≤ 512 B propios; `file-drop.css` ≤ 1 kB.

**En social-studio** (su `reference/09-ui.md` lo detalla):
- los campos a mano pasan a `Field` con `Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup` y `FileDrop`;
- `.ui-error` y `.ui-notice` pasan a `Message`;
- la inicial del usuario pasa a `Avatar`.

**Página y pruebas.**
- **Página:** `docs/essentials.html`, con React de producción como `docs/confirm.html`.
- **Suite:** `verify-essentials.mjs`. Comprueba:
  - el punto viaja y no salta;
  - el teclado de los radios;
  - el formulario recibe el valor;
  - el anuncio y el `<pre>` de `Message`;
  - las iniciales y el color estable de `Avatar`;
  - en `FileDrop`: soltar, rechazar lo que no encaja y que `FormData` tiene el fichero;
  - el servidor;
  - el peso.

**Lo construido (2026-11-22).**
- **`RadioGroup`** (`packages/ui/src/react/forms.tsx:289`): 304 B propios, medidos como lo que `forms.tsx` gana con él. Radios nativos con `name` propio por defecto. La marca es la de `attachIndicator`: en `list` va al anillo y en `cards` a la caja. Mientras el motor no está, `radio.css:60` y `radio.css:95` marcan `:checked`, sin JavaScript también. La marca va con `z-index: 1` (`radio.css:70`): las etiquetas, que están posicionadas, la tapaban.
- **`FileDrop`** (`forms.tsx:351`): 508 B. Vive en `forms.tsx` y no en un fichero propio: comparte `join`, `useWiring` y `useSwap` con los demás campos, y así baja de 872 B a 508. Para entrar en los 512 B:
  - no escucha `drop` ni `dragover`. El `<input type="file">` cubre la zona y es el navegador quien recibe lo que se suelta. La zona solo escucha `dragenter`, `dragleave` y `drop` para su marca (`data-over`);
  - al cambiar, deja en el control solo lo que encaja con `accept` y, sin `multiple`, solo el primero (`forms.tsx:375`): `FormData` envía lo que se ve.
- **`Message`** (`packages/ui/src/markup.tsx:274`) y **`Avatar`** (`markup.tsx:303`): de servidor, 0 B de JavaScript.
  - Las iniciales de `Avatar` saltan lo que no empieza por letra o cifra (`markup.tsx:305`). Lo encontró la prueba en el panel: «Jhonny · owner» daba «J·».
- **Hojas** (gzip -9): `radio.css` 990 B, `file-drop.css` 890, `message.css` 605 y `avatar.css` 517. Las cuatro entran en `styles.css`, que pasa a 29 hojas.
- **Página** `docs/essentials.html`. **Suite** `verify-essentials.mjs`: 27/27, tres veces, y también con `FX_CPU=4`.

**Social-studio** (su `reference/09-ui.md` § Formularios lo cuenta con las reglas):
- diez formularios, en nueve ficheros, pasan a `Field`;
- los radios de «Nuevo episodio» y de la revisión de variantes son `RadioGroup`;
- la imagen del kit es un `FileDrop`;
- dieciséis `.ui-error`/`.ui-notice` pasan a `Message`, y dos de ellos van con `mono`;
- la marca de la barra es un `Avatar`;
- las hojas las carga el layout raíz;
- se retiran de `globals.css` 15 reglas y un selector que nadie miraba.

**Auditoría (2026-11-22).**
- **Lo comprobado:**
  - todas las suites en verde: atoms 54, cells 62, components 81, confirm 29, content 40, essentials 27, forms 61, icons 49, layout 67, menu 36, nav 115, overlays 34, pending 21, regions 39, templates 34, tokens 53, tooltip 34 y transaction 37; `verify`, `exit` y `nowaapi`, sin errores;
  - `tsc` limpio en `apps/web` y en la copia `packages/fluxus-ui`;
  - las copias del equipo, con md5 idéntico al de la nube.
- **En vivo** (`next dev`, :3040):
  - el kit: soltar un PNG y un `.txt` deja fuera el `.txt` y lo dice, y el formulario guarda la imagen. Quedó la referencia de prueba `prueba-filedrop` en el kit de OAF;
  - el error del servidor sale como `Message` `danger` con `role="alert"`;
  - la agenda, «Cuentas y series» y «Nuevo episodio»;
  - la marca de la barra.
- **Lo que se corrigió al auditar:**
  - las iniciales con separador (arriba);
  - en una fila de campos, un `hint` bajaba solo ese control. En las filas, la ayuda vuelve a la etiqueta (09-ui.md § Formularios, regla 1);
  - la ayuda del tema de «Nuevo episodio» sale solo si la serie tiene lista.
- **Lo que no se pudo ver en vivo:**
  - el acceso y el MFA: hay sesión abierta, y salir pediría la contraseña;
  - las variantes en cajas de la revisión: hace falta un paso de pago hecho. Las cubre `verify-essentials` (`cardsTheOutlineTravelsToo`);
  - los errores en crudo de un paso y de la agenda: hace falta que fallen de verdad.
- **Inferencia, no prueba:** que soltar un fichero sobre `<input type="file">` lo meta en el control y dispare `change` es lo que hacen Chromium, Firefox y Safari. La suite lo simula, porque Playwright no arrastra ficheros del sistema.
- **Previo, no de esta tanda:**
  - al guardar en el kit, la consola avisa de `flushSync was called from inside a lifecycle method`. Es el `useEffect` de `ReferenceForm` que llama a `onDone`, y este cierra con `useMorph` (`packages/react/src/hooks.ts:96`);
  - tras un error del servidor, los campos no controlados del kit se vacían: es el reinicio de formulario de React 19 con `useActionState`;
  - `.ui-input--sm` y `.ui-textarea--mono` siguen en `globals.css` sin que nadie los use.

### 14.43 Lo básico, segunda tanda: `Tag`, `DescriptionList`, `Stat` y `Steps` (2026-11-23)

Jhonny: «perfecto, puedes continuar», tras la primera tanda (§14.42). El criterio es el de la primera: lo que social-studio todavía hace a mano. Lo que queda en `apps/web`, contado el 2026-11-23:
- **Fichas de variable:** `.ui-var` en 5 sitios, como código, como resaltado dentro de un prompt y como botón que inserta.
- **Listas de propiedades:** `.ui-dl` en 4 sitios.
- **Cifras de la bandeja:** `.ui-stat`, 3.
- **Los pasos de un episodio:** `.ui-rail`, en `StepRail.tsx`, con `useIndicator` y CSS propio.
- **Piezas que Fluxus ya tiene y el panel no usa:**
  - una barra de progreso a mano (`EpisodeRow.tsx`), cuando existe `Progress` (§14.19);
  - el selector de cuenta con `useMenu` y su propio `.ui-menu`, cuando existe `Menu` (§14.24).
- **Un «Borrar» sin confirmación** (`AgendaItemCard.tsx`). Era lo pendiente de §14.39.

Esta sección es el diseño, escrito antes que el código.

**`Tag`** (servidor, `@fluxus-ui/ui/markup`). Una ficha: una clave, una variable, una etiqueta. No es `Badge`, que dice un estado.
- **API:**
  - `as`: `span` (por defecto), `code`, `mark`, `button` o un componente;
  - `tone`: `neutral` o `accent`;
  - `mono` para claves y variables.
- **Como botón** se levanta al pasar por encima y se hunde al pulsar, con `:hover` y `:active`, sin JavaScript.
- **Peso:** 0 B de JavaScript; `tag.css` ≤ 1 kB.

**`DescriptionList`** (servidor). Pares de término y valor en un `<dl>`.
- **API:**
  - `items`: `{ term, value }[]`. Lo que llega vacío (`false`, `null`, `undefined`, `''` o `0`) se salta, para que el panel pueda escribir `cond && { … }` también cuando `cond` es un texto;
  - `layout`: `columns` (por defecto: término y valor en dos columnas) o `stacked` (uno bajo otro, para una columna estrecha).
- **Peso:** 0 B; `description-list.css` ≤ 1 kB.

**`Stat`** (servidor). Una cifra con su etiqueta.
- **API:**
  - `label` y `value`. `value` es un nodo: un número, o un `Counter` de `@fluxus-ui/react` si tiene que rodar;
  - `hint` opcional;
  - `tone`: `neutral` o `accent`, cuando la cifra pide atención.
- **Cifras tabulares,** para que no bailen al rodar.
- **Peso:** 0 B; `stat.css` ≤ 1 kB.

**`Steps`** (cliente, `@fluxus-ui/ui/react`). Una secuencia de pasos en un `<ol>`.
- **API:**
  - `items`: `{ key, label, meta?, state?, aside? }`. `state` es `todo` (por defecto), `done` o `error`. `aside` va al final de la fila: el panel pone ahí su insignia;
  - `current`: la clave del paso en curso, que se marca con `aria-current="step"`;
  - `label`, el nombre de la lista para un lector de pantalla.
- **Movimiento:** la marca del paso en curso es una sola, y se desliza al siguiente con `attachIndicator` (§10), como la de `RadioGroup`.
- **Sin JavaScript,** el CSS marca `[aria-current]`.
- **El número** de cada paso va en su círculo: hecho, con el tono de éxito; con error, con el de peligro.
- **Peso:** ≤ 512 B propios; `steps.css` ≤ 1 kB.

**En social-studio** (`reference/09-ui.md` § Lo que se muestra):
- `.ui-var` pasa a `Tag`, `.ui-dl` a `DescriptionList`, `.ui-stat` a `Stat` y `StepRail` a `Steps`;
- `EpisodeRow` usa el `Progress` de Fluxus;
- el selector de cuenta usa `Menu`;
- «Borrar» una publicación es un `ConfirmButton` `danger`;
- las hojas las carga el layout raíz;
- se retira de `globals.css` lo que deja de mirarse.

**Página y pruebas.**
- **Página:** la de §14.42 (`docs/essentials.html`), con una sección más.
- **Suite:** `verify-essentials.mjs`. Comprueba:
  - el servidor: el `as` de `Tag`, que los pares vacíos se salten, el `aria-current`;
  - que la marca de `Steps` viaja al paso siguiente y no salta;
  - el aspecto de cada estado;
  - `Tag` como botón;
  - el peso.

**Lo construido (2026-11-23).**
- **`Tag`** (`packages/ui/src/markup.tsx:329`), **`DescriptionList`** (`markup.tsx:358`) y **`Stat`** (`markup.tsx:384`): de servidor, 0 B de JavaScript.
- **`Steps`** (`packages/ui/src/react/steps.tsx:25`): 429 B propios. La marca es la de `attachIndicator` (`steps.tsx:31`). Sin el motor, `steps.css` marca la fila con `[aria-current]`.
- **Hojas** (gzip -9): `tag.css` 707 B, `description-list.css` 403, `stat.css` 366 y `steps.css` 843. `styles.css` pasa a 33 hojas.
- **Dos arreglos que salieron al usarlo en el panel:**
  - **`DescriptionList` pintaba un `0`.** `cond && { … }` da `''` o `0` cuando `cond` es un texto o un número, y `item && (…)` devolvía ese `0`, que React escribe. Ahora se pinta con `item ? (…) : null` (`markup.tsx:362`), el tipo admite `''` y `0`, y la suite lo prueba con los dos.
  - **`.fx-anchor`, el envoltorio sin caja del disparador de `Tooltip`, `Menu` y `Dialog`, solo estaba en `tooltip.css`.** Una app que cargaba `menu.css` sin `tooltip.css`, como el panel, se quedaba con un `<span>` en línea alrededor del botón. Ahora la regla va también en `menu.css` y en `dialog.css`, y la suite comprueba que cada hoja la lleva.
- **Página:** `docs/essentials.html`, con cuatro secciones más. **Suite:** `verify-essentials.mjs`: 40/40, también con `FX_CPU=4`.

**Social-studio** (`reference/09-ui.md` § Lo que se muestra):
- **Pasan a los componentes nuevos:**
  - `Tag`, en 5 sitios: el kit, la ficha de una referencia, el texto de un prompt y las variables del editor de workflow;
  - `DescriptionList`, en 4;
  - `Stat`, en 3;
  - `Steps`, en `StepRail`;
  - el `Progress` de Fluxus, en `EpisodeRow`;
  - `Menu`, en el selector de cuenta;
  - `ConfirmButton` `danger`, en «Borrar» una publicación.
- **`globals.css`:** se retiran las reglas que dejan de mirarse. El puente traduce además `--fx-text-accent`, `--fx-accent-subtle` y `--fx-accent-border` a la yema: sin ellos, lo de acento salía con el azul de Fluxus. Tocaba también a las insignias `tone="accent"` que el panel ya tenía, como «Tapada por la serie».

**Auditoría (2026-11-23).**
- **Lo comprobado:**
  - todas las suites en verde: atoms 54, cells 62, components 81, confirm 29, content 40, essentials 40, forms 61, icons 49, layout 67, menu 36, nav 115, overlays 34, pending 21, regions 39, templates 34, tokens 53, tooltip 34 y transaction 37; `verify`, `exit` y `nowaapi`, sin errores;
  - `tsc` limpio en `apps/web` y en la copia `packages/fluxus-ui`;
  - las copias del equipo, con md5 idéntico al de la nube.
- **En vivo** (`next dev`, :3040):
  - las cifras de la bandeja, con la de revisión en yema;
  - los 15 pasos de un episodio, con la marca en el paso 14;
  - las propiedades de un episodio y el detalle de la lista;
  - las barras de avance de la lista;
  - las fichas del kit, también como resaltado dentro de un prompt;
  - insertar una variable en el editor de workflow. El cambio se descartó sin guardar, con «Salir sin guardar».
- **Lo que no se pudo ver en vivo:**
  - el selector de cuenta: con una sola cuenta, el panel no lo pinta;
  - «Borrar» una publicación: no hay ninguna rechazada;
  - el detalle de una publicación de la agenda: la semana está vacía.

  Los tres son tipos comprobados por `tsc` sobre componentes que tienen su suite (`verify-overlays`, `verify-confirm` y `verify-essentials`).

### 14.44 `Select` y `Checkbox`, revisados (2026-11-23)

Jhonny: «audita y continua, también el componente de select puedes mirarlo, igual el checkbox». Lo que se ve al mirarlos, medido en el panel (Chrome 157, macOS en oscuro) antes de tocar nada:
- **La lista del `Select` es la del sistema** (§14.20): en macOS, el menú nativo, con su tipografía, su fondo y sus márgenes. Es lo único del panel que no es de Fluxus y no se mueve: aparece de golpe.
- **La flecha del `Select` no dice que la lista está abierta.**
- **La casilla de un `Checkbox` con dos líneas de texto se centra entre las dos, no en la primera.** En la agenda («Buscar actualidad y fechas señaladas en la web»), el centro de la caja queda a 20 px del borde de arriba de la etiqueta, y el de la primera línea a 10 px.
- **La casilla no responde al puntero:** no hay `:hover` ni respuesta al pulsar. El campo de texto sí lo tiene (`input.css`, `:hover` con `--fx-border-strong`).

Esta sección es el diseño, escrito antes que el código.

**`Select`: la lista, de Fluxus donde el navegador la deja dibujar.**
- **El select personalizable** (`appearance: base-select`, Chrome y Edge desde la 135) deja dibujar la lista sin dejar de ser un `<select>`: el teclado, la escritura para buscar, el formulario y la accesibilidad siguen siendo los del navegador. Fluxus lo usa detrás de `@supports`. Firefox y Safari, que todavía no lo tienen, siguen con la lista del sistema, como hasta ahora.
- **La lista es la superficie de `Menu`:** el mismo fondo, borde, radio y sombra. Cada opción mide lo que un elemento de menú y tiene su mismo `:hover`. La elegida lleva la marca del navegador (`::checkmark`) al final, con el color del acento. Las desactivadas van atenuadas.
- **Nace del control:** crece desde su borde con opacidad y escala (`@starting-style` y `transition` con `overlay` y `display` discretos), y se va igual. Con movimiento reducido, solo opacidad.
- **La flecha gira media vuelta mientras la lista está abierta** (`:open`).
- **Hoja propia, `select.css`:** el `Select` sale de `input.css`, que con la lista pasaría de 1 kB. Una app que use `Select` carga `select.css` además de `input.css`; `styles.css` las lleva las dos.
- **Sin JavaScript nuevo:** 0 B.

**`Checkbox`.**
- **La caja se alinea con la primera línea** de su etiqueta, como el anillo de `RadioGroup` (`radio.css`). La caja nativa, invisible, se mueve con ella.
- **Al pasar por encima,** el borde se aviva (`--fx-border-strong`), como en un campo. En `RadioGroup` también.
- **Al pulsar,** la caja se hunde un poco (`scale`) y vuelve con una transición. Con movimiento reducido, no se mueve.
- **Peso:** 0 B de JavaScript; `checkbox.css` ≤ 1 kB.

**Pruebas,** en `verify-forms.mjs`:
- la lista se abre con su superficie, crece sin saltar, se elige con el teclado y se cierra con Escape;
- la flecha gira;
- la caja se alinea con la primera línea;
- el `:hover` y la pulsación;
- el peso de las hojas.

**En social-studio:** el layout raíz carga `select.css`. No cambia nada más: todos sus selects ya son el `Select` de Fluxus (§14.42).

**Lo construido (2026-11-23).**
- **`select.css`, 1015 B:** el `Select` de `input.css` (que baja de 969 a 785 B) y la lista dibujada detrás de `@supports (appearance: base-select)`. La lista tiene la superficie de `Menu`, crece con opacidad y escala, y la flecha gira con `:open`. Para caber en 1 kB, la elegida no va en negrita: la marca `::checkmark` ya la señala.
- **`checkbox.css`, 966 B:**
  - la caja y la caja nativa se colocan con `calc((1lh - tamaño) / 2)`. La nativa hereda la altura de línea (`line-height: inherit`) para que `1lh` sea la de la etiqueta;
  - `:hover` con `--fx-border-strong`;
  - `:active` con `scale: 0.88`, que no se mueve con movimiento reducido.
- **`radio.css`, 1015 B:** el mismo `:hover` en el anillo.
- **El contrato de movimiento de `verify-forms`** decía «una transición solo pinta». Ahora dice «nunca maqueta»: admite `opacity`, `scale` y `rotate`, que el compositor mueve sin repintar, y `overlay` y `display` discretos. Las propiedades que mueven el layout siguen fuera.
- **Página:** `docs/forms.html`, con un select de siete opciones (una desactivada, otra más larga que el control) y una casilla de dos líneas.
- **Suites:**
  - `verify-forms.mjs`: 67/67, tres veces, una con `FX_CPU=4`. Comprueba:
    - que la lista es de Fluxus y tiene el fondo de la superficie;
    - que crece en 9 pasos intermedios y no salta;
    - que la flecha gira y vuelve;
    - que el teclado salta la desactivada y Escape cierra;
    - que la caja queda en la primera línea, con menos de 1 px de error;
    - el `:hover` y la pulsación.
  - `verify-essentials.mjs`: 41/41, con el `:hover` del anillo.

**Auditoría (2026-11-23).**
- **Lo comprobado:**
  - todas las suites en verde;
  - `tsc` limpio;
  - las copias, con md5 idéntico.
- **En vivo** (Chrome 157 de Jhonny):
  - **el icono del invitado en «Nuevo episodio»:** la lista es la de Fluxus. Tiene 24 opciones, se desplaza dentro de sus 20 rem, la marca de la elegida va en yema y la flecha está girada;
  - **las dos casillas de la agenda:** la caja queda a 10 px del borde de arriba, con la primera línea a 10 px, también la de dos líneas.
- **Un tropiezo al entregar, ya resuelto:** el layout del panel importó `@fluxus-ui/ui/select.css` antes de que el `package.json` de la copia la exportara. El servidor de desarrollo compiló en medio y guardó el «no se encuentra»; tocar los ficheros no bastó, y una recarga completa de la página sí. La regla para las próximas entregas: primero el `exports` de la copia, luego el `import`.
- **Límite conocido:** cuando no hay sitio debajo, el navegador abre la lista hacia arriba, y la lista sigue creciendo desde su borde de arriba (`transform-origin: top`). El CSS no sabe hacia qué lado la abrió el navegador. Las consultas de contenedor anclado, que lo dirían, todavía no las usa Fluxus.
- **De la segunda tanda (§14.43), revisada en esta pasada:**
  - **En `Steps`, el estado de un paso hecho o con error solo lo dice el color de su círculo.** Una app tiene que decirlo también con texto, en `aside` o en `meta`. El panel lo hace con su insignia (`StepStateBadge`), y la página de prueba con «en curso». Queda escrito como regla de uso, sin código nuevo.
  - **`Menu` envuelve su disparador en un `<span>`.** `nav.css` y `globals.css` no tienen reglas de hijo directo (`>`) que ese envoltorio rompa, así que el selector de cuenta conserva su aspecto en la barra.

### 14.45 Tercera tanda: `Combobox` (2026-11-23)

Jhonny: «vas», a la propuesta de empezar la tercera tanda por un combobox con búsqueda. El primer sitio del panel que lo pide es el icono del invitado en «Nuevo episodio» (`NewEpisode.tsx`): un `Select` de 24 opciones que se recorren a mano. Lo que queda de la tanda (selector de fecha, tabla ordenable, panel lateral, paginación, deslizador) va después, cuando el panel lo pida.

Esta sección es el diseño, escrito antes que el código.

**Qué es.** Un campo de texto que filtra una lista mientras se escribe, y en el que se elige una de sus opciones. No admite texto libre: lo que se envía es siempre el valor de una opción. Sigue el patrón *combobox* de las prácticas de ARIA (APG, «Select-Only/Editable Combobox With List Autocomplete»):
- el foco se queda en el campo;
- la opción activa se dice con `aria-activedescendant`;
- la lista es un `listbox` con sus `option`.

**`attachCombobox(input, list, options)`** (core, `@fluxus-ui/core/base`, sin framework, como `attachMenu`).
- **Filtra** por lo escrito, sin distinguir mayúsculas ni tildes («piramide» encuentra «Pirámide»). Lo que no encaja se esconde (`hidden`). Si no queda nada, enseña el elemento `[data-fx-empty]` de la lista.
- **Teclado:**
  - flecha abajo abre y baja, flecha arriba sube, saltando lo escondido y lo desactivado;
  - Enter elige la activa;
  - Escape cierra y, si ya estaba cerrada, devuelve el texto de la elegida;
  - Tab cierra sin elegir.
- **Puntero:** pasar por encima activa, y un clic elige. Pulsar una opción no le quita el foco al campo.
- **Al perder el foco,** cierra, y el texto vuelve a ser el de la opción elegida, o queda vacío si no hay ninguna. No queda nunca un texto que no sea una opción.
- **La lista va en la capa superior** (Popover, `toplayer.ts`), pegada al campo y de su ancho. Se abre hacia arriba si debajo no cabe, y sigue al campo al desplazarse la página.
- **Lo que hay que anunciar** va en atributos: `aria-expanded`, `aria-activedescendant` y `aria-selected`. La opción activa se desplaza a la vista.
- **Avisa** con `onChoose(value)`.
- **Peso:** objetivo ≤ 2,5 kB min+gzip importándolo solo (`attachMenu`, el más parecido, mide 3,51 kB).

**`Combobox`** (cliente, `@fluxus-ui/ui/react`).
- **API:**
  - `options`: `{ value, label, hint?, disabled? }[]`;
  - `value` o `defaultValue`, con `onChange(value)`;
  - `name`: un `<input type="hidden">` lleva el valor al formulario;
  - `placeholder`;
  - `emptyLabel` (por defecto «No results»);
  - `size`.

  Dentro de un `Field` recibe el id, la descripción, `invalid`, `required` y `disabled`, como los demás campos.
- **El servidor** pinta el campo con el texto de la elegida y la lista escondida.
- **Necesita JavaScript,** como `Menu`. Sin él, el campo muestra la elegida y no abre nada.
- **Peso:** ≤ 512 B propios.

**`combobox.css`** (≤ 1 kB).
- **El campo** es un `.fx-input`, con la flecha del `Select`, que gira mientras la lista está abierta.
- **La lista** tiene la superficie de `Menu` y de la lista del `Select` (§14.44). Nace del campo con opacidad y escala (`@starting-style` sobre `:popover-open`), igual que la del `Select`.
- **La opción activa** tiene el fondo de `:hover`, y la elegida lleva ✓ en el acento.
- **Con movimiento reducido,** solo opacidad.

**En social-studio:** el icono del invitado de «Nuevo episodio» pasa a `Combobox`.

**Página y pruebas.**
- **Página:** `docs/combobox.html`.
- **Suite:** `verify-combobox.mjs`. Comprueba:
  - el servidor;
  - los atributos ARIA en cada paso;
  - el filtro sin tildes, y que el vacío se avisa;
  - el teclado, incluido saltar lo desactivado;
  - el clic, y que no roba el foco;
  - que al perder el foco vuelve el texto de la elegida;
  - el formulario;
  - que la lista crece sin saltar y se abre hacia arriba cuando no cabe;
  - React 19 con StrictMode;
  - el peso.

**Lo construido (2026-11-23).**
- **`attachCombobox`** (`packages/core/src/combobox.ts:26`): 1403 B min+gzip importado solo, con un objetivo de 2,5 kB.
  - Filtra sin mayúsculas ni tildes (`fold`, `combobox.ts:24`). La lista pasa a ser un popover manual de la capa superior (`toplayer.ts`). El `hidden` que pinta el servidor se quita al enlazarla (`combobox.ts:36`): con él, el popover no se vería.
  - La coloca debajo del campo, o encima si no cabe, y lo dice en `data-side`. `combobox.css` lo usa para que la lista crezca desde ese lado; el límite que §14.44 apuntó para la lista del `Select` aquí no existe.
- **`Combobox`** (`packages/ui/src/react/forms.tsx:422`): 421 B propios. Va en `forms.tsx` para recibir lo que da un `Field`, como `RadioGroup` y `FileDrop`.
  - Un valor que cambia desde fuera cambia el texto mientras el campo no tiene el foco (`forms.tsx:440`).
  - Lo detecté al auditar mi propio código: sin eso, el texto se quedaba en la opción anterior. Ahora tiene su prueba.
- **`combobox.css`:** 1022 B. Lleva una regla para `[hidden]`, porque `display: flex` en las opciones ganaba al `hidden` del navegador: el filtro escondía y no se veía. Lo encontró la primera captura, antes que la suite.
- **Página:** `docs/combobox.html`, con 23 iconos (uno con tilde, uno desactivado), un botón que cambia el valor desde fuera y un segundo combobox al final, para abrir hacia arriba.
- **Suite:** `verify-combobox.mjs`: 22/22, dos veces y con `FX_CPU=4`. Cubre:
  - el servidor;
  - ARIA al abrir;
  - el crecimiento sin salto;
  - la colocación debajo y encima;
  - el filtro y el vacío;
  - las flechas saltando la desactivada, Enter, y Escape dos veces;
  - el clic, sin perder el foco;
  - salir del campo;
  - el valor desde fuera;
  - el formulario;
  - el movimiento reducido;
  - StrictMode;
  - el peso.

**Social-studio:** el icono del invitado de «Nuevo episodio» es un `Combobox` (`reference/09-ui.md` § Buscar y elegir). Las listas cortas siguen siendo `Select`.

**Auditoría (2026-11-23).**
- **Lo comprobado:**
  - todas las suites en verde;
  - `tsc` limpio en `apps/web` y en las copias `packages/fluxus-ui` y `packages/fluxus-core`;
  - md5 idénticos.
  - **En vivo** (Chrome 157 de Jhonny): en «Nuevo episodio», escribir «spark» deja cuatro iconos; flecha abajo y Enter eligen el segundo (`mascota-spark-ask`); la lista se cierra y el foco sigue en el campo. Se canceló sin crear el episodio.
- **Cómo se mide el peso propio, corregido.** Al entrar `Combobox` detrás de `FileDrop` en `forms.tsx`, la medida de §14.42 (lo que `forms.tsx` pierde sin el componente) cambió sola. `FileDrop` pasó de 508 a 515 B sin cambiar una línea, porque gzip comprime cada trozo según lo que tiene alrededor. Desde ahora los tres se miden igual, sobre la misma base: `forms.tsx` sin ninguno de los tres, más el componente solo.
  - Con esa medida, `RadioGroup` pesa 313 B y `Combobox` 421 B. `FileDrop` pesaba 518 B.
  - **`FileDrop`** queda en 512 B justos tras simplificar cómo comprueba `accept`: `'image/*'` se compara como prefijo, y un tipo exacto también. Está al límite.
- **Lo que queda abierto:**
  - **La lista no tiene nombre propio para un lector de pantalla:** el campo lo tiene por su `Field`, pero el `listbox`, no. APG lo recomienda; hace falta que `Field` pase el id de su etiqueta.
  - **Una lista más ancha que el campo** puede salirse por la derecha si el campo está pegado al borde de la ventana. En el panel no pasa: los iconos son cortos.

### 14.46 Tercera tanda, segunda parte: `Slider`, y lo que quedó abierto del `Combobox` (2026-11-23)

Jhonny: «podemos continuar». De lo que queda de la tercera tanda (§14.45), el deslizador es lo único que el panel ya pide. En el editor de workflow, los números con mínimo y máximo cercanos son un campo de número de 28 px donde se escribe a ciegas:
- `tempo`, de 0,5 a 2 (`packages/domain/src/workflow/steps.ts:97`);
- `fps`, de 24 a 60 (`steps.ts:117`);
- `crf`, de 0 a 51 (`steps.ts:119`);
- `n`, de 1 a 4 (`steps.ts:77`).

`maxTokens` (de 256 a 64 000) se queda como campo de número: con ese recorrido, un deslizador no deja acertar. El selector de fecha, la tabla, el panel lateral y la paginación siguen sin quien los pida.

Esta sección es el diseño, escrito antes que el código.

**`Slider`** (cliente, `@fluxus-ui/ui/react`, en `forms.tsx` para recibir lo que da un `Field`).
- **Es un `<input type="range">` nativo, transparente, sobre un carril, un relleno y un pulgar dibujados**, como la casilla sobre su caja (§14.20). El teclado, el arrastre, el formulario y el `role="slider"` son los del navegador.
- **API:**
  - `min`, `max`, `step`;
  - `value` o `defaultValue`, con `onChange(value)`;
  - `name`;
  - `format(value)`: el texto del valor, que se ve al lado (`<output>`) y que lee un lector de pantalla (`aria-valuetext`);
  - `size`.
- **Movimiento** (`attachSlider` del core):
  - el relleno y el pulgar se mueven con un muelle, no de golpe, al pulsar en el carril o con el teclado;
  - al arrastrar, el muelle es tan rígido que va pegado al dedo;
  - el pulgar crece al pasar por encima y más al cogerlo;
  - con movimiento reducido, todo llega de una vez.

  El relleno es `scale` y el pulgar `translate`: no se repinta nada.
- **Sin JavaScript** se ve el deslizador nativo, con el acento (`accent-color`), y lo dibujado se esconde.
- **Peso:** ≤ 512 B propios. `attachSlider`, ≤ 1,5 kB importado solo (incluye `spring`). `slider.css`, ≤ 1 kB.

**Lo que quedó abierto del `Combobox` (§14.45).**
- **La lista lleva el nombre de su campo:** `Field` pasa el id de su etiqueta, y el `listbox` lo usa en `aria-labelledby`.
- **La lista no se sale por la derecha:** si no cabe, se pega al borde derecho de la ventana.

**En social-studio:**
- un número del editor de workflow con mínimo y máximo, y un recorrido de 100 o menos, es un `Slider` con su valor al lado;
- el dominio dice si un número es entero (`FieldInfo.integer`, de `z.number().int()`). El paso es 1 si lo es, y 0,05 si no.

**Pruebas:**
- **`verify-slider.mjs`**, sobre `docs/slider.html`:
  - el servidor;
  - que lo dibujado está donde dice el valor;
  - que un clic en el carril mueve el pulgar sin saltar, y el arrastre lo lleva pegado;
  - el teclado;
  - el texto del valor y `aria-valuetext`;
  - el formulario;
  - sin JavaScript;
  - movimiento reducido;
  - StrictMode;
  - el peso.
- **`verify-combobox.mjs`:** el nombre de la lista y el borde derecho.

**Lo construido (2026-11-23).**
- **`attachSlider`** (`packages/core/src/slider.ts:22`): 1279 B importado solo; el objetivo era 1,5 kB.
  - Escribe `--fx-slider` en el carril con `snappy`. Distingue la pulsación del arrastre por si el puntero se ha movido desde que bajó (`slider.ts:51`):
    - **una pulsación en el carril** va con el muelle;
    - **un arrastre** va pegado al dedo.
  - Si el arrastre empieza mientras el salto aún va de camino, el muelle sigue al dedo hasta alcanzarlo, y desde ahí lo pinta directo: nunca salta.
  - **`update()`**, para un valor que llega desde fuera.
- **Primer intento, corregido:** diferenciaba el salto del arrastre por el orden de los eventos `input` y usaba un muelle «rígido» para arrastrar. La suite midió entre 15 y 39 px de retraso tras el dedo, y al empezar el arrastre desde el pulgar, el muelle no soltaba nunca.
- **`Slider`** (`packages/ui/src/react/forms.tsx:492`): 311 B propios. El valor inicial lo escribe el servidor y luego lo escribe solo el muelle, como en `Progress` (`forms.tsx:497`).
- **`slider.css`:** 1021 B. El pulgar es un `::before` dentro de una caja del ancho del carril menos el pulgar, así que `translate: calc(var(--fx-slider) * 100%)` lo lleva de punta a punta sin maquetar.
  - **Lo encontró la suite:** el nativo necesita `z-index: 1` (`slider.css:25`). El relleno y el pulgar, al tener `scale` y `translate`, se pintaban por encima y se quedaban el clic.
- **`Combobox`:**
  - la lista toma el nombre de la etiqueta de su campo (`input.labels`, `combobox.ts:40`) sin que `Field` cambie;
  - se pega al borde derecho de la ventana cuando no cabe (`combobox.ts:51`).
  - `attachCombobox` pasa a 1475 B.
- **Páginas:**
  - `docs/slider.html`: `tempo` con su texto, un CRF pequeño y uno desactivado, un botón que cambia el valor desde fuera;
  - `docs/combobox.html`: un combobox contra el borde derecho.
- **Suites:**
  - `verify-slider.mjs`: 16/16, dos veces y con `FX_CPU=4`. El arrastre va a 0 px del dedo, y pulsar y arrastrar a la vez avanza como mucho 0,067 por fotograma;
  - `verify-combobox.mjs`: 24/24.
- **La medida del peso propio** (§14.45) quita ahora de la base cualquier importación del core, no una línea concreta: la línea cambió al entrar `attachSlider`.

**Social-studio:**
- **El dominio** dice si un número es entero (`FieldInfo.integer`), con su prueba. Sus 35 pruebas pasan.
- **El editor de workflow** pinta `tempo`, `fps`, `crf` y `n` como `Slider`. `maxTokens` sigue siendo un campo de número (`reference/09-ui.md` § Números con recorrido corto).

**Auditoría (2026-11-23).**
- **Lo comprobado:**
  - todas las suites en verde;
  - `tsc` limpio en `apps/web` y en las copias;
  - md5 idénticos.
- **En vivo:** en el workflow de «Je t'explique», sin cambiar nada:
  - **Mezcla:** «Velocidad», de 0,5 a 2 en pasos de 0,05, en 1,30;
  - **Render:** FPS, de 24 a 60, en 30; CRF, de 0 a 51, en 18;
  - **Imágenes:** «Variantes por imagen», de 1 a 4, en 1;
  - **Investigación y guion:** «Máximo de tokens» sigue siendo un campo de número.
  - El botón de guardar seguía en «Sin cambios».
- **Un efecto lateral, dicho:** al pasar Prettier por `components/workflow/fields.tsx`, que ya no estaba formateado por los cambios de esta sesión, se reflowaron también tres líneas que no eran del deslizador: el `Input` de texto, el `Select` de `stepKey` y las importaciones.

### 14.47 Tercera tanda, tercera parte: `DatePicker` (2026-11-23)

Jhonny: «Perfecto, continuar», tras la propuesta de que lo siguiente fuera el selector de fecha para la agenda.

**Dónde lo pide el panel.** La agenda (`apps/web/app/(panel)/cuentas/[cuenta]/agenda/page.tsx:81-92`) se mueve semana a semana con «Semana anterior», «Esta semana» y «Semana siguiente». Para ver o planificar algo a un mes vista hacen falta cuatro clics y cuatro cargas.
- **Lo que no lo pide:** el día de una publicación (`ItemForm.tsx`) está atado a los 7 días de su semana, y un `Select` de 7 es mejor que un calendario.

Esta sección es el diseño, escrito antes que el código.

**`attachDatePicker(button, panel, options)`** (core, `@fluxus-ui/core/base`, sin framework, como `attachMenu`).
- **El calendario lo construye el core en el panel,** al abrirlo. El servidor no pinta un mes que nadie ha pedido.
- **Fechas:** como `AAAA-MM-DD`, sin horas ni zonas. Las cuentas se hacen en UTC, así que un cambio de hora no mueve un día.
- **El idioma** sale de `Intl` (`locale`, por defecto el `lang` de la página): los nombres del mes, de los días y el nombre completo de cada día para un lector de pantalla. La semana empieza en lunes (`weekStart`).
- **Dos modos:**
  - `day`: se elige un día;
  - `week`: se elige una semana entera, que se marca al pasar por encima y se devuelve como su primer día.
- **`min` y `max`:** los días fuera van desactivados.
- **Accesibilidad** (APG, «Date Picker Dialog»):
  - el panel es un `dialog` y el mes, un `grid` de `gridcell`;
  - un solo día recibe el foco (`tabindex` itinerante);
  - el elegido lleva `aria-selected`, y hoy, `aria-current="date"`;
  - el nombre del mes se anuncia al cambiar (`aria-live`).
- **Teclado:**
  - flechas: un día o una semana;
  - Inicio y Fin: principio y fin de la semana;
  - RePág y AvPág: un mes, y con Mayúsculas un año;
  - Enter o Espacio: eligen;
  - Escape: cierra y devuelve el foco al botón.
- **Abre** sobre el día elegido, o sobre hoy. Un clic fuera, o el foco que sale del panel, lo cierra.
- **Movimiento:**
  - el panel nace del botón, como la lista del `Combobox` (§14.45);
  - **al cambiar de mes, la rejilla se va por un lado y la nueva entra por el otro** (`createSwap`, `left` o `right`), y el nombre del mes se releva igual;
  - con movimiento reducido, solo opacidad.
- **La colocación,** debajo o encima y sin salirse por la derecha, pasa a `toplayer.ts` (`place`). La comparten `attachCombobox` y este.
- **Peso:** objetivo ≤ 4 kB min+gzip importado solo, porque incluye `createSwap` (`attachMenu` mide 3,51 kB).

**`DatePicker`** (cliente, `@fluxus-ui/ui/react`, en `forms.tsx` para recibir lo que da un `Field`).
- **API:**
  - `value` o `defaultValue`, con `onChange(iso)`;
  - `mode`, `min`, `max`, `locale`;
  - `name`: un `<input type="hidden">`;
  - `placeholder`;
  - `format(iso)`: el texto del botón. Por defecto, la fecha media de `Intl`; en `week`, «16 – 22 nov 2026»;
  - `labels`, los nombres de los botones de mes anterior y siguiente;
  - `size`.
- **Es un botón con el aspecto de un campo,** y su flecha gira mientras el panel está abierto.
- **Peso:** ≤ 512 B propios. `datepicker.css` ≤ 1 kB.

**En social-studio:** en la agenda, junto a las flechas de semana, un `DatePicker` en modo `week` lleva a la semana elegida (`?semana=` con su lunes), con la transición de pantalla del panel.

**Pruebas,** en `verify-datepicker.mjs`, sobre `docs/datepicker.html`:
- el servidor;
- el mes que construye: primer día, días de fuera atenuados, `min` y `max`;
- ARIA;
- todo el teclado, incluido el cambio de mes y de año;
- el relevo de mes sin salto;
- el modo semana;
- el clic fuera y el foco;
- el formulario;
- un mes de horario de verano;
- movimiento reducido;
- StrictMode;
- el peso.

**Lo construido (2026-11-23).**
- **`attachDatePicker`** (`packages/core/src/datepicker.ts:52`): 2973 B importado solo, con un objetivo de 4 kB.
- **Cambio respecto al diseño: el relevo de mes no usa `createSwap`.** Con él medía 4686 B: solo `createSwap` pesa 2,5 kB, y lo que hacía de más (un muelle para el tamaño, el texto a lo ancho) aquí no hace falta. El relevo es propio (`relay`, `datepicker.ts:89`): un mes sale y el otro entra, con la curva `standard`, y la caja toma la altura del nuevo (5 o 6 semanas).
- **El mes se va entero, como una página** (`translateX` del 100 %), y el nombre del mes, 2 em.
  - **Lo cambié por la primera captura:** con un desplazamiento de 24 px, a mitad de camino los dos meses se leían uno encima del otro.
  - **Los nombres de los días se quedan quietos:** están fuera de lo que se desliza y escondidos para un lector de pantalla, porque cada día dice su nombre completo.
- **Al abrir, el mes aparece sin relevo:** lo que llega es el panel.
- **`place`** (`toplayer.ts:38`) es ahora de los dos. `attachCombobox` la usa; su peso se mantiene.
- **Al auditar** añadí dos cosas, cada una con su prueba:
  - el panel sigue a su botón al desplazar la página (`datepicker.ts:187`);
  - Escape no se propaga (`datepicker.ts:205`), para no cerrar un `Dialog` que lo contenga.
- **`DatePicker`** (`packages/ui/src/react/forms.tsx:557`): 434 B propios.
  - El texto del botón lo da `Intl` con el mismo `locale` en el servidor y en el navegador (por defecto `en-US`), para que el texto del botón sea el mismo al hidratar.
  - En modo semana usa `formatRange`: «16–22 nov 2026».
  - El `required` de un `Field` no llega al botón.
- **`datepicker.css`:** 1021 B. Para caber:
  - el foco de los días usa el anillo del navegador;
  - el fondo de un día cambia sin transición;
  - las dos flechas son dos trazos, en vez de una flecha girada.
- **Página:** `docs/datepicker.html`, con un día con `min` y `max` y botones para cambiarlo desde fuera (a diciembre y a marzo), y una semana.
- **Suite:** `verify-datepicker.mjs`: 28/28. Cubre:
  - el servidor;
  - el mes de noviembre de 2026, que empieza en domingo: 6 semanas, 12 días de fuera;
  - `min`;
  - ARIA y foco;
  - flechas, Inicio, Fin, el paso a diciembre, RePág, y Mayúsculas+AvPág a noviembre de 2027;
  - el relevo;
  - un día desactivado que no se elige;
  - Enter, Escape, los botones de mes, el clic y el clic fuera;
  - el formulario;
  - el desplazamiento de la página;
  - el valor desde fuera;
  - marzo de 2026 con su cambio de hora: días seguidos del 23 de febrero al 5 de abril;
  - el modo semana;
  - movimiento reducido;
  - StrictMode.
- **`verify-slider.mjs` y `verify-combobox.mjs`** miden su trozo de `forms.tsx` hasta el componente siguiente, ahora que hay uno detrás.

**Social-studio:** la agenda tiene un `DatePicker` de semana junto a las flechas (`components/agenda/WeekPicker.tsx`, `reference/09-ui.md` § Ir a una semana).

**Auditoría (2026-11-23).**
- **Lo comprobado:**
  - todas las suites en verde;
  - `tsc` limpio;
  - md5 idénticos.
- **En vivo:**
  - en la agenda de OAF, el botón dice «23–29 nov 2026», y el panel marca esa semana y el día de hoy;
  - flecha de mes siguiente y clic en el 9 de diciembre: el panel lleva a `?semana=2026-12-07`, el subtítulo pasa a «Semana del 7 dic al 13 dic» y el botón a «7–13 dic 2026»;
  - sin errores en la consola al recargar, así que el servidor y el navegador escriben el mismo texto.
- **Lo que queda abierto:**
  - **La agenda no marca en el calendario las semanas que tienen publicaciones.** Haría falta pedirlas al servidor por mes.
  - **Hoy se calcula al abrir la página:** si se deja abierta pasada la medianoche, el aro de hoy sigue en el día anterior hasta que se recarga.

### 14.48 Tercera tanda, cuarta parte: `DataTable` (2026-11-23)

Jhonny: «vas», tras decirle que de la tercera tanda quedaban la tabla ordenable, el panel lateral y la paginación, y que el panel no pedía ninguno todavía.

**Dónde sirve en el panel.** «Episodios» tiene dos vistas, «Lista» (carriles por estado) y «Tablero» (`apps/web/app/(panel)/episodios/page.tsx:181-189` antes de este cambio; hoy, 236-243 con «Tabla»). Ninguna deja comparar: qué episodio costó más, cuál dura más, cuál lleva más tiempo sin moverse. Una tercera vista, «Tabla», con las columnas ordenables, es lo que una tabla resuelve.
- **El panel lateral** ya lo cubre `ListDetail` (§14.28).
- **La paginación** no tiene sitio: la lista trae como mucho 300 episodios (`lib/services/episodes.ts:74`) y una tabla de 300 filas se desplaza sin problema.

Las dos se quedan fuera de esta tanda.

Esta sección es el diseño, escrito antes que el código.

**`DataTable`** (cliente, `@fluxus-ui/ui/react`).
- **Una `<table>` de verdad,** con `caption`, `thead` y `tbody`. Si no cabe de ancho, se desplaza dentro de su caja, que se puede enfocar y tiene nombre.
- **API.** El panel la usa desde páginas de servidor, y una página de servidor no puede pasar funciones a un componente de cliente. Por eso **cada fila llega ya pintada:**
  - `columns`: `{ key, header, sortable?, align?: 'start' | 'end' }[]`;
  - `rows`: `{ key, cells: Record<columna, ReactNode>, values?: Record<columna, string | number | null> }[]`. `values` es por lo que se ordena cada columna: un número, o un texto comparado con `Intl.Collator`, de modo que «Á» va con la «A». Sin valor, la fila va al final en las dos direcciones;
  - `sort`: `{ key, dir: 'ascending' | 'descending' }`, el orden inicial;
  - `caption`. Para que solo lo lean los lectores, su contenido va en `fx-visually-hidden`;
  - `locale`, por defecto `'en'`. **Es fijo y no viene del navegador** porque servidor y navegador tienen que ordenar igual: si no, la hidratación no casa;
- **Filas que son enlaces:** una celda puede llevar un enlace `fx-table__link`, que cubre la fila entera, como en `DataRow` (§14.26).
- **Ordenar:**
  - la cabecera de una columna ordenable es un botón;
  - el primer clic ordena hacia arriba, el segundo hacia abajo;
  - `aria-sort` dice cuál está ordenada y hacia dónde, y la flecha gira.
  - **El servidor ya pinta las filas ordenadas** por `defaultSort`: sin JavaScript se ven igual, aunque no se pueden reordenar.
- **Movimiento:** al reordenar, **cada fila viaja de donde estaba a donde va** (FLIP), en vez de saltar. Lo hace una primitiva pequeña del core, **`reorder(container, change)`**: mide, aplica el cambio, vuelve a medir y mueve. Con movimiento reducido no se mueven.
- **Peso:**
  - `DataTable`: ≤ 512 B propios;
  - `reorder`: ≤ 0,5 kB importado solo, y `sortRows` con `nextSort` otro tanto;
  - `data-table.css`: ≤ 1 kB.

**En social-studio:** en «Episodios», una tercera vista, «Tabla» (`?vista=tabla`). Columnas:
- episodio, que enlaza a su ficha;
- serie;
- estado, con su insignia;
- paso actual;
- avance;
- duración;
- coste;
- última actividad.

La fila de la lista gana `costCents` y `updatedAt`.

**Pruebas,** en `verify-datatable.mjs`, sobre `docs/datatable.html`:
- el servidor: tabla, `caption`, `aria-sort` y el orden inicial, el mismo que da el navegador;
- el clic que ordena hacia arriba y hacia abajo;
- los textos con tildes;
- que las filas viajan sin salto;
- el teclado;
- el desplazamiento de lado;
- movimiento reducido;
- StrictMode;
- el peso.

**Lo construido.**

- **Core:**
  - `packages/core/src/table.ts`:
    - `sortRows(rows, sort, locale = 'en')`: los números como números y los textos con `Intl.Collator(locale, { numeric: true, sensitivity: 'base' })`. Lo que no tiene valor va al final en los dos sentidos, y los empates guardan su orden. No toca el DOM: lo usan el servidor y el navegador;
    - `nextSort(sort, key)`: el primer clic en una columna, hacia arriba; el siguiente, al revés.
  - `packages/core/src/reorder.ts`, `reorder(container, change)`:
    - mide la altura de cada hijo, corre `change`, cancela lo que aún se movía y vuelve a medir;
    - cada hijo que cambió de sitio va de donde se veía a donde está, con `translateY` por WAAPI (`gentle`, curva `standard`);
    - la primera medida es de donde se ve. Por eso una fila pillada a medio camino sigue desde ahí, sin salto;
    - lo que llega o se va no se anima.
  - Las dos van en `base.ts`.
- **`DataTable`** (`packages/ui/src/react/table.tsx`):
  - una `section` con `aria-labelledby` al `caption` y `tabIndex=0`. Un `section` con nombre ya es una región, sin `role`;
  - un `useReducer(nextSort)`;
  - el botón de la cabecera hace `reorder(tbody, () => flushSync(() => pick(key)))`. `flushSync` deja el orden nuevo en el DOM antes de pintar, y así cada fila sale de donde estaba;
  - cabeceras ordenables como `<button type="button" class="fx-table__sort">`, y `aria-sort` solo en la ordenada;
  - `data-align="end"` en la cabecera y en las celdas de esa columna;
  - se exporta desde `@fluxus-ui/ui/react`.
- **`data-table.css`:**
  - **La caja tiene `inline-size: 0; min-inline-size: 100%`:** no le da a su contenedor anchura propia y ocupa la entera. Una tabla más ancha se desplaza en su caja en vez de ensanchar la página. Lo encontró la suite: dentro de una rejilla, la tabla empujaba la columna y la página entera se desplazaba de lado;
  - **cada celda lleva su filete de arriba y su fondo,** sin `border-collapse`. Así una fila que viaja tapa a las que cruza, y nada cambia con el orden;
  - `fx-table__link` cubre la fila con un `::after`, como `DataRow`;
  - la flecha son dos lados de un cuadrado girado, `45deg` y `225deg`, con transición. Sin orden no se ve, y al pasar el ratón por encima se ve a medias.
- **Página y pruebas:**
  - `docs/datatable.html` (`build-datatable-docs.mjs`, `packages/ui/scripts/datatable-demo.tsx`);
  - `verify-datatable.mjs`, con 26 comprobaciones.

**Cambios respecto al diseño, y por qué:**
- **`createReorder` con `measure()`/`play()` pasó a ser `reorder(container, change)`.** Es más simple de usar, y deja sin estado el componente de React.
- **`empty` y `captionHidden` se quitaron** por el peso: `DataTable` pesaba 588 B.
  - Sin filas, la página pone su `EmptyState`, como ya hace «Episodios».
  - Para un `caption` que solo leen los lectores, su contenido va en `fx-visually-hidden`.
- **`align: 'start' | 'end'`** queda como se diseñó.

Medido:

| Pieza | Peso (gzip) |
|---|---|
| `DataTable` | 508 B |
| `reorder` | 489 B |
| `sortRows` + `nextSort` | 311 B |
| `data-table.css` | 1023 B |

**En social-studio:**
- **`reference/09-ui.md` § Episodios,** «La tabla», escrita antes del código.
- **`lib/services/episodes.ts`:** `rowInclude` trae el coste de los pasos y el de los recursos, y `rowOf` devuelve `costCents` (la suma, como `lib/services/catalog.ts:126`) y `updatedAt`.
- **`app/(panel)/episodios/page.tsx`:**
  - la vista «Tabla» (`?vista=tabla`), con su componente `Table`;
  - el estado se ordena por el orden de los carriles (`RANK`);
  - la fecha va con el formato de la ficha (`episodios/[id]/page.tsx:41-42`).
- **`components/episode/StatusBadgeClient.tsx`** (ver la auditoría).
- **`app/layout.tsx`** importa `data-table.css`, tras exportarla antes en el `package.json` copiado.

**Auditoría.**

1. **Un fallo encontrado en vivo y arreglado.** En `:3040`, cada clic de orden daba un «1 Issue» de Next, con «The children should not have changed if we pass in the same set».
   - **Quién lo lanza:** `installHook.js` de la extensión React DevTools, no la página.
   - **Qué lo provoca, por eliminación:**
     - Sin `flushSync` ni `reorder` seguía saliendo: un `pick(key)` a secas lo daba igual.
     - Con el estado como texto en vez de `<StatusBadge>`, desaparecía.
   - **La causa:** un componente de servidor (`StatusBadge`) dentro de una fila que el navegador reordena. DevTools lo sigue como «instancia virtual» y se pierde al moverlo.
   - **El arreglo:** `StatusBadgeClient.tsx` lo reexporta con `'use client'`. Con él, seis órdenes seguidos no dieron ningún aviso ni error en consola.
   - **La regla para quien use `DataTable` desde el servidor:** las celdas llevan elementos HTML o componentes de cliente, no componentes de servidor. No lo cubre la suite, porque la página de docs no tiene componentes de servidor ni DevTools.
2. **Comprobado en vivo** en `:3040`, con 10 episodios:
   - **el orden:** la tabla llega ordenada por última actividad y la flecha está en su columna. Por título va como en español: «GÖBEKLI» antes que «L'HOMME», y «MÉCANISME» tras «MARY». Por estado va en el orden de los carriles. Por duración se ve al revés, de 60,6 a 47,6;
   - **el viaje:** la fila seguida se ve en el mismo píxel justo tras el clic (561,3), y llega a 402,1 en 63 fotogramas, con pasos de 18 px como mucho;
   - **los filtros y las vistas:** el filtro «Esperan de ti» deja 1 fila, «Lista» conserva el filtro, y «Tabla» vuelve;
   - **el enlace:** un clic en la celda «Duración» abre la ficha;
   - **la página** no se ensancha;
   - **el resto del panel:** `/`, `/episodios` y `/episodios?vista=tablero` responden 200.
3. **La consulta de la bandeja trae ahora el coste de pasos y recursos,** que no usa. Es la misma `rowInclude`: un `select` de un entero por fila más. Si la bandeja creciera mucho, se puede separar.
4. **El orden no va en la URL,** y no sobrevive a recargar la página. Es decisión, no olvido: está escrito en `09-ui.md`, punto 4.
5. **`data-table.css` está en 1023 B,** a 1 B del límite, igual que `FileDrop` está en sus 512. Cualquier regla más obliga a quitar otra.
6. **`page.tsx` no estaba formateado con prettier antes de tocarlo,** así que no se le pasó. `episodes.ts` sí lo estaba, y se le pasó.
7. **El panel lateral y la paginación siguen fuera,** por lo dicho arriba.


### 14.49 `DatePicker` con fechas marcadas (2026-11-27)

Jhonny: «los botones primarios deben ser planos, puedes continuar». Esto responde a lo que quedaba abierto de §14.47: el calendario de la agenda no dice qué semanas tienen algo.

Lo de los primarios es del panel, no de Fluxus. Fluxus ya pinta el primario plano con `--fx-button-bg`, y el degradado lo ponía `globals.css` del panel. Ver `reference/09-ui.md` § Tokens visuales.

Esta sección es el diseño, escrito antes que el código.

**`marks`** (core y React): las fechas que tienen algo, en formato YYYY-MM-DD.
- **En modo día:** su número va subrayado.
- **En modo semana:** van subrayados los siete días de una semana que tenga alguna de esas fechas. La línea corre bajo la semana entera, que es lo que se elige.
- **Para un lector de pantalla:** el nombre de cada día marcado acaba con `labels.marked`, por ejemplo «lunes, 7 de diciembre de 2026, con publicaciones previstas». Sin ese texto, la marca solo se ve.
- **Si cambian con el panel abierto,** `handle.mark(dates)` lo repinta. React lo llama cuando cambian.
- **Cómo se pinta:** un subrayado de 2 px, del color del texto, de modo que se sigue viendo en el día elegido.
- **Peso:**
  - `datepicker.css` no pasa de 1 kB, quitando lo que sobre;
  - `DatePicker` no pasa de 512 B propios.

**Pruebas,** en `verify-datepicker.mjs`:
- los días marcados en modo día;
- la semana entera en modo semana;
- el nombre para el lector de pantalla;
- `mark()` con el panel abierto;
- los pesos.

**Lo construido.**

- **Core** (`datepicker.ts`):
  - la opción `marks`, y `labels.marked`;
  - `handle.mark(dates)`: repinta el mes si el panel está abierto. Si el foco estaba dentro, se queda en el mismo día;
  - en modo semana, una fila va marcada si tiene alguno de sus siete días en `marks`. Entonces se marcan los siete.
- **React:** `DatePicker` gana `marks`. Un efecto llama a `mark()` cuando cambia la lista, comparando por su contenido (`marks?.join()`), no por la identidad del array.
- **`datepicker.css`:** la regla nueva es `.fx-date__day[data-marked] { text-decoration: underline 2px }`. Para caber en 1 kB quité tres cosas que no cambian lo que se ve:
  - `text-align: start` del campo: el texto va en un hijo de un flex, que ya se ajusta a su contenido;
  - `top center` pasa a ser `top`, que es lo mismo;
  - la transición del panel en forma corta, con `allow-discrete` para todas sus propiedades: a `opacity` y `scale` no les cambia nada.
  - Además, el subrayado va con su separación por defecto, sin `text-underline-offset`.
- **Página y pruebas:**
  - en `docs/datepicker.html`, el día lleva marcados el 25 de noviembre y el 2 de diciembre, y la semana, el 18 de noviembre y el 7 de diciembre;
  - `window.setMarks` cambia las marcas con el panel abierto;
  - `verify-datepicker.mjs` tiene cuatro comprobaciones nuevas (`marks.*`) y pasa 32/32.

Medido:

| Pieza | Peso (gzip) | Antes |
|---|---|---|
| `DatePicker` | 457 B propios | 434 B |
| `attachDatePicker` | 3064 B | 2973 B |
| `datepicker.css` | 1022 B | 1021 B |

**En social-studio:**
- **`app/globals.css`:**
  - `--fx-button-bg: var(--accent)`: el primario, plano;
  - `--fx-accent-hover`: la mezcla de `--accent` y `--accent-2`. Antes era `--accent-2` entero.
- **`lib/services/agenda.ts` (`getAgenda`):** una segunda consulta, en paralelo con la de la semana, trae `busyWeeks`. Son los lunes de las semanas de la cuenta que tienen alguna publicación no rechazada.
- **`components/agenda/WeekPicker.tsx`:** pasa `marks` y la etiqueta «con publicaciones previstas».
- **`reference/09-ui.md`:**
  - § Tokens visuales: el primario plano;
  - § Ir a una semana: el punto 5.

**Auditoría.**

1. **El degradado del primario contradecía la referencia.** La tabla de `09-ui.md` § Tokens visuales ya decía «plano en la acción principal; el degradado solo en el logo», y `globals.css` le daba el degradado a `--fx-button-bg`. `git blame` no dice quién lo metió, porque el fichero entero está sin commitear. No lo atribuyo.
2. **Comprobado en vivo** en `:3040`, en la agenda de OAF:
   - **el primario:** «Generar la agenda» tiene `background-image: none` y el color `rgb(255, 198, 41)`, la yema. Con el ratón encima se ve la yema más honda. No lo pulsé: es un paso de pago;
   - **el calendario:** en noviembre van subrayados del 9 al 15. Esa semana tiene tres publicaciones de prueba. El día dice «lunes, 9 de noviembre de 2026, con publicaciones previstas». Octubre y septiembre no tienen nada;
   - **la consola:** sin errores.
3. **Lo que queda del degradado, fuera de esta petición:**
   - el logo (`.ui-icon`), como manda la referencia;
   - **`.ui-progress`** (`globals.css:452`), la barra de avance. La referencia dice que las barras de avance son grises, y en la lista, el tablero y el detalle se pisa a gris. Donde no se pisa, sigue en degradado. No lo he tocado porque la petición era de botones.
4. **En modo semana, el subrayado son siete rayas, una bajo cada número,** no una línea continua. Se lee como «esta semana», y no gasta bytes que no hay.
5. **La consulta de semanas no tiene límite.** Una cuenta con años de agenda traería cientos de fechas. Hoy son unas pocas.

## 15. Fluxus para React Native (`@fluxus-ui/native`)

### 15.1 La reunión: decisiones antes del código (2026-11-27)

Jhonny: «puedes seguir tu versión de prompt, planear y ejecutar auditando al final de cada fase. La primera app será la de Colombia Estudia».

Siete perfiles: arquitectura, React Native, design system, movimiento, accesibilidad, rendimiento, y QA y publicación. Cada decisión lleva su evidencia; donde no la hay, se dice.

**La evidencia de partida.**

- **Colombia Estudia no tiene app móvil, y lo decidió así.**
  - «Sin app móvil: PWA responsive» (`colombia-estudia/PRODUCT_DECISIONS.md:8-12`, del 2026-09-09).
  - «app móvil» está en la lista «Fuera del MVP, explícitamente» (`PRODUCT_DECISIONS.md:137-141`).
  - «Sin `apps/mobile`» (`ROADMAP.md:41`). En `apps/` solo hay `web`.
  - Su web va con Next 15.5, React 18.3, Radix y Tailwind con tokens propios (`apps/web/package.json:32-69`, `packages/design-tokens`).
- **La app móvil que sí existe es la de don-pepo,** de la que Colombia Estudia hereda la doctrina (`colombia-estudia/CLAUDE.md`): Expo ~57.0.26, React Native 0.86.3, React 19.2.3, Reanimated ~4.5.1, worklets 0.10.1, gesture-handler ~2.32, Skia 2.6.2 y react-native-svg 15.15.4 (`food-save/apps/mobile/package.json:36-75`).
- **Lo último publicado,** leído de npm el 2026-11-27: `react-native` 0.88.1, `expo` 58.1.0, `react-native-reanimated` 4.8.0 (pide React Native 0.87 a 0.89 y worklets 0.14.x), `react-native-builder-bob` 0.44.1.
- **De Fluxus:**
  - los tokens son un JSON en formato DTCG (`packages/ui/tokens/base.tokens.json:2`), con contrato y validador (`packages/ui/src/theme/contract.ts:16`, `engine.ts:341`). `describeTokens` ya resuelve cada token, y cada color a `#rrggbb` en claro y en oscuro (`engine.ts:40-49`, `:540`);
  - hoy solo se genera CSS (`packages/ui/scripts/build-tokens.mjs:25`);
  - el core vive en el DOM. Contando usos del DOM por fichero, `cells.ts` tiene 149 en 2913 líneas. Tres ficheros no tienen ninguno: `liquid.ts` (la geometría de la membrana, 216 líneas), `table.ts` y `tokens.ts`, salvo su consulta de movimiento reducido.

**Del ecosistema.** Lo que se toma y lo que no, con su fuente:

| Librería o pieza | Qué hace | Qué se toma | Qué no |
|---|---|---|---|
| Reanimated 4 | Animaciones fuera del hilo de JavaScript; exige la New Architecture. Desde la 4.8, las transiciones de elemento compartido vienen activas en iOS y Android | Es el motor: muelles, entradas y salidas, y más adelante el elemento compartido | Sus transiciones CSS para el fondo y la sombra: en iOS aún van tras una bandera (4.5) |
| React Native Paper | Tema claro y oscuro que se extiende; objetivos táctiles de 48 dp y etiquetas para lectores | El listón de accesibilidad | El aspecto fijo de Material, y su peso si no se recorta |
| gluestack-ui v3 | Componentes sin estilo que se copian al repo, con NativeWind | La idea de piezas sueltas | Copiar y pegar: dos apps tendrían dos copias. Y NativeWind como requisito |
| Tamagui | Compilador que extrae estilos | Nada | El compilador: montaje complejo para ocho componentes |
| builder-bob | Empaqueta librerías: ESM, tipos con `tsc`, `exports` | La forma de publicar | No hace falta hasta publicar |

React Native Reusables y HeroUI Native no salían en las fuentes leídas: sin evidencia, no se opina de ellas.

Fuentes:
- Expo SDK 57 (2026-06-30) y SDK 58 (2026-10-15): `expo.dev/changelog/sdk-57`, `expo.dev/changelog/sdk-58`.
- Reanimated 4, estable (2025-07-23), 4.5.0 (2026-06-23) y 4.6.0 (2026-08-21): `swmansion.com/blog/reanimated-4-stable-release-…`, `swmansion.com/changelog/reanimated-4-5-0`, `…/reanimated-4-6-0`.
- Elemento compartido: `docs.swmansion.com/react-native-reanimated/docs/shared-element-transitions/overview`.
- Comparativa de librerías: `blog.logrocket.com/best-react-native-ui-component-libraries` (modificada el 2026-03-27).
- builder-bob: `oss.callstack.com/react-native-builder-bob/esm`.

**Decisión 1. El primer consumidor es una app que todavía no existe.**
- Crear `apps/mobile` en Colombia Estudia revierte una decisión escrita. Eso lo decide Jhonny con una entrada nueva en `PRODUCT_DECISIONS.md`: aquí no se crea.
- Mientras tanto, el paquete se construye y se prueba en el repo de Fluxus, y se ve en una app de ejemplo.
- **Versiones objetivo:** las de hoy, porque la app nace nueva: Expo 58 y React Native 0.88, con el Reanimated que fija Expo 58, que es el 4.7.1. **Corregido en la fase 2 (§15.3):** aquí ponía Reanimated 4.8, que es lo último en npm pero no lo que instala Expo 58.
- **Mínimo admitido:** React Native 0.86 y Reanimated 4.5, para que don-pepo también pueda usarlo. Esa combinación no se prueba en esta fase: es inferencia.
- *Descartado:* fijar las versiones de don-pepo. Ataría una app nueva a un SDK de hace cinco meses.

**Decisión 2. Qué se comparte con la web.**

| | Compartido | Propio de cada plataforma |
|---|---|---|
| Tokens | La fuente JSON, el contrato y el validador (contraste, objetivo táctil de 44, tamaños mínimos) | La salida: CSS en web; un objeto de TypeScript en nativo |
| Temas | Un tema es el mismo fichero para las dos | Cómo llega: cascada CSS en web; contexto de React en nativo |
| Movimiento | Los nombres, las duraciones y los muelles (`core/src/tokens.ts:13-42`) | El motor: WAAPI y `rAF` en web; Reanimated en nativo |
| Componentes | El nombre y las props que significan lo mismo: `variant`, `size`, `tone`, `label`, `hint`, `error` | La implementación entera |
| Lógica pura | `sortRows`, la geometría de `liquid.ts` | Todo lo que toca el DOM |

- *Descartado:* una sola base de código con `react-native-web`. La web de Fluxus pesa 512 B por componente y manda componentes de servidor sin JavaScript; eso se perdería.

**Decisión 3. El motor, y qué queda de la identidad de Fluxus.**
- **Las células no se pueden portar.** El motor posiciona en absoluto nodos del DOM midiendo con `getBoundingClientRect`, y dibuja la membrana en un SVG tras ellos. No hay traducción directa.
- **Lo que sí llega a nativo, por orden:**
  1. **Nada salta:** todo entra y sale con las animaciones de layout de Reanimated, y lo pulsado responde con el muelle `snappy`.
  2. **Una fila que se convierte en la cabecera de su pantalla:** el elemento compartido de Reanimated 4.8. Es el equivalente a las transiciones entre pantallas de §9.
  3. **La mitosis,** como experimento aparte: Skia dibujando los trazados de `liquid.ts`, que es geometría pura.
- **Sin evidencia:** que la mitosis se vea bien a 60 fps en un Android modesto. Nadie lo ha medido; por eso va al final y como experimento.
- *Descartado:* escribir un motor de muelles propio sobre el hilo de JavaScript reutilizando `spring.ts`. Reanimated ya lo hace fuera de ese hilo.

**Decisión 4. Estilos y temas.**
- **`StyleSheet` y un tema que llega por contexto** (`ThemeProvider`, `useTheme`). El tema sigue el modo del sistema, y se puede fijar.
- **Los colores llegan ya convertidos:** React Native no pinta `oklch` ni `light-dark()`. El generador da `#rrggbb` por modo, con lo que `describeTokens` ya calcula.
- **Las medidas llegan en puntos:** `1rem` son 16.
- **El tamaño de letra del sistema se respeta:** el texto escala, y ningún control fija su alto, solo su alto mínimo.
- **No se reutiliza el motor de temas de don-pepo.** Es privado de ese repo, y tiene otro contrato y 623 líneas de recetas propias (`food-save/packages/theme-engine/src/recipes.ts`). Se toma su idea: el estilo de un componente es una función pura del tema y de sus variantes.
- *Descartado:* NativeWind, Unistyles o un compilador. Son una dependencia y un paso de montaje más para quien instale el paquete.

**Decisión 5. Dónde vive y cómo se distribuye.**
- `packages/native` en el monorepo de Fluxus, con el nombre `@fluxus-ui/native`.
- Dependencias de quien lo use (`peerDependencies`): `react`, `react-native`, `react-native-reanimated` y `react-native-worklets`. Nada más en el catálogo mínimo.
- Solo JavaScript, sin código nativo propio.
- Se publica con builder-bob cuando se publique la web: la cuenta y el nombre siguen pendientes (hoja de ruta, «Pendiente de v0.12»).

**Decisión 6. Catálogo mínimo: ocho piezas.** Salen de los átomos que la web de Colombia Estudia ya usa (`apps/web/components/atoms`: `alert`, `badge`, `button`, `card`, `form-field`, `input`, `progress-bar`…).

| # | Pieza | Para qué |
|---|---|---|
| 1 | `ThemeProvider`, `useTheme` | El tema y el modo |
| 2 | `Text` | Los seis papeles tipográficos |
| 3 | `Button` | Variantes y tamaños de la web, con el muelle al pulsar |
| 4 | `TextField` | Etiqueta, ayuda y error, como `Field` + `Input` |
| 5 | `Card` | La superficie; pulsable si lleva a algún sitio |
| 6 | `Badge` | Estados |
| 7 | `Progress` | El avance de una lección o un curso |
| 8 | `Message` | Avisos y errores |

**Decisión 7. Estándar de cada componente.**
1. Su estilo es una función pura del tema y de sus variantes.
2. Ningún color ni medida escritos a mano: solo tokens.
3. Lo que se pulsa mide 44 puntos como mínimo, tiene `accessibilityRole`, y dice su estado (`disabled`, `busy`, `selected`).
4. El texto escala con el sistema. Nada se recorta al 200 %.
5. Con movimiento reducido, el cambio es inmediato.
6. Lo que se anima corre fuera del hilo de JavaScript.
7. Acepta `style` y `testID`, y reenvía su `ref`.
8. Tiene pruebas: lo que pinta, su accesibilidad y sus estados.

**Decisión 8. Pruebas y lo que no se puede probar desde aquí.**
- **En cada fase:** tipos, y Jest con React Native Testing Library.
- **El tema:** el mismo validador de contraste de la web, al generar.
- **En un dispositivo de verdad, por Jhonny:** la fluidez, VoiceOver y TalkBack, la letra al 200 % y el movimiento reducido. Jest no ejecuta código nativo ni pinta píxeles: lo que pase una prueba de Jest no demuestra cómo se ve.

**Plan por fases.**

| Fase | Qué | Hecho cuando |
|---|---|---|
| 1 | Cimientos: tokens para nativo, el paquete, el tema, el movimiento, `Text` y `Button` | Tipos y Jest pasan; el tema generado tiene los mismos colores que `describeTokens`; las suites de la web siguen en verde |
| 2 | El resto del catálogo mínimo y una app de ejemplo con Expo | Cada pieza cumple el estándar; Jhonny la ve en su teléfono |
| 3 | Tema ALBA y adopción en `apps/mobile` de Colombia Estudia | Requiere la decisión de producto |
| 4 | Entradas, salidas y elemento compartido entre pantallas | Medido en dispositivo |
| 5 | La mitosis con Skia, como experimento | Medido en un Android modesto, o descartado |

**Riesgos.**
1. **Nada de esto se ha visto en un teléfono.** Es el riesgo mayor, y dura hasta la fase 2.
2. **Dos plataformas, un mantenedor.** Cada componente nuevo de la web abre la pregunta de si va también a nativo. La regla: nativo solo crece cuando una app lo pide.
3. **El ritmo de React Native:** dos versiones de Expo en cinco meses. El mínimo admitido habrá que subirlo a menudo.
4. **La identidad:** sin células, la versión nativa se parece más a otras librerías. Lo que la distingue queda para las fases 4 y 5, que son las inciertas.

### 15.2 Fase 1: cimientos (2026-11-27)

**Lo construido.**

- **Los tokens para nativo, desde la misma fuente:**
  - `packages/ui/src/theme/native.ts`, `tokensToNative(base, theme?)`. Parte de `describeTokens`, así que no hay una segunda lectura de los tokens que pueda divergir de la web;
  - los colores salen como `#rrggbb` por modo. Los dos que llevan transparencia (`surface.overlay`, `shadow.tint`) salen como `#rrggbbaa`;
  - las medidas salen en puntos: `rem` por 16, y `px` tal cual. Otra unidad para el build con un error;
  - los pesos salen como texto (`'500'`), que es lo que pide React Native;
  - **fuera, por ahora:** las familias de letra (los componentes usan la del sistema) y las sombras;
  - `packages/ui/scripts/build-native-tokens.mjs` valida cada tema con el validador de la web y escribe `packages/native/src/generated/tokens.ts`: los temas `base` y `oaf`, los tipos con el nombre de cada token, y los tokens de movimiento leídos del core. Las curvas pasan de `cubic-bezier(…)` a sus cuatro números.
- **El paquete `packages/native` (`@fluxus-ui/native` 0.1.0):**
  - `theme.tsx`: `ThemeProvider` y `useTheme`. Sigue el modo del sistema o el que se le fije. Sin proveedor, `useTheme` falla con un mensaje que dice qué falta;
  - `motion.ts`: `spring(to, preset)` y `timing(to, duración, curva)` sobre Reanimated, con los mismos nombres que la web. Con movimiento reducido en el sistema, el valor llega de golpe (`ReduceMotion.System`);
  - `Text.tsx`: las seis variantes de la escala tipográfica y seis tonos. Un título es cabecera para el lector de pantalla;
  - `Button.tsx`: las cuatro variantes y los tres tamaños de la web. Pulsado, cede a 0,97 con el muelle `snappy`, como `core/src/press.ts:41`. `busy` enseña un indicador y no admite pulsaciones.
- **Pruebas:**
  - `packages/native/__tests__/native.test.tsx`: 10 pruebas con Jest y React Native Testing Library;
  - `verify-native.mjs`: 14 comprobaciones. Entra en la pasada de todas las suites.

**Cambios respecto al diseño, y por qué:**
- **La prop de `Text` se llama `variant`, no `role`.** React Native ya tiene una prop `role`, la de ARIA, y los tipos chocaban.
- **El paquete no depende de `@fluxus-ui/core` al ejecutarse.** Metro no descarta el código que no se usa, así que importar el core metería en la app todo su código del DOM. Los tokens de movimiento se copian al generar, y la fuente sigue siendo `core/src/tokens.ts`.

**Versiones con las que se probó:** React Native 0.88.1, React 19.3.1, Reanimated 4.8.0, worklets 0.14.0, Jest 29.7 y React Native Testing Library 14.1.

**Auditoría.**

1. **Nada de esto se ha visto en un teléfono.** Jest no ejecuta código nativo ni pinta. Lo comprobado es:
   - que los estilos salen de los tokens;
   - que los atributos de accesibilidad están;
   - que la lógica de pulsar funciona;
   - que el muelle pasa por valores intermedios en el simulador de Reanimated para Jest.

   Cómo se ve, la fluidez y los lectores de pantalla quedan para la fase 2.
2. **Los colores son los de la web:** los 66 colores de cada tema, en los dos modos, coinciden con `describeTokens` (`verify-native`, `tokens.everyColorIsTheOneOfTheWeb`).
3. **La web no cambia:** `css/styles.css` tiene el mismo md5 que antes de esta fase (`22eca840…`).
4. **El objetivo táctil:** un botón pequeño mide 28 puntos y amplía su zona con `hitSlop` hasta 44. `hitSlop` no agranda lo que se ve, y dos botones pequeños pegados solaparían sus zonas. Es la misma solución que en la web, con el mismo límite.
5. **El alto del botón es un mínimo,** para que crezca con la letra del sistema. Con la letra al 200 % no está visto: Jest no maqueta.
6. **El mínimo admitido no está probado.** `peerDependencies` dice React Native 0.86 y Reanimated 4.5, para don-pepo. Solo se probó con 0.88 y 4.8.
7. **Sin anillo de foco.** Con un teclado o un mando conectados, el botón no enseña dónde está el foco. La web sí. Queda abierto.
8. **Sin vibración al pulsar.** Haría falta `expo-haptics` u otra dependencia: se decide cuando una app lo pida.
9. **La unidad sin puntos se rechaza, pero el mensaje es pobre:** el motor de tokens ya la deja vacía antes, y el error dice `""` en vez de la unidad.
10. **La app de Colombia Estudia sigue sin existir** (decisión 1). Esta fase no ha tocado ese repo.

### 15.3 Fase 2: el catálogo mínimo y la app de ejemplo (2026-11-27)

Jhonny: «sí, la aplicación se va a hacer justo después de tener este paquete, puedes comenzar si prefieres o darme los prompts para agregarlos en el chat específico de ALBA». La decisión 1 queda resuelta: Colombia Estudia tendrá app móvil. La entrada en su `PRODUCT_DECISIONS.md` y la app se hacen en su chat, con un prompt.

**Lo construido.**

- **Las cinco piezas que faltaban** (`packages/native/src`):
  - `TextField`: etiqueta, ayuda y error. El lector de pantalla oye las tres con el campo. Mide 44 puntos como mínimo. El foco se enseña en un segundo filete que siempre está, transparente, para que nada se mueva al aparecer;
  - `Card`: una vista normal, o un botón entero si lleva `onPress`;
  - `Badge`: seis tonos, y el aspecto `dot`;
  - `Progress`: la barra viaja a su valor nuevo con el muelle `smooth`, y dice su valor al lector de pantalla;
  - `Message`: cuatro tonos. El de peligro es una alerta que se anuncia al momento; los demás esperan su turno.
  - `usePress`, el muelle al pulsar, compartido por `Button` y `Card`.
- **El tema propio de una app:** `build-native-tokens.mjs --theme su.tokens.json --out su-tema.ts` valida el tema con el validador de la web y escribe un fichero para `<ThemeProvider theme>`. El tema no tiene que vivir en Fluxus.
- **La app de ejemplo** (`examples/native`, Expo 58):
  - una pantalla con las ocho piezas, tres temas (`alba`, `base`, `oaf`) y los dos modos;
  - **el tema `alba` es un ejemplo:** el azul del manual de marca, `#0047BA`, en claro, y `#8FB6F0` en oscuro, los dos de `colombia-estudia/packages/design-tokens/src/values/light.ts` y `dark.ts`. Pasa el validador de contraste. El tema de verdad se hace en Colombia Estudia contra su propio contrato;
  - `metro.config.js` hace que React, React Native, Reanimated y worklets se resuelvan siempre desde la app. En el monorepo, `@fluxus-ui/native` tiene sus propias copias para sus pruebas, y una app con dos copias de React falla.
- **Pruebas:** 18 de Jest, y `verify-native.mjs` con 16 comprobaciones.

**Auditoría.**

1. **Me equivoqué en §15.1 con la versión de Reanimated, y lo propagué al informe de la fase 1.** Puse como objetivo Reanimated 4.8, que es lo último en npm. Expo 58 fija el 4.7.1, con worklets 0.13.0 (`node_modules/expo/bundledNativeModules.json`). Consecuencias:
   - la app de ejemplo usa lo que fija Expo;
   - **el elemento compartido, en el 4.7, va tras una bandera experimental:** activo por defecto solo desde el 4.8. La fase 4 depende de eso, o de que Expo suba de versión;
   - Jest corre con el 4.8.0. Con el 4.7.1, el montaje de Reanimated para Jest falla en este entorno (`window.matchMedia`, y luego `document`), así que no hay pruebas de Jest con la versión que llevará la app. Lo que sí hay con el 4.7.1 es el empaquetado de abajo.
2. **Dos fallos de accesibilidad encontrados y arreglados antes de entregar:**
   - **`Progress` no era un elemento para el lector de pantalla:** una vista con papel pero sin `accessible`. Lo encontró la prueba.
   - **Una `Card` sin `onPress` era un `Pressable` desactivado.** Un `Pressable` es un solo elemento accesible, y lo que lleva dentro quedaba como un bloque desactivado: el formulario de dentro no se podía alcanzar pieza a pieza. Lo encontré al abrir la app en el navegador. Ahora es una vista normal.
3. **La app de ejemplo empaqueta.** `expo export` da un paquete para web y otro para iOS, sin errores, con Expo 58.1.0, React Native 0.88.1 y Reanimated 4.7.1. El de iOS no se ha ejecutado.
4. **Visto en un navegador, no en un teléfono.** La versión web del ejemplo, abierta con Chromium a 390 puntos de ancho:
   - pinta el tema `alba` en claro y en oscuro;
   - enseña el error del correo;
   - la tarjeta avanza la barra de 3 a 6 lecciones;
   - el tema `oaf` pone el primario en `rgb(255, 198, 41)`;
   - la consola no da errores, así que hay una sola copia de React.

   Es `react-native-web`, que no es un objetivo del paquete: sirve para ver la maqueta, no la fluidez, ni los lectores de pantalla, ni el teclado del teléfono.
5. **En el navegador, la barra de avance no dice su valor** (`aria-valuenow` vacío): `react-native-web` no traduce `accessibilityValue`. En nativo es la API documentada. No se arregla, porque la web no es objetivo.
6. **`babel-preset-expo` ya añade el plugin de worklets:** el paquete web lleva 470 funciones marcadas como worklet sin configurarlo a mano. El README lo dice.
7. **Las suites de la web no se han vuelto a pasar en esta fase.** No cambió ningún fuente de la web desde la pasada completa de la fase 1: solo el guion de tokens nativos, el paquete nativo y el ejemplo. `verify-native` sí: 16/16.
8. **`expo install --check` no se pudo ejecutar aquí:** pide un servidor al que este entorno no llega. Las versiones se alinearon a mano con la lista que trae Expo.
9. **Siguen abiertos de la fase 1:** el anillo de foco del botón, la vibración, las familias de letra y las sombras.

### 15.4 Fase 4, primera parte: nada salta, la letra de la app y el foco (2026-11-27)

Jhonny: «puedes continuar ya verifiqué el ejemplo». No dijo en qué dispositivo ni qué miró: consta que lo verificó, y nada más.

La fase 3 (el tema de ALBA y `apps/mobile`) va en el chat de Colombia Estudia. Aquí sigue lo que le hace falta a esa app y lo que quedó abierto.

**Lo construido.**

- **Lo que llega, se va y se mueve** (`packages/native/src/presence.tsx`), con los valores de la web (`core/src/stagger.ts`):
  - `enter(index)`: aparece subiendo 12 puntos, en 250 ms con la curva `decelerate`. El enésimo de un grupo espera 70 ms más;
  - `exit()`: se desvanece en 150 ms con la curva `accelerate`;
  - `shift()`: lo que se queda se desliza a su sitio nuevo con el muelle `smooth`;
  - `presence(index)` da las tres props para cualquier `Animated.View`, y `Appear` es una vista que ya las lleva;
  - con movimiento reducido en el sistema, las tres son inmediatas.
- **Dónde lo usan ya las piezas:**
  - en `TextField`, el error entra en el sitio de la ayuda, y la ayuda sale;
  - en `Button`, el indicador de `busy` entra y sale, y la etiqueta le hace sitio deslizándose.
- **La letra propia de la app:** `<ThemeProvider fonts={{ regular, medium, bold }}>`, con los nombres que la app cargó.
  - Si hay cara para un peso, el texto lleva esa familia y ningún `fontWeight`: Android volvería a engordarla.
  - Si no la hay, lleva la regular y el peso.
  - Lo pide Colombia Estudia: su letra es Atkinson Hyperlegible Next (`colombia-estudia/reference/03-ui/tokens.md:63`).
- **El anillo de foco del botón:** con teclado o mando, un contorno de `focus.width` separado `focus.offset`, del color `focus.ring`. Va con `outline`, fuera de la caja, así que nada se mueve.
- **`Text` gana `weight`,** y `Badge` deja de fijar su peso a mano: con letra propia habría salido mal.
- **La app de ejemplo:** botones para añadir y quitar una lección, y lo de debajo en un `Appear`.
- **Pruebas:** 24 de Jest, y `verify-native.mjs` con 16 comprobaciones.

**Cambio respecto a la web:** la salida solo desvanece. En la web, además baja 10 px. Reanimated no deja fijar esa distancia en sus salidas hechas, y una salida a medida no la habría podido comprobar aquí.

**Auditoría.**

1. **No he visto ninguna de estas animaciones.** Es lo más importante de esta fase y no tiene prueba visual:
   - Jest comprueba los valores con que se construyen (duración, espera, distancia, muelle), no que se vean;
   - **en el navegador van apagadas.** Con ellas, el lado web de Reanimated 4.7.1 deja cada vista clavada donde nació (`position: absolute` desde la carga): una lección nueva caía encima de otra y lo de debajo no bajaba. Lo vi al medirlo. `presence()` devuelve vacío en web, y con eso la maqueta vuelve a estar bien: la lección nueva queda en 813 y lo de debajo baja a 891;
   - que en iOS y Android funcionen es inferencia: son las animaciones de layout normales de Reanimated.

   Hay que mirarlo en el teléfono: añadir y quitar lecciones, el error del correo, y «Entrar» con un correo válido.
2. **El anillo de foco tampoco está visto.** `outline` está en los tipos de React Native 0.88 (`Libraries/StyleSheet/StyleSheetTypes.js:873-876`); cómo se pinta con un teclado conectado, no lo sé.
3. **La app de ejemplo empaqueta** para web e iOS con Expo 58 tras los cambios, y en el navegador no da errores.
4. **Las suites de la web no se han vuelto a pasar:** en esta fase no cambió ningún fuente de la web ni del core.
5. **El elemento compartido entre pantallas sigue sin hacerse.** En Reanimated 4.7.1, el que fija Expo 58, va tras una bandera experimental. Se hace cuando Expo traiga el 4.8, o si Jhonny quiere activar la bandera sabiendo que es experimental.
6. **Las sombras siguen fuera:** ninguna pieza del catálogo flota. Entran con la primera que lo haga.
7. **La vibración al pulsar sigue fuera:** pide otra dependencia.
8. **El motor de tokens solo lee colores en OKLCH.** Un tema que quiera clavar un hex de marca tiene que convertirlo antes. Para eso hay un guion nuevo, `packages/ui/scripts/hex-to-oklch.mjs`: da los componentes de cada hex y comprueba que el motor vuelve a pintar el mismo hex. Probado con 13 colores de ALBA (`values/light.ts` y `dark.ts`): los 13 vuelven exactos. Que el motor acepte hex directamente queda para cuando se toque el motor.
9. **Un tema no puede añadir tokens propios.** El fichero generado se comprueba contra `ThemeTokens`, que no admite claves de más. Colombia Estudia tiene tres sin equivalente (`surface.note`, `status.locked`, `brand.yellow`). Queda por decidir.

### 15.5 Catálogo competitivo: las prácticas de hoy y la tanda 1 (2026-11-27)

Jhonny pidió que el paquete incluya lo necesario para ser un paquete de interfaz de React Native competitivo, y aprobó la propuesta de tres tandas: «excelente, hagámoslo así, antes de empezar, quiero que investigues las mejores prácticas modernas a hoy que puedas tomar en cuenta, luego puedes comenzar adaptando lo que encontraste y que vale la pena».

Esto sustituye la regla de §15.1 (riesgo 2), «nativo solo crece cuando una app lo pide». La regla nueva: primero lo que pide ALBA, después el resto de lo que tienen las librerías comparadas.

**La comparación de catálogos.** Tres librerías leídas el 2026-11-27: gluestack-ui v5 (47 entradas), HeroUI Native 1.1.1 (39) y Tamagui (42). Las tres traen 18 piezas en común, y el paquete tenía 3 de ellas. React Native Paper y React Native Reusables no se pudieron leer. Fuentes: `gluestack.io/llms.txt`, `heroui.com/native/llms.txt`, `tamagui.dev/ui/intro`.

**Las prácticas de hoy: qué se adopta y qué no.** Leídas el 2026-11-27 en la documentación de Reanimated, Expo y React Native.

| Práctica | Fuente | Qué se hace |
|---|---|---|
| Animar `transform`, `opacity` y colores, no `width`, `margin` ni `top`: lo segundo recalcula el layout en cada fotograma | Reanimated, guía de rendimiento | **Se adopta.** `Progress` animaba `width`: pasa a `translateX`. Regla nueva del estándar |
| No leer `.value` de un valor compartido en el hilo de JavaScript | Reanimated, guía de rendimiento | **Se adopta** como regla. El código ya la cumplía: solo escribe |
| Unos 100 componentes animados como mucho en un Android modesto, 500 en iOS | Reanimated, guía de rendimiento | **Se adopta.** Las filas de una lista (`ListItem`) no llevan ningún componente animado. `Appear` es para grupos cortos, y `presence()` deja de crear objetos en cada render |
| El compilador de React solo compila el código de la app, no las dependencias | Expo, guía del compilador | **Se adopta:** el paquete no cuenta con él. Donde importa, la memoria se pone a mano (el valor del tema) |
| `SafeAreaView` de `react-native-safe-area-context`, mejor que el hook: es nativo y no parpadea al girar | Expo, safe-area-context (SDK 58) | **Se adopta** en `Screen` |
| Props lógicas (`paddingInline`, `marginInlineStart`, `start`, `end`): siguen la dirección del idioma | React Native, Layout Props | **Se adopta** en las piezas nuevas: nada de `left` ni `right` |
| `role` y `aria-*`, alineados con la web. `role` gana a `accessibilityRole` | React Native, Accessibility | **Se adopta en las piezas nuevas,** y en `Progress`, donde arregla el valor que no se leía en el navegador (§15.3, auditoría 5). Las otras siete siguen con `accessibility*`: es deuda, anotada |
| `aria-live` y `accessibilityLiveRegion` solo existen en Android | React Native, Accessibility | **Se adopta:** en iOS, `Toast` y `Message` anuncian con `AccessibilityInfo.announceForAccessibility`. `Message` solo avisaba en Android |
| VoiceOver no admite un elemento accesible dentro de otro | React Native, Accessibility | Ya se seguía en `Card`. `ListItem` hace lo mismo |
| Transiciones CSS de Reanimated 4 para cambios de estado: se declaran y corren fuera del hilo de JavaScript | Reanimated, CSS transitions | **No todavía.** Su página no dice qué hacen con el movimiento reducido, y con Jest no las he podido probar. Se revisa en la tanda 2, con `Switch` |
| `react-native-keyboard-controller`, que Expo 58 incluye | Expo, keyboard-controller | **No se adopta como dependencia.** `Screen` usa lo que trae React Native; la app que quiera más envuelve su pantalla |

Fuentes:
- `docs.swmansion.com/react-native-reanimated/docs/guides/performance`
- `docs.swmansion.com/react-native-reanimated/docs/css-transitions/overview`
- `docs.expo.dev/guides/react-compiler`
- `docs.expo.dev/versions/v58.0.0/sdk/safe-area-context`
- `docs.expo.dev/versions/v58.0.0/sdk/keyboard-controller`
- `reactnative.dev/docs/accessibility`
- `reactnative.dev/docs/layout-props`

**Dependencias opcionales, por entradas aparte.** Metro no descarta el código que no se usa. Una pieza que necesita otra librería va en su propia entrada, y quien no la importa no instala nada:

| Entrada | Piezas | Pide |
|---|---|---|
| `@fluxus-ui/native` | todas las demás | lo de siempre |
| `@fluxus-ui/native/icon` | `Icon` | `react-native-svg` |
| `@fluxus-ui/native/screen` | `Screen` | `react-native-safe-area-context` |

**Diseño de la tanda 1.**

- **`Stack` y `Row`:** una columna y una fila con el hueco de un token (`gap="3"`).
- **`Divider`:** un filete. No existe para un lector de pantalla.
- **`Spinner`:** el indicador del sistema con el color del tema. Con `label` es un estado con nombre; sin él, decoración.
- **`Skeleton`:** un bloque que late mientras algo carga. Con movimiento reducido, quieto. Oculto para el lector.
- **`ListItem`:** la fila de una lista: delante, título, descripción y detrás. Con `onPress` es un botón de 44 puntos como mínimo, y un solo elemento para el lector. Sin Reanimated: al pulsarla cambia de fondo.
- **`EmptyState`:** título, texto y una acción, centrados.
- **`Avatar`:** las iniciales de un nombre, o su imagen. Con `label` es una imagen con nombre; sin él, decoración. Las iniciales, como en la web: se saltan las palabras que no empiezan por letra.
- **`Toast`:** `ToastProvider` y `useToast()`. El aviso entra subiendo y se va solo; el de peligro no se va solo. Se anuncia en las dos plataformas.
- **`Tabs`:** un control segmentado. La marca se desliza a la pestaña elegida con el muelle `smooth`, moviendo solo `transform`.
- **`TextField` con contraseña:** un botón dentro del campo para ver u ocultar lo escrito, con su nombre para el lector.
- **`Icon`:** dibuja un icono de `@fluxus-ui/icons` (son datos: trazados en una rejilla de 16) con `react-native-svg`. En esta tanda, quieto: el movimiento de los iconos queda para después.
- **`Screen`:** el fondo del tema, la zona segura y, si se pide, scroll que no tapa el teclado.

**Pruebas:** una por pieza en Jest (lo que pinta, su accesibilidad y su comportamiento), `verify-native.mjs`, y el ejemplo empaquetado para web e iOS.

**Lo construido en la tanda 1.**

- **Las piezas** (`packages/native/src`): `layout.tsx` (`Stack`, `Row`, `Divider`), `Spinner.tsx`, `Skeleton.tsx`, `ListItem.tsx`, `EmptyState.tsx`, `Avatar.tsx`, `Tabs.tsx`, `Toast.tsx` (`ToastProvider`, `useToast`, `announce`), y la prop `reveal` de `TextField`.
- **Las dos entradas aparte:** `icon.tsx` (`@fluxus-ui/native/icon`) y `screen.tsx` (`@fluxus-ui/native/screen`). Sus librerías son dependencias opcionales en `package.json` (`peerDependenciesMeta`).
- **Lo que cambia en lo que había, por las prácticas adoptadas:**
  - `Progress` mueve `translateX` en vez de `width`, y usa `role` y `aria-value*`;
  - `Message` se anuncia en iOS al aparecer;
  - `presence()` guarda sus tres animaciones por posición y no las vuelve a crear en cada render.
- **La app de ejemplo:** tres vistas con `Tabs` (piezas, lista y estados), `Screen` con scroll, iconos de `@fluxus-ui/icons`, avisos y el campo de contraseña. Su `metro.config.js` fija también una sola copia de `react-native-svg` y de `react-native-safe-area-context`.
- **Pruebas:** 38 de Jest, y `verify-native.mjs` con 18 comprobaciones. Dos son nuevas: que las librerías opcionales solo se importan en sus entradas, y que ningún estilo animado mueve una propiedad de layout ni `ListItem` usa Reanimated.

**Con esto, de las 18 piezas que traen las tres librerías comparadas, el paquete tiene 8:** botón, tarjeta, campo de texto, avatar, separador, indicador de carga, pestañas y aviso (`Toast`). Faltan las 10 de las tandas 2 y 3. *(Corregido el mismo día: aquí ponía 7 y 11, porque no conté el `Toast`.)* Además tiene el esqueleto, el avance y el aviso, que traen dos de las tres.

**Auditoría.**

1. **Sigue sin verse en un teléfono.** Lo nuevo que más lo necesita:
   - el aviso (`Toast`): que entre, que se vaya solo, y que VoiceOver lo diga;
   - la marca de `Tabs` deslizándose;
   - el esqueleto latiendo;
   - `Screen` con el teclado abierto y con el notch.
2. **Visto en el navegador,** con el ejemplo empaquetado para web (y para iOS, sin ejecutar):
   - las pestañas dicen cuál está elegida, y la marca se mueve 118 puntos al pasar a la segunda, que es su ancho;
   - la barra de avance ya dice su valor (`aria-valuenow="3"`): queda arreglado lo que §15.3 dejó abierto;
   - el botón de la contraseña cambia de «Ver» a «Ocultar»;
   - la lista pinta tres filas-botón, siete iconos y el avatar con su nombre;
   - el aviso sale al pulsar una fila;
   - la consola no da errores.
3. **`Spinner` con nombre no aparece como `status` en el navegador.** `react-native-web` no le pasa el `role` al indicador. En Jest sí se encuentra por su nombre. En iOS y Android no está visto.
4. **`Icon` es estático.** Dibuja lo que el icono enseña en reposo y se salta las partes que solo salen en otro estado. El movimiento de los iconos, que en la web es parte de la identidad, no está.
5. **`Toast` no tiene sombra:** flota sobre el contenido solo con su borde. Las sombras siguen sin generarse desde los tokens.
6. **`Toast` no sabe dónde acaba la pantalla.** Para no depender de `safe-area-context`, la app le pasa `inset`. Si no se lo pasa, en un teléfono con barra de gestos puede quedar demasiado abajo.
7. **Deuda anotada:** siete piezas de las fases 1 y 2 siguen con `accessibility*` en vez de `role` y `aria-*`. Funcionan igual en iOS y Android; en el navegador pierden algún atributo.
8. **Las transiciones CSS de Reanimated siguen sin usarse,** por lo dicho en la tabla.
9. **Las suites de la web no se han vuelto a pasar:** no cambió ningún fuente de la web ni del core.

### 15.6 La espera nace del dedo y el contenido se releva (2026-11-27)

Jhonny, sobre la tanda 1: «está bien, aunque nada debería saltar, el contenido puede desaparecer blur-in/out en caso tal, como por ejemplo cambios de tab, y tal vez de la misma manera que social-studio, un loading state en los botones antes y la transición cuando se cargue».

Son las dos cosas que la web ya hace: la espera que nace del dedo (§14.35) y el contenido que se disuelve y condensa.

**Lo que React Native deja hacer con el desenfoque.** Leído el 2026-11-27:

| Hecho | Fuente |
|---|---|
| El estilo `filter` con `blur` solo existe en Android 12 o más. En iOS, `filter` solo admite `brightness` y `opacity` | `reactnative.dev/docs/next/view-style-props` |
| Reanimated puede animar `filter` solo en web, no en iOS ni en Android | `docs.swmansion.com/react-native-reanimated/docs/next/guides/supported-properties` |
| `expo-blur` (~58.0.6 en Expo 58, incluido en Expo Go) pone un velo que desenfoca lo que tiene detrás, y su `intensity` se puede animar con Reanimated. En Android hay que envolver el contenido en `BlurTargetView`, y solo es eficiente desde Android 12 | `docs.expo.dev/versions/v58.0.0/sdk/blur-view` |

Por eso el desenfoque en el teléfono no puede ir en el estilo del contenido: va como un velo encima, y pide `expo-blur`.

**Diseño.**

- **`Swap`** (`@fluxus-ui/native`): al cambiar su `id`, lo que enseña se va (150 ms, curva `accelerate`) y lo nuevo llega (250 ms, `decelerate`).
  - Mueve opacidad y un 2 % de escala.
  - En el navegador, además, pierde el foco con `filter`.
  - Un cambio de hijos con el mismo `id` se enseña sin más.
  - Con movimiento reducido, el cambio es inmediato.
- **`Swap` de `@fluxus-ui/native/blur`:** el mismo relevo, con un velo de `expo-blur` encima que sube hasta 40 de intensidad a mitad del cambio.
  - El velo solo existe mientras cambia.
  - En Android por debajo del 12, solo se disuelve.
  - Es una entrada aparte: quien no la importa no instala `expo-blur`.
- **La espera** (`usePending`, `useAsyncPress`), con los valores de la web:
  - si `onPress` de `Button`, `Card` o `ListItem`, u `onChange` de `Tabs`, devuelve una promesa, lo pulsado espera por ella: no admite otra pulsación y dice que está ocupado;
  - tras 150 ms aparece un círculo del color del texto al 14 %, centrado donde se tocó, que crece frenándose hacia el 90 % del camino a la esquina más lejana. Nunca llega solo;
  - al acabar se llena del todo y se desvanece; una vez visto, dura al menos 400 ms;
  - una espera de menos de 150 ms no enseña nada;
  - con movimiento reducido, un tono fijo;
  - **en `Tabs`, la pestaña pulsada se marca en el acto,** sin esperar la respuesta. Si la app no cambia `value`, la marca vuelve.
- **`busy` de `Button` sigue siendo el indicador de carga,** para una espera que no nace de una pulsación.

**Lo construido.** `packages/native/src/pending.tsx`, `Swap.tsx` y `blur.tsx`; `Button`, `Card`, `ListItem` y `Tabs` aceptan una promesa. El relleno solo se monta mientras algo espera: en reposo, una fila sigue sin ningún componente animado. Solo se animan `transform` y `opacity`.

En el ejemplo: la pestaña «Lista» tarda 0,9 s en cargar, «Entrar» y las filas de curso devuelven una promesa, y las tres vistas van dentro del `Swap` con velo.

**Pruebas:** 44 de Jest, y `verify-native.mjs` con 19 comprobaciones.

**Auditoría.**

1. **En un teléfono no está visto.** Lo que más lo necesita, por orden:
   - el velo de `expo-blur` al cambiar de pestaña, en iOS y en Android 12 o más;
   - que el relleno nazca donde se pulsó. El punto se calcula midiendo el elemento en la ventana (`measureInWindow`); en Jest esa medida no existe y el relleno sale del centro, así que **el punto de origen solo está comprobado en el navegador**;
   - que el relleno quede bajo el texto y recortado por las esquinas del botón.
2. **Medido en el navegador,** con el ejemplo empaquetado (104 fotogramas en 1,7 s):
   - al pulsar «Lista», la pestaña queda marcada y ocupada desde el primer fotograma, sin relleno todavía;
   - a los 300 ms el relleno existe, al 14 %, con escala 0,17 y centrado a 20 puntos del borde, donde se pulsó;
   - a los 800 ms va por 0,59; pasa por 53 escalas distintas y acaba en 1;
   - al llegar la respuesta, el velo sube y baja (`backdrop-filter: blur`, con valores intermedios) y el contenido cambia de «Entrar…» a la lista;
   - al final no quedan ni relleno ni velo, y la pestaña ya no está ocupada;
   - «Entrar» con un correo válido: desactivado y con relleno mientras espera, sin relleno después, y sale el aviso;
   - la consola no da errores.
3. **Un fallo encontrado por la prueba y arreglado:** el velo no se quitaba nunca. Al enseñar lo nuevo, el propio relevo cancelaba el temporizador que lo retiraba.
4. **El `Swap` sin velo no desenfoca en el teléfono:** solo disuelve y encoge. Su desenfoque en el navegador no lo he medido: el ejemplo usa el de velo.
5. **El velo tiñe un poco.** `expo-blur` dice que todo `tint` añade una capa de color translúcida. Hay que ver en el teléfono si se nota.
6. **Una promesa que falla solo termina la espera.** La app trata sus errores; lo pulsado no enseña nada distinto. En la web, el relleno vuelve a su punto si falló: aquí no está.
7. **En el navegador, el botón que espera no dice `aria-busy`:** es la deuda de `accessibility*` anotada en §15.5. La pestaña y la fila sí lo dicen.
8. **Las suites de la web no se han vuelto a pasar:** no cambió ningún fuente de la web ni del core.

### 15.7 Catálogo competitivo, tanda 2: los formularios (2026-11-27)

Jhonny, tras ver la espera y el relevo: «hecho, ya lo veo, ¿qué sigue?», y a la propuesta de seguir con la tanda 2 dejando `Select` para la 3: «sí, perfecto, puedes continuar».

`Select` pasa a la tanda 3 porque en un teléfono abre una hoja desde abajo, y esa hoja es de la tanda 3.

**Las prácticas de hoy: qué se adopta.** Leídas el 2026-11-27.

| Hecho | Fuente | Qué se hace |
|---|---|---|
| Reanimated aplica por defecto el movimiento reducido del sistema a `withTiming`, `withSpring` y a las animaciones de layout: el valor llega de golpe, y las salidas se omiten | Reanimated, guía de accesibilidad | Ya se cumplía. Queda confirmado que no hace falta código propio para ello |
| Esa guía no nombra las transiciones CSS. Tampoco su propia página | Reanimated, guía de accesibilidad y CSS transitions | **Las transiciones CSS siguen sin usarse:** dos páginas leídas y ninguna dice qué hacen con el movimiento reducido |
| `useReducedMotion` da el valor de cuando arrancó la app, no el de ahora | Reanimated, guía de accesibilidad | Anotado: quien cambie el ajuste con la app abierta lo verá tras reiniciarla |
| Gesture Handler 3 cambia su API: de `Gesture.Pan().onStart()` a `usePanGesture({ onActivate })`, con retrollamadas renombradas | Gesture Handler, guía de paso a la 3 | **`Slider` no usa Gesture Handler.** Expo 58 trae la 3.3 (`expo/bundledNativeModules.json`) y don-pepo la 2.32 (`food-save/apps/mobile/package.json`): una librería que sirva a las dos tendría dos códigos. Usa el sistema de toques de React Native |
| Los papeles `checkbox`, `switch`, `radio`, `radiogroup`, `slider` y `searchbox`, y las acciones `increment` y `decrement`, existen en React Native 0.88 | `react-native/types_generated/Libraries/Components/View/ViewAccessibility.d.ts:15`, `:22-25` | Se usan tal cual |

Fuentes:
- `docs.swmansion.com/react-native-reanimated/docs/guides/accessibility`
- `docs.swmansion.com/react-native-gesture-handler/docs/guides/upgrading-to-3`
- `docs.swmansion.com/react-native-gesture-handler/docs/gestures/use-pan-gesture`

**Diseño y lo construido** (`packages/native/src`).

- **`controls.tsx`: `Checkbox`, `Switch` y `RadioGroup`.**
  - Cada uno es una fila entera que se pulsa, de 44 puntos como mínimo, con su etiqueta y su ayuda. El lector de pantalla oye las dos y el estado.
  - `Checkbox` admite `mixed`: ni marcada ni sin marcar.
  - La marca (la palomita, el botón del interruptor, el punto) se mueve con el muelle `snappy`, solo por `transform`. Los colores cambian en 150 ms.
  - Los tres pueden llevar su valor ellos mismos (`defaultChecked`, `defaultValue`) o recibirlo de la app (`checked`, `value`).
  - La palomita son dos lados de un rectángulo girado: sin iconos ni `react-native-svg`.
- **`Slider.tsx`:**
  - el toque lo lleva el sistema de React Native. Una vez lo tiene, no lo suelta: una lista que hace scroll no se lo quita a medias;
  - bajo el dedo va con él, en pasos; un cambio que llega de fuera viaja con el muelle;
  - el relleno y el botón solo mueven `transform`;
  - un lector de pantalla lo sube o lo baja un paso (`increment`, `decrement`) y oye `valueText`.
- **`TextField` gana tres props,** y de ahí salen dos piezas:
  - `rows`: varias líneas. `TextArea` es `TextField` con tres;
  - `labelHidden` y `trailing`. `SearchField` los usa: su etiqueta es solo para el lector, y un botón lo vacía cuando tiene texto.
- **El ejemplo** tiene una cuarta vista, «Formulario».
- **Pruebas:** 51 de Jest, y `verify-native.mjs` con 20 comprobaciones. La nueva: que el paquete no importa ninguna librería de gestos.

**Con esto, de las 18 piezas comunes, el paquete tiene 12:** se suman casilla, opción, interruptor y deslizador. Faltan las 6 de la tanda 3: hoja inferior, selector, diálogo, menú, `Popover` y acordeón.

**Auditoría.**

1. **Sin ver en un teléfono.** Lo que más lo necesita:
   - **el deslizador:** el dedo lo lleva el hilo de JavaScript, no el de la interfaz. Si la app está ocupada, el botón puede ir detrás del dedo. Es el precio de no depender de Gesture Handler;
   - que arrastrar el deslizador dentro de una pantalla con scroll no mueva la pantalla;
   - la palomita y el punto apareciendo, y el interruptor deslizándose;
   - VoiceOver y TalkBack diciendo el estado de cada uno.
2. **Visto en el navegador,** con el ejemplo empaquetado para web (y para iOS, sin ejecutar):
   - la casilla pasa de `false` a `true` al pulsarla, y la mixta dice `mixed`;
   - el interruptor pasa de `true` a `false`;
   - al elegir la segunda opción, las tres quedan `false`, `true`, `false`;
   - el deslizador, de 0,5 a 2 en pasos de 0,25: al pulsar al 90 % marca 2, y arrastrado al 20 % marca 0,75. El lector oiría «0,75 por»;
   - el campo de búsqueda es un `searchbox`, y su botón «Borrar» aparece al escribir;
   - la consola no da errores.
3. **El punto de origen del toque en el deslizador,** como el del relleno de la espera, se mide en la ventana (`measureInWindow`). En Jest esa medida no existe y la prueba usa la posición dentro del elemento. El arrastre de verdad solo está comprobado en el navegador.
4. **En el navegador, el campo de búsqueda con foco enseña dos contornos:** el del navegador y el anillo propio. En iOS y Android no hay contorno del sistema. No se toca: la web no es objetivo.
5. **Las transiciones CSS de Reanimated quedan descartadas hasta que su documentación diga qué hacen con el movimiento reducido.** No bloquea nada: los valores compartidos ya lo respetan.
6. **Las suites de la web no se han vuelto a pasar:** no cambió ningún fuente de la web ni del core.


### 15.8 Catálogo competitivo, tanda 3: lo que se abre encima (2026-11-27)

Jhonny, a la propuesta de seguir con la tanda 3: «sigue».

Son las seis piezas que faltaban de las 18 comunes: hoja inferior, selector, diálogo, menú, `Popover` y acordeón.

**Las prácticas de hoy: qué se adopta.** Leídas el 2026-11-27. Donde la documentación y el código instalado no dicen lo mismo, manda el código instalado.

| Hecho | Fuente | Qué se hace |
|---|---|---|
| `Modal` de React Native abre una ventana propia. Con `transparent` y `animationType="none"` no pinta ni mueve nada suyo | `reactnative.dev/docs/modal` | **Todo lo que se abre encima va sobre `Modal`, sin dependencia nueva.** El velo y el movimiento los pone Fluxus, con Reanimated |
| `onRequestClose` es obligatorio: es el botón «atrás» de Android. Mientras hay un `Modal` abierto, `BackHandler` no emite | `reactnative.dev/docs/modal`; `react-native/types_generated/Libraries/Modal/Modal.d.ts:48` | «Atrás» cierra siempre, también lo que no se cierra pulsando fuera |
| `statusBarTranslucent` y `navigationBarTranslucent` son de Android, y la segunda exige la primera | `Modal.d.ts:123-132` | Se ponen las dos: el velo cubre la pantalla entera |
| La página de `Modal` no dice nada de retener el foco ni de pantalla de borde a borde | `reactnative.dev/docs/modal` | Anotado. Se confía en que la ventana nativa retiene al lector de pantalla. **Sin ver en un teléfono** |
| `accessibilityViewIsModal` hace que VoiceOver ignore a los hermanos, y `onAccessibilityEscape` es su gesto de salir, con dos dedos en zeta. Los dos son de iOS | `reactnative.dev/docs/accessibility`; `ViewAccessibility.d.ts:159` | El contenido de cada ventana lleva los dos |
| Los papeles `dialog`, `alertdialog`, `menu`, `menuitem`, `combobox` y `option` existen en React Native 0.88. `listbox` no | `ViewAccessibility.d.ts:15` | Se usan los que existen. Las opciones del selector son `radio` dentro de un `radiogroup`, que es lo que son: una entre varias. El resumen que obtuve de la página de accesibilidad no nombraba `dialog`, `alertdialog` ni `option`; los tipos instalados sí |
| `AccessibilityInfo.sendAccessibilityEvent(elemento, 'focus')` lleva al lector de pantalla a un elemento. `setAccessibilityFocus` está en desuso | `react-native/types_generated/Libraries/Components/AccessibilityInfo/AccessibilityInfo.d.ts:168-175` | Al abrirse, el lector va al título; al cerrarse, vuelve a lo que lo abrió cuando la pieza lo conoce |
| React Native tiene `boxShadow` en sus estilos | `react-native/types_generated/Libraries/StyleSheet/StyleSheetTypes.d.ts:772` | Lo que flota lleva sombra, con el token `shadow.tint`. Es la primera sombra del paquete |
| En el navegador, el `Modal` de react-native-web retiene el foco y se cierra con Escape | `react-native-web/dist/exports/Modal/ModalFocusTrap.js`, `ModalContent.js:26-29` | Nada que hacer: sirve para la demo en web |

Fuentes:
- `reactnative.dev/docs/modal`
- `reactnative.dev/docs/accessibility`

**Diseño.**

- **Abrir y cerrar.** La hoja y el diálogo los abre la app: `open` y `onClose`. Se abren muchas veces desde la lógica, no desde un botón. El menú y el `Popover` salen de un elemento, y lo reciben en `trigger`, como en la web.
- **Lo pulsado que espera, también aquí.** Si lo que se elige o se confirma devuelve una promesa, lo pulsado se llena desde el dedo y la ventana se cierra cuando la promesa se cumple. Si falla, la ventana se queda abierta: la app dice por qué.
- **`Overlay` (interno).** El `Modal`, el velo y un valor `t` que va de 0 a 1 al abrirse, con el muelle `smooth`, y vuelve a 0 en 150 ms al cerrarse. La ventana sigue montada esos 150 ms. Con movimiento reducido, todo es inmediato.
- **`BottomSheet`.**
  - Sube desde abajo, solo por `transform`. Mide como su contenido, hasta el 90 % de la pantalla; lo que no cabe hace scroll.
  - Se cierra pulsando fuera, con «atrás», con el gesto de VoiceOver, arrastrándola hacia abajo desde su cabecera, o pulsando el asa. El asa es un botón con nombre: quien no puede arrastrar tiene un control.
  - El arrastre usa el sistema de toques de React Native, como `Slider`. Solo la cabecera arrastra: el contenido puede tener su propio scroll.
  - `inset` es lo que ocupa el borde inferior de la pantalla, y se suma a su propio relleno. Se lo pasa la app, como a `ToastProvider`: el paquete principal no importa `react-native-safe-area-context`.
- **`Dialog` y `ConfirmDialog`.**
  - Centrado, de 512 puntos como máximo, como en la web (`ui/css/dialog.css:11`). Llega creciendo desde el 96 % mientras aparece.
  - `alert`: pregunta algo que hay que responder. Pulsar fuera no lo cierra, y su papel es `alertdialog`.
  - `ConfirmDialog` es el diálogo que pregunta antes de actuar: `confirm`, `cancel`, `confirmVariant` y `onConfirm`, con los nombres de `ConfirmButton` en la web.
- **`Popover` y `Menu`.**
  - Se colocan junto a lo que los abrió, medido en la ventana. Abajo si cabe; si no, arriba. Nunca salen de la pantalla. El cálculo es una función pura, `place`.
  - Crecen desde la esquina que toca a su origen.
  - `MenuItem` es una fila de 44 puntos; `MenuSeparator`, una raya.
- **`Disclosure` y `Accordion`.**
  - **La única excepción a «solo se anima `transform` y `opacity`»: la altura del cuerpo.** Lo que hay debajo tiene que viajar con ella, sea de Fluxus o no, y solo así lo hace. Es una pieza cada vez y por un toque.
  - La flecha gira por `transform`. Está dibujada con dos bordes: sin iconos.
  - `Accordion` es un grupo: abrir uno cierra los demás, salvo con `multiple`.
- **`Select`.**
  - Un campo con el aspecto de `TextField` que abre una hoja con las opciones.
  - Es un `combobox` que dice si está abierto. Las opciones son `radio`.
  - Una sola elección. La múltiple y la búsqueda quedan fuera de esta tanda.

**Lo construido** (`packages/native/src`).

- **`overlay.tsx` (interno):** `Overlay`, `useOverlay`, `focusOn` y `floating`, la superficie de lo que flota con su sombra.
- **`BottomSheet.tsx`, `Dialog.tsx`** (con `ConfirmDialog`), **`Popover.tsx`** (con `place`), **`Menu.tsx`** (con `MenuItem` y `MenuSeparator`), **`Disclosure.tsx`** (con `Accordion`) **y `Select.tsx`.**
- **`pending.tsx` gana `settle`:** ejecuta algo cuando una promesa se cumple, o al momento si no hay promesa. Si falla, no lo ejecuta. Lo usan el menú, el selector y la confirmación.
- **Tres cosas que no estaban en el diseño y salieron al auditar:**
  - **Los avisos se pintan también dentro de cada ventana abierta.** Una ventana nativa tapa a la app, y un aviso de `useToast` lanzado con ella abierta quedaba detrás. Es justo el caso de «falló, la ventana se queda»: la app avisa y nadie lo ve. `ToastProvider` ofrece ahora su capa y `Overlay` la pinta. `ToastLayer` la da a un `Modal` propio de la app. **Cambia `Toast.tsx`, una pieza ya dada por buena;** fuera de una ventana se comporta igual.
  - **El cuerpo del diálogo hace scroll si no cabe,** y los botones quedan a la vista. Con la letra del sistema grande, un texto largo se salía.
  - **`ConfirmDialog` admite `children`:** donde la app dice por qué falló.
- **El ejemplo** tiene una quinta vista, «Capas», y el selector está en la de formularios, que pasa a llamarse «Campos» para que cinco pestañas quepan.
- **Pruebas:** 64 de Jest (13 nuevas) y `verify-native.mjs` con 21 comprobaciones. La nueva: todo lo que se abre encima es un solo `Modal`, sin librería, y «atrás» lo cierra. La de «nada anima el layout» ahora lee los 23 estilos animados del paquete y solo admite `Disclosure.tsx`.

**Con esto el paquete tiene las 18 piezas comunes.**

**Auditoría.**

1. **Sin ver en un teléfono.** Lo que más lo necesita, por orden de riesgo:
   - **dónde salen el menú y el `Popover` en Android.** El origen se mide en la ventana de la app y el panel se pinta en la del `Modal`. Coinciden si las dos ocupan la pantalla entera. Si la app no va de borde a borde, el panel saldría desplazado lo que mide la barra de estado. Es una inferencia: no lo he comprobado;
   - **el arrastre de la hoja:** lo lleva el hilo de JavaScript, como el deslizador. Y que el scroll de dentro no se pelee con él;
   - **el lector de pantalla:** que vaya al título al abrir y vuelva a lo que abrió; cómo dicen VoiceOver y TalkBack `dialog`, `alertdialog` y `menu`; el gesto de salir de VoiceOver;
   - **un campo de texto dentro de una hoja o un diálogo:** el teclado puede taparlo. El paquete no hace nada: es de la app, con `KeyboardAvoidingView`;
   - la sombra (`boxShadow`) en los dos sistemas;
   - la altura del acordeón en un Android modesto.
2. **Visto en el navegador,** con el ejemplo empaquetado para web a 390 × 844 (y para iOS, sin ejecutar):
   - **la hoja** llega al borde inferior y ocupa el ancho; se cierra con Escape, pulsando fuera, con el asa y arrastrándola 160 puntos; arrastrada 40, vuelve. En una pantalla de 220 puntos de alto mide 198, el 90 %, y su contenido hace scroll;
   - **el diálogo** queda centrado y se cierra pulsando fuera. **La confirmación** no: es `alertdialog`, sigue abierta mientras espera y se cierra cuando acaba;
   - **el menú** sale 4 puntos bajo su botón, alineado a su izquierda; el botón dice `aria-expanded`. Con el botón cerca del borde inferior, sale encima y crece desde su esquina inferior. La opción que espera dice `aria-busy` y el menú se cierra al acabar;
   - **el `Popover`** pedido a la derecha alinea su borde derecho con el del botón;
   - **el acordeón:** al abrir la segunda pregunta se cierra la primera, y el aviso de debajo baja 42 puntos en ocho pasos medidos, sin salto;
   - **el selector** es un `combobox` de 44 puntos; sus cuatro opciones son `radio`; al elegir dice «Grado, Décimo» y la hoja se va. La opción lenta espera con la hoja abierta;
   - **un aviso** lanzado desde el menú se pinta dos veces: en la app y dentro de la ventana;
   - la consola no da errores, en claro ni en oscuro.
3. **En el navegador, la hoja solo se arrastra si el primer movimiento del puntero sigue sobre la cabecera.** Con saltos de 20 puntos sobre el título no se movía; con pasos de 5, sí. El ratón apunta a lo que tiene debajo en cada momento (`react-native-web/dist/modules/useResponderEvents/ResponderSystem.js:256`), y un dedo sigue perteneciendo a donde empezó. De ahí infiero que en un teléfono no pasa; no lo he visto. El título no es seleccionable por lo mismo: en el navegador, seleccionar texto corta el arrastre (`ResponderSystem.js:333`).
4. **En el navegador, el `Modal` de react-native-web envuelve su contenido en un `dialog` propio:** allí el menú es un `menu` dentro de un `dialog`. En iOS y Android no hay tal envoltorio.
5. **El botón de confirmar no dice `aria-busy` en el navegador.** `Button` usa todavía `accessibilityState`, que react-native-web no traduce. Es la deuda de las siete piezas viejas (§15.5), y aquí se ve.
6. **Límites de esta tanda:**
   - el selector es de una sola elección y sin búsqueda;
   - el diálogo no nace del botón que lo abrió, como en la web (§14.25): haría falta la transición de elementos compartidos, que espera a Reanimated 4.8;
   - una lista de cientos de opciones no es para `Select`: pinta todas;
   - si lo que contiene un `Disclosure` cambia de tamaño estando abierto, la altura salta a la nueva;
   - en el navegador, lo que hay dentro de un `Disclosure` cerrado sigue alcanzable con el tabulador.
7. **Si la promesa falla, nadie lo dice por la app.** La ventana se queda abierta y lo pulsado deja de esperar, nada más. Es la deuda ya anotada del estado de fallo de la espera (§15.6).
8. **`inset` no significa lo mismo en `BottomSheet` y en `ToastProvider`.** En la hoja se suma a su relleno; en los avisos es la distancia entera al borde. No toqué los avisos: ya estaban dados por buenos y cambiaría dónde salen.
9. **Las suites de la web no se han vuelto a pasar:** no cambió ningún fuente de la web ni del core.

**Corrección tras la primera captura de Jhonny en un teléfono (2026-11-27).**

Jhonny pegó una captura del menú abierto: mide lo que su botón y «Descargar» sale con una letra por línea.

- **Mi error.** En la auditoría di el menú por bueno con lo visto en el navegador, y como riesgo del teléfono anoté dónde sale, no cuánto mide. El navegador y Yoga, el motor de layout de React Native, no hacen lo mismo con `flex: 1`.
- **La causa.** El texto de una fila (`ListItem.tsx`) llevaba `flex: 1`, que en React Native es «crece, encoge y parte de cero». En una lista a todo el ancho da igual. En un panel que mide lo que su contenido, ese texto no aporta ancho: el panel se queda en su mínimo, el ancho del botón, y el texto se parte.
- **La prueba.** El mismo árbol calculado con Yoga (`yoga-layout` 3.2.1 de npm; no he comprobado qué versión lleva React Native 0.88):

  | | Ancho del panel | Alto de las tres filas |
  |---|---|---|
  | Con `flex: 1`, origen de 96 | 96 | 76, 76, 56 |
  | Con base `auto` | 185 | 44, 44, 44 |

  Una fila de lista a todo el ancho queda idéntica con las dos: su texto empieza en 44 y mide 330.
- **El arreglo.** `layout.tsx` gana `fill`: crece, encoge y parte de su propio ancho. Lo usan el texto de `ListItem`, el de `Checkbox`, `Switch` y `RadioGroup`, el título de `Disclosure` y el valor de `Select`: cualquiera puede ir dentro de un `Popover`.
- **Lo que no se toca:** las pestañas, que se reparten el ancho a partes iguales y para eso sí parten de cero; el campo de texto; los avisos y `Screen`, que siempre tienen ancho. **`Tabs` dentro de un `Popover` se rompería igual:** necesita un ancho dado.
- **Pruebas:** 65 de Jest y 22 comprobaciones. La nueva: `flex: 1` solo aparece en esos cuatro ficheros.
- **Lo que la captura sí confirma:** el menú sale bajo su botón y alineado a su izquierda, con sombra, y las flechas del acordeón se ven. No sé si es iOS o Android.
- **Sigue sin ver en un teléfono** el arreglo mismo: está calculado con Yoga y visto en el navegador, donde no cambia nada.

### 15.9 Tres deudas antes de la app de ALBA (2026-11-27)

Jhonny, a la propuesta de cerrar tres deudas antes de seguir: «sí, hazlo».

No es una tanda del catálogo y no hay investigación nueva en la web: las tres se deciden con código ya instalado y con lo que la web de Fluxus ya hace.

**Diseño.**

- **1. Si la espera falla, se ve.**
  - Como en la web (`core/src/pending.ts:161`): el relleno no completa, vuelve al punto del dedo en 250 ms y desaparece.
  - La señal es la promesa: si se rechaza, falló. `useAsyncPress` da un tercer valor, `failed`, y `usePending` lo recibe.
  - Vale para todo lo que espera: botón, tarjeta, fila, pestaña, opción del menú y del selector, y el botón de confirmar.
  - **Lo que no cambia:** el rechazo no sale del componente; la app tiene su propio `catch` y es quien dice por qué. Y una espera de menos de 150 ms que falla no enseña nada, como en la web (`pending.ts:153-156`): no hubo relleno que devolver.
- **2. Una app puede tener tokens suyos, bajo `app.`.**
  - Hasta hoy el motor de temas rechazaba cualquier token que la base no tuviera (función `overlay` de `ui/src/theme/engine.ts`; §14.13). ALBA tiene tres que Fluxus no conoce: el fondo de las notas, el estado «bloqueado» y el amarillo de marca.
  - **Un tema puede añadir tokens bajo el grupo `app`,** con su tipo. Todo lo demás sigue cerrado: un nombre mal escrito fuera de `app` se sigue rechazando, y un token nuevo de Fluxus nunca chocará con uno de una app.
  - Pasan las mismas reglas que los demás: valor bien formado, referencias que existen, nombres no reservados. En CSS son `--fx-app-…`; en nativo, `theme.color['app.surface.note']`.
  - **Es un cambio del motor, que también usa la web.** La copia de social-studio se actualiza.
  - En nativo, `useTheme<typeof theme>()` da el tema con las claves exactas de la app: un token de `app` mal escrito no compila.
- **3. Las piezas viejas pasan a `role` y `aria-*`, donde React Native los traduce.**

  | Pieza | Cambia a | Fuente |
  |---|---|---|
  | `Button`, `Card` | `role="button"`, `aria-disabled`, `aria-busy` | `react-native/Libraries/Components/Pressable/Pressable.js:210-215` |
  | `Message` | `role="alert"`, `aria-live` | `Libraries/Components/View/View.js:44`, `:66-69` |
  | `Text` | `role="heading"` en los títulos | `Libraries/Text/Text.js:81`, `:246-247` |
  | `TextField` | `aria-label` | `Libraries/Components/TextInput/TextInput.js:522` |

  **Lo que se queda como está, y por qué:**
  - `accessibilityHint` (`TextField`, `Select`, avisos): no tiene equivalente `aria-*` en React Native;
  - `accessibilityLiveRegion` en el texto de error de `TextField`: `Text` no traduce `aria-live` (`Text.js:57-63` no lo lista);
  - `Icon`: el `Svg` de react-native-svg no traduce `role` ni `aria-*` (`react-native-svg/src/elements/Svg.tsx`, sin ninguna mención);
  - `accessibilityActions` de `Slider` y `accessibilityViewIsModal`: son de React Native, sin equivalente.

**Lo construido.**

- **1. El fallo de la espera** (`packages/native/src/pending.tsx`).
  - `useAsyncPress` devuelve `[waiting, run, failed]`; `failed` dura hasta la siguiente pulsación.
  - `usePending(waiting, ink, failed)`: al acabar una espera que falló, el relleno vuelve a cero en 250 ms conservando su color, y se quita.
  - Lo usan `Button`, `Card`, `ListItem` y `Tabs`. En `Tabs`, además, la marca vuelve a la pestaña actual. El menú, el selector y la confirmación lo heredan de `ListItem` y `Button`.
- **2. Los tokens de la app.**
  - `packages/ui/src/theme/engine.ts`, función `overlay`: un tema puede añadir tokens bajo `app.`, con su tipo. Sin tipo, o fuera de `app.`, se rechaza como antes. Una variante (densidad, radio) no puede añadir.
  - `packages/ui/scripts/build-native-tokens.mjs`: el tipo `ThemeTokens` generado admite claves `app.…` en colores, tamaños, números y pesos.
  - `packages/native/src/theme.tsx`: `Theme` y `useTheme` aceptan el tipo del tema de la app.
  - **El ejemplo de ALBA lleva los tres suyos** (`examples/native/themes/alba.tokens.json`), con los valores de `colombia-estudia/packages/design-tokens/src/values/light.ts:38`, `:91-95`, `:113` y `dark.ts:23`, `:64-68`, `:80`: el fondo de una nota, «bloqueado» y el amarillo de marca. La vista «Estados» pinta una nota con ellos.
  - **La copia del motor en social-studio queda actualizada.**
- **3. `role` y `aria-*`** en `Button`, `Card`, `Message`, `Text` y `TextField`, según la tabla del diseño. El ejemplo pasa de `accessibilityState={{ selected }}` a `aria-selected`.
- **Pruebas:** 68 de Jest (3 nuevas), 25 comprobaciones en `verify-native.mjs` (3 nuevas) y 60 en `verify-tokens.mjs` (7 nuevas).

**Auditoría.**

1. **El CSS de la web no cambia.** Con el motor nuevo, `css/tokens.css` y `css/styles.css` salen idénticos a los del árbol de Jhonny, byte a byte (mismo md5). El cambio solo se nota en un tema que use `app.`.
2. **De las suites de la web solo volví a pasar `verify-tokens.mjs`,** 60 de 60. Es la única que lee el motor de temas; las demás no las toqué.
3. **Visto en el navegador,** con el ejemplo empaquetado para web (y para iOS, sin ejecutar):
   - el botón que falla se llena hasta el 75 % y luego vuelve: 0,66, 0,27 y fuera. Deja de decir `aria-busy`, y el aviso de la app aparece;
   - la nota se pinta con `#FEF4DC` y borde `#F5C400` en el tema de ALBA, y «bloqueado» con `#5F6B7A`. Con el tema base cae a los colores de Fluxus;
   - los títulos son `heading`, los botones de tema dicen `aria-selected`, y el campo de búsqueda lleva su `aria-label`;
   - la consola no da errores.
4. **Sin ver en un teléfono.** Lo que más lo necesita:
   - **que VoiceOver y TalkBack sigan diciendo «encabezado» en los títulos.** `Text` pasa `role` al lado nativo sin traducirlo en JavaScript (`Text.js:246-247`); que el lado nativo lo entienda lo doy por la documentación leída en §15.5, no lo he comprobado;
   - el relleno volviendo al dedo.
5. **Una espera que falla antes de 150 ms no enseña nada.** Es igual que en la web, y significa que el fallo rápido (sin conexión, por ejemplo) solo lo dice la app.
6. **`useTheme<typeof theme>()` es una promesa de la app, no una comprobación:** dice de qué tipo es el tema que hay en el proveedor. Si el proveedor tiene otro tema, el token de la app no está y TypeScript no avisa. El ejemplo, que cambia de tema, lo cubre con un valor de reserva.
7. **Sin `<typeof theme>`, un token `app.…` mal escrito sí compila:** el tipo general admite cualquier nombre bajo `app.`.
8. **`docs/tokens.html` no se entrega.** Al reconstruirla sale distinta de la del árbol de Jhonny, pero la diferencia es el paquete de la web que lleva incrustado, que allí es de una versión anterior. No es de este cambio.
9. **Deudas que siguen:** el motor solo lee OKLCH (hay un script que convierte); `Icon`, el error de `TextField` y los `accessibilityHint` siguen con las props antiguas porque no tienen traducción; `inset` no significa lo mismo en la hoja y en los avisos.

**Dos peticiones de la app de ALBA, antes de volver a copiar (2026-11-27).**

Al preparar el prompt para el chat de ALBA leí su `docs/estado.md`, que en «App móvil, M0» deja dos cosas pedidas a Fluxus (`colombia-estudia/docs/estado.md`, sección «2026-11-27 — App móvil, M0: acceso», «Falta», punto 3). Las hice sin que Jhonny las pidiera en este chat:

- **`TextField` dice su error en iOS cuando aparece.** Un `accessibilityLiveRegion` solo lo lee Android; ahora usa `announce`, como `Message`. La app de ALBA lo suplía con su propio `announce`: al volver a copiar tiene que quitarlo donde se diría dos veces.
- **El anillo de foco de `TextField`, y el de `Select`, usan `focus.ring`,** no `accent.default`. En el tema base son el mismo color; en uno que los distinga, ya no.
- `Message` ya se anunciaba en iOS desde la tanda 1 (§15.5).
- **Pruebas:** 70 de Jest (2 nuevas). `verify-native.mjs` sigue en 25.

**Mi error en los dos mensajes anteriores:** dije que el chat de ALBA tenía que «arrancar el M1». No había mirado el repositorio: M0 y M1 ya están construidos allí (`docs/estado.md`, «App móvil, M1: el equipo y Mensajes»), con la copia de Fluxus de §15.4, y el M1 es «Mensajes» para el equipo, no el del estudiante. Lo que toca es actualizar la copia, adaptar lo construido y seguir con M2.

### 15.10 Cuatro peticiones de la app de ALBA (2026-11-27)

Jhonny pegó la lista «Para Fluxus» que dejó el chat de ALBA: que `Screen` exponga su `ScrollView`, un enlace de texto, una burbuja de chat y un reproductor de audio. Cada una tiene hoy un apaño en la app, y de ahí sale lo que hace falta:

| Petición | El apaño en la app | Qué necesita |
|---|---|---|
| `Screen` y su scroll | `colombia-estudia/apps/mobile/src/messages/Thread.tsx:71-72`, `:98`, `:135-139`: monta su propio `ScrollView` dentro de un `Screen` sin relleno para poder bajar al último mensaje. `src/learn/Lesson.tsx:147` hace lo mismo para oír el scroll | La referencia al `ScrollView`, y poder pasarle props |
| Enlace de texto | `src/ui/WebLink.tsx:8-14`: un botón `ghost` con `role="link"` | Algo que se lea como enlace y se pulse como uno |
| Burbuja | `Thread.tsx:24-59`: a un lado u otro, 88 % de ancho, autor arriba y hora abajo | Eso mismo, con los tokens |
| Audio | `src/messages/MediaMessage.tsx:32-64`: un botón que dice «Reproducir» o «Pausar» y un texto con el tiempo, sobre `expo-audio` | Un reproductor de verdad: botón, avance y tiempo |

**Diseño.**

- **`Screen` gana `scrollRef` y `scrollProps`.** Lo que la app pase en `scrollProps` va al `ScrollView`; el relleno y el hueco siguen siendo los del tema.
- **`Link`.** Texto con el color del acento, subrayado y `role="link"`.
  - Suelto es un elemento que se pulsa, con 44 puntos de zona de toque aunque el texto sea más bajo.
  - Con `inline` va dentro de una frase, como texto anidado.
  - `href` abre la dirección con `Linking`; `onPress` hace lo que la app quiera, por ejemplo abrir el navegador de la app.
  - Pulsado, baja su opacidad: no cambia de tamaño ni de sitio.
- **`Bubble`.** `side="start"` es lo que llega, sobre la superficie elevada con borde; `side="end"` es lo propio, sobre el acento suave. Ocupa el 88 % como máximo, con `author` arriba y `meta` abajo. La esquina inferior de su lado es más cerrada, para que se lea de quién es.
  - **Es una vista sin animación:** un chat tiene muchas, y el presupuesto de vistas animadas es de unas cien (§15.5). El mensaje que llega se envuelve en `Appear`.
  - No es un solo elemento para el lector de pantalla: puede llevar dentro un reproductor o un enlace.
- **El reproductor, en dos piezas,** como el desenfoque:
  - **`AudioPlayer`, en el paquete principal, sin ninguna librería.** Recibe `playing`, `position`, `duration`, `onToggle` y, si se puede saltar, `onSeek`. Pinta un botón redondo con el triángulo o las dos barras, el avance y el tiempo. Con `onSeek` el avance es un `Slider`; sin él, un `Progress`.
  - **`@fluxus-ui/native/audio`, con `expo-audio`** como dependencia opcional: `<Audio source labels />` lo conecta. La API usada es la instalada (`expo-audio` 58.0.12: `build/ExpoAudio.d.ts:44`, `:72`; `build/AudioModule.types.d.ts:135`, `:139`, `:150`).
  - El triángulo y las barras se dibujan con bordes, sin iconos, y se relevan con opacidad y escala.
- **La versión de `native` sube a 0.2.0:** la 0.1.0 ya está publicada y esto añade piezas.

**Lo construido.**

| Fichero | Qué hace |
|---|---|
| `packages/native/src/screen.tsx` | `scrollRef` y `scrollProps`. El `contentContainerStyle` de la app se suma al relleno del tema, sin sustituirlo |
| `packages/native/src/Link.tsx` | `Link`. Suelto, un `Pressable` con `role="link"` dentro de una fila propia; `inline`, un `Text` anidado |
| `packages/native/src/Bubble.tsx` | `Bubble`: una `View`, sin Reanimated |
| `packages/native/src/AudioPlayer.tsx` | `AudioPlayer` y `clock` (segundos como `1:04`) |
| `packages/native/src/audio.tsx` | La entrada `@fluxus-ui/native/audio`: `Audio`, sobre `expo-audio` |
| `packages/native/package.json` | Versión 0.2.0, la entrada `./audio` en `exports` y en `publishConfig.exports`, y `expo-audio >=58` como dependencia opcional |
| `examples/native/App.tsx` | Una sexta vista, «Chat», con las cuatro cosas. `assets/tono.wav` es un tono de cuatro segundos generado para el ejemplo |
| `verify-native.mjs` | Una comprobación nueva, `whatTheFirstAppAskedFor`, y las de entradas opcionales cuentan `expo-audio` |

**Tres cosas que no estaban en el diseño y salieron al construir:**

1. **El reproductor espera desde el dedo.** `AudioPlayer` gana `loading`: mientras el sonido no llega, el botón muestra el indicador del sistema en el sitio de la marca y sigue aceptando la pulsación, que cancela. `Audio` lo activa al pulsar y lo apaga cuando el sonido avanza o cuando `expo-audio` da un error. El botón dice «Pausar» desde la pulsación, sin esperar al estado de la librería.
2. **`Audio` gana `onError`.** Si no se puede reproducir, la app recibe el mensaje una vez y decide cómo contarlo. Sigue la regla de §15.9: la espera que falla se ve.
3. **Al terminar, la pulsación vuelve al principio y reproduce** cuando el salto ha terminado (`seekTo(0).then(play)`).

**Cómo se comprobó.**

- **Tipos y Jest:** `tsc` sin errores en el paquete y en el ejemplo. Jest, 75 de 75 (cinco pruebas nuevas, con `expo-audio` simulado).
- **`node verify-native.mjs`:** 28 de 28.
- **Empaquetado:** `bob build` compila 39 ficheros. El paquete 0.2.0 trae `lib/module/audio.js` y `lib/typescript/audio.d.ts`, y las diez rutas de `publishConfig.exports` existen dentro.
- **En un navegador** (el ejemplo exportado para web, Chromium sin pantalla, 390 × 844, claro y oscuro), sin errores en la consola:
  - La burbuja que llega queda a la izquierda con 315 px de ancho (el 88 % de 358) y la propia a la derecha. Las esquinas son `12 12 12 4` y `12 12 4 12`.
  - El reproductor de verdad suena y avanza: de `0:00` a `0:02` en tres segundos, se queda en `0:03` en pausa, llega a `0:04 / 0:04` y vuelve a «Reproducir», y al pulsar de nuevo arranca desde `0:00`.
  - Los dos enlaces abren su dirección.
  - Tras seis respuestas, el `ScrollView` de `Screen` está en su final (198 de 198).

**Auditoría.**

Errores míos encontrados al revisar, ya corregidos:

1. **La barra del reproductor quedaba en 64 px dentro de una burbuja.** La burbuja mide lo que mide su contenido y la barra no tenía ancho propio. Es el mismo fallo del menú de §15.8, con otra causa: probé `flexBasis: 160` y el navegador lo ignora al calcular el ancho del contenedor. Ahora lleva `width: 160` y encoge si no cabe. Con eso el reproductor ocupa los 289 px que deja la burbuja.
2. **El enlace suelto se pegaba arriba en una fila.** Llevaba `alignSelf: 'flex-start'` para no ocupar todo el ancho de una columna, y en una fila eso lo sube. Ahora va dentro de una fila propia: en columna mide lo que su texto y en fila la alinea la fila.
3. **La zona de toque del enlace se calculaba con la línea del texto normal** aunque el enlace usara otra variante. Ahora sale de la línea de su variante.
4. **Las seis pestañas del ejemplo cortaban dos nombres** («Cam…», «Esta…»). Las acorté a «Datos» y «Estado». `Tabs` reparte el ancho a partes iguales (§15.8) y no parte los nombres: con seis pestañas a 390 px no caben los de más de seis letras. Queda como deuda.

Lo que queda sin comprobar o abierto:

1. **Nada de esto se ha visto en un teléfono.** El sonido solo se ha probado con la versión web de `expo-audio`, que es otro código que el de iOS y Android.
2. **El parpadeo que motivó `loading` es de la versión web.** Al volver a reproducir, `expo-audio` avisa de que suena (`build/AudioPlayer.web.js:275-284`) y enseguida de que no, porque en el segundo 0 calcula `playing` como falso (`build/AudioUtils.web.js:43`). Por eso `Audio` da la espera por terminada cuando el sonido ha avanzado. Qué estados da en iOS y Android no lo he visto.
3. **Volver al principio al terminar no está probado en un teléfono.** En web, `seekTo` resuelve sin esperar al salto (`build/AudioPlayer.web.js:127-129`).
4. **Si la reproducción no arranca y la librería no da error, el botón se queda esperando** hasta que se pulsa otra vez. Pasa en web si el audio de la app está desactivado (`build/AudioPlayer.web.js:82-84`).
5. **Varios `Audio` suenan a la vez** si se pulsan: ninguno para a los demás. Y cada uno crea su reproductor nativo aunque no se pulse; en un hilo largo son muchos.
6. **La zona de toque del enlace suelto no sale de su contenedor:** React Native no deja que `hitSlop` pase de los límites de la vista padre (`node_modules/react-native/Libraries/Components/View/ViewPropTypes.js:524`). Pegado al borde de una tarjeta, la zona se corta ahí.
7. **`href` abre con el navegador del sistema** (`Linking`). ALBA abre la web con `expo-web-browser`, así que usará `onPress`.
8. **Las cifras del tiempo usan `tabular-nums`,** para que el texto no cambie de ancho al correr. Depende de que la letra de la app las tenga; con la letra del sistema no lo he visto en un teléfono.
9. **El triángulo no se invierte en idiomas de derecha a izquierda.** Es a propósito: los controles de reproducción no se invierten.
10. **Con `scrollProps` la app puede cambiar `keyboardShouldPersistTaps` y los otros dos ajustes de teclado** de `Screen`. Es a propósito; el relleno es lo único que no puede quitar.

### 15.11 `Link` espera lo que devuelve su pulsación (2026-11-27)

Pedido del chat de ALBA, anotado en `colombia-estudia/apps/mobile/src/ui/WebLink.tsx:8`: «`Link` no espera la promesa de `onPress`». Su enlace abre la web en el navegador de la app, y esa llamada devuelve una promesa que en iOS acaba al cerrarlo (`WebLink.tsx:5-6`). Hoy la descarta con `void` (`WebLink.tsx:10`).

Es la única pieza que se pulsa y no espera: botón, tarjeta, fila, pestaña y opción ya lo hacen (§15.6).

**Diseño.**

- **`onPress` puede devolver una promesa.** Hasta que acaba, el enlace no acepta otra pulsación y dice que está ocupado (`aria-busy`).
- **Mientras espera se queda atenuado,** con la misma opacidad que tiene pulsado. Es el estado de pulsado que dura: no aparece nada nuevo y nada se mueve.
  - **No lleva el relleno que nace del dedo** de las otras piezas. El relleno necesita una caja que lo recorte, y un enlace dentro de una frase es texto anidado, sin caja. Los dos enlaces se comportan igual.
  - Por eso tampoco necesita el retardo de 150 ms: la atenuación ya está puesta desde que el dedo toca.
- **Si la promesa falla, vuelve a su estado normal.** El rechazo no sale del enlace: la app tiene su propio `catch`, como en el resto (§15.9).
- **`href` espera igual:** abrir la dirección también devuelve una promesa, y dos pulsaciones seguidas ya no la abren dos veces.
- **Usa `useAsyncPress`,** lo mismo que las demás piezas. No hay código nuevo de espera.
- **La versión sigue en 0.2.0:** todavía no está publicada (`npm view @fluxus-ui/native version` da 0.1.0).

**Lo construido.**

| Fichero | Qué cambia |
|---|---|
| `packages/native/src/Link.tsx` | `onPress` admite una promesa. Con `useAsyncPress`, mientras espera lleva `aria-busy`, `disabled` y la opacidad de pulsado, suelto o dentro de una frase |
| `packages/native/__tests__/native.test.tsx` | Una prueba nueva: espera, una sola llamada con dos pulsaciones, vuelta al acabar y al fallar, y `href` abierto una vez |
| `examples/native/App.tsx` | «Hazlo en la web», en la vista «Chat», tarda 1,5 s |
| `verify-native.mjs`, `packages/native/README.md` | La comprobación `whatTheFirstAppAskedFor` exige `useAsyncPress` en `Link`; el README lo cuenta |

**Cómo se comprobó.**

- `tsc` sin errores en el paquete y en el ejemplo. Jest, 76 de 76. `node verify-native.mjs`, 28 de 28.
- **En un navegador** (el ejemplo para web, Chromium sin pantalla, claro y oscuro): el enlace suelto pasa a `aria-busy="true"`, `aria-disabled="true"` y opacidad 0,6 mientras espera, y vuelve al acabar. Mide 105 px y está en el mismo sitio antes, durante y después. Sin errores en la consola.

**Auditoría.**

1. **Un defecto mío de la entrega de §15.10, corregido aquí.** `Link` llamaba a `void Linking.openURL(href)`: si la dirección no se podía abrir, el rechazo quedaba sin atender. Ahora pasa por la misma espera y no sale del enlace.
   - La consecuencia es que una dirección que no se abre falla en silencio. La app que tenga que contarlo usa `onPress`, con su `catch`.
2. **La segunda pulsación se descarta dentro del enlace,** además de con `disabled`. En Jest, una pulsación sobre el enlace en frase mientras esperaba volvía a llamar a `onPress`, con `disabled` puesto. En React Native un texto con `disabled` no se pulsa (`react-native/Libraries/Text/Text.js:150-154`), pero no lo he visto en un teléfono, así que el enlace no depende de eso.
3. **Dos toques dentro del mismo fotograma podrían pasar los dos:** el estado de espera no se ha pintado todavía. Les pasa igual a las demás piezas que esperan.
4. **La atenuación del enlace en frase es opacidad sobre texto anidado.** React Native la aplica en iOS (`ReactCommon/react/renderer/textlayoutmanager/platform/ios/react/renderer/textlayoutmanager/RCTAttributedTextUtils.mm:170-172`) y en Android (`ReactAndroid/src/main/java/com/facebook/react/views/text/TextLayoutManager.kt:306-307`). Leído en el código, sin ver en un teléfono.
5. **En el navegador solo se vio esperar al enlace suelto.** El de la frase abre una dirección, y en web esa promesa acaba en el acto. Sus estados los cubre Jest.
6. **Un fallo no deja señal propia:** el enlace vuelve a su estado normal. Las otras piezas vacían el relleno hacia el dedo (§15.9); aquí no hay relleno.
7. **Mientras espera, el lector de pantalla lo da por desactivado y ocupado,** como la fila (`packages/native/src/ListItem.tsx:55`, `:66`).
8. **En la app de ALBA la espera solo dura en iOS:** según su propio comentario, la promesa acaba al cerrar el navegador «en iOS» (`colombia-estudia/apps/mobile/src/ui/WebLink.tsx:5`). Qué hace en Android no lo he comprobado.
9. **El enlace en frase sigue sin señal al pulsarlo** (`suppressHighlighting`); solo se atenúa si espera. Ya era así en §15.10.

### 15.12 Iconos vivos en native, tanda A1 (2026-11-28)

**El encargo.** Jhonny pegó un encargo para tener animaciones «tipo Lottie» en `@fluxus-ui/native`, siguiendo §14.36: el resultado de Lottie, no su formato. Lo audité contra los repositorios y propuse cambios; respondió «comienza».

**Lo que se decidió en la auditoría:**

- **Muelles:** los iconos usan los del motor de la web, para moverse igual en las dos plataformas. Los componentes usan los tokens.
- **La tanda A se parte en dos.** A1 es el motor en native, los iconos que ya existen y el estado tomado del control. A2 son los iconos nuevos, que necesitan revisión de diseño.
- **Fuera de esta tanda:** `Composer`, que no existe en Fluxus ni en ALBA; los PNG de la barra de pestañas, que es una decisión de diseño; y el elemento compartido, que es trabajo de la app y exige Reanimated 4.8.
- **`hover` no se dispara en native,** igual que en la web: un dedo no es un puntero (§14.36, auditoría 7).
- **Sin respuesta todavía:** si ALBA añade `react-native-svg`. Hoy no lo tiene (`colombia-estudia/apps/mobile/package.json`), así que esta tanda solo se ve en el ejemplo de Fluxus.

**Lo que se investigó** (28 de noviembre de 2026):

| Pregunta | Respuesta | Fuente |
|---|---|---|
| ¿Qué props de SVG anima Reanimated? | `useAnimatedProps` mueve cualquier prop animable. Su guía marca `strokeWidth`, `strokeDasharray` y `opacity` como animables en Android, iOS y web. No habla de `transform` ni de `matrix` en SVG | docs.swmansion.com/react-native-reanimated/docs/guides/animating-svg |
| ¿`pathLength` existe en native? | No. En `react-native-svg` 15.16.0 solo lo pasa la capa web (`src/web/utils/index.ts:80`); `src/fabric/PathNativeComponent.ts` no lo tiene | Leído en el paquete |
| ¿Un `withSpring` que se invierte conserva su velocidad? | No. Desde Reanimated 4.7 recorta la velocidad que se aleja del nuevo destino (`src/animation/spring/spring.ts:189-197`, igual en 4.7.1 y 4.8.0; ver §15.14). La web la conserva (`core/src/spring.ts`, `retarget`) | Leído en los dos paquetes |
| ¿Hay animaciones propias en Reanimated? | Sí: `defineAnimation` es pública (`src/index.ts:33`), con `onStart` y `onFrame` | Leído en el paquete |

**Diseño.**

1. **El mismo dato.** `Icon` de `@fluxus-ui/native/icon` recibe el `IconDef` de `@fluxus-ui/icons`, sin copiarlo.
   - `@fluxus-ui/icons` exporta además `poseOf`, `parse` e `ICON_SPRINGS`, con los tres muelles del motor: estado 320 · 26, empujón 180 · 12 y vuelta 120 · 20. `attach.ts` los toma de ahí, y la web no cambia.
   - `@fluxus-ui/icons` pasa a 0.3.0.
   - `@fluxus-ui/native` lo declara como dependencia opcional, solo para la entrada `icon`.
2. **La geometría se calcula, no se transforma.** La guía no garantiza `transform` en SVG, así que no se usa.
   - Cada trazado se normaliza una vez: `H` y `V` pasan a `L`, el mismo dibujo, y cada número sabe qué es (punto, radio, ángulo o bandera de arco).
   - En cada fotograma, en el hilo de la interfaz, se interpolan los números y se aplican el desplazamiento, el giro y la escala alrededor del pivote. Los radios se multiplican por la escala, el ángulo de los arcos suma el giro, y el trazo pasa a 1,5 × escala. Es lo mismo que hace la transformación SVG de la web con una escala uniforme.
   - **En reposo,** sin transformación ni deformación en curso, el trazado es el texto original. Es el mismo que escribe `attrsOf` en la web (`pose.ts:78`).
3. **Dibujar sin `pathLength`.**
   - La longitud de cada trazado se calcula una vez en JS, aplanando curvas y arcos. Entre dos trazados, la longitud se interpola y se multiplica por la escala.
   - El guion es `[dibujado × L, 2L]`.
   - Si `draw` pasa de 0,999, va un guion más largo que el trazado: entero.
   - Si `draw` u `o` bajan de 0,001, la parte va a opacidad 0, como `visibility: hidden` en la web. Así no queda un punto por el extremo redondo.
4. **El muelle propio.** `withFluxSpring`, sobre `defineAnimation`, es el mismo integrador que la web: Euler semi-implícito con pasos de 1/120 s y cuadros de 4/60 s como máximo.
   - **Al empezar, toma la velocidad de la animación anterior,** sin recortarla, y le suma la suya. Por eso un estado que vuelve al de partida da la vuelta con su velocidad, como el `retarget` de la web.
   - **Los empujones (`kicks`)** suman su velocidad a la que ya llevaba esa propiedad.
5. **El motor del estado** es el de `attach.ts:96-138`, con un valor compartido de 0 a 1 por icono.
   - **Vuelta al estado de partida a mitad de camino:** el mismo valor vuelve a su otro extremo.
   - **Cualquier otro estado:** sale de la pose en la que está, calculada en JS con el último valor.
   - **Cada parte** tiene su `lag`.
   - **Un cambio de `progress`** vuelve a apuntar desde donde está.
   - **Los empujones** son un valor por parte y propiedad, que se suma a la pose. Una vuelta entera vuelve a 0 al parar.
6. **El estado del control.** `IconHost` es un contexto de la entrada principal, sin SVG.
   - Lo dan `Button`, `Card` y `ListItem`, y con `ListItem` también `MenuItem` y las opciones de `Select`.
   - **`on`:** el control lo está cuando lleva `aria-expanded` o `aria-checked` a `true`. El disparador de `Menu` y `Popover` ya recibe `aria-expanded` (`Popover.tsx:62-63`): un `menu` dentro de él se convierte en cruz sin que la app haga nada.
   - **Pulsar** el control da el empujón `press`.
   - **La propiedad `state` del icono** manda sobre la del control.
7. **Movimiento reducido** (`useReducedMotion`): los estados cambian de una vez y no hay empujones.
8. **Un icono sin estados ni empujones** no lleva nada animado. Pinta los trazados de su reposo sin Reanimated, como hasta ahora, para no gastar vistas animadas en una lista.
9. **Cámara lenta.** `setMotionScale(k)` en `motion.ts` estira el tiempo de todas las animaciones de Fluxus:
   - los muelles de los tokens, con rigidez / k² y amortiguación / k;
   - las duraciones, × k;
   - `withFluxSpring`, que divide su reloj entre k.

   Es para la pantalla «Movimiento» del ejemplo y para depurar. Se lee al lanzar cada animación.

**Lo que no hace, desde el diseño:**

- Ningún bucle.
- No dibuja en dirección contraria a la del trazado.
- Un trazado con varios `M` se dibuja como uno solo, como en la web.

**Pruebas:**

- **Jest:**
  - En cada estado de cada icono de `@fluxus-ui/icons`, una vez quieto, cada parte deja el mismo trazado que `attrsOf` y la misma opacidad y el mismo guion.
  - Un cambio de estado pasa por valores intermedios.
  - Una vuelta a mitad de camino no salta y conserva la velocidad.
  - Con movimiento reducido, el cambio es de una vez.
  - El control da el estado y el empujón.
- **En un navegador,** con el ejemplo exportado:
  - el trazado de cada parte, fotograma a fotograma: sin saltos, con la vuelta a mitad de camino;
  - el reposo idéntico al de la web.
- **Peso de la entrada `icon`:** antes, 718 B minificada y 476 B con gzip -9, sin las librerías ni el tema compartido.

**Lo construido.**

| Fichero | Qué hace |
|---|---|
| `packages/icons/src/pose.ts` | `ICON_SPRINGS`, los tres muelles del motor. `index.ts` exporta además `poseOf`, `attrsOf`, `draws` y `parse`. `@fluxus-ui/icons` pasa a 0.3.0 |
| `packages/icons/src/attach.ts` | Toma sus muelles de `ICON_SPRINGS`; la web no cambia (`verify-icons.mjs`, 49 de 49) |
| `packages/native/src/icon-shape.ts` | `outline`: un trazado normalizado, con qué es cada número y su longitud. `written`, un *worklet*: el trazado movido, girado y escalado |
| `packages/native/src/icon.tsx` | `Icon`: si el icono tiene estados o empujones, un `AnimatedPath` por parte con `useAnimatedProps` y el motor de `attach.ts`; si no, los `Path` de su reposo, sin nada animado. Nuevas propiedades: `state` y `progress` |
| `packages/native/src/icon-host.tsx` | `IconHost`: si el control está activo, su color y sus empujones. Lo dan `Button`, `Card` y `ListItem` |
| `packages/native/src/motion.ts` | `withFluxSpring`, sobre `defineAnimation`; `setMotionScale` y `ms` |
| `pending.tsx`, `Skeleton.tsx`, `Swap.tsx`, `overlay.tsx`, `presence.tsx` | Sus duraciones pasan por `ms`, para la cámara lenta |
| `packages/native/src/Button.tsx` | Además del contexto de los iconos: el icono y el texto van en fila, y el icono toma el color del botón |
| `packages/native/__tests__/icon.test.tsx` | Ocho pruebas nuevas |
| `examples/native/App.tsx` | Una vista «Movimiento»: los 31 iconos (cada pulsación los lleva al estado siguiente), el progreso, la cámara lenta y tres iconos dentro de controles. Lo que se ve se elige ahora con un `Select`, porque siete pestañas no caben. `Tabs` sigue en «Piezas», con la pestaña que espera |
| `verify-native.mjs` | Una comprobación nueva, `liveIconsMoveAsOnTheWeb`; `@fluxus-ui/icons` y `icon-shape.ts` entran entre las dependencias opcionales y los ficheros de la entrada `icon` |
| `packages/native/package.json` | `@fluxus-ui/icons >=0.3.0` como dependencia opcional. Versión 0.3.0, aunque la 0.2.0 no se llegó a publicar, porque ALBA ya tiene copiada una 0.2.0 sin esto |

**Cómo se comprobó.**

- **Tipos:** `tsc` sin errores en el paquete y en el ejemplo.
- **Jest:** 84 de 84, de ellas ocho de iconos. React Native SVG solo pasa al componente nativo las props que conoce, así que en las pruebas `Path` es una vista que las conserva todas.
  1. En cada estado de los 31 iconos, con el progreso a 0,4, más de cien partes dejan lo mismo que `attrsOf`. Comparan el trazado; si la web usa transformación, los puntos bajo esa transformación (menos de 0,03 unidades), los radios y el grosor del trazo. Comparan también la opacidad, si está oculta y cuánto está dibujada.
  2. `menu` pasa por trazados intermedios y acaba exactamente en la cruz.
  3. `chevron`, devuelto a los 64 ms: el fotograma siguiente sigue girando hacia donde iba, después vuelve, nunca da más de 25° en un fotograma y acaba en su reposo exacto.
  4. Dentro de un `Button` con `aria-expanded`, `chevron` está abierto; pulsar el botón hace girar `refresh`, que vuelve a su reposo.
  5. `busy` empuja la flecha de `upload`; un cambio de progreso no la empuja y el relleno llega a 0,25 y a 0,75.
  6. Con movimiento reducido, el cambio es inmediato y no hay empujón.
  7. `inbox` no lleva nada animado.
  8. A escala 4, a los 600 ms el cambio aún no ha llegado; a escala 1, sí.
- **`node verify-native.mjs`:** 29 de 29.
- **Las suites de la web:** todas pasan, también `verify-icons.mjs` (49 de 49) con `attach.ts` tomando sus muelles de `ICON_SPRINGS`. `docs/icons.html` se reconstruye porque su prueba exige que sea más nuevo que `packages/icons/src`.
- **En un navegador** (el ejemplo exportado, Chromium sin pantalla, 390 × 844), sin errores en la consola:
  - **Reposo:** 105 partes en todos los estados, pulsando cada icono, coinciden con `attrsOf` de la web: el trazado, la opacidad y lo dibujado.
  - **Deformación:** el `menu` del disparador de `Menu` se convierte en cruz al abrirse, sin que el ejemplo le pase nada, con 15 formas distintas y como mucho 1,03 unidades por fotograma.
  - **Vuelta a mitad de camino:** `chevron`, devuelto a los 70 ms, sigue girando, vuelve y acaba en su reposo exacto.
  - **Pulsación:** `refresh` da su vuelta al pulsar el botón y vuelve.
  - **Cámara lenta:** el mismo cambio para en 541 ms a escala 1 y en 2.009 ms a escala 4.
  - **Fotogramas:** con los 31 iconos cambiando a la vez, el intervalo entre fotogramas en el percentil 95 es de 16,8 ms; con la CPU cuatro veces más lenta, 33,4. En la web, Reanimated corre en el hilo de JavaScript; no dice nada de un teléfono.
- **Peso de la entrada `icon`**, con el mismo método: 7.327 B minificada y 3.570 B con gzip -9, frente a 718 y 476.
  - Es el código propio de `icon.tsx` e `icon-shape.ts`. `motion.ts`, compartido con la entrada principal, pesa aparte 1.244 y 664.
  - El *plugin* de *worklets* de la app añade a eso el texto de cada *worklet*. Eso no lo he medido.

**Auditoría.**

Errores míos encontrados al construir, ya corregidos:

1. **Un empujón desde el reposo no se movía.** Reanimated se salta una animación cuyo destino es donde ya está el valor (`src/valueSetter.ts:36-41`), y un empujón empieza y acaba en 0. La animación propia empieza con `current` a `NaN`.
2. **Leer `slow.value` durante el render** hacía avisar a Reanimated. `presence()` corre en el render. `ms` lee ahora una copia en JS, y los *worklets* leen el valor compartido.
3. **`ms` no existía** cuando `timing` se convertía en *worklet*, porque estaba declarada después: 14 pruebas rompían. Va antes.
4. **En el ejemplo,** el `menu` de un icono y el disparador de `Menu` tenían el mismo `testID`.
5. **En un `Button`, el icono y el texto quedaban uno encima del otro.** Venía de antes: el contenedor que desliza el texto no era una fila. Lo es ahora, y el icono toma el color del botón.
6. **Una prueba mía esperaba un empujón** al cambiar a la vez el estado y el progreso. La web no lo da en ese caso: si cambia el progreso, apunta desde donde está (`attach.ts:184`). La prueba se corrigió; el motor ya era como la web.

Lo que queda sin comprobar o abierto:

1. **Nada de esto se ha visto en un teléfono.** Los trazados se han visto en la web y en Jest. En iOS y Android `react-native-svg` dibuja otro código.
2. **El guion se calcula con una longitud aproximada.** Las curvas y los arcos se aplanan en 24 y 32 tramos. Si la longitud real es algo mayor, en `draw` menor que 1 el trazo dibujado se queda un poco corto; entero no se ve, porque el guion mide el doble.
3. **`strokeDasharray` en un array animado** está en la guía de Reanimated, pero no lo he visto en un teléfono.
4. **Los 60 fps** solo se pueden medir en un teléfono: Perf Monitor con «Show Perf Monitor» o `adb shell dumpsys gfxinfo`, con la vista «Movimiento» y los 31 iconos cambiando.
5. **Cada icono vivo lleva un valor animado por parte y cuatro por empujón.** En una lista larga eso suma. Los iconos sin estados no llevan ninguno.
6. **Un texto como hijo de `Button`** sigue sin tomar el color del botón; solo el texto que es una cadena. Viene de antes.
7. **ALBA no tiene `react-native-svg`**, así que no puede usar esto sin añadirlo y hacer una build nativa nueva.
8. **Los iconos nuevos que pidió ALBA** van en la tanda A2.


### 15.13 Iconos vivos en native, tanda A2: los iconos de ALBA y los PNG de la barra de pestañas (2026-11-28)

Jhonny: «puedes continuar y revisa también esto», con el mismo encargo de §15.12. Quedaban dos puntos de la tanda A:

- **El punto 6:** los iconos que pide ALBA.
- **El punto 7:** un comando que exporte cada icono en reposo como PNG teñible.

En la auditoría yo había dejado el punto 7 fuera como decisión de diseño. El encargo lo pide, y un comando no cambia nada de ALBA hasta que ALBA decida usarlo, así que se hace.

**Los iconos.** Dibujados con las reglas de `validateIcon`, en la rejilla de 16 con trazo de 1,5, y dentro de ella con su trazo (`verify-icons.mjs`, `nothingLeavesTheGrid`). Uno por fichero, en `packages/icons/src/icons/`.

| Petición | Icono | Estados | Gesto |
|---|---|---|---|
| Enviar («sale y vuelve») | `send` | — | `press`: sale en diagonal y vuelve con el muelle de los empujones |
| Reloj («enviando») | `clock` | `busy`: la aguja de las horas avanza 30° | Al entrar en `busy`, la minutera da una vuelta entera |
| Doble visto | `check-double` | `single`: solo el primero (enviado). Volver al reposo escribe el segundo (leído) | — |
| Reintentar | `retry` | — | `press`: una vuelta entera hacia atrás. Es `refresh` al revés: refrescar es traer lo nuevo; reintentar, repetir lo que falló |
| Buscar | `search` | — | `press`: la lupa cede y vuelve |
| Filtro | `filter` | `on`: un punto dice que hay un filtro puesto | `press`: el embudo gotea |
| Ojo y ojo tachado | `eye` | `off`: el párpado baja (se deforma), la pupila se va y un trazo lo cruza | — |
| Sin conexión | `wifi` | `off`: los arcos se apagan y un trazo los cruza | — |
| Teléfono | `phone` | — | `press`: suena |
| Burbuja de chat | `chat` | `typing`: tres puntos dentro | `press`: cede y vuelve |
| Personas | `users` | — | `press`: salta una y después la otra |
| Libro (lectura) | `book` | `on`: las líneas se escriben en las páginas | — |
| Examen | `exam` | `done`: sus casillas se marcan | Al entrar en `done`, la tablilla late |
| Medalla (constancia) | `medal` | — | `press`: se balancea en su cinta |
| Tarjeta (pagos) | `card` | — | `press`: se desliza, como al pasarla |
| Ayuda | `help` | — | `press`: ladea la cabeza |
| Info | `info` | — | `press`: el punto salta |
| Enlace externo | `external` | — | `press`: la flecha sale un poco |
| Descargar | `download` | `busy` (la bandeja se llena con el progreso) y `done` (visto), como `upload` | Al entrar en `busy`, la flecha baja |
| Ajustes | `settings` | — | `press`: los tres mandos se mueven y vuelven. Primero dibujé un engranaje; a 16 px se leía como un sol, y se cambió por mandos deslizantes |
| Mapa (ruta) | `map` | `on`: se dibuja una ruta | — |
| Candado que abre y cierra | `lock` | Ya existía, con `open` (§14.36) | — |

Son 21 nuevos, 52 en total. Ninguno en bucle: el «enviando» del reloj es una vuelta, no un giro sin fin (§14.36, «Lo que no hace»).

**El comando de los PNG.** Va en `@fluxus-ui/icons`, como `fluxus-icons-png`:

- **Uso:** `npx fluxus-icons-png --out assets/tabs [--size 24] [--icons chat,users]`.
- **Qué escribe:** por cada icono, `nombre.png`, `nombre@2x.png` y `nombre@3x.png`. Es el reposo de `iconMarkup`, en negro sobre transparente, en el tamaño pedido en puntos, con los sufijos de densidad que entiende `require` en React Native.
- **Teñible:** `NativeTabs.Trigger.Icon` acepta `src` con `renderingMode` (`expo-router/build/native-tabs/types.d.ts:229-240`). En `template` solo cuenta la opacidad, y la barra pone su color.
- **El rasterizador** es `@resvg/resvg-js`, dependencia opcional. Pesa varios megas por plataforma y solo lo necesita quien exporta. Sin él, el comando dice cómo instalarlo.
- **Lo que no puede:** el PNG es el icono quieto. La barra nativa no mueve un SVG de React; si se quiere movimiento allí, los símbolos del sistema (`sf`, `md`) lo traen.

**Lo construido.**

| Fichero | Qué hace |
|---|---|
| `packages/icons/src/icons/*.ts` | Los 21 iconos de la tabla |
| `packages/icons/src/index.ts` | Los exporta; 52 en total |
| `packages/icons/bin/icons-png.mjs` | `fluxus-icons-png` y `writeIconPngs` |
| `packages/icons/package.json` | `bin` y `files` con el comando; `@resvg/resvg-js >=2.6` como dependencia opcional y de desarrollo |
| `packages/icons/README.md` | El comando |
| `build-icons-docs.mjs` → `docs/icons.html` | Los 21 entre los vivos |
| `verify-icons.mjs` | Cuenta 52 iconos y 77 estados; una comprobación nueva, `threeDensitiesWithAlpha` |

**Cómo se comprobó.**

- **`verify-icons.mjs`:** 50 de 50. Incluye que los 52 cumplen las reglas, que cada uno pesa menos de 400 B, que los 77 estados en reposo son su marcado y que ninguno se sale de la rejilla.
- **Los PNG:** `chat` y `lock` salen a 24, 48 y 72 px, RGBA. Los 52 iconos dan 156 ficheros.
- **Jest de native:** 84 de 84. La prueba del reposo recorre ahora los 52 iconos.
- **En un navegador, con el ejemplo exportado:** las 205 partes de los 77 estados, pulsando cada icono en «Movimiento», coinciden con `attrsOf` de la web. La deformación, la vuelta a mitad de camino, la pulsación y la cámara lenta siguen como en §15.12. Sin errores en la consola.
- **A ojo:** una hoja con cada icono en cada estado, a 48 y a 16 px.

**Auditoría.**

Errores míos encontrados al construir, ya corregidos:

1. **Ajustes:** el primer engranaje, de ocho dientes, se leía como un sol a 16 px. Se cambió por tres mandos deslizantes.
2. **Medalla:** la primera, con un círculo dentro, se leía como un insecto a 16 px. Lleva un «1».
3. **El comando:** `iconMarkup` no escribe `xmlns`, y sin él `resvg` no reconoce el SVG. El comando lo añade al rasterizar; el marcado de la web no cambia.

Lo que queda abierto:

1. **Los dibujos son míos y de primera mano,** como los de §14.36. Un diseñador tiene que revisarlos, sobre todo a 16 px.
2. **`check-double` en reposo son los dos vistos (leído);** `single` es enviado. Lo elegí para que el paso a «leído» escriba el segundo. No lo ha decidido nadie de ALBA.
3. **ALBA tiene hoy en su barra símbolos del sistema** (`app/(equipo)/_layout.tsx:19`). Cambiarlos por estos PNG es una decisión suya; el comando solo lo hace posible.
4. **`react-native-svg` sigue sin estar en ALBA,** así que en su app no se mueve ninguno.


### 15.14 El movimiento de los componentes, tanda B (2026-11-28)

La tanda B del encargo de §15.12. Jhonny: «hecho puedes continuar».

**Reglas, las del encargo:**

- Solo los muelles y las duraciones de los tokens.
- En el hilo de la interfaz.
- Se puede interrumpir.
- Respeta el movimiento reducido.

Los muelles de los tokens son `snappy` 300 · 24, `smooth` 170 · 26 y `bouncy` 210 · 14. Las duraciones son `fast` 150 ms, `normal` 250 ms y `slow` 500 ms (`generated/tokens.ts:160-209`). Un muelle no tiene duración fija: la que se da es la que tarda en asentarse, medida en el navegador.

**Un visto dibujado sin SVG.** La entrada principal no puede usar `react-native-svg` (`optionalLibrariesOnlyInTheirEntries`). `Tick` (en `marks.tsx`) dibuja el visto con dos barras: cada una crece desde su origen con `scaleX` y `transformOrigin` a la izquierda, y gira para seguir el trazo de `tick` (`M3.5 8.5 L6.5 11.5 L12.5 4.5`). La segunda empieza donde acaba la primera, repartiendo el recorrido según su longitud. `Bang`, la exclamación, es una barra que crece y un punto que aparece después. Solo se anima `transform` y `opacity`.

**Lo que se mueve:**

| Pieza | Qué se mueve | Muelle o curva | Cuánto |
|---|---|---|---|
| `Button` con `feedback` | Si la promesa se cumple, el texto se va (`fast`), se dibuja un visto (`snappy`), se queda `slow` y el texto vuelve (`fast`). Si falla, el texto se sacude una vez | `snappy`; la sacudida, `bouncy` con un empujón de 160 pt/s | Unos 1,1 s el visto; unos 0,6 s la sacudida |
| `Checkbox` | La marca se dibuja con `Tick`, y el guion de `mixed` crece | `snappy` | Lo que tarde en asentarse |
| `Switch` | Pulsado, el pulgar se ensancha un 15 % hacia donde va; suelto, vuelve | `snappy` | Mientras dura el dedo |
| `RadioGroup` | El punto crece (ya lo hacía), y pulsado el aro cede al 92 % | `snappy` | Mientras dura el dedo |
| `Toast` | Entra subiendo y sale bajando con muelle; su marca se dibuja según el tono: visto (`success`), exclamación (`danger`, `warning`), punto (`info`) | `smooth`; la marca, `snappy` | — |
| `Bubble` con `status` | `sending`: un aro quieto (sin bucle). `sent`: se dibuja un visto. `read`: se dibuja el segundo. `failed`: la burbuja se sacude una vez y aparece una exclamación | `snappy`; la sacudida, `bouncy` | — |
| `EmptyState` con `icon` | Al aparecer, el icono sube 6 pt y crece del 85 %, una vez | `bouncy` | — |
| `Progress` | Ya avanzaba con `smooth` moviendo solo `transform` (`Progress.tsx:22-27`). No cambia | `smooth` | — |
| `Success` (nueva, en la entrada `icon`) | Crece del 60 % y el icono `check` pasa de `off` al reposo: el círculo se dibuja y después el visto | `bouncy` para crecer; el motor de iconos para el trazo | — |

**La háptica** va en su propia entrada, `@fluxus-ui/native/haptics`, con `expo-haptics` como dependencia opcional. Exporta `haptic('success' | 'warning' | 'error' | 'light' | 'medium' | 'selection')`.

- `Success` no la llama: avisa con `onShown`, y la app hace `onShown={() => haptic('success')}`.
- Así `Success` no obliga a instalar `expo-haptics`, ni `haptics` a instalar `react-native-svg`.

**Movimiento reducido:**

- El visto y la exclamación aparecen dibujados, sin recorrido.
- No hay sacudidas ni crecimientos.
- El `Toast` y el `EmptyState` entran sin desplazarse.

**Fuera de la tanda, como se dijo en la auditoría:**

- **`Composer`:** no existe ni en Fluxus ni en ALBA, que usa `TextArea` y `Button` (`colombia-estudia/apps/mobile/src/messages/Thread.tsx:159-170`).
- **Tirar para actualizar:** se queda nativo. `RefreshControl` solo acepta colores, título, tamaño y desplazamiento (`react-native/Libraries/Components/RefreshControl/RefreshControl.js:30-94`).
- **El elemento compartido:** es trabajo de la app y exige Reanimated 4.8. Los encabezados de ALBA no son nativos (`app/(equipo)/mensajes/_layout.tsx:4`), así que la limitación de los encabezados no le aplica.

**Lo construido** (28 de noviembre de 2026). Cambia respecto al diseño en tres cosas:

1. **La háptica llega por registro, no por import.** ALBA lo pidió así: «Si un componente de la entrada principal puede usar háptica o un icono animado, que lo reciba por registro o por propiedad, nunca por un import directo».
   - `feel.ts`, en la entrada principal, no importa nada. Guarda una función con `setHaptics(fn)`, y `feel(kind)` la llama si existe. Si no existe o falla, no pasa nada.
   - `@fluxus-ui/native/haptics` exporta `haptic(kind)` y `enableHaptics()`. `enableHaptics()` registra `haptic` y devuelve cómo quitarlo. La app lo llama una vez, en su raíz.
   - Con eso se sienten: el `Button` con `feedback` (éxito o error), el `Checkbox`, el `Switch` y la `RadioGroup` al cambiar (`selection`), y `Success` cuando el visto está dibujado.
   - Así `Success` llama a `feel('success')` él mismo, en vez de dejarlo a `onShown`, que se queda para lo que la app quiera hacer.
2. **Una sola marca, `Mark`, con tres trazados:** `TICK`, `DASH` y `BANG` (`marks.tsx`). Cada barra crece en su tramo del recorrido, con `scaleX`, `rotate` y `transformOrigin` en su arranque. Mientras su tramo no ha empezado, tiene opacidad 0: el muelle `snappy` se pasa un poco de 0 al borrar, y sin eso quedaba una astilla.
3. **El botón espera a que el texto se vaya.** El visto se dibuja `fast` después de cumplirse la promesa, y se borra `normal + slow` después; el texto vuelve tras otro `normal`. En el navegador, el visto y el texto no coinciden en ningún fotograma.

**Las dependencias opcionales, la regla de ALBA:**

- `react-native-svg` y `@fluxus-ui/icons` solo los importa la entrada `/icon`; `expo-haptics`, solo la entrada `/haptics`. Las tres van en `peerDependenciesMeta` como opcionales.
- La entrada principal no las importa. Una app que no las tenga sigue funcionando: sin háptica no se siente nada, y sin `/icon` no hay iconos vivos.
- Lo que la entrada principal pueda mostrar de esas entradas lo recibe:
  - la háptica, por registro (`enableHaptics`);
  - un icono, por propiedad (`EmptyState icon`, el contenido de `Button`, `ListItem` o `Card`).
- Las marcas del `Toast`, de la `Bubble`, del `Checkbox` y del botón se dibujan con vistas, sin SVG, por eso viven en la entrada principal.
- `verify-native.mjs` lo comprueba (`optionalLibrariesOnlyInTheirEntries`).
- ALBA instala `expo-haptics` ~58.0.8 y `react-native-svg` 15.16.0, las de Expo 58, y fuerza una sola copia de cada una en su `metro.config.js`. El ejemplo hace lo mismo (`examples/native/metro.config.js`, `ONE_OF_EACH`).

**Versiones.** Nada de las tandas A1, A2 y B pide Reanimated 4.8. ALBA está en 4.7.1, con worklets 0.13.0, y el ejemplo de Fluxus también.

- `@fluxus-ui/native` se prueba con 4.8.0 en sus `devDependencies`.
- Lo que usa se leyó también en el paquete 4.7.1:
  - `defineAnimation` sigue exportada (`src/index.ts:33`);
  - la comprobación del valor de partida está en `src/valueSetter.ts:37`.
- `useReducedMotion`, `withDelay`, `FadeInDown` y `FadeOutDown` con `springify`, y `LinearTransition`, ya existen en 4.7.

**Auditoría.**

1. **Corrijo una cita de §15.12.** Allí dice que Reanimated recorta la velocidad de un muelle invertido en `src/animation/spring/spring.ts:189-197`, sin decir de qué versión. Lo leí en la copia 4.8.0. En la 4.7.1 está igual y en las mismas líneas: comprobado en esta tanda.
2. **Una promesa rápida no daba respuesta.** Si se cumplía antes de que el botón se pintara esperando, el visto no salía nunca: escuchaba el cambio de `waiting`. Lo encontró la prueba. Ahora `useAsyncPress` avisa de cómo acabó la pulsación con un segundo argumento, `onEnd(failed)` (`pending.tsx`).
3. **El visto y el texto se veían juntos**, unos 800 ms en la primera versión. Ahora se turnan (punto 3 de «Lo construido»).
4. **La astilla** al borrar el visto: arreglada con la opacidad (punto 2).
5. **Un falso positivo de `verify-native`:** dos comentarios nombraban `expo-haptics` y `@fluxus-ui/icons`. Los reescribí sin el nombre.
6. **Medido en el navegador** (la exportación web del ejemplo, Playwright):
   - el visto del botón se dibuja unos 300 ms después de la promesa;
   - la sacudida llega a 5,5 pt, cruza el centro tres veces y acaba en 0;
   - el pulgar del `Switch` llega a 1,15 pulsado y vuelve a 1;
   - la burbuja pasa por los cuatro estados;
   - el icono del `EmptyState` sube de 6 a 0 y crece de 0,85 a 1;
   - `Success` crece de 0,6 a 1, con un rebote hasta 1,07, y dibuja el círculo y el visto.

   Sin errores en la consola. Los 205 trazos de los iconos de A1 siguen coincidiendo con la web.
7. **Las pruebas:**
   - Jest, 96 de 96, de ellas 12 nuevas en `motion.test.tsx`;
   - `verify-native.mjs`, 30 de 30;
   - `tsc` limpio en el paquete y en el ejemplo.
8. **Sin ver en un teléfono.** Lo que hay que mirar está en la lista de abajo.
9. **Fuera de la tanda, sigue igual:** `Composer`, tirar para actualizar y el elemento compartido.

**Para mirar en un teléfono** (el ejemplo, pestaña «Movimiento», sección «Componentes»):

- «Guardar»: el texto se va, se dibuja el visto, se borra y vuelve el texto, con un toque de éxito.
- «Fallar»: el texto se sacude una vez, con un toque de error.
- El `Checkbox`, el `Switch` y la `RadioGroup`:
  - la marca se dibuja;
  - el pulgar se ensancha mientras se pulsa;
  - el aro cede;
  - un toque leve al cambiar.
- «Aviso bien», «Aviso mal» y «Aviso info»: el aviso sube con muelle, su marca se dibuja y baja al irse.
- «Siguiente estado»: la burbuja pasa por enviando, enviado, leído y fallido; al fallar se sacude.
- «Otra vez»: el icono del estado vacío sube y crece, y `Success` crece, dibuja su círculo y su visto, y se siente.
- Con «Reducir movimiento» activado en el teléfono: nada se sacude ni crece, y las marcas aparecen ya dibujadas.
- En Android y en iOS, que el pulgar se ensanche hacia donde va y que las barras del visto crezcan desde su arranque: los dos usan `transformOrigin`, fijo, no animado. En la web se cumple; en un teléfono no se ha visto.

## 16. Publicación en npm

### 16.1 El scope `@fluxus-ui` y el renombrado (2026-11-27)

Jhonny creó el repositorio `github.com/Jhony0709/fluxus` y, en npm, la organización `fluxus-ui`: «ya quedó fluxus-ui».

**Por qué no `@fluxus`.** El scope es de otra cuenta: `npm search` devuelve `@fluxus/sdk`, `@fluxus/http` y `@fluxus/constants`, del usuario `garyhe`. Son los únicos tres nombres con el scope viejo que quedan en este documento.

**Este documento se lee con los nombres nuevos.** Las secciones anteriores se escribieron cuando los paquetes eran `@fluxus/core`, `@fluxus/react`, `@fluxus/ui`, `@fluxus/icons` y `@fluxus/native`. El renombrado las cambió también: donde dicen `@fluxus-ui/…` antes de esta fecha, el código de entonces decía `@fluxus/…`.

**Lo que se hizo.**

- **El renombrado, con un script** (`@fluxus/` → `@fluxus-ui/`, también dentro de las expresiones regulares de las suites):
  - en Fluxus, 180 ficheros y 1211 sustituciones: los cinco `package.json`, los imports, las suites, los generadores de documentación, las páginas de `docs/`, los ejemplos y el lockfile;
  - en social-studio, 140 ficheros y 429 sustituciones: las cuatro copias, los imports del panel, `next.config.ts`, `tsconfig.json`, `reference/` y el lockfile. El diorama no se tocó.
- **La cabecera de cada hoja CSS** pasa de `@fluxus/ui — …` a `Fluxus — …`. Con el nombre nuevo, tres hojas se pasaban del kilobyte por uno o dos bytes: la cabecera cuenta en el presupuesto. `build-styles.mjs` escribe la misma.
- **Preparación de los paquetes que no depende de nadie:**
  - `repository` en los cinco, con su carpeta;
  - `publishConfig.access: public` en los cinco: un paquete con scope se publica privado si no se dice lo contrario;
  - `@fluxus-ui/react` pide `@fluxus-ui/core@^0.13.0`. Pedía `^0.12.0` con core en 0.13.0: no se habrían instalado juntos;
  - `@fluxus-ui/icons` depende de core con `workspace:^`. Con `workspace:*`, al empaquetar quedaba fijo en `0.13.0` exacto.

**Lo que falta para publicar** (guía completa en el documento «Publicar Fluxus en npm» del proyecto):

- `LICENSE` y `author`: los decide Jhonny;
- un README en `core`, `react`, `icons` y `ui`;
- el generador de temas para nativo como comando de `ui`: hoy vive en `scripts/`, que no se publica;
- `native` compilado, o la decisión de publicar su TypeScript tal cual.

**Auditoría.**

1. **En la nube, con el renombrado aplicado:** `pnpm install --frozen-lockfile` da el lockfile por bueno; `pnpm build` y `pnpm typecheck` pasan en los cinco paquetes; las 23 suites con recuento dan 1023 de 1023, y las tres sin recuento (`verify.mjs`, `verify-exit.mjs`, `verify-nowaapi.mjs`) terminan bien. El ejemplo nativo compila y se empaqueta para web.
2. **En el árbol de Jhonny se aplicó el mismo script,** no una copia de la nube. Comprobado después: no queda ningún `@fluxus/` salvo los tres de arriba; 23 ficheros clave coinciden por md5 con los de la nube; ninguna hoja pasa del kilobyte.
3. **El lockfile se cambió como texto,** no con `pnpm install`: en el Mac no puedo ejecutar una instalación. En la nube el mismo cambio de texto pasa `--frozen-lockfile`. **En el Mac hace falta `pnpm install` en los dos repositorios** para rehacer los enlaces de `node_modules`: hasta entonces nada arranca.
4. **social-studio no está verificado con sus herramientas.** No hay copia suya en la nube. Lo comprobado: no queda ningún `@fluxus/`, sus `package.json` y su `tsconfig.json` son válidos, y diez ficheros de las copias coinciden por md5 con los de Fluxus. Falta `pnpm type-check` y arrancar el panel.
5. **Las páginas de `docs/` se cambiaron como texto, sin reconstruirlas.** Llevan dentro paquetes de la web de versiones anteriores, como ya se anotó en §15.9.
6. **`examples/next-screens` no se ha probado.** Tiene su propio `node_modules`, instalado con npm, y una carpeta `vendor/` que git ignora: se renombró su contenido, pero hay que volver a instalar allí.
7. **colombia-estudia no se tocó.** Su copia de `native` sigue con el nombre viejo hasta que el chat de ALBA vuelva a copiarla.
8. **`@fluxus-ui/ui` repite «ui».** Es lo que da el scope elegido con el nombre que el paquete ya tenía. Cambiarle el nombre al paquete es una decisión aparte, y ahora es cuando sale barata: aún no hay nada publicado.

### 16.2 Lo que faltaba para publicar (2026-11-27)

Jhonny, tras intentar crear la organización `fluxus` y ver que no está disponible: «dejemos `fluxus-ui`, puedes continuar».

**Diseño.**

- **Licencia y autor.** Los cinco `package.json` ya decían MIT. Se añade el texto en `LICENSE`, en la raíz y en cada paquete: npm empaqueta el de la carpeta del paquete. Jhonny no dijo con qué nombre va el copyright: se pone el de su cuenta de GitHub, y es una línea que puede cambiar.
- **Un README por paquete,** en inglés como el de `native`: qué es, cómo se instala y un ejemplo. **Cada ejemplo se compila con `tsc` contra el paquete antes de escribirlo:** un README no se inventa una API.
- **El generador de temas para nativo, como comando.** `fluxus-native-theme --theme mi.tokens.json --out mi-tema.ts`, en `@fluxus-ui/ui`. Hasta ahora la app lo llamaba por una ruta a la carpeta de Fluxus, y `scripts/` no se publica. `build-native-tokens.mjs --theme` sigue funcionando y llama a lo mismo.
- **`native` se publica compilado, y se sigue trabajando con su fuente.**
  - `react-native-builder-bob` escribe `lib/`: JavaScript en módulos ES y los tipos.
  - En el monorepo, `main` y `exports` siguen apuntando a `src/`: el ejemplo y las pruebas no necesitan compilar nada.
  - Al empaquetar, `publishConfig` los cambia por los de `lib/`. Es una función de pnpm; se comprueba abriendo el paquete, no se da por hecha.
- **La prueba que cuenta:** los cinco paquetes empaquetados e instalados fuera del monorepo, en una app de Expo y en un proyecto web, sin enlaces al código fuente.

**Lo construido.**

- **`LICENSE`** (MIT) en la raíz y en los cinco paquetes, y `author` en sus `package.json`. **El copyright dice `Jhony0709`,** el nombre de la cuenta de GitHub: es lo único que sé con certeza, y Jhonny puede cambiarlo.
- **README** en `core`, `react`, `icons` y `ui`. El de `native` gana la orden de instalación y el comando del tema.
- **`packages/ui/bin/native-theme.mjs`,** publicado como el comando `fluxus-native-theme`. `scripts/build-native-tokens.mjs --theme` llama a la misma función.
- **`native` compilado:** `react-native-builder-bob` 0.44.1 como dependencia de desarrollo, `tsconfig.build.json`, los scripts `build` y `prepack`, y un `publishConfig` que al empaquetar cambia `main`, `types` y `exports` por los de `lib/`. `lib/` no se guarda en git.
- **`verify-native.mjs`:** 27 comprobaciones (2 nuevas): que lo publicado tiene las mismas entradas que la fuente, y que el comando del tema da el mismo fichero que el ejemplo.

**Auditoría.**

1. **Los cinco paquetes, empaquetados con `pnpm pack` e instalados con npm fuera del monorepo:**
   - cada uno lleva su `LICENSE`, su README y su `package.json`; `ui` lleva además el comando;
   - pesan 172 kB (`core`), 32 (`react`), 20 (`icons`), 120 (`ui`) y 112 (`native`, que lleva `lib/`, `src/` y los mapas);
   - el `package.json` empaquetado de `native` apunta a `lib/` en `main`, `types` y las cuatro entradas. Visto abriendo el paquete;
   - `icons` pide `@fluxus-ui/core@^0.13.0`, y npm instala los cuatro de la web juntos sin conflicto.
2. **En un proyecto web limpio:** las trece entradas probadas se importan como módulos ES, y `core` y `react` también con `require`. Los ejemplos de los cuatro README, tal como están escritos, compilan con `tsc` contra los paquetes instalados y con `skipLibCheck` apagado.
3. **En una app de Expo limpia,** con la configuración de Metro por defecto: `tsc` pasa contra los tipos de `lib/`, y se empaqueta para web y para iOS.
   - **Los worklets se transforman.** En el paquete de iOS sin minificar, las 26 funciones animadas de la librería compilada aparecen como worklets (`fluxusUi_motionJs1`, etcétera): el Babel de la app procesa también `node_modules`. Era la duda que dejaba abierta la documentación de builder-bob.
   - En el navegador, la app instalada se comporta igual que el ejemplo del monorepo: hoja, diálogo, confirmación, menú, `Popover`, acordeón, selector, el botón que falla y los tokens propios. La consola no da errores.
4. **Un fallo encontrado al probar instalado, y corregido:** el comando no hacía nada. npm lo instala como un enlace, y el fichero comparaba su ruta con la del enlace para saber si lo estaban ejecutando. Ahora compara con lo que el enlace apunta. En el monorepo no se veía.
5. **builder-bob pide Node 22.22.2, 24.15 o posterior.** En la nube hay 22.23.4. No sé qué Node hay en el Mac de Jhonny: si es anterior, `pnpm build` fallará en `native`.
6. **El lockfile no va en esta entrega.** La dependencia nueva lo cambia y el de la nube no es el de Jhonny: lo rehace su `pnpm install`.
7. **Sin ejecutar en un teléfono.** Que los worklets estén transformados en el paquete de iOS es buena señal, no una prueba de que la app instalada anima: eso se ve arrancándola.
8. **Sin publicar.** Nada de esto ha ido a npm: la cuenta, la llave de acceso y la primera publicación son de Jhonny.

### 16.3 Publicados (2026-11-27)

Jhonny publicó los cinco paquetes y pegó la página de la organización `fluxus-ui` en npm.

| Paquete | Versión | `latest` |
|---|---|---|
| `@fluxus-ui/core` | 0.13.0 | 0.13.0 |
| `@fluxus-ui/react` | 0.13.0 | 0.13.0 |
| `@fluxus-ui/icons` | 0.2.0 | 0.2.0 |
| `@fluxus-ui/ui` | 0.18.0 | 0.18.0 |
| `@fluxus-ui/native` | 0.1.0 | 0.1.0 |

**Cómo fue.** Pasaron por la publicación por etapas de npm: primero quedó en cada paquete un marcador `0.0.0-stage` («Temporary package placeholder for staged publishing») y las versiones de verdad en una cola, hasta que Jhonny las aprobó con su segundo factor. No sé qué orden las mandó a la cola: la documentación dice que eso lo hace `npm stage publish`, no un `publish` normal, y Jhonny no lo ha dicho.

**Lo que la documentación no decía y ahora se sabe:** tras aprobar, el marcador `0.0.0-stage` sigue en la lista de versiones de cada paquete, y `latest` pasa sola a la versión aprobada.

**Auditoría, instalando desde el registro** (no desde un `.tgz`):

1. **Proyecto web limpio:** `npm install` de los cuatro de la web sin conflicto; las trece entradas se importan; los ejemplos de los README compilan con `tsc`; `npx fluxus-native-theme` da el mismo tema que el ejemplo.
2. **App de Expo limpia:** con `@fluxus-ui/native@0.1.0`, `icons@0.2.0` y `core@0.13.0` del registro, pasan los tipos, se empaqueta para web y para iOS, y en el navegador funcionan la hoja, el menú y el selector, sin errores en la consola.
3. Lo publicado coincide con lo preparado: licencia MIT, `repository`, los rangos entre paquetes, el comando de `ui` y `main` de `native` apuntando a `lib/`.
4. **Sin ver en un teléfono,** como todo lo de `native`.

**Lo que sigue:** el publicador de confianza y el workflow de GitHub Actions, Changesets, y cambiar las copias de social-studio y colombia-estudia por los paquetes.

### 16.4 Segunda publicación: `icons` 0.3.0 y `native` 0.3.0 (publicados, 2026-11-28)

Jhonny: «publiquemos en npm». Salen los dos paquetes que cambiaron desde §16.3. `core`, `react` y `ui` no cambian: `git diff d4b6a8a HEAD` no toca sus carpetas. `native` 0.2.0 no llegó a publicarse, y lo que tenía va en la 0.3.0.

**Orden:** primero `icons`, porque `native` lo pide como opcional desde la 0.3.0.

**Un fallo encontrado antes de publicar, y corregido.** `icons` no tenía `prepack`, y su `dist/` en el árbol de Jhonny era del 27 de noviembre, de la 0.2.0, sin los iconos de A2 ni `ICON_SPRINGS`. Publicado así, habría salido la 0.3.0 con el código de la 0.2.0. Ahora su `package.json` tiene `"prepack": "pnpm run build"`, como `native`.

- `core`, `react` y `ui` tampoco lo tienen.
- No se toca ahora porque no se publican. El `build` de `ui` reescribe `css/` y `tokens/`, y hay que mirar antes si eso ensucia el árbol.

**Auditoría, con los dos `.tgz` de `pnpm pack`:**

1. **`icons`, 25 kB:**
   - lleva `dist`, `bin`, la licencia y el README;
   - instalado con npm en una carpeta vacía, trae `@fluxus-ui/core` 0.13.0 del registro;
   - da 52 iconos y `ICON_SPRINGS`, como módulo ES y con `require`;
   - instala el comando `fluxus-icons-png`.
2. **`native`, 167 kB:**
   - `main` y `types` apuntan a `lib/`;
   - tiene las entradas `.`, `icon`, `screen`, `blur`, `audio` y `haptics`.
3. **La app de Expo limpia de §16.2,** con los dos `.tgz`, `expo-haptics` 58.0.8 y Reanimated 4.7.1:
   - una pantalla con `enableHaptics`, `Button feedback`, `Bubble status`, `EmptyState icon` y `Success` pasa `tsc`;
   - se empaqueta para web y para iOS;
   - en el paquete de iOS, `marks`, `success`, `controls` e `icon` salen como worklets;
   - en el navegador, el visto del botón se dibuja, la burbuja llega a «leído» y `Success` está; la consola no da errores.
4. **Sin ver en un teléfono.**

**Cómo fue.**

1. **`pnpm --filter @fluxus-ui/icons publish` acabó en `EPRIVATE`:** npm intentó publicar el `package.json` de la raíz, que es privado. La orden con `--filter` venía de mi guía; no la había probado. Desde la carpeta de cada paquete, `pnpm publish` sí empaqueta el paquete.
2. **La subida directa dio `E404` en el `PUT`.** El paquete estaba bien construido: 25,3 kB y 12 ficheros. Las causas posibles eran no tener sesión en npm o que el paquete exija la publicación por etapas, como en §16.3. Jhonny no dijo cuál fue ni qué ruta usó al final.
3. **Tras aprobar, el registro tardó en mostrarlos:** `native` unos dos minutos y `icons` unos tres y medio, consultando con `--prefer-online`.

| Paquete | Versión | `latest` |
|---|---|---|
| `@fluxus-ui/icons` | 0.3.0 | 0.3.0 |
| `@fluxus-ui/native` | 0.3.0 | 0.3.0 |

**Auditoría, instalando desde el registro** (no desde un `.tgz`):

1. **El `shasum` de `icons` 0.3.0 en el registro** (`bb35289d…`) es el que imprimió el ensayo de Jhonny: se publicó lo que se construyó en su Mac.
2. **Lo publicado de `native`:**
   - `main` apunta a `lib/module/index.js`;
   - tiene las seis entradas, con `./haptics`;
   - las seis dependencias opcionales;
   - `feel`, `haptics`, `marks` y `success` compilados.
3. **La app de Expo limpia, con los dos del registro:**
   - `tsc` pasa;
   - se empaqueta para web y para iOS;
   - en el paquete de iOS, `marks`, `success`, `controls` e `icon` salen como worklets;
   - en el navegador, el visto del botón se dibuja, la burbuja llega a «leído» y `Success` está; la consola no da errores.
4. **Sin ver en un teléfono.**
