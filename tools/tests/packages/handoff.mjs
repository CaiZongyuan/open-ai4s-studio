// Copied independently into each installed consumer. Only the selected entry is importable.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, writeSync } from 'node:fs';
import { Server } from 'node:net';
import { resolve } from 'node:path';

const [entry, phase] = process.argv.slice(2);
const workspace = resolve('../handoff');
const bytes = readFileSync('1HHO.cif');
const hash = value => createHash('sha256').update(value).digest('hex');
const version = '1.0.0';
let granted = true;

for (const dependency of ['@open-ai4s/contracts', 'zod', 'molstar', 'react',
  entry === 'core' ? '@open-ai4s/server' : '@open-ai4s/core']) {
  assert.throws(() => import.meta.resolve(dependency), { code: 'ERR_MODULE_NOT_FOUND' });
}

async function library() {
  Server.prototype.listen = () => assert.fail('Unexpected Library listener');
  const { createCore } = await import('@open-ai4s/core');
  const open = () => createCore({ workspace, currentIdentity: () => ({ actorId: 'local', can: () => granted }) });
  if (phase === 'busy') {
    await assert.rejects(open(), { code: 'WORKSPACE_BUSY' });
    console.log('Competing process rejected');
    return;
  }
  const core = await open();
  await assert.rejects(open(), { code: 'WORKSPACE_BUSY' });
  return {
    invoke: async (id, input, idempotencyKey) => core.operations.invoke(id, input, { version, idempotencyKey }),
    upload: projectId => core.uploads.stage({ projectId, bytes }),
    catalog: () => core.operations.list(),
    close: core.close,
  };
}

async function externalClient() {
  const { discoverService } = await import('@open-ai4s/server');
  const { url, token, workspaceId } = await discoverService({ workspace, discoveryDir: resolve('../handoff-discovery') });
  async function request(path, body) {
    const headers = { 'x-ai4s-workspace': workspaceId, 'x-ai4s-protocol': '1' };
    if (granted) headers.authorization = 'Bearer ' + token;
    const response = await fetch(url + '/v1/' + path, {
      method: body ? 'POST' : 'GET', body, headers, signal: AbortSignal.timeout(5000),
    });
    const value = await response.json();
    if (!response.ok) throw Object.assign(new Error(value.error.message), value.error);
    return value;
  }
  assert.deepEqual((await request('health')).protocol, { min: 1, max: 1 });
  return {
    invoke: (id, input, idempotencyKey) => request('operations/' + id, JSON.stringify({ input, version, idempotencyKey })),
    upload: projectId => request('uploads?projectId=' + projectId, bytes),
    catalog: () => request('operations'),
  };
}

async function exercise(client) {
  const { invoke } = client;
  const read = async (id, input) => (await invoke(id, input)).output;
  const catalog = await client.catalog();
  assert.deepEqual(await read('operation.list', {}), catalog);
  const declarations = catalog.operations.map(({ id, version, effect, mode, permissions, errorCodes }) =>
    ({ id, version, effect, mode, permissions, errorCodes }));
  const catalogDigest = hash(JSON.stringify(declarations));
  const { workspaceId } = await read('workspace.inspect', {});

  async function create() {
    const writes = [];
    async function write(id, input, key = id) {
      const result = await invoke(id, input, key);
      assert.equal(result.receipt.operationId, id);
      assert.equal(result.receipt.operationVersion, version);
      writes.push({ id, input, key, result });
      return result;
    }
    const { projectId } = (await write('project.create', { name: entry }, entry)).output;
    const upload = await client.upload(projectId);
    const imported = await write('structure.import', { projectId, name: '1HHO', format: 'mmCIF', ...upload });
    const ref = imported.receipt.resultRefs[0];
    const structure = await read('artifact.get', { projectId, ref });
    const index = await read('asset.read', { projectId, assetId: structure.assets[1].assetId });
    const { atoms, instance } = JSON.parse(Buffer.from(index.base64, 'base64'));
    const [from, to] = ['2240', '2285'].map(record => ({
      kind: 'molecular-object', parserVersion: structure.payload.parserVersion, instance, granularity: 'atom',
      objectIds: [atoms.find(atom => atom.atomRecordId === record).objectId],
    }));
    const selection = await write('selection.save', { projectId, name: 'A', anchor: from });
    const note = await write('annotation.create', { projectId, name: 'Note', label: 'A', text: 'Initial', anchor: from });
    await write('measurement.create', { projectId, name: 'Distance', from: selection.output.ref, to });
    const edits = ['Left', 'Right'].map(text => ({ projectId, id: note.output.ref.id, expectedRevision: 1, text }));
    const settled = await Promise.allSettled(edits.map(input => write('annotation.update', input, input.text)));
    const conflicts = settled.filter(item => item.status === 'rejected');
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].reason.code, 'REVISION_CONFLICT');
    assert.deepEqual(conflicts[0].reason.conflict.currentRef, writes.at(-1).result.output.ref);
    console.log(entry, 'annotation.update', conflicts[0].reason.code, conflicts[0].reason.conflict.currentRef);
    const documents = [];
    for (const { result } of writes.slice(1)) {
      const [ref] = result.receipt.resultRefs;
      assert.equal(ref.revision, result.receipt.operationId === 'annotation.update' ? 2 : 1);
      documents.push(await read('artifact.get', { projectId, ref }));
    }
    const events = await read('events.subscribe', { projectId, after: 0 });
    assert.deepEqual(events.events.map(event => event.receiptId), writes.map(write => write.result.receipt.receiptId));
    const record = { workspaceId, projectId, catalogDigest, writes, documents, events };
    writeFileSync('../' + entry + '.json', JSON.stringify(record), { flag: 'wx' });
    console.log(entry, 'committed', writes.map(({ id, result }) => [id, result.receipt.receiptId, result.receipt.eventSequence]));
    console.log(entry, 'fixed selection', selection.output.ref, 'receipt', selection.receipt.receiptId);
  }

  async function replay(origin) {
    const record = JSON.parse(readFileSync('../' + origin + '.json', 'utf8'));
    const { projectId, writes, documents, events } = record;
    assert.equal(workspaceId, record.workspaceId);
    assert.equal(catalogDigest, record.catalogDigest);
    const last = writes.at(-1);
    granted = false;
    await assert.rejects(invoke(last.id, last.input, last.key), { code: 'PERMISSION_DENIED' });
    granted = true;
    for (const { id, input, key, result } of writes) {
      assert.deepEqual(await invoke(id, input, key), result);
    }
    await assert.rejects(invoke(last.id, { ...last.input, text: 'Different' }, last.key), { code: 'INVALID_INPUT' });
    await assert.rejects(invoke(last.id, last.input, 'stale'), { code: 'REVISION_CONFLICT' });
    for (const document of documents) {
      const ref = { id: document.id, revision: document.revision };
      assert.deepEqual(await read('artifact.get', { projectId, ref }), document);
    }
    const [structure, selection, note, distance, edited] = documents;
    const source = await read('asset.read', { projectId, assetId: structure.assets[0].assetId });
    assert.deepEqual(Buffer.from(source.base64, 'base64'), bytes);
    assert.equal(source.asset.sha256, hash(bytes));
    const saved = await read('selection.get', { projectId, ref: writes[2].result.output.ref });
    assert.deepEqual(await read('selection.resolve', { projectId, ...saved }), selection.payload);
    assert.deepEqual(note.payload.anchor, saved.anchor);
    assert.deepEqual(distance.payload.from, saved.anchor);
    assert.equal(distance.payload.unit, 'angstrom');
    assert.ok(Math.abs(distance.payload.value - 34.72525544902442) <= 0.001);
    assert.equal(edited.payload.text, last.input.text);
    assert.equal(note.payload.text, 'Initial');
    assert.deepEqual(await read('events.subscribe', { projectId, after: 0 }), events);
    console.log(origin + ' -> ' + entry, 'replayed', last.result.output.ref, last.result.receipt,
      'anchor', saved.anchor.objectIds, 'SHA-256', source.asset.sha256, distance.payload.value, distance.payload.unit,
      'unchanged events', events.events.length, 'permissions and errors matched');
  }

  if (phase !== 'initial') await replay('core');
  if (phase === 'recover' || phase === 'crash') await replay('server');
  else await create();
}

const client = entry === 'core' ? await library() : await externalClient();
if (client) {
  try {
    await exercise(client);
    if (phase === 'crash') {
      writeSync(1, 'Verified before forced exit');
      process.kill(process.pid, 'SIGKILL');
    }
  } finally { await client.close?.(); }
}
