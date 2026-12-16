import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { digest, json, pack, read, repo, writeSbom } from '../common.mjs';

if (!process.argv[2]) throw Error('Provide a new candidate directory.');
const destination = resolve(process.env.INIT_CWD ?? process.cwd(), process.argv[2]);
if (existsSync(destination)) throw Error('Destination must be new.');
mkdirSync(dirname(destination), { recursive: true });
const stage = mkdtempSync(join(dirname(destination), '.core-'));
const paths = ['packages/contracts', 'packages/core', 'apps/server'];
const require = createRequire(join(repo, 'packages/core/package.json'));
const version = read(join(repo, 'packages/core/package.json')).version;
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const file = name => join(stage, name);

try {
  execFileSync(process.execPath, [process.env.npm_execpath, '--filter', '@open-ai4s/server...', 'build'], { cwd: repo, stdio: 'inherit' });
  const units = pack(stage, paths);
  assert.ok(units.every(unit => unit.version === version));
  writeSbom(stage, paths, { '@open-ai4s/core': ['@open-ai4s/identity'] });
  json(file('package.json'), { private: true, name: 'open-ai4s-core-candidate', version,
    packageManager: read(join(repo, 'package.json')).packageManager,
    scripts: { replay: 'node replay.mjs', migrate: 'node replay.mjs --migrate' } });
  const files = ['packages/contracts/dist/catalog.json', 'examples/fixtures/manifest.json', 'tools/tests/packages/handoff.mjs',
    'docs/research/m1-service.md', 'docs/research/m5-export.md', 'docs/research/m5-import.md'];
  for (const path of files) copyFileSync(join(repo, path), file(path === 'examples/fixtures/manifest.json' ? 'samples.json' : basename(path)));
  for (const entry of read(file('samples.json')).files) {
    copyFileSync(join(repo, 'examples/fixtures/data', entry.name), file(entry.name));
    assert.equal(digest(file(entry.name)), entry.sha256);
  }
  for (const name of ['README.md', 'replay.mjs', 'migrate.mjs', 'migration-test.mjs']) {
    copyFileSync(join(import.meta.dirname, name), file(name));
  }
  // Ship the same public behavior checks as CI. Only the test fixture for
  // historical revisions needs the private parser, bundled at build time.
  for (const name of ['delivery', 'decision', 'export', 'import']) {
    const original = readFileSync(join(repo, 'packages/core/test', name + '.mjs'), 'utf8');
    const consumer = original.replaceAll('../../../examples/fixtures/data/', './')
      .replaceAll('../../../apps/server/dist/index.js', '../server/host.mjs');
    writeFileSync(file(name + '.mjs'), consumer);
  }
  require('esbuild').buildSync({
    stdin: { contents: readFileSync(join(repo, 'packages/core/test/seed-revision.mjs'), 'utf8')
      .replace('../../../examples/fixtures/data/', './'), resolveDir: join(repo, 'packages/core') },
    format: 'esm', platform: 'node', bundle: true, outfile: file('seed-revision.mjs'),
  });
  const catalog = read(file('catalog.json'));
  const hashes = Object.fromEntries(readdirSync(stage).sort().map(name => [name, digest(file(name))]));
  json(file('manifest.json'), { revision, version, units, protocol: { min: 1, max: 1 }, node: '^24.18.0',
    workspaceSchema: 8, archiveParser: 'archive-v1', projectFormat: 1,
    operations: catalog.operations.map(({ id, version }) => ({ id, version })), files: hashes });
  // Tamper with a disposable copy; the original archive is preserved for replay.
  const archive = file('contracts.tgz');
  const original = readFileSync(archive);
  writeFileSync(archive, Buffer.concat([original, Buffer.from('changed archive')]));
  const refusal = spawnSync(process.execPath, ['replay.mjs'], { cwd: stage, encoding: 'utf8', timeout: 15000 });
  assert.ifError(refusal.error);
  assert.notEqual(refusal.status, 0);
  assert.match(refusal.stderr, /HASH_MISMATCH contracts.tgz/);
  writeFileSync(archive, original);
  const compiler = join(repo, 'node_modules/typescript/bin/tsc');
  const log = 'Refused HASH_MISMATCH contracts.tgz before install\n' + execFileSync(process.execPath,
    ['replay.mjs', '--compiler', compiler], { cwd: stage, encoding: 'utf8', timeout: 180000, maxBuffer: 8 * 1024 * 1024 });
  process.stdout.write(log);
  writeFileSync(file('report.txt'), log);
  renameSync(stage, destination);
  console.log('Verified candidate', destination, 'manifest SHA-256', digest(join(destination, 'manifest.json')));
} catch (error) {
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
  throw error;
}
