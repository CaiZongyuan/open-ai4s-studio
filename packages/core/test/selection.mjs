import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCore } from '@open-ai4s/core';
import { currentIdentity } from './sample.mjs';

const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));

async function importCopy(core, projectId, operatorId) {
  const { uploadId } = core.uploads.stage({ projectId, bytes });
  const result = await core.operations.invoke('structure.import', {
    projectId, uploadId, format: 'mmCIF', name: '1HHO', assemblyId: '1', operatorId,
  }, { idempotencyKey: operatorId });
  const ref = result.receipt.resultRefs[0];
  const { payload, assets } = core.artifacts.get({ projectId, ref });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const iron = atoms.filter(atom => atom.authCompId === 'HEM' && atom.authAtomId === 'FE');
  assert.deepEqual(iron.map(atom => [atom.authAsymId, atom.authSeqId, atom.atomRecordId]), [
    ['A', '143', '2240'], ['B', '147', '2285'],
  ]);
  assert.equal(payload.instance.unit, 'angstrom');
  assert.equal(payload.instance.operatorId, operatorId);
  assert.deepEqual(payload.instance.structure, ref);
  return {
    kind: 'molecular-object', parserVersion: payload.parserVersion, instance: payload.instance,
    objectIds: iron.map(atom => atom.objectId).sort(), granularity: 'atom',
  };
}

test('canonical selection survives a different pick, restart and replay', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'selection-'));
  let identity = currentIdentity();
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  let core = await open();
  try {
    const { projectId } = core.projects.create({ name: 'Demo' }, { idempotencyKey: 'demo' });
    const other = core.projects.create({ name: 'Separate' }, { idempotencyKey: 'other' });
    const a = await importCopy(core, projectId, '1');
    const b = await importCopy(core, projectId, '2');
    const outside = await importCopy(core, other.projectId, '1');
    const [first, second] = a.objectIds;
    const input = { projectId, name: 'Saved A', anchor: { ...a, objectIds: [second, first, second] } };
    const options = { idempotencyKey: 'save' };
    const saved = core.operations.invoke('selection.save', input, options);
    const { ref } = saved.output;
    assert.deepEqual(saved.receipt.resultRefs, [ref]);
    assert.deepEqual(core.selections.save({ ...input, anchor: a }, options), saved.output);
    assert.throws(() => core.selections.save({ ...input, anchor: b }, options), { code: 'INVALID_INPUT' });
    input.anchor.objectIds.length = 0;
    assert.deepEqual(core.selections.resolve({ projectId, anchor: b }), { anchor: b });
    assert.notEqual(first, b.objectIds[0]);
    console.log('HEM A 143 FE, operators 1 and 2', first, b.objectIds[0]);
    await core.close();
    core = await open();
    const fixed = { projectId, ref };
    assert.deepEqual(core.selections.get(fixed), { anchor: a });
    const doc = core.artifacts.get(fixed);
    assert.deepEqual(doc.sources, [a.instance.structure]);
    assert.deepEqual(doc.provenance.inputs, doc.sources);
    assert.equal(doc.provenance.parametersHash, saved.receipt.requestDigest);
    assert.deepEqual(doc.payload, { anchor: a });
    assert.deepEqual(core.operations.invoke('selection.save', { ...input, anchor: a }, options), saved);
    assert.deepEqual(core.artifacts.list({ projectId, kind: 'selection' }).refs, [ref]);
    assert.equal(core.artifacts.list({ projectId, kind: 'structure' }).refs.length, 2);
    assert.equal(core.artifacts.list({ projectId }).refs.length, 3);
    console.log('Restarted', fixed, doc.payload, saved.receipt);

    const resolve = anchor => core.selections.resolve({ projectId, anchor });
    const stale = { ...a.instance, structure: { ...a.instance.structure, revision: 2 } };
    assert.throws(() => resolve({ ...a, instance: stale }), { code: 'NOT_FOUND' });
    assert.throws(() => resolve(outside), { code: 'NOT_FOUND' });
    assert.throws(() => core.selections.get({ ...fixed, projectId: other.projectId }), { code: 'NOT_FOUND' });
    assert.throws(() => core.structures.inspect(fixed), { code: 'INVALID_INPUT' });
    assert.throws(() => core.selections.get({ projectId, ref: a.instance.structure }), { code: 'INVALID_INPUT' });
    assert.throws(() => resolve({ ...a, objectIds: ['missing', first, b.objectIds[0], outside.objectIds[0]] }), {
      code: 'UNRESOLVED_SELECTION', missing: ['anchor.objectIds.0', 'anchor.objectIds.2', 'anchor.objectIds.3'],
    });
    const bad = { ...a, parserVersion: 'unknown', instance: { ...a.instance, frameId: 'other' } };
    assert.throws(() => core.selections.save({ ...input, anchor: bad }, { idempotencyKey: 'bad' }), {
      code: 'UNRESOLVED_SELECTION', missing: ['anchor.parserVersion', 'anchor.instance.frameId'],
    });
    assert.equal(core.events.read({ projectId, after: saved.receipt.eventSequence }).events.length, 0);
    identity = { actorId: 'reader', can: (permission, scope) => scope === projectId &&
      ['operation:read', 'project:read', 'artifact:read'].includes(permission) };
    assert.deepEqual(core.operations.call('selection.get', fixed), { anchor: a });
    assert.deepEqual(resolve(a), { anchor: a });
    const directory = core.operations.list({ projectId }).operations.map(op => op.id);
    assert.ok(directory.includes('selection.resolve') && directory.includes('selection.get'));
    assert.ok(!directory.includes('selection.save'));
    assert.throws(() => core.selections.save({ ...input, anchor: a }, options), { code: 'PERMISSION_DENIED' });
    identity = { actorId: 'writer', can: (permission, scope) => scope === projectId &&
      ['operation:read', 'project:read', 'artifact:write'].includes(permission) };
    assert.throws(() => core.selections.save({ ...input, anchor: a }, options), { code: 'PERMISSION_DENIED' });
    const describe = () => core.operations.describe({ projectId, id: 'selection.save', version: '1.0.0' });
    assert.throws(describe, { code: 'NOT_FOUND' });
    assert.ok(!core.operations.list({ projectId }).operations.some(op => op.id === 'selection.save'));
    identity = currentIdentity();
    assert.deepEqual(describe().permissions, ['artifact:read', 'artifact:write']);
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true, maxRetries: 3 });
  }
});
