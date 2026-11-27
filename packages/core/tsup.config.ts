import { defineConfig } from 'tsup';

const entry = ['src/index.ts', 'src/base.ts', 'src/cells.ts'];

export default defineConfig([
  // ESM: the entries share chunks, so mixing them never loads a module twice.
  { entry, format: ['esm'], dts: true, splitting: true },
  // CJS: every entry stands alone.
  { entry, format: ['cjs'], dts: true, splitting: false },
]);
