// resolved-killer - Removes 'resolved' keys from package-lock.json
// Copyright (c) Kouji Matsui (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/resolved-killer/

import { defineConfig } from 'vite';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import screwUp from 'screw-up';
import prettierMax from 'prettier-max';

export default defineConfig({
  plugins: [
    screwUp({
      outputMetadataFile: true,
    }),
    prettierMax(),
  ],
  build: {
    lib: {
      entry: resolve(
        fileURLToPath(new URL('.', import.meta.url)),
        'src/index.ts'
      ),
      name: 'prettier-max',
      fileName: (format, entryName) =>
        `${entryName}.${format === 'es' ? 'mjs' : 'cjs'}`,
      formats: ['es'],
    },
    rolldownOptions: {
      external: ['crypto', 'fs', 'fs/promises', 'path', 'url'],
    },
    target: 'es2018',
    sourcemap: true,
    minify: false,
  },
});
