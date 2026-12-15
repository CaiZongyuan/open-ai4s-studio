import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) =>
  mode === 'prototype'
    ? {
        plugins: [viteSingleFile()],
        build: { outDir: 'portable' },
      }
    : {},
);
