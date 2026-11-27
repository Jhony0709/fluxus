import { defineConfig } from 'tsup';

const external = ['react', 'react-dom', '@fluxus-ui/core', '@fluxus-ui/icons', '@fluxus-ui/react'];

export default defineConfig([
  // Run on the server and in the build: no DOM, no directive.
  {
    entry: { theme: 'src/theme/index.ts', layout: 'src/layout/index.ts', markup: 'src/markup.tsx' },
    external,
    format: ['esm', 'cjs'],
    dts: true,
    splitting: false,
  },
  // Runs in the browser, without a framework.
  { entry: { appearance: 'src/appearance.ts', nav: 'src/nav/attach.ts', atoms: 'src/atoms/attach.ts', forms: 'src/forms/attach.ts', disclosure: 'src/disclosure/attach.ts', toast: 'src/toast/toaster.ts' }, external, format: ['esm', 'cjs'], dts: true, splitting: false },
  // Next.js App Router: the client entry must keep the directive.
  { entry: { react: 'src/react/index.ts' }, external, format: ['esm', 'cjs'], dts: true, splitting: false, banner: { js: "'use client';" } },
]);
