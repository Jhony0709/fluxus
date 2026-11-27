import { defineConfig } from 'tsup';

const external = ['react', '@fluxus-ui/core'];

export default defineConfig([
  // The engine, the markup and the icons: no framework, and nothing runs on import.
  { entry: { index: 'src/index.ts' }, external, format: ['esm', 'cjs'], dts: true, splitting: false },
  // Next.js App Router: the client entry must keep the directive.
  { entry: { react: 'src/react.tsx' }, external, format: ['esm', 'cjs'], dts: true, splitting: false, banner: { js: "'use client';" } },
]);
