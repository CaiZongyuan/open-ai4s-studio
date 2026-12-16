import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const file = name => join(import.meta.dirname, name);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const digest = value => createHash('sha256').update(value).digest('hex');
const manifest = read(file('manifest.json'));
const { version, units, core, files } = manifest;
assert.deepEqual(units.map(item => item.name), ['@open-ai4s/sdk', '@open-ai4s/cli', 'open-ai4s']);
for (const [name, sha] of Object.entries(files)) {
  if (digest(readFileSync(file(name))) !== sha) throw Error('HASH_MISMATCH ' + name);
}
const bom = read(file('sbom.json'));
const catalog = read(file('catalog.json'));
assert.equal(core.version, version);
assert.equal(core.sha256, files['core-manifest.json']);
assert.deepEqual(core.units, read(file('core-manifest.json')).units);
assert.deepEqual(manifest.operations, catalog.operations.map(({ id, version }) => ({ id, version })));
assert.deepEqual(manifest.protocol, { min: 1, max: 1 });
console.log('Clients', version, manifest.revision, 'Core', core.version, core.revision, process.version, process.platform);
for (const unit of [...units, ...core.units]) {
  assert.equal(unit.sha256, files[unit.file]);
  const component = bom.components.find(item => item.name === unit.name && item.version === unit.version);
  assert.equal(component.licenses[0].license.name, unit.license);
  assert.ok(bom.dependencies.some(entry => entry.ref === component['bom-ref']));
  console.log(unit.name, unit.version, unit.license, unit.sha256);
}
const root = mkdtempSync(join(tmpdir(), 'ai4s-clients-'));
const workspace = join(root, 'data');
const discoveryDir = join(root, 'discovery');
const incompatibleDir = join(root, 'protocol-2');
const run = promisify(execFile);
const load = path => import(pathToFileURL(path).href);
const settings = ['hoist: false', 'autoInstallPeers: false', 'packageImportMethod: copy', 'overrides:'];
const runtime = { PATH: '', SystemRoot: process.env.SystemRoot, TEMP: root, TMP: root, TMPDIR: root };

function install(name) {
  const cwd = join(root, name);
  mkdirSync(cwd);
  const dependencies = { ['@open-ai4s/' + name]: 'file:../' + name + '.tgz' };
  writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }));
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), settings.join('\n'));
  execFileSync(process.execPath, [process.env.npm_execpath, 'install', '--prod', '--no-frozen-lockfile', '--ignore-scripts'], { cwd });
  const pkg = read(join(cwd, 'node_modules/@open-ai4s', name, 'package.json'));
  assert.equal(pkg.version, version);
  assert.equal(pkg.license, 'UNLICENSED');
  console.log(name, 'isolated lock', digest(readFileSync(join(cwd, 'pnpm-lock.yaml'))));
  return cwd;
}

async function seed(service) {
  const headers = { authorization: 'Bearer ' + service.token, 'x-ai4s-workspace': service.workspaceId, 'x-ai4s-protocol': '1' };
  async function post(path, body) {
    const response = await fetch(service.url + '/v1/' + path, { method: 'POST', body, headers, signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200, path);
    return response.json();
  }
  const invoke = (id, input, idempotencyKey) => post('operations/' + id, JSON.stringify({ input, version: '1.0.0', idempotencyKey }));
  const { projectId } = (await invoke('project.create', { name: 'Client RC' }, 'project')).output;
  const upload = bytes => post('uploads?projectId=' + projectId, bytes);
  const raw = readFileSync(file('1HHO.cif'));
  const imported = await invoke('structure.import', { projectId, ...await upload(raw), format: 'mmCIF', name: '1HHO' }, 'structure');
  const table = readFileSync(file('table.json'));
  const sha256 = digest(table);
  const input = { projectId, uploadIds: [(await upload(table)).uploadId], manifest: {
    schemaVersion: 1, title: 'Archived record', sourceKind: 'database', inputs: imported.receipt.resultRefs,
    files: [{ sha256, assetId: sha256, byteLength: table.length, mediaType: 'application/json' }],
    producer: { name: 'Archive example', version: '2.3' }, methodReference: 'Existing archive fields',
    metrics: [{ key: 'resolution', label: 'Resolution', definition: '_refine.ls_d_res_high', unit: 'Å', direction: 'none' }],
    limitations: ['Entry-wide only'],
  } };
  const result = await invoke('result.import', input, 'existing');
  const { ref } = result.output;
  const output = async (id, data) => (await invoke(id, data)).output;
  const expected = { operations: (await output('operation.list', { projectId })).operations, result,
    artifact: await output('artifact.get', { projectId, ref }), payload: await output('result.inspect', { projectId, ref }),
    events: await output('events.subscribe', { projectId, after: 0 }) };
  assert.equal(expected.payload.rows[0].values.raw, '002.10');
  assert.equal(expected.payload.manifest.metrics[0].unit, 'Å');
  assert.deepEqual(result.receipt.warnings, ['UNLINKED_ROWS', 'UNKNOWN_FIELDS']);
  assert.equal(expected.events.events.at(-1).receiptId, result.receipt.receiptId);
  for (const op of expected.operations) assert.deepEqual(op, catalog.operations.find(item => item.id === op.id));
  console.log('Reference', ref, 'receipt', result.receipt.receiptId, 'event', result.receipt.eventSequence, result.receipt.warnings);
  return { input, ref, expected };
}

async function verify() {
  for (const unit of [...core.units, ...units]) {
    copyFileSync(file(unit.file), join(root, unit.file));
    if (unit.file.endsWith('.tgz')) settings.push('  "' + unit.name + '@' + unit.version + '": file:../' + unit.file);
  }
  const server = install('server');
  const host = join(server, 'host.mjs');
  writeFileSync(host, "export { startService } from '@open-ai4s/server';");
  const { startService } = await load(host);
  const service = await startService({ workspace, discoveryDir });
  let writes = 0;
  const incompatible = createServer((request, response) => {
    if (request.method !== 'GET') writes++;
    response.end(JSON.stringify({ version: 'protocol-fixture', protocol: { min: 2, max: 2 } }));
  });
  incompatible.listen(0, '127.0.0.1');
  await once(incompatible, 'listening');
  try {
    const fixture = { url: 'http://127.0.0.1:' + incompatible.address().port, token: 'fixture', workspaceId: 'protocol-test', expiresAt: Date.now() + 180000 };
    mkdirSync(incompatibleDir);
    writeFileSync(join(incompatibleDir, readdirSync(discoveryDir)[0]), JSON.stringify(fixture));
    const { input, ref, expected } = await seed(service);
    const { projectId } = input;
    const fixed = { projectId, ref };
    const stale = { projectId, ref: { ...ref, revision: ref.revision + 1 } };
    async function ts() {
      const cwd = install('sdk');
      const source = join(cwd, 'client.mts');
      copyFileSync(file('client.mts'), source);
      if (process.argv[2] === '--compiler') {
        execFileSync(process.execPath, [process.argv[3], '--noEmit', '--strict', '--module', 'NodeNext', 'client.mts'], { cwd, env: runtime, stdio: 'inherit' });
        console.log('SDK declarations compiled in isolated consumer');
      }
      const { check, connect } = await load(source);
      await assert.rejects(connect(fixture), { status: 426, missing: ['protocol'] });
      const client = await connect(service);
      try {
        assert.equal(client.health.version, version);
        await assert.rejects(client.artifacts.get(stale), { code: 'NOT_FOUND' });
        await assert.rejects(client.operations.call('viewer.snapshot', { projectId }), { code: 'VIEWER_UNAVAILABLE' });
      } finally { await client.close(); }
      return check(service, input, ref);
    }
    async function python() {
      const unit = units.find(item => item.name === 'open-ai4s');
      const cwd = join(root, 'python');
      const executable = join(cwd, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
      execFileSync('uv', ['venv', '--python', '3.13', cwd]);
      execFileSync('uv', ['pip', 'install', '--python', executable, '--offline', '--no-deps', join(root, unit.file)]);
      copyFileSync(file('client.py'), join(cwd, 'client.py'));
      writeFileSync(join(cwd, 'input.json'), JSON.stringify({ input, ref }));
      const args = ['-I', '-X', 'utf8', 'client.py', unit.version, workspace];
      await run(executable, [...args, incompatibleDir, 'incompatible'], { cwd, timeout: 15000 });
      const { stdout } = await run(executable, [...args, discoveryDir], { cwd, timeout: 15000 });
      process.stdout.write(stdout);
      return read(join(cwd, 'proof.json'));
    }
    async function cli() {
      const cwd = install('cli');
      const pkg = join(cwd, 'node_modules/@open-ai4s/cli');
      const bin = join(pkg, read(join(pkg, 'package.json')).bin['sci-artifact']);
      async function invoke(id, data, directory = discoveryDir) {
        writeFileSync(join(cwd, 'input.json'), JSON.stringify(data));
        const args = ['--no-global-search-paths', bin, 'operation', 'call', id, '--input', 'input.json',
          '--workspace', workspace, '--discovery-dir', directory, '--idempotency-key', 'existing', '--json'];
        const { stdout, stderr } = await run(process.execPath, args, { cwd, env: runtime, timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
        assert.equal(stderr, '');
        return JSON.parse(stdout);
      }
      const rejected = (code, status) => error => error.code === status && error.stdout === '' && JSON.parse(error.stderr).error.code === code;
      await assert.rejects(invoke('result.import', input, incompatibleDir), rejected('INVALID_INPUT', 2));
      await assert.rejects(invoke('artifact.get', stale), rejected('NOT_FOUND', 1));
      await assert.rejects(invoke('viewer.snapshot', { projectId }), rejected('VIEWER_UNAVAILABLE', 1));
      return { operations: (await invoke('operation.list', { projectId })).output.operations,
        result: await invoke('result.import', input), artifact: (await invoke('artifact.get', fixed)).output,
        payload: (await invoke('result.inspect', fixed)).output, events: (await invoke('events.subscribe', { projectId, after: 0 })).output };
    }
    const failures = [];
    for (const unit of [ts, python, cli]) {
      try {
        const actual = await unit();
        assert.deepEqual(actual, expected);
        assert.equal(writes, 0);
        console.log('PASS', unit.name, 'same reference, events and receipt, NOT_FOUND, VIEWER_UNAVAILABLE, protocol 2 refused');
      } catch (error) {
        console.error('FAIL', unit.name, error.message.slice(0, 800));
        failures.push(unit.name);
      }
    }
    assert.deepEqual(failures, []);
    console.log('Protocol 2 fixture write count', writes);
  } finally {
    await incompatible[Symbol.asyncDispose]();
    await service.close();
  }
}
try { await verify(); }
finally { rmSync(root, { recursive: true, force: true, maxRetries: 3 }); }
