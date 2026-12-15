import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createCore } from '@open-ai4s/core';
import { mountService } from '@open-ai4s/server';
import { getOperation } from '@open-ai4s/contracts';
import { invoke } from '@open-ai4s/scientific-artifacts';
import matrix from '@open-ai4s/scientific-artifacts/compatibility.json' with { type: 'json' };

const key = idempotencyKey => ({ idempotencyKey });
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const hash = value => createHash('sha256').update(value).digest('hex');
const bytes = readFileSync('1HHO.cif');
assert.equal(hash(bytes), read('source.json').file.sha256);
const adapter = fileURLToPath(import.meta.resolve('@open-ai4s/scientific-artifacts'));
const cli = resolve('node_modules/@open-ai4s/cli', read('node_modules/@open-ai4s/cli/package.json').bin['sci-artifact']);
const definitions = read('operations.json');
for (const id of matrix.required) {
  const entry = definitions.find(value => value.id === id);
  const { input, output, ...meta } = getOperation(id, matrix.operationVersion);
  assert.deepEqual(entry, { ...meta, inputSchema: input.toJSONSchema(), outputSchema: output.toJSONSchema() });
  assert.ok(entry.permissions.every(name => matrix.permissions.includes(name)));
}
assert.deepEqual(matrix.hosts.map(host => host.host), ['Claude Code', 'Codex runtime']);
console.log('Historical host evidence follows. Current checks replay local transports only, no model calls.');

async function stdio(cwd) {
  const child = spawn(process.execPath, [adapter], { cwd, stdio: ['pipe', 'pipe', 'inherit'], timeout: 60000 });
  const exit = once(child, 'exit');
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let id = 0;
  async function call(method, params) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n');
    const message = JSON.parse((await lines.next()).value);
    assert.equal(message.id, id);
    return message.result;
  }
  await call('initialize', { protocolVersion: '2025-06-18' });
  const { tools } = await call('tools/list', {});
  assert.deepEqual(tools.map(t => t.name), ['observe', 'propose']);
  return {
    async tool(name, args) {
      const result = await call('tools/call', { name, arguments: args });
      if (result.isError) throw Error(result.content[0].text);
      return JSON.parse(result.content[0].text);
    },
    async close() {
      child.stdin.end();
      assert.equal((await exit)[0], 0);
    },
  };
}

async function check(host, index) {
  assert.equal(host.participants, 0);
  assert.equal(host.mode, 'automation');
  assert.deepEqual(host.tasks.map(task => task.decision), ['accepted', 'rejected']);
  for (const task of host.tasks) {
    assert.equal(task.source, hash(bytes));
    assert.equal(task.count, 43);
    assert.equal(new Set(task.receipts).size, 5);
  }
  console.log('Historical', host.host, host.model, host.revision, 'automation, participants 0');
  const cwd = resolve('receiver-' + index);
  mkdirSync(cwd);
  const location = { workspace: resolve('workspace-' + index), discoveryDir: resolve('services-' + index) };
  const owner = { actorId: 'example-owner', can: () => true };
  const hostId = host.host;
  const sessionId = randomUUID();
  let identity = owner;
  let readOnly = false;
  let visual = false;
  const open = () => createCore({ workspace: location.workspace, currentIdentity: () => identity });
  let core = await open();
  let receiver;
  try {
    const { projectId } = core.projects.create({ name: 'CC0 display' }, key('project'));
    const agent = { actorId: 'transport-replay', actorType: 'agent', hostId, sessionId,
      can: (p, id) => id === projectId && matrix.permissions.includes(p) && (visual || p !== 'viewer:snapshot') &&
        (!readOnly || ['operation:read', 'artifact:read', 'project:read', 'delivery:read', 'comment:read'].includes(p)) };
    const upload = core.uploads.stage({ projectId, bytes });
    const record = await core.operations.invoke('structure.import', { projectId, ...upload, format: 'mmCIF', name: '1HHO' }, key('source'));
    const [target] = record.receipt.resultRefs;
    const { assets, payload } = core.artifacts.get({ projectId, ref: target });
    const { atoms } = JSON.parse(Buffer.from(core.store.readAsset(projectId, assets[1].assetId)));
    const objectIds = atoms.filter(atom => atom.authCompId === 'HEM' && atom.authSeqId === '143').map(a => a.objectId).sort();
    assert.equal(objectIds.length, 43);
    const anchor = { objectIds, instance: payload.instance, granularity: 'residue', parserVersion: payload.parserVersion, kind: 'molecular-object' };
    const { ref: scene } = core.scenes.create({ projectId, name: 'Source', scene: {
      structure: target, display: {}, annotations: [], measurements: [],
    } }, key('scene'));
    const destination = { targetHostId: hostId, targetSessionId: sessionId };
    const { delivery } = core.comments.send({ projectId, comment: { target, anchor, scene, message: 'Verify display provenance.' },
      intent: 'edit', ...destination, editScope: { kinds: ['annotation'], refs: [target] } }, key('send'));
    const { deliveryId } = delivery;
    const expected = hash(JSON.stringify(objectIds));
    writeFileSync(resolve(cwd, 'request.json'), JSON.stringify({ cli, ...location, projectId, deliveryId, hostId, sessionId,
      expected, scene, viewerId: 'unavailable', allowSemanticOnly: true }));
    await core.close();
    identity = agent;
    core = await open();
    const received = new Set();
    const inbox = { projectId, ...destination, state: () => 'online', hasReceived: id => received.has(id),
      lookupIdentity: id => id === owner.actorId ? owner : agent,
      receive: value => { assert.deepEqual(value.delivery.selectionSnapshot, delivery.selectionSnapshot); received.add(value.delivery.deliveryId); } };
    core.deliveries.connect(inbox);
    core.deliveries.connect(inbox);
    assert.deepEqual([...received], [deliveryId]);
    await mountService({ core, discoveryDir: location.discoveryDir });
    receiver = host.transport === 'stdio MCP' ? await stdio(cwd) : { tool: (name, args) => invoke(name, args, cwd) };
    readOnly = true;
    await assert.rejects(receiver.tool('observe', {}), /PERMISSION_DENIED|Proposal permission required/);
    readOnly = false;
    const observed = await receiver.tool('observe', {});
    assert.equal(observed.snapshotId, delivery.selectionSnapshot.snapshotId);
    assert.equal(observed.objectDigest, expected);
    assert.equal(observed.missing, 'PERMISSION_DENIED');
    await assert.rejects(async () => core.viewer.snapshot({ projectId }), { code: 'PERMISSION_DENIED' });
    visual = true;
    await assert.rejects(async () => core.viewer.snapshot({ projectId }), { code: 'VIEWER_UNAVAILABLE' });
    visual = false;
    const proposal = { deliveryId, reply: 'Verified the source.', text: '1HHO · v1 · 43' };
    readOnly = true;
    await assert.rejects(receiver.tool('propose', proposal));
    assert.throws(() => core.drafts.create({ projectId, deliveryId, change: {
      action: 'create', kind: 'annotation', text: proposal.text, label: 'site', name: 'Test',
    } }, key('denied')), { code: 'PERMISSION_DENIED' });
    identity = owner;
    assert.deepEqual(core.deliveries.get({ projectId, deliveryId }).candidates, []);
    identity = agent;
    readOnly = false;
    const submitted = await receiver.tool('propose', proposal);
    assert.equal(submitted.status, 'submitted');
    assert.deepEqual(await receiver.tool('propose', proposal), submitted);
    await core.close();
    identity = owner;
    core = await open();
    const { candidates } = core.deliveries.get({ projectId, deliveryId });
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].candidateId, submitted.candidateId);
    assert.deepEqual(candidates[0].anchor.objectIds, objectIds);
    assert.equal(core.artifacts.list({ projectId, kind: 'annotation' }).refs.length, 0);
    const receipts = core.store.listReceipts(projectId).filter(item => item.operationId === 'draft.submit');
    assert.equal(receipts.length, 1);
    console.log('Local replay', host.transport, 'snapshot', observed.snapshotId, 'objects', observed.objectCount,
      'visual denied/unavailable, read-only denied, restart and idempotency OK, draft receipt', receipts[0].receiptId);
  } finally {
    await receiver?.close?.();
    await core.close();
  }
}
for (const [index, host] of matrix.hosts.entries()) await check(host, index);
