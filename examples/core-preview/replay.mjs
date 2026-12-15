import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const manifest = read('manifest.json');
console.log('Open AI4S Studio · Core Developer Preview', manifest.version, manifest.revision);
console.log(process.version, process.platform, process.arch, 'SQLite', process.versions.sqlite);
const required = ['contracts', 'core', 'server', 'sdk', 'cli'];
assert.deepEqual(manifest.units.map(item => item.name), required.map(unit => '@open-ai4s/' + unit));
for (const [name, digest] of Object.entries(manifest.files)) {
  if (!existsSync(name)) throw Error('MISSING_PREVIEW_FILE ' + name);
  if (hash(name) !== digest) throw Error('PREVIEW_HASH_MISMATCH ' + name);
}
for (const { name, version, file } of manifest.units) console.log(name, version, manifest.files[file]);
assert.equal(read('source.json').file.sha256, hash('1HHO.cif'));
const catalog = read('catalog.json');
assert.equal(manifest.required.length, 24);
const m1 = catalog.operations.filter(item => manifest.required.includes(item.id));
assert.deepEqual(m1.map(item => item.id), manifest.required);
console.log('M1 operations', m1.length, 'catalog SHA-256', manifest.files['catalog.json']);
console.log(m1.map(item => item.id).join(' '));

const root = mkdtempSync(join(tmpdir(), 'ai4s-preview-'));
const location = { workspace: join(root, 'handoff'), discoveryDir: join(root, 'handoff-discovery') };
const settings = ['hoist: false', 'autoInstallPeers: false', 'packageImportMethod: copy', 'overrides:'];
const run = promisify(execFile);
const options = cwd => ({ cwd, timeout: 30000, maxBuffer: 4 * 1024 * 1024,
  env: { PATH: '', SystemRoot: process.env.SystemRoot } });
const load = file => import(pathToFileURL(file).href);

function install(name, packages) {
  const cwd = join(root, name);
  mkdirSync(cwd);
  const dependencies = Object.fromEntries(packages.map(unit => ['@open-ai4s/' + unit, 'file:../' + unit + '.tgz']));
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, dependencies }));
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), settings.join('\n'));
  execFileSync(process.execPath, [process.env.npm_execpath, 'install', '--prod', '--ignore-scripts', '--no-frozen-lockfile'], { cwd });
  console.log('Installed', packages.join(' + '), 'lock SHA-256', hash(join(cwd, 'pnpm-lock.yaml')));
  return cwd;
}

async function handoff(entry, phase) {
  const args = ['--no-global-search-paths', 'handoff.mjs', entry, phase];
  try {
    const result = await run(process.execPath, args, options(join(root, entry)));
    assert.notEqual(phase, 'crash');
    process.stdout.write(result.stdout);
  } catch (error) {
    if (phase !== 'crash' || !error.stdout?.includes('Verified before forced exit')) throw error;
    console.log(error.stdout, '· Library exited without close');
  }
}

async function verify() {
  for (const { name, file, version } of manifest.units) {
    copyFileSync(file, join(root, file));
    settings.push('  "' + name + '@' + version + '": file:../' + file);
  }
  const library = install('core', ['core']);
  const server = install('server', ['server']);
  const sdk = install('client', ['contracts', 'sdk']);
  const terminal = install('terminal', ['cli']);
  for (const cwd of [library, server]) {
    copyFileSync('handoff.mjs', join(cwd, 'handoff.mjs'));
    copyFileSync('1HHO.cif', join(cwd, '1HHO.cif'));
  }
  copyFileSync('client.mts', join(sdk, 'client.mts'));
  if (process.argv[2]) {
    execFileSync(process.execPath, [process.argv[2], '--strict', '--noEmit', '--module', 'NodeNext', 'client.mts'], { cwd: sdk });
    console.log('Isolated contracts and SDK declarations compiled');
  }
  writeFileSync(join(library, 'index.mjs'), "export { createCore } from '@open-ai4s/core';");
  writeFileSync(join(server, 'index.mjs'), "export * from '@open-ai4s/server';");
  const { createCore } = await load(join(library, 'index.mjs'));
  const { startService, mountService, discoverService } = await load(join(server, 'index.mjs'));
  const { readSelection } = await load(join(sdk, 'client.mts'));
  const packageDir = join(terminal, 'node_modules/@open-ai4s/cli');
  const executable = join(packageDir, read(join(packageDir, 'package.json')).bin['sci-artifact']);
  async function cli(...args) {
    const result = await run(process.execPath, ['--no-global-search-paths', executable, ...args,
      '--workspace', location.workspace, '--discovery-dir', location.discoveryDir, '--json'], options(terminal));
    assert.equal(result.stderr, '');
    return JSON.parse(result.stdout).output;
  }
  await handoff('core', 'initial');
  const { projectId, writes } = read(join(root, 'core.json'));
  const saved = writes.find(item => item.id === 'selection.save');
  const { ref } = saved.result.output;
  console.log('Library closed without listening · fixed selection', projectId, ref);
  const list = () => cli('project', 'list');
  assert.deepEqual((await list()).projects, [{ projectId, name: 'core' }]);
  assert.equal(await discoverService(location), undefined);
  console.log('CLI idle workspace · project list OK');
  let granted = false;
  const core = await createCore({ workspace: location.workspace, currentIdentity: () => ({ actorId: 'local',
    can: permission => granted || ['operation:read', 'project:read', 'artifact:read'].includes(permission) }) });
  try {
    const reader = core.operations.list({ projectId }).operations;
    assert.ok(reader.some(item => item.id === 'selection.get'));
    assert.ok(reader.every(item => item.effect === 'read'));
    assert.throws(() => core.selections.save(saved.input, { idempotencyKey: saved.key }), { code: 'PERMISSION_DENIED' });
    console.log('Reader', reader.map(item => item.id).join(' '), '· replay denied');
    await assert.rejects(list(), error => {
      const { code, message } = JSON.parse(error.stderr).error;
      console.log('CLI pure Library', code, message);
      return code === 'WORKSPACE_BUSY' && error.code === 3;
    });
    granted = true;
    const mounted = await mountService({ core, discoveryDir: location.discoveryDir });
    assert.equal((await list()).projects[0].projectId, projectId);
    assert.equal((await discoverService(location)).url, mounted.url);
    console.log('CLI mounted host · project list recovered');
  } finally { await core.close(); }

  const service = await startService(location);
  try {
    await handoff('core', 'busy');
    await handoff('server', 'reverse');
    const client = await readSelection(service, projectId, ref);
    assert.deepEqual(client.catalog, catalog);
    for (const definition of m1) assert.deepEqual(client.operations.find(item => item.id === definition.id), definition);
    assert.deepEqual(client.selection, client.resolved);
    assert.deepEqual(client.selection.anchor, saved.input.anchor);
    const discovered = await cli('operation', 'list', '--project', projectId);
    assert.deepEqual(discovered.operations, client.operations);
    const selected = await cli('selection', 'get', '--project', projectId, '--id', ref.id, '--revision', String(ref.revision));
    assert.deepEqual(selected, client.selection);
    assert.equal((await list()).projects.length, 2);
    assert.equal((await discoverService(location)).url, service.url);
    console.log('Service + SDK + CLI · one fixed selection', ref, selected.anchor.objectIds, saved.result.receipt.receiptId);
    const stale = { id: ref.id, revision: ref.revision + 1 };
    const response = await fetch(service.url + '/v1/operations/selection.get', {
      method: 'POST', signal: AbortSignal.timeout(5000),
      headers: { authorization: 'Bearer ' + service.token, 'x-ai4s-protocol': '1', 'x-ai4s-workspace': service.workspaceId },
      body: JSON.stringify({ version: '1.0.0', input: { projectId, ref: stale } }),
    });
    assert.equal(response.status, 404);
    const { error } = await response.json();
    assert.equal(error.code, 'NOT_FOUND');
    await assert.rejects(readSelection(service, projectId, stale), { status: 404, code: error.code, missing: error.missing });
    await assert.rejects(cli('selection', 'get', '--project', projectId, '--id', stale.id, '--revision', String(stale.revision)), failure => {
      assert.equal(failure.code, 1);
      assert.equal(failure.stdout, '');
      assert.deepEqual(JSON.parse(failure.stderr).error, error);
      return true;
    });
    console.log('Stale selection', stale, 'HTTP 404 / SDK 404 / CLI exit 1', error.code, error.missing);
  } finally { await service.close(); }
  await handoff('core', 'crash');
  const recovery = await startService(location);
  try { await handoff('server', 'recover'); }
  finally { await recovery.close(); }
  console.log('PASS · five packages · 24 M1 operations · four CLI states · both handoffs · crash recovery');
}
try { await verify(); }
finally { rmSync(root, { recursive: true, force: true, maxRetries: 3 }); }
