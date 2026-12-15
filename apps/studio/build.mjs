import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';

await build({ entryPoints: ['src/main.jsx'], bundle: true, minify: true,
  platform: 'browser', format: 'esm', outfile: 'dist/app.js', logLevel: 'info' });
await copyFile('src/index.html', 'dist/index.html');
await copyFile('../../fixtures/data/1HHO.cif', 'dist/1HHO.cif');
