import { defineConfig } from 'tsup';

const entry = ['src/index.ts', 'src/base.ts', 'src/lazy.ts'];
const external = ['react', 'react-dom', '@fluxus-ui/core'];
// Next.js App Router: the client entries must keep the directive.
const client = { entry, external, banner: { js: "'use client';" } };

export default defineConfig([
  // ESM: the entries share chunks, so mixing them never loads a module twice.
  { ...client, format: ['esm'], dts: true, splitting: true },
  // CJS: every entry stands alone.
  { ...client, format: ['cjs'], dts: true, splitting: false },
  // No directive and no shared chunk: a server component can render these.
  { entry: ['src/markup.tsx'], external, format: ['esm', 'cjs'], dts: true, splitting: false },
]);
