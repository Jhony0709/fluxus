import { defineConfig } from 'tsup';

const shared = { format: ['iife'] as const, noExternal: [/.*/], minify: true, outDir: 'dist-docs' };

export default defineConfig([
  // One script for the pages of docs/ and for the verify suites: the engine bundled in.
  { ...shared, entry: { ui: 'scripts/docs-entry.ts' }, globalName: 'FluxusUI' },
  // The React side of the layout, with React inside: only verify-layout.mjs loads it.
  { ...shared, entry: { harness: 'scripts/harness.tsx' }, globalName: 'FluxusHarness', define: { 'process.env.NODE_ENV': '"development"' } },
]);
