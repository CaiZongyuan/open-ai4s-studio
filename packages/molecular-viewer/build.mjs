import { build } from 'esbuild';
import { writeBundleSbom } from '../../tools/release/bundle-sbom.mjs';

const { metafile } = await build({ entryPoints: ['index.ts'], bundle: true, platform: 'browser',
  format: 'esm', minify: true, outfile: 'dist/index.js', metafile: true });
writeBundleSbom('dist', metafile, 'dist/index.js');
