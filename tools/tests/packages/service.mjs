import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { discoverService, mountService, startService } from '@open-ai4s/server';
import { createCore } from '../core/host.mjs';

const bytes = readFileSync('../core/1HHO.cif');
const discoveryDir = resolve('../discovery');
const workspace = resolve('../service-workspace');
const location = { workspace, discoveryDir };
const version = '1.0.0';

async function exercise(connection, form) {
  const { url, token, workspaceId } = connection;
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  const headers = { authorization: 'Bearer ' + token, 'x-ai4s-protocol': '1', 'x-ai4s-workspace': workspaceId };
  const request = (path, options = {}) => fetch(url + '/v1/' + path, {
    signal: AbortSignal.timeout(5000), ...options, headers: { ...headers, ...options.headers },
  });
  async function json(path, options) {
    const response = await request(path, options);
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body.error));
    return body;
  }
  const invoked = new Set();
  async function call(id, input, idempotencyKey) {
    const { output, receipt } = await json('operations/' + id, {
      method: 'POST', body: JSON.stringify({ version, input, idempotencyKey }),
    });
    assert.equal(receipt.operationId, id);
    invoked.add(id);
    return { output, receipt };
  }
  const run = async (...args) => (await call(...args)).output;
  const rejected = async (status, path, options) => {
    const response = await request(path, options);
    assert.equal(response.status, status);
    const { error } = await response.json();
    assert.ok(error.code && error.message && Array.isArray(error.missing));
    assert.ok(!JSON.stringify(error).includes(token) && !JSON.stringify(error).includes(workspace));
    return error;
  };
  assert.deepEqual((await json('health')).protocol, { min: 1, max: 1 });
  await rejected(403, 'operations', { headers: { authorization: 'Bearer invalid' } });
  await rejected(403, 'operations', { headers: { 'x-ai4s-workspace': 'other' } });
  await rejected(426, 'operations/project.create', { method: 'POST', headers: { 'x-ai4s-protocol': '2' },
    body: JSON.stringify({ input: { name: 'invalid' }, idempotencyKey: 'invalid' }) });
  assert.equal((await run('workspace.inspect', {})).workspaceId, workspaceId);
  const project = await call('project.create', { name: 'Example' }, 'example');
  assert.deepEqual(await call('project.create', { name: 'Example' }, 'example'), project);
  const { projectId } = project.output;
  const scope = { projectId };
  const query = '?projectId=' + projectId;
  assert.equal((await run('project.list', {})).projects.length, 1);
  assert.deepEqual(await run('project.inspect', scope), project.output);
  const catalog = await run('operation.list', scope);
  assert.ok(catalog.operations.length >= 24);
  assert.deepEqual(await json('operations' + query), catalog);
  for (const entry of catalog.operations) {
    assert.deepEqual(await run('operation.describe', { ...scope, id: entry.id, version }), entry);
  }
  await rejected(413, 'uploads' + query, { method: 'POST', body: Buffer.alloc(8 * 1024 * 1024 + 1) });
  const upload = await json('uploads' + query, { method: 'POST', body: bytes });
  const importInput = { projectId, ...upload, name: '1HHO', format: 'mmCIF' };
  const imported = await call('structure.import', importInput, 'import');
  assert.deepEqual(await call('structure.import', importInput, 'import'), imported);
  const job = { projectId, ...imported.output };
  const terminal = await run('job.get', job);
  assert.deepEqual(terminal.receipt, imported.receipt);
  assert.deepEqual(await run('job.cancel', job, 'cancel'), terminal);
  assert.deepEqual(await json('jobs/' + job.jobId + query), terminal);
  const ref = imported.receipt.resultRefs[0];
  const fixed = { projectId, ref };
  const doc = await run('artifact.get', fixed);
  assert.deepEqual(await json('artifacts/' + ref.id + '/revisions/1' + query), doc);
  assert.deepEqual(await run('structure.inspect', fixed), doc.payload);
  const raw = await request('assets/' + doc.assets[0].assetId + query);
  assert.deepEqual(Buffer.from(await raw.arrayBuffer()), bytes);
  await rejected(404, 'assets/' + doc.assets[0].assetId + '?projectId=other');
  const index = await run('asset.read', { projectId, assetId: doc.assets[1].assetId });
  const { atoms, instance } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const anchors = atoms.slice(0, 2).map(atom => ({
    kind: 'molecular-object', parserVersion: doc.payload.parserVersion, instance, granularity: 'atom', objectIds: [atom.objectId],
  }));
  const anchor = anchors[0];
  assert.deepEqual(await run('selection.resolve', { projectId, anchor }), { anchor });
  const selection = await run('selection.save', { projectId, anchor, name: 'A' }, 'select');
  assert.deepEqual(await run('selection.get', { projectId, ...selection }), { anchor });
  const measurement = await run('measurement.create', { projectId, name: 'Distance', from: selection.ref, to: anchors[1] }, 'measure');
  const note = await run('annotation.create', { projectId, anchor, label: 'Test', name: 'N', text: 'First' }, 'note');
  const observe = input => json('operations/observation.bundle', { method: 'POST', body: JSON.stringify({ input }) });
  const { output: head } = await observe({ projectId, refs: [ref, selection.ref, note.ref, measurement.ref],
    visual: true, pageSize: 2 });
  assert.deepEqual(head.items.map(item => item.artifact.kind), ['structure', 'selection']);
  const change = { projectId, id: note.ref.id, expectedRevision: 1, text: 'Second' };
  const updated = await run('annotation.update', change, 'edit');
  const { output: tail } = await observe({ projectId, cursor: head.nextCursor });
  assert.equal(tail.observationId, head.observationId);
  assert.equal(tail.items[0].artifact.payload.text, 'First');
  assert.equal(tail.items[1].artifact.payload.value, measurement.value);
  assert.equal(tail.items[2].code, 'VIEWER_UNAVAILABLE');
  assert.equal(tail.completeness, 'partial');
  const capture = await rejected(503, 'operations/viewer.snapshot', { method: 'POST', body: JSON.stringify({ input: scope }) });
  assert.equal(capture.code, 'VIEWER_UNAVAILABLE');
  const limit = await rejected(413, 'operations/observation.bundle', { method: 'POST',
    body: JSON.stringify({ input: { projectId, maxBytes: 1 } }) });
  assert.equal(limit.code, 'LIMIT_EXCEEDED');
  console.log(form, 'observation', head.observationId, 'fixed', tail.items[0].evidence, capture.code, limit.code);
  const conflict = await rejected(409, 'operations/annotation.update', { method: 'POST',
    body: JSON.stringify({ input: change, idempotencyKey: 'conflict' }) });
  assert.deepEqual(conflict.conflict.currentRef, updated.ref);
  const scene = { structure: ref, selection: selection.ref, annotations: [note.ref], measurements: [measurement.ref], display: {} };
  const a = await run('scene.create', { projectId, name: 'Scene', scene }, 'scene');
  const b = await run('scene.save', { projectId, id: a.ref.id, expectedRevision: 1, scene: { ...scene, display: { color: 'red' } } }, 'save');
  assert.deepEqual((await run('history.diff', { projectId, from: a.ref, to: b.ref })).changedPaths, ['/payload/display']);
  const restored = await run('history.restore', { projectId, ref: a.ref, expectedRevision: 2 }, 'restore');
  assert.equal(restored.ref.revision, 3);
  assert.equal((await run('artifact.list', scope)).refs.length, 5);
  const page = await run('events.subscribe', { projectId, after: 0 });
  async function firstEvent(after) {
    const stream = await request('events' + query + '&after=' + after);
    assert.equal(stream.status, 200);
    const reader = stream.body.getReader();
    let data = '';
    try {
      while (!data.includes('data: ') || !data.split('data: ')[1].includes('\n')) {
        const chunk = await reader.read();
        assert.equal(chunk.done, false);
        data += new TextDecoder().decode(chunk.value);
      }
      return JSON.parse(data.split('data: ')[1].split('\n')[0]);
    } finally { await reader.cancel(); }
  }
  assert.deepEqual(await firstEvent(0), page.events[0]);
  assert.deepEqual(await firstEvent(page.events[0].sequence), page.events[1]);
  assert.equal(invoked.size, 24);
  for (const id of invoked) assert.ok(catalog.operations.some(item => item.id === id));
  const local = await run('comment.create', { projectId, target: ref, anchor, message: 'A' }, 'comment');
  const send = { projectId, commentId: local.comment.commentId, intent: 'ask', targetHostId: 'offline', targetSessionId: 'test' };
  const sent = await call('comment.send', send, 'ask');
  assert.deepEqual(await call('comment.send', send, 'ask'), sent);
  const { delivery } = sent.output;
  const discussion = await run('comment.list', { projectId, deliveryId: delivery.deliveryId });
  assert.deepEqual(discussion.deliveries, [delivery]);
  assert.deepEqual(delivery.selectionSnapshot.anchor, anchor);
  console.log(form, 'pending snapshot', delivery.selectionSnapshot.snapshotId, sent.receipt.receiptId);
  console.log(form, '24 operations, binary upload/read, auth/limit/scope/protocol, conflict, retry, SSE cursor', page.cursor);
  return project;
}

const cli = resolve('node_modules/@open-ai4s/server/dist/main.js');
const child = fork(cli, [workspace, discoveryDir], { silent: true, timeout: 30000 });
const exited = once(child, 'exit');
let project;
try {
  const [url] = await Promise.race([once(createInterface({ input: child.stdout }), 'line'), exited]);
  const service = await discoverService(location);
  assert.equal(service.url, url);
  project = await exercise(service, 'server');
  await assert.rejects(startService(location), { code: 'WORKSPACE_BUSY' });
} finally {
  if (child.connected) child.disconnect();
  await exited;
}
assert.equal(await discoverService(location), undefined);
let actorId = 'local';
const core = await createCore({ workspace, currentIdentity: () => ({ actorId, can: () => true }) });
try {
  const service = await mountService({ core, discoveryDir });
  assert.deepEqual(await exercise(service, 'mounted'), project);
  assert.deepEqual(core.operations.invoke('project.create', { name: 'Example' }, { idempotencyKey: 'example' }), project);
  actorId = 'other';
  const response = await fetch(service.url + '/v1/operations', { headers: {
    authorization: 'Bearer ' + service.token, 'x-ai4s-protocol': '1', 'x-ai4s-workspace': service.workspaceId,
  } });
  assert.equal(response.status, 403);
  await service.close();
  assert.equal(await discoverService(location), undefined);
  await assert.rejects(startService(location), { code: 'WORKSPACE_BUSY' });
  actorId = 'local';
  await mountService({ core, discoveryDir });
} finally { await core.close(); }
assert.equal(await discoverService(location), undefined);

const racing = await createCore({ workspace, currentIdentity: () => ({ actorId, can: () => true }) });
const timeout = setTimeout(() => assert.fail('Mount and close did not settle'), 5000);
try {
  const [mount, close] = await Promise.allSettled([mountService({ core: racing, discoveryDir }), racing.close()]);
  assert.equal(mount.status, 'rejected');
  assert.match(mount.reason.message, /Core closed while mounting/);
  assert.equal(close.status, 'fulfilled');
  assert.equal(await discoverService(location), undefined);
  const reopened = await startService(location);
  await reopened.close();
  console.log('Same-tick close settled, descriptor removed and workspace reopened');
} finally {
  clearTimeout(timeout);
}
