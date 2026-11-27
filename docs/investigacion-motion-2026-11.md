# Investigación de motion para Fluxus — 12 de noviembre de 2026

Qué estudié: el GIF de referencia (división de gotas), qué hace que una interacción resulte «satisfying», el estado de la plataforma web hoy, las prácticas actuales de los roles implicados y cómo cargar todo en diferido sin perder potencia visual. Cada afirmación externa lleva su fuente; lo que es criterio mío está marcado como **propuesta**.

## 1. Estudio del GIF de referencia

Medido fotograma a fotograma: 150 fotogramas de 40 ms (6 s en bucle, 25 fps). Una gota se divide en 2, 4, 8 y 16, y al final las 16 se funden en una.

### Anatomía de una división (primera, fotogramas 2–18)

| Tiempo | Qué ocurre | Principio |
|---|---|---|
| 80–200 ms | La gota se aplasta y su núcleo se desplaza hacia el lado por el que va a salir la hija | Anticipación |
| 240–400 ms | Sale un lóbulo: la madre queda como cabeza gruesa y la hija es un bulbo pequeño al final de un cuello largo y fino (forma de lágrima) | Estiramiento asimétrico |
| 440–480 ms | El cuello se rompe **junto a la hija**, no en el centro | Clímax |
| 480–640 ms | Saltan 2–6 gotitas satélite perpendiculares al eje; la hija **se infla** de bulbo pequeño a tamaño completo; la cola de la madre se recoge | Reacción y acción secundaria |
| 640–720 ms | Ambas se asientan como anillos perfectos; los satélites se desvanecen | Asentamiento |

Duración total: unos 640 ms. La segunda generación (1760–2320 ms) dura unos 560 ms.

### Coreografía del conjunto

- Las divisiones de una misma generación son **simultáneas y en direcciones alternas** (una hacia arriba, otra hacia abajo), nunca todas hacia el mismo lado.
- Entre generaciones hay una pausa de 400–800 ms en la que el conjunto **se recoloca y se encoge** para hacer sitio: el layout refluye sin corte.
- Tras asentarse, cada gota hace un bamboleo elíptico (se aplasta en el eje del viaje y se recupera).
- El núcleo de cada gota va con retraso respecto a su anillo: el contenido tiene inercia propia.
- La fusión final (4840–5200 ms) usa estelas de desenfoque de movimiento: es una implosión rápida, no la división al revés.

### Qué le falta a Fluxus v0.3 frente a esto

| En el GIF | En Fluxus v0.3 |
|---|---|
| Hija pequeña que sale disparada y se infla al soltarse | Dos mitades iguales que se separan |
| Cuello largo en forma de lágrima, ~200 ms visible | Cuello corto entre dos rectángulos redondeados, ~120 ms |
| Gotitas satélite al romperse | No hay |
| Anticipación: la madre se deforma antes de dividirse | La madre solo se hincha |
| Bamboleo de aplastar y estirar al asentarse | Un rebote del spring en posición y radio |
| El contenido va con retraso respecto a la envoltura | El contenido se disuelve y condensa, sin inercia |
| Direcciones alternas y pausas entre generaciones | Todo a la vez, sin ritmo |

## 2. Por qué algo resulta «satisfying»

Lo que dice la investigación divulgada sobre los vídeos «oddly satisfying» ([Discover Magazine](https://www.discovermagazine.com/why-are-oddly-satisfying-videos-sosatisfying-218)):

- **Sensación de «justo así»**: la señal de que una tarea simple ha terminado. Dejar algo a medias incomoda.
- **Orden y control**: ver cómo las piezas encajan da una sensación tranquilizadora de control (Sarah Keedy, Universidad de Chicago).
- **Preferencias perceptivas de bajo nivel**: formas, colores y movimientos que gustan sin que sepamos por qué (Ladan Shams, UCLA).
- El propio artículo avisa de que la explicación por «cierre» no cubre todo: muchos vídeos populares muestran cosas que se deshacen.

Traducido a interfaz, coincide con lo que practican los equipos de producto:

- **Respuesta inmediata**: la reacción empieza al pulsar, no al soltar ([principios de Apple recogidos por Emil Kowalski](https://mcpservers.org/agent-skills/emilkowalski/apple-design)).
- **Continuidad física**: los springs conservan la velocidad al interrumpirse; los keyframes reinician desde cero ([reglas de Emil Kowalski](https://agenticskills.io/skills/emil-design-eng)).
- **Anticipación, acción y reacción honestas**: Strava solo lanza la celebración cuando el servidor confirma; Slack hace saltar la reacción con rebasamiento y cascada ([análisis de 10 apps](https://timgraf.com/ux-design/the-design-of-joy-how-10-top-apps-use-micro-interactions-to-create-real-moments-of-user-delight/)).
- **Peso**: Linear arrastra tarjetas con asentamiento elástico; Arc comprime pestañas y desplaza a las vecinas (misma fuente).
- **Varios sentidos a la vez**: Airbnb acompaña el giro de tarjeta con un toque háptico; Headspace, el anillo de cierre con un sonido (misma fuente).

## 3. Catálogo: qué adoptar y cómo

| Patrón | Por qué funciona | Cómo entra en Fluxus (**propuesta**) |
|---|---|---|
| Gemación en lágrima | Anticipación + clímax claro + cierre | Sustituir las dos mitades por hija pequeña que sale por un cuello fino y se infla al soltarse |
| Gotitas satélite | Acción secundaria: confirma que «algo se rompió» | Blobs extra en la capa de membrana, 2–4 por rotura, 300 ms, se reabsorben |
| Aplastar y estirar al asentarse | Da masa; el ojo lee elasticidad | Deformar el blob por ejes (ancho contra alto conservando área) con el spring |
| Contenido con inercia | Dos capas de movimiento = profundidad | El contenido de la célula sigue a su envoltura con un spring más blando |
| Direcciones alternas y pausa | Ritmo; el conjunto se lee en vez de saturar | Escalonar familias 40–80 ms y alternar el eje de salida |
| Respuesta al pulsar | Latencia percibida cero | Ya existe (`attachPress`); encadenarla con la anticipación de la división |
| Velocidad heredada | Sin costuras entre gesto y animación | Ya existe en movimientos; extender a arrastres (v0.5) |
| Banda elástica en los límites | El límite se siente, no se choca | Fórmula de Apple: `desborde · dim · 0.55 / (dim + 0.55 · |desborde|)` ([fuente](https://mcpservers.org/agent-skills/emilkowalski/apple-design)) |
| Háptica y sonido | Refuerzo multisensorial | Ganchos opcionales en el instante de rotura (ver §4 para los límites en iOS) |
| Contadores que ruedan | Cierre visible de un cambio de dato | `tickNumber`, pendiente desde el análisis del FixtureCard |

### Tensión que hay que resolver

Las reglas de Emil Kowalski piden animaciones de interfaz **por debajo de 300 ms**, rebote sutil (0,1–0,3) y **ninguna animación** en acciones que se repiten cien veces al día. Nuestra mitosis dura ~750 ms. No es contradictorio si se aplica su misma regla de frecuencia: lo expresivo se reserva para momentos poco frecuentes.

**Propuesta**: copiar el modelo de Material 3 Expressive, que convierte el movimiento en un tema con dos esquemas (expresivo y estándar) y separa los springs **espaciales** (posición, tamaño, forma; pueden rebotar) de los de **efectos** (color, opacidad; nunca rebotan), con velocidades rápida, normal y lenta ([resumen de abril de 2026](https://www.besthub.dev/articles/why-google-s-material-3-update-turns-motion-into-a-theme-it-s-not-about-the-bounce-9436fce4a345), fuente secundaria: verificar valores en la documentación oficial). En Fluxus: `scheme: 'expressive' | 'standard'`, donde `standard` hace la división en ~300 ms sin satélites ni bamboleo.

## 4. Estado de la plataforma web (12 nov 2026)

| Capacidad | Soporte | Qué significa para Fluxus |
|---|---|---|
| View Transitions en el mismo documento | Chrome 111, Safari 18, Firefox 144 ([Chrome](https://developer.chrome.com/blog/view-transitions-in-2025)) | Sirve para cambios de pantalla; no sabe dividir (nombres únicos) |
| View Transitions acotadas a un elemento | Solo Chrome 147 (misma fuente) | Todavía no es base; vigilar |
| Grupos anidados de View Transitions | Solo Chrome 140 (misma fuente) | Ídem |
| `linear()` para springs en CSS | En todos los navegadores desde diciembre de 2023; ~88 % en octubre de 2025 ([Josh Comeau](https://www.joshwcomeau.com/animation/linear-timing-function/)) | Exportar los springs de Fluxus a `linear()` para una capa solo CSS |
| Límite de `linear()` | Tiene duración fija y al interrumpirse invierte sin tener en cuenta la velocidad (misma fuente) | El motor JS sigue siendo necesario para lo interrumpible |
| Animaciones dirigidas por scroll | «Baseline 2026 (previsto)», con Safari marcado como parcial en la misma página ([modern-css](https://modern-css.com/whats-new-in-css-2026/)); otro informe las da por base ([MotionKit](https://motionkit.io/blog/web-animation-trends-2026)) | Fuentes en conflicto: comprobar en Safari antes de depender de ellas |
| `@starting-style` | Baseline 2026 ([modern-css](https://modern-css.com/whats-new-in-css-2026/)) | Entradas sin JS ni destello en SSR |
| `sibling-index()` | Chrome 138, Firefox 154, Safari 26.2 (misma fuente) | Cascadas en CSS puro, sin medir |
| Filtro SVG en `backdrop-filter` | Solo Chromium; Safari y Firefox caen a desenfoque simple ([html-in-canvas.dev](https://html-in-canvas.dev/liquid-glass-effect/)) | El vidrio con refracción no es portable; nuestro goo usa `filter`, que sí lo es |
| HTML-in-Canvas (`drawElementImage`) | Chrome 157+ por defecto (misma fuente) | Futuro: shaders sobre DOM real e interactivo; hoy solo como mejora progresiva |
| Vibración en Android | `navigator.vibrate` en Chrome, Edge y Samsung; Firefox la retiró en la 129 ([haptics-web](https://haptics-web.vercel.app/)) | Gancho háptico viable en Android |
| Háptica en iOS | Sin API; truco del `<input type="checkbox" switch>` desde iOS 17.4, limitado a un toque desde iOS 26.5 (misma fuente) | Un solo toque en la rotura, y como extra opcional: Apple ya lo recortó una vez |

## 5. Prácticas actuales por rol

### Motion designer

- La especificación de un movimiento tiene **ocho campos**: disparador, propiedades, valores de inicio y fin, duración o spring, easing, comportamiento con movimiento reducido, coreografía e interrupción. Con menos, el ingeniero interpreta en vez de implementar ([guía de handoff](https://github.com/adamforrester/knowledge-base/blob/main/21-motion-spec-and-handoff.md)).
- Tokens por capas: `duration/…`, `easing/…`, `spring/…` y compuestos `motion/{componente}/{estado}` que ya incluyen la alternativa de movimiento reducido (misma fuente).
- Formato recomendado: un fichero YAML o JSON junto al componente, versionado y validable en CI; un vídeo sin esos campos no es una especificación (misma fuente).
- Rive para piezas interactivas con máquina de estados; Lottie solo para reproducción decorativa (misma fuente).

### Design engineer

- Easing: `ease-out` para entrar y salir, `ease-in-out` para lo que se mueve en pantalla, nunca `ease-in`; la salida más rápida que la entrada ([Emil Kowalski](https://agenticskills.io/skills/emil-design-eng)).
- Nunca animar desde `scale(0)`; empezar en 0,95 con opacidad 0 (misma fuente).
- Origen coherente: lo que sale de un botón crece desde ese botón y vuelve por el mismo camino ([principios de Apple](https://mcpservers.org/agent-skills/emilkowalski/apple-design)).
- Un desenfoque corto (`blur(2px)`) disimula un fundido cruzado que parece dos objetos superpuestos; mantenerlo por debajo de 20 px porque es caro, sobre todo en Safari ([Emil Kowalski](https://agenticskills.io/skills/emil-design-eng)).
- Revisar a cámara lenta (2–5×) y fotograma a fotograma (misma fuente). Es lo que ya hacemos con las capturas ralentizadas.

### Rendimiento

- A 120 Hz hay **8,33 ms por fotograma**; una tarea de 50 ms tira unos 6 fotogramas ([guía de renderizado, enero de 2026](https://abdallahzakzouk.com/blog/browser-rendering-performance-guide), cifras aproximadas y sin fuente primaria).
- Solo `transform` y `opacity` se animan en el compositor; `width`, `height`, `top` y `left` fuerzan layout; desenfoque y sombra obligan a rasterizar de nuevo (misma fuente).
- INP por encima de 200 ms es un problema; el 43 % de los sitios lo incumple ([MotionKit](https://motionkit.io/blog/web-animation-trends-2026), dato de terceros).
- `will-change` solo justo antes de animar y retirarlo después (misma fuente de renderizado).

**Consecuencia para Fluxus**: nuestras células animan `left/top/width/height` y la membrana anima un desenfoque. Es la decisión correcta para que el texto no se deforme, pero es justo lo que estas guías señalan como caro. Hay que medirlo en un móvil de gama media antes de ampliar el efecto.

### Accesibilidad

- WCAG 2.3.3 (nivel AAA): el movimiento disparado por interacción debe poder desactivarse salvo que sea esencial; afecta a personas con trastornos vestibulares, con mareo, náuseas y dolor de cabeza ([W3C, borrador de editor](https://w3c.github.io/wcag/understanding/animation-from-interactions.html)).
- Movimiento reducido significa **más suave, no cero**: quitar desplazamientos y mantener fundidos de opacidad y color ([Emil Kowalski](https://agenticskills.io/skills/emil-design-eng)).
- Respetar también `prefers-reduced-transparency` y `prefers-contrast` ([principios de Apple](https://mcpservers.org/agent-skills/emilkowalski/apple-design)).

### Háptica y sonido

- Vibraciones de interfaz por debajo de ~50 ms: unos 10 ms para confirmar, doble pulso de ~30 ms para error; solo tras una acción del usuario ([CreativeAlive, mayo de 2026](https://creativealive.com/haptics-web-whats-possible-whats-fake-2026/)).
- El diseño visual tiene que funcionar completo sin háptica (misma fuente).

## 6. Carga diferida sin perder potencia (**propuesta**)

El precedente del sector es Motion: su componente completo pesa 43 kB, pero con `LazyMotion` el render inicial baja a poco más de 5 kB y las funciones (+24 kB o +38 kB) llegan después por `import()` dinámico ([documentación de Motion](https://motion.dev/docs/react-reduce-bundle-size)).

Para Fluxus, tres niveles:

1. **Nivel 0, solo CSS, 0 kB de JS**: tokens como variables, springs exportados a `linear()`, entradas con `@starting-style` y cascadas con `sibling-index()`. La página ya se ve viva antes de hidratar.
2. **Nivel 1, núcleo (3,0 kB min+gzip, medido)**: tokens, springs, morph, stagger y press. Se carga con la primera interacción o en reposo.
3. **Nivel 2, células y membrana (5,9 kB por separado; 4,6 kB sobre el nivel 1, medido)**: se carga cuando un contenedor `<Cells>` entra en pantalla. Si el usuario cambia el layout antes de que llegue, la transición cae al nivel 0 (cambio con fundido) en vez de esperar.

Hoy el núcleo completo pesa 7,6 kB (min+gzip) en un solo fichero. Separarlo exige puntos de entrada distintos (`@fluxus-ui/core/cells`) y que `<Cells>` importe el motor en diferido.

## 7. Siguiente versión (**propuesta**, por orden)

1. **Gemación en lágrima**: hija pequeña, cuello fino, rotura junto a la hija, inflado posterior.
2. **Satélites y bamboleo** al asentarse.
3. **Inercia del contenido** respecto a la envoltura.
4. **Ritmo**: direcciones alternas y escalonado entre familias.
5. **Esquemas** `expressive` y `standard`, con springs espaciales y de efectos separados.
6. **Ganchos** `onSnap` para háptica y sonido.
7. **Niveles de carga** del §6.
8. **Medición** en móvil real antes de dar nada por bueno.

## 8. Dudas abiertas

- No he medido rendimiento en ningún dispositivo real; todo lo visto es Chromium de escritorio sin cabeza.
- El estado de las animaciones por scroll en Safari no queda claro entre fuentes.
- Varias fuentes son secundarias (resúmenes de Material 3 y de las charlas de Apple); los valores numéricos conviene contrastarlos con la documentación oficial antes de fijarlos como tokens.
