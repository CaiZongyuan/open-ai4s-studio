import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const file = name => join(import.meta.dirname, name);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const manifest = read(file('manifest.json'));
const { units, version, revision, files } = manifest;
assert.deepEqual(units.map(unit => unit.name), ['@open-ai4s/contracts', '@open-ai4s/core', '@open-ai4s/server']);
assert.equal(version, read(file('package.json')).version);
assert.deepEqual(manifest.protocol, { min: 1, max: 1 });
for (const [name, hash] of Object.entries(files)) {
  if (digest(file(name)) !== hash) throw Error('HASH_MISMATCH ' + name);
}
for (const unit of units) {
  assert.equal(unit.version, version);
  assert.equal(unit.sha256, digest(file(unit.file)));
}
const catalog = read(file('catalog.json'));
const sbom = read(file('sbom.json'));
const identity = sbom.components.find(component => component.name === '@open-ai4s/identity');
const core = sbom.dependencies.find(entry => entry.ref === '@open-ai4s/core@' + version);
assert.ok(identity && core?.dependsOn.includes(identity['bom-ref']), 'Missing bundled Core identity parser');
assert.deepEqual(catalog.operations.map(({ id, version }) => ({ id, version })), manifest.operations);
assert.equal(catalog.samples.length, catalog.operations.length);
console.log('Core', version, revision, process.version, process.platform, process.arch, 'SQLite', process.versions.sqlite);
console.log('Operation schemas', catalog.operations.length, 'sample count', catalog.samples.length);
for (const unit of units) console.log(unit.name, unit.version, unit.license, unit.sha256);

const root = mkdtempSync(join(tmpdir(), 'core-release-'));
const location = { workspace: join(root, 'handoff'), discoveryDir: join(root, 'handoff-discovery') };
const settings = ['hoist: false', 'autoInstallPeers: false', 'packageImportMethod: copy', 'overrides:'];
const run = promisify(execFile);
const runtime = { PATH: '', SystemRoot: process.env.SystemRoot, TEMP: root, TMP: root, TMPDIR: root };

function install(entry) {
  const cwd = join(root, entry);
  mkdirSync(cwd);
  const dependencies = { ['@open-ai4s/' + entry]: 'file:../' + entry + '.tgz' };
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }));
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), settings.join('\n'));
  execFileSync(process.execPath, [process.env.npm_execpath, 'install', '--prod', '--no-frozen-lockfile', '--ignore-scripts'], { cwd });
  for (const sample of ['handoff.mjs', '1HHO.cif']) copyFileSync(file(sample), join(cwd, sample));
  const installed = read(join(cwd, 'node_modules/@open-ai4s', entry, 'package.json'));
  assert.equal(installed.version, version);
  if (process.argv[2] === '--compiler') {
    const factory = entry === 'core' ? 'createCore' : 'startService';
    writeFileSync(join(cwd, 'consumer.mts'), [
      'import { ' + factory + ' } from "' + installed.name + '";',
      'const instance = await ' + factory + '({ workspace: "./local" });',
      'await instance.close();',
    ].join('\n'));
    execFileSync(process.execPath, [process.argv[3], '--strict', '--noEmit', '--module', 'NodeNext', 'consumer.mts'],
      { cwd, env: runtime, stdio: 'inherit' });
    console.log('Public TypeScript declarations verified', installed.name);
  }
  console.log('Installed', installed.name, 'lock SHA-256', digest(join(cwd, 'pnpm-lock.yaml')));
  return cwd;
}

async function execute(entry, args, env = {}) {
  const cwd = join(root, entry);
  const result = await run(process.execPath, ['--no-global-search-paths', ...args], {
    cwd, env: { ...runtime, ...env }, timeout: 90000, maxBuffer: 8 * 1024 * 1024,
  });
  process.stdout.write(result.stdout);
}
const handoff = (entry, phase) => execute(entry, ['handoff.mjs', entry, phase]);

async function verify() {
  for (const unit of units) {
    copyFileSync(file(unit.file), join(root, unit.file));
    settings.push('  "' + unit.name + '@' + unit.version + '": file:../' + unit.file);
  }
  const library = install('core');
  copyFileSync(file('migrate.mjs'), join(library, 'migrate.mjs'));
  if (process.argv[2] === '--migrate') {
    if (!process.argv[3]) throw Error('Pass an existing workspace to migrate.');
    await execute('core', ['migrate.mjs', resolve(process.argv[3])]);
    return;
  }
  const server = install('server');
  const host = join(server, 'host.mjs');
  writeFileSync(host, "export { mountService, startService } from '@open-ai4s/server';");
  const { startService } = await import(pathToFileURL(host));
  await handoff('core', 'initial');
  const service = await startService(location);
  try {
    const health = await fetch(service.url + '/v1/health', { signal: AbortSignal.timeout(5000) });
    assert.deepEqual(await health.json(), { version, protocol: manifest.protocol });
    await handoff('core', 'busy');
    await handoff('server', 'replay');
  } finally { await service.close(); }
  try {
    await handoff('core', 'crash');
    assert.fail('Forced exit was not observed');
  } catch (error) {
    if (!error.stdout?.includes('Verified before forced exit')) throw error;
    console.log('Library forced exit after reading both projects');
  }
  const recovered = await startService(location);
  try { await handoff('server', 'recover'); }
  finally { await recovered.close(); }
  for (const name of ['migration-test', 'seed-revision', 'delivery', 'decision', 'export', 'import']) {
    copyFileSync(file(name + '.mjs'), join(library, name + '.mjs'));
  }
  await execute('core', ['migration-test.mjs']);
  const archive = join(root, 'packages');
  await execute('core', ['--test', 'delivery.mjs', 'decision.mjs', 'export.mjs'], { AI4S_EXPORT_EVIDENCE: archive });
  await execute('core', ['--test', 'import.mjs'], { AI4S_IMPORT_FIXTURES: archive });
  console.log('PASS · independent Core RC · migration, two-way handoff, collaboration, full and share verified');
}
try { await verify(); }
finally { rmSync(root, { recursive: true, force: true, maxRetries: 3 }); }
