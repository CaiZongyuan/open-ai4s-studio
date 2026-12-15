import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';

await build({
  entryPoints: ['page.ts'], bundle: true, outfile: 'dist/page.js',
  platform: 'browser', format: 'esm', minify: true, logLevel: 'info',
});
await copyFile('index.html', 'dist/index.html');
await copyFile('../../fixtures/data/1HHO.cif', 'dist/1HHO.cif');
