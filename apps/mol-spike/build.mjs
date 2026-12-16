import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';

await build({
  entryPoints: ['page.ts'], bundle: true, outfile: 'dist/page.js',
  platform: 'browser', format: 'esm', minify: true, logLevel: 'info',
});
await copyFile('index.html', 'dist/index.html');
await copyFile('../../examples/fixtures/data/1HHO.cif', 'dist/1HHO.cif');
await build({ entryPoints: ['scene.ts'], bundle: true, outfile: 'dist/scene.js', minify: true });
await copyFile('scene.html', 'dist/scene.html');
await copyFile('1HHO.mvsj', 'dist/1HHO.mvsj');
