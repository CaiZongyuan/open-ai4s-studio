import { build } from 'esbuild';
import { copyFile } from 'node:fs/promises';
import { writeBundleSbom } from '../../tools/release/bundle-sbom.mjs';

const viewer = process.env.AI4S_VIEWER_ENTRY;
const { metafile } = await build({ entryPoints: ['src/main.jsx'], bundle: true, minify: true,
  alias: viewer ? { '@open-ai4s/molecular-viewer': viewer } : {}, metafile: Boolean(viewer),
  platform: 'browser', format: 'esm', outfile: 'dist/app.js', logLevel: 'info' });
await copyFile('src/index.html', 'dist/index.html');
await copyFile('../../examples/fixtures/data/1HHO.cif', 'dist/1HHO.cif');
if (viewer) writeBundleSbom('dist', metafile, 'dist/app.js');
