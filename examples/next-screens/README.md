# Fluxus · transiciones entre pantallas en Next.js

App mínima de Next.js (App Router) que comprueba las transiciones entre pantallas de Fluxus sobre una navegación real. Ver `SPEC.md` §9.

```bash
npm install
npm run build      # copia las fuentes de Fluxus a ./vendor y compila
node verify.mjs    # arranca el servidor de producción y revisa cada fotograma (49 comprobaciones)
node sizes.mjs     # qué descarga cada ruta, y si lleva el motor de las células
MODE=dev node verify.mjs   # lo mismo contra `next dev` (StrictMode, compilación bajo demanda)
npm run dev        # para verlo a mano: http://localhost:3111/lab/pantallas
```

`verify.mjs` necesita Playwright y un Chromium, que este ejemplo no instala: `npm i -D playwright && npx playwright install chromium` (aquí o en la raíz del repositorio). Con `PW_CHROMIUM=/ruta/al/binario` se elige el navegador. Usa el puerto 3111.

| Ruta | Qué prueba |
|---|---|
| `/lab/pantallas` → `/lab/pantallas/ep-3` | Cargar primero; la tarjeta pulsada se convierte en la pantalla y de ella brotan tres paneles; su título, un `<Part>`, llega creciendo desde la tarjeta |
| atrás | Los paneles vuelven a la tarjeta |
| `/lab/pantallas/ep-3/produccion` | Entre pantallas hermanas: un bloque viaja, otro se divide, otro vuelve a su origen |
| `/solo` → `/solo/b` | Un escenario con `appear`, sin nada por encima |
| `/lab/pantallas` → «Despacio» (`/lab/pantallas/lento/ep-3`) | Una pantalla que tarda: su `loading.tsx` llega como layout y la pantalla sale de él (SPEC §12) |
| `/perezoso` | El motor de las células fuera de la primera carga (`@fluxus-ui/react/lazy`, SPEC §11) |

Las piezas que una app copia son dos: `components/ScreenStage.tsx` y `components/StageLink.tsx`. Las páginas, que son server components, importan `Cell`, `Part` y `Bone` desde `@fluxus-ui/react/markup` para no enviar JavaScript al cliente.
