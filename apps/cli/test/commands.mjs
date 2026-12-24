import assert from 'node:assert/strict';
import { execFile, fork } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { createCore } from '@open-ai4s/core';
import { operations } from '@open-ai4s/contracts';
import { discoverService, mountService } from '@open-ai4s/server';

const cwd = resolve('../terminal');
const pkg = join(cwd, 'node_modules/@open-ai4s/cli');
const { bin } = JSON.parse(readFileSync(join(pkg, 'package.json')));
const entry = join(pkg, bin['sci-artifact']);
const workspace = resolve('../work');
const discoveryDir = resolve('../services');
const location = { workspace, discoveryDir };
const flags = ['--workspace', workspace, '--discovery-dir', discoveryDir, '--json'];

function command(args, input, expectedExit = 0) {
  return new Promise((resolve, reject) => {
    const proc = execFile(process.execPath, [entry, ...args, ...flags], {
      cwd, timeout: 15000, maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      try {
        assert.equal(error?.code ?? 0, expectedExit, stderr || args.join(' '));
        assert.equal(expectedExit ? stdout : stderr, '');
        const result = JSON.parse(expectedExit ? stderr : stdout);
        console.log(args.slice(0, 3).join(' '), 'exit', expectedExit, result.error?.code ?? 'OK');
        resolve(result);
      } catch (cause) { reject(cause); }
    });
    proc.stdin.end(input);
  });
}

const inspect = ['workspace', 'inspect'];
const call = (id, input, exit) => command(['operation', 'call', id, '--input', '-'], JSON.stringify(input), exit);
assert.match((await command(['--help'])).help, /selection get/);
assert.equal((await command(['operation', 'call', 'selection.get', '--input', '-'], '{', 2)).error.code, 'INVALID_INPUT');
const empty = await command(inspect);
assert.ok(empty.output.workspaceId);
assert.equal(await discoverService(location), undefined);
const create = ['project', 'create', '--name', 'Demo'];
const saved = await command(create);
assert.deepEqual(await command(create), saved);
const { projectId } = saved.output;
console.log('Idle workspace recovered and retry returned', saved.receipt.receiptId);

const daemon = fork(entry, ['serve', ...flags], { cwd, silent: true, timeout: 45000 });
const stopped = once(daemon, 'exit');
let selection;
let anchor;
try {
  const [line] = await Promise.race([once(createInterface({ input: daemon.stdout }), 'line'), stopped]);
  const listening = JSON.parse(line);
  const connection = await discoverService(location);
  assert.equal(listening.url, connection.url);
  assert.equal(listening.workspaceId, empty.output.workspaceId);
  assert.deepEqual(await command(['serve']), listening);
  assert.deepEqual((await command(['project', 'list'])).output.projects, [saved.output]);
  const catalog = await command(['operation', 'list', '--project', projectId]);
  const compact = await command(['operation', 'list', '--project', projectId, '--summary']);
  const wsWithOps = await command(['workspace', 'inspect', '--project', projectId, '--include-operations']);
  const ids = catalog.output.operations.map(op => op.id);
  assert.deepEqual(ids.sort(), operations.filter(op => !op.id.startsWith('candidate.')).map(op => op.id).sort());
  assert.deepEqual(compact.output.operations.map(op => op.id + '@' + op.version), catalog.output.operations.map(op => op.id + '@' + op.version));
  assert.deepEqual(wsWithOps.output.availableOperations, compact.output.operations);
  assert.ok(JSON.stringify(compact.output).length < JSON.stringify(catalog.output).length * 0.25);
  const entry = await command(['operation', 'describe', 'selection.get', '--project', projectId]);
  assert.deepEqual(entry.output, catalog.output.operations.find(op => op.id === 'selection.get'));
  const unknownVersion = await command(['operation', 'call', 'project.list', '--input', '-', '--version', '9.9.9'], '{}', 1);
  assert.equal(unknownVersion.error.code, 'NOT_FOUND');
  const imported = await command(['structure', 'import', '1HHO.cif', '--project', projectId]);
  const ref = imported.receipt.resultRefs[0];
  const { output: doc } = await call('artifact.get', { projectId, ref });
  const data = await call('asset.read', { projectId, assetId: doc.assets[1].assetId });
  const { atoms, instance } = JSON.parse(Buffer.from(data.output.base64, 'base64'));
  anchor = { kind: 'molecular-object', objectIds: [atoms[0].objectId], instance, parserVersion: doc.payload.parserVersion, granularity: 'atom' };
  const input = { projectId, name: 'A', anchor };
  selection = await call('selection.save', input);
  assert.deepEqual(await call('selection.save', input), selection);
  writeFileSync(join(cwd, 'fixed.json'), JSON.stringify({ projectId, ...selection.output }));
  const read = await command(['operation', 'call', 'selection.get', '--input', 'fixed.json']);
  assert.deepEqual(read.output.anchor, anchor);
  assert.equal((await discoverService(location)).url, listening.url);
  console.log('Standalone service retained', selection.output.ref);
} finally {
  if (daemon.connected) daemon.disconnect();
  await stopped;
}
assert.equal(await discoverService(location), undefined);
const host = await createCore({ workspace, currentIdentity: () => ({ actorId: 'local', can: () => true }) });
try {
  const busy = await command(inspect, undefined, 3);
  assert.equal(busy.error.code, 'WORKSPACE_BUSY');
  assert.match(busy.error.message, /mount.*release/);
  const service = await mountService({ core: host, discoveryDir });
  const { ref } = selection.output;
  const get = ['selection', 'get', '--project', projectId, '--id', ref.id, '--revision', String(ref.revision)];
  assert.deepEqual((await command(get)).output, host.selections.get({ projectId, ref }));
  assert.deepEqual(await call('selection.save', { projectId, name: 'A', anchor }), selection);
  const descriptor = join(discoveryDir, readdirSync(discoveryDir)[0]);
  const original = JSON.parse(readFileSync(descriptor));
  const change = overrides => writeFileSync(descriptor, JSON.stringify({ ...original, ...overrides }));
  try {
    change({ token: 'invalid' });
    const unauthorized = await command(inspect, undefined, 4);
    assert.equal(unauthorized.error.code, 'PERMISSION_DENIED');
    const incompatible = createServer((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ version: 'test', protocol: { min: 2, max: 2 } }));
    });
    incompatible.listen(0, '127.0.0.1');
    await once(incompatible, 'listening');
    change({ url: 'http://127.0.0.1:' + incompatible.address().port });
    try {
      const protocol = await command(create, undefined, 2);
      assert.equal(protocol.error.code, 'INVALID_INPUT');
      assert.deepEqual(protocol.error.missing, ['protocol']);
    } finally { await incompatible[Symbol.asyncDispose](); }
    assert.equal((await command(inspect, undefined, 3)).error.code, 'WORKSPACE_BUSY');
  } finally { change({}); }
  assert.equal(host.events.read({ projectId, after: 0 }).cursor, 3);
  await service.close();
} finally { await host.close(); }
assert.deepEqual((await call('selection.get', { projectId, ...selection.output })).output.anchor, anchor);
assert.equal(await discoverService(location), undefined);
console.log('CLI installed in isolation, all four workspace states passed');
