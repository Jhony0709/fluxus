# Investigación de iconos con microinteracciones — 22 de noviembre de 2026

Qué estudié: con qué formato y con qué técnica se hacen hoy los iconos animados en la web, cómo los construyen las librerías actuales, qué reglas siguen los diseñadores de motion, y qué iconos tiene hoy social-studio. Cada afirmación externa lleva su fuente; lo que es criterio mío está marcado como **propuesta**. Donde dos fuentes se contradicen, lo digo.

## 1. Formatos: qué se usa y cuánto cuesta

| Formato | Motor que hay que enviar | Estados e interrupción | Tema y color | Cómo se crea |
|---|---|---|---|---|
| SVG + CSS | Ninguno | Transiciones de CSS; sin springs (solo `linear()` generado) | `currentColor` y variables | En código |
| SVG + JavaScript propio | El que escribas | Los que programes | `currentColor` y variables | En código |
| Lottie (JSON) | `lottie-web`: unos 247 kB minificado, 60–100 kB en gzip según el renderizador [1] | Reproducir, pausar, ir a un fotograma [4] | Hay que tocar el JSON | After Effects, o Figma con plugins que fallan en algunos morphs [1] |
| dotLottie (`.lottie`) | `@lottiefiles/dotlottie-web`: unos 40 kB gzip [1] o unos 50 kB [7] | Máquina de estados dentro del fichero (`onHover`, `onLeave`) [1] | No lo dicen | Lo mismo que Lottie |
| Rive | `@rive-app/canvas`: unos 50 kB gzip [1], o unos 200 kB con WASM [4][7] | Máquina de estados, es su punto fuerte [1][7] | No lo dicen | Solo en el editor de Rive [1] |

- **Las fuentes que no venden un formato coinciden:** para microinteracciones de interfaz, SVG y CSS; Lottie para animación de marca hecha en After Effects; Rive para animación con muchos estados y un equipo que sepa Rive [1][7]. La que presenta Rive y Lottie como «la elección de casi todos los equipos» es un vendedor de iconos [4].
- **Se contradicen** en el tamaño de Rive (50 frente a 200 kB, probablemente paquetes distintos), en cuánto ahorra `.lottie` frente al JSON (30–50 % [1] frente a 70–80 % [7]) y en si Lottie tiene máquinas de estados (sí en `.lottie` [1]; no [4][7]).
- Ningún motor de terceros baja de unos 40 kB. Todo `@fluxus-ui/core` pesaba 24 kB en la v0.11 (SPEC §10.4).

## 2. La plataforma: qué se puede animar y cómo

- **Morph de trazado con CSS (`d: path()`): no en Safari.** caniuse, con datos de octubre de 2026, lo da por no soportado en Safari hasta la 27.3 y en iOS hasta la 27.2; Chrome desde la 52 y Firefox desde la 97 [8]. WebKit lo activó en su rama principal en enero de 2025 (bug 286622, resuelto) [9], pero ninguna fuente dice que haya llegado a una versión publicada, y una prueba de noviembre de 2026 con WebKit 26.0 de Playwright no lo encontró [10]. Una guía dice que Safari 16.4 lo soporta [6]: caniuse y la prueba la contradicen. **Conclusión: el morph se hace escribiendo el atributo `d` desde JavaScript**, que funciona en todos [2].
- **Un morph exige la misma secuencia de comandos** en los dos trazados [2][10]. Los optimizadores de SVG reescriben `L` como `H` o `V` y lo rompen sin avisar [10].
- **Dibujado de un trazo:** `pathLength="1"` con `stroke-dasharray` y `stroke-dashoffset`; así no hace falta medir con `getTotalLength()` [2]. En Chromium, con extremos redondos, un guion de longitud 1 deja un punto: se usa `stroke-dasharray: 1 2` [10].
- **Girar o escalar una parte:** necesita `transform-box: fill-box` y `transform-origin`, o la forma se desplaza [2][10].
- **Rendimiento:** `transform` y `opacity` los lleva el compositor; dibujar o deformar un trazado obliga a repintar [2]. (Una guía dice que `stroke-dashoffset` no repinta [6]: la documentación de Motion dice lo contrario.) En un icono de 16–24 px el área que se repinta es mínima: es inferencia mía, hay que medirlo.
- **SMIL** anima cualquier atributo y sí deforma en WebKit, pero va en el hilo principal, no tiene springs y **no respeta `prefers-reduced-motion`** [2][10].
- **Springs:** CSS y la Web Animations API no los tienen; solo una curva `linear()` generada, que no se puede interrumpir conservando el impulso [2]. Fluxus ya tiene el suyo (SPEC §3).

## 3. Cómo se construyen las librerías de hoy

- **lucide-animated** (antes pqoqubbw/icons): componentes de React sobre los dibujos de Lucide, animados con la librería Motion. Se distribuye por el registro de shadcn: un comando copia **un fichero por icono** al proyecto y añade `motion` a las dependencias. Cada icono se anima al posar el puntero. MIT. La propia página da dos cifras, «350+» y 469 iconos [3].
- **Su guía para contribuir** [11]: la animación tiene que reforzar el significado; **rechazan el «dibujado genérico»** del trazo aplicado a todo; el estado `normal` es el de reposo; se prueba la entrada y la salida del puntero, el control por código, 60 fps, varios tamaños, y móvil y escritorio. No dice nada de movimiento reducido.
- Lo que no tienen, según sus propias páginas: estados leídos del DOM, interrupción con impulso, ni independencia de un motor de terceros.

## 4. Del lado del diseñador de motion

**El modelo de Apple (SF Symbols 7, WWDC 2025)** es la referencia más profesional que encontré, y no es «una animación por icono» [5]:

- **Un vocabulario corto de efectos que vale para todo el juego**, y cada símbolo se **anota**: sus capas, la dirección en que se dibuja y sus puntos guía (inicio, fin, esquinas).
- **Dibujar (Draw On / Draw Off)** con tres maneras de reproducirlo: por capas, escalonado (por defecto); el símbolo entero a la vez, «más rápido e inmediato»; o cada capa cuando acaba la anterior, «más intencionado».
- **Dibujado variable:** el trazo a un porcentaje sobre una capa atenuada, para progreso (una descarga).
- **Sustituir un símbolo por otro (Magic Replace):** el que sale se desdibuja y el que entra se dibuja, y lo que comparten (un círculo que los rodea) se queda.
- La dirección del dibujo es parte del diseño: el viento de izquierda a derecha, lo simétrico desde el centro.
- De memoria, sin comprobar hoy: los efectos anteriores de SF Symbols son rebote, pulso, color variable, escala, aparecer, desaparecer, sustituir, menear, girar y respirar.

**Duraciones** (las fuentes hablan de casos distintos):

| Caso | Duración | Fuente |
|---|---|---|
| Respuesta de la interfaz | 150–300 ms; más de 400 ms «se siente lento» | [4] |
| Cambio de estado de un icono | 150–220 ms | [6] |
| Animación lanzada por un clic | 500 ms como máximo | [12] |
| Icono decorativo al posar el puntero | 1,5–3 s | [12] |
| Confirmación («copiado») antes de volver | 2 s | [6] |

**Reglas en las que coinciden:**

- El movimiento lleva significado, no adorno [11][12].
- Nada de bucles constantes ni de destellos; no más de tres destellos por segundo [4][12].
- Una familia de iconos es coherente en estilo, color, tamaño y tipo de animación [12].
- A tamaño pequeño (menús, botones) el icono tiene que ser simple [12].
- El reposo tiene que leerse como el icono estático [11].
- Solo icono: nombre accesible en el control; objetivo táctil de 48 px [4][12].
- **Movimiento reducido:** no coinciden. Unos enseñan el estado final sin recorrido [4][10], otros quitan toda animación [6]. Las dos cosas dan lo mismo si el estado final es correcto sin animar.

No pude leer la guía de iconos animados de Material 2 (la página exige JavaScript).

## 5. Lo que hay hoy en social-studio

- Ocho exportaciones en `apps/web/components/shell/icons.tsx`: rejilla de 16 px, trazo de 1,5, extremos y uniones redondos, `currentColor`, `aria-hidden` (`icons.tsx:4-21`). Ninguno se anima.
- Además, glifos de texto haciendo de icono (`↑`, `↓` en el editor de workflow).

## 6. Propuesta para Fluxus

1. **Formato: SVG propio y el motor de Fluxus. Sin Lottie ni Rive.** Un motor de terceros pesa más que todo el core (§1), una película no se interrumpe con impulso, y los iconos de interfaz son justo el caso que las fuentes neutrales resuelven sin motor.
2. **El modelo de Apple, no el de «una animación a mano por icono».** Un icono es un **dato**: sus trazos con nombre, sus pivotes, su orden de dibujo y sus estados. El motor trae un vocabulario corto de efectos y cada icono declara cuáles usa:
   - **dibujar** una parte (entrar, salir, o a un porcentaje para progreso);
   - **deformar** un trazo entre dos estados con los mismos comandos (menú ↔ cerrar);
   - **mover** una parte con un spring alrededor de su pivote (la tapa de la papelera, la campana);
   - **sustituir** un icono por otro conservando lo que comparten (copiar → hecho).
3. **El morph escribe el atributo `d` desde JavaScript**, no la propiedad de CSS (§2, Safari). Lo mueve el spring del core, así que se interrumpe y da la vuelta.
4. **El estado se lee del DOM**, como el indicador (SPEC §10.2): `data-state` en el icono, o `aria-pressed`, `aria-expanded`, `aria-checked` y `data-pending` del control que lo contiene. Sin llamadas.
5. **Cuándo se mueve:** al cambiar de estado (lo principal) y al pulsar. Al posar el puntero, solo un gesto leve y solo con ratón. Ningún bucle, salvo «ocupado».
6. **Tiempos:** un cambio de estado se percibe en 150–300 ms; un gesto de clic, 500 ms como máximo; las partes de un icono salen escalonadas 30–60 ms («por capas»). Una confirmación vuelve sola a los 2 s.
7. **Dibujar solo donde significa algo** (un visto bueno que se escribe, una subida que avanza), no como efecto genérico de todos.
8. **Sin JavaScript, el icono es su SVG estático** pintado en el servidor, en su estado correcto. Con movimiento reducido cambia de estado sin recorrido.
9. **Reglas de dibujo, comprobadas al construir:** rejilla y trazo fijos, solo trazo y `currentColor`, coordenadas en medios píxeles, y los estados de un trazo que se deforma con la misma secuencia de comandos. Los trazados se escriben a mano y no pasan por un optimizador (§2).
10. **Paquete aparte, `@fluxus-ui/icons`:** un módulo por icono (objetivo: 200–400 B cada uno) y el motor una vez (objetivo: 1,5 kB). `@fluxus-ui/ui` sigue sin imponer iconos (SPEC §14.5): su `Icon` acepta estos o los de la aplicación. Son objetivos, sin medir.
11. **Pruebas:** el reposo de cada icono es idéntico, píxel a píxel, a su SVG estático; cada cambio de estado pasa por formas intermedias y da la vuelta si se interrumpe; y una pantalla con treinta iconos animándose a la vez no pierde fotogramas (el número a partir del cual una fuente dice que Lottie sufre [4]).

## 7. Decisiones abiertas

1. **Rejilla.** Recomiendo la del panel, 16 px con trazo de 1,5: ya existe, a 16 px se lee bien, y ampliado a 24 px da un trazo de 2,25, cerca del 2 habitual en rejilla de 24. La alternativa es rejilla de 24, la más extendida.
2. **Gesto al posar el puntero:** sí, leve (recomendado), o nada hasta que haya un cambio de estado.
3. **Primera tanda:** menú ↔ cerrar, desplegar, plegar la barra, copiar → hecho, papelera, subir con progreso, refrescar, visto bueno, error, campana, play ↔ pausa, micrófono y varita; más los ocho de la navegación del panel, pasados al paquete sin animación propia.

## Fuentes

1. Carmen Ansio, «Animated icons: what to actually use» (abril de 2026) — https://www.carmenansio.com/articles/animated-icon-libraries/
2. Motion, «SVG animation: every technique compared» — https://motion.dev/docs/svg-animation
3. lucide-animated — https://lucide-animated.com/index.md
4. Unicorn Icons, «The Complete Guide to Animated Icons in 2026» (vende iconos) — https://unicornicons.com/blog/complete-guide-animated-icons-2026
5. Apple, WWDC 2025, sesión 337, «What's new in SF Symbols 7» — https://developer.apple.com/videos/play/wwdc2025/337/
6. IconStash, «How to Build Animated Micro-Interaction Icons in 2026» (vende iconos) — https://iconstash.io/articles/animated-micro-interaction-icons-guide/
7. PkgPulse, «Lottie vs Rive vs CSS Animations 2026» — https://www.pkgpulse.com/guides/lottie-vs-rive-vs-css-animations-web-animation-formats-2026
8. caniuse, propiedad `d` de CSS — https://caniuse.com/mdn-css_properties_d
9. WebKit, bug 286622 — https://bugs.webkit.org/show_bug.cgi?id=286622
10. All SVG Icons, «SVG Path Animation with CSS and Motion» (noviembre de 2026) — https://allsvgicons.com/blog/how-to-animate-svg-icons/
11. pqoqubbw/icons, consejos de animación — https://www.mintlify.com/pqoqubbw/icons/contributing/animation-tips
12. Lordicon, buenas prácticas — https://lordicon.com/docs/best-practices
