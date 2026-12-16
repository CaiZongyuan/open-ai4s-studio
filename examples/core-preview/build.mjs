import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

if (!process.argv[2]) throw Error('Provide a fresh destination directory.');
const destination = resolve(process.argv[2]);
const parent = dirname(destination);
mkdirSync(parent, { recursive: true });
const stage = mkdtempSync(join(parent, '.preview-'));
const units = ['packages/contracts', 'packages/core', 'apps/server', 'packages/sdk', 'apps/cli'];
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const pnpm = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit' });
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const preview = { version: '0.0.1-m1.0', revision, protocol: 1, units: [], files: {} };
const write = (file, value) => writeFileSync(join(stage, file), JSON.stringify(value, null, 2) + '\n');

try {
  pnpm('--filter', '@open-ai4s/cli...', 'build');
  for (const unit of units) {
    const { name, version } = read(join(unit, 'package.json'));
    const file = basename(unit) + '.tgz';
    pnpm('--dir', unit, 'pack', '--out', join(stage, file));
    preview.units.push({ name, version, file });
  }
  const source = read('examples/fixtures/manifest.json');
  const file = source.files.find(item => item.name === '1HHO.cif');
  write('source.json', { license: source.license, policy: source.policy, entry: source.entries['1HHO'], file });
  const plan = readFileSync('docs/open-ai4s-studio-plan.md', 'utf8');
  preview.required = plan.split('### 8.2 ')[1].split('\n').filter(line => line.startsWith('| M1 |'))
    .flatMap(line => line.split('|')[3].match(/[a-z]+\.[a-z]+/g));
  write('package.json', { name: 'open-ai4s-preview', private: true, version: preview.version,
    packageManager: read('package.json').packageManager, scripts: { replay: 'node replay.mjs' } });
  const copies = ['examples/fixtures/data/1HHO.cif', 'packages/contracts/dist/catalog.json', 'tools/tests/packages/handoff.mjs',
    ...['README.md', 'replay.mjs', 'client.mts'].map(name => join(import.meta.dirname, name))];
  for (const path of copies) copyFileSync(path, join(stage, basename(path)));
  for (const file of [...preview.units.map(item => item.file), 'source.json', 'package.json', ...copies.map(path => basename(path))]) {
    preview.files[file] = createHash('sha256').update(readFileSync(join(stage, file))).digest('hex');
  }
  write('manifest.json', preview);
  const cli = join(stage, 'cli.tgz');
  renameSync(cli, cli + '.absent');
  const missing = spawnSync(process.execPath, ['replay.mjs'], { cwd: stage, encoding: 'utf8', timeout: 10000 });
  assert.ifError(missing.error);
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /MISSING_PREVIEW_FILE cli.tgz/);
  renameSync(cli + '.absent', cli);
  const compiler = resolve('node_modules/typescript/bin/tsc');
  const log = 'Verified refusal: MISSING_PREVIEW_FILE cli.tgz\n' + execFileSync(process.execPath,
    ['replay.mjs', compiler], { cwd: stage, encoding: 'utf8', timeout: 180000 });
  process.stdout.write(log);
  writeFileSync(join(stage, 'report.txt'), log);
  renameSync(stage, destination);
  console.log('Preview verified:', destination);
} catch (error) {
  rmSync(stage, { recursive: true, force: true });
  throw error;
}
