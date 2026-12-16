import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';

const key = idempotencyKey => ({ idempotencyKey });
async function prepare(core, projectId) {
  const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
  const staged = core.uploads.stage({ projectId, bytes });
  const input = { projectId, ...staged, name: '1HHO', format: 'mmCIF' };
  const imported = await core.operations.invoke('structure.import', input, key('import'));
  const structure = imported.receipt.resultRefs[0];
  const { assets, payload } = core.artifacts.get({ projectId, ref: structure });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const anchors = atoms.slice(0, 2).map(atom => ({
    kind: 'molecular-object', granularity: 'atom', objectIds: [atom.objectId],
    instance: payload.instance, parserVersion: payload.parserVersion,
  }));
  const [selection, second] = anchors.map((anchor, i) => core.selections.save({
    projectId, name: 'Point ' + i, anchor,
  }, key('point-' + i)).ref);
  const note = core.annotations.create({ projectId, anchor: anchors[0], name: 'Note', text: 'A', label: 'Site' }, key('note'));
  const distance = core.measurements.create({ projectId, name: 'Distance', from: selection, to: second }, key('distance'));
  const scene = { structure, selection, annotations: [note.ref], measurements: [distance.ref], display: { color: 'blue' } };
  return { scene, second, note };
}

test('save and restore fixed scenes and annotations without replacing old revisions', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'ai4s-history-'));
  const alice = { actorId: 'alice', can: () => true };
  const bob = { actorId: 'bob', can: () => true };
  let identity = alice;
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  let core = await open();
  try {
    const { projectId } = core.projects.create({ name: 'Demo' }, key('demo'));
    const other = core.projects.create({ name: 'Other' }, key('other'));
    const { scene, second, note } = await prepare(core, projectId);
    const create = { projectId, name: 'Scene', scene };
    const { ref: v1 } = core.scenes.create(create, key('create'));
    const read = ref => core.artifacts.get({ projectId, ref });
    const changed = read(v1).payload;
    changed.display.color = 'red';
    changed.selection = second;
    assert.deepEqual(read(v1).payload, scene);
    const update = { projectId, id: v1.id, expectedRevision: 1, scene: changed };
    const { ref: v2 } = core.scenes.save(update, key('save'));
    const compare = { projectId, from: v1, to: v2 };
    const difference = core.history.diff(compare);
    assert.deepEqual(difference, { from: v1, to: v2, changedPaths: ['/payload/display', '/payload/selection'] });
    console.log('Two scenes', difference);
    const restore = { projectId, expectedRevision: 2, ref: v1 };
    const replay = () => core.operations.invoke('history.restore', restore, key('restore'));
    const result = replay();
    const { ref: v3 } = result.output;
    assert.deepEqual(v3, { id: v1.id, revision: 3 });
    assert.deepEqual(result.output.restoredFrom, v1);
    assert.deepEqual(core.history.diff({ ...compare, to: v3 }).changedPaths, []);
    identity = bob;
    assert.throws(replay, { code: 'REVISION_CONFLICT' });
    assert.throws(() => core.scenes.save(update, key('save')), { code: 'REVISION_CONFLICT' });
    assert.throws(() => core.scenes.create({ ...create, projectId: other.projectId }, key('cross')), { code: 'NOT_FOUND' });
    const invalid = { ...scene, annotations: [{ ...note.ref, revision: 7 }] };
    assert.throws(() => core.scenes.create({ ...create, scene: invalid }, key('missing')), { code: 'NOT_FOUND' });
    assert.throws(() => core.scenes.create({ ...create, scene: { ...scene, selection: note.ref } }, key('kind')), { code: 'INVALID_INPUT' });
    identity = { actorId: alice.actorId, can: permission => permission !== 'artifact:write' };
    assert.throws(replay, { code: 'PERMISSION_DENIED' });
    assert.deepEqual(core.events.read({ projectId, after: result.receipt.eventSequence }).events, []);
    await core.close();
    identity = alice;
    core = await open();
    assert.deepEqual(replay(), result);
    assert.deepEqual(core.scenes.save(update, key('save')), { ref: v2 });
    assert.deepEqual(read(v1).payload, scene);
    assert.deepEqual(read(v2).payload, changed);
    assert.deepEqual(read(v3).payload, scene);
    assert.deepEqual(read(v3).restoredFrom, v1);
    assert.deepEqual(core.artifacts.list({ projectId, kind: 'scene' }).refs, [v3]);
    console.log('Restored scene after restart', result);
    identity = bob;
    core.annotations.update({ projectId, id: note.ref.id, expectedRevision: 1, text: 'B' }, key('revise'));
    const restoreNote = { ...restore, ref: note.ref };
    const restored = core.history.restore(restoreNote, key('restore'));
    assert.deepEqual(read(restored.ref).payload, read(note.ref).payload);
    assert.deepEqual(read(v3).payload.annotations, [note.ref]);
    assert.equal(read(note.ref).payload.text, 'A');
    const edited = core.annotations.update({ projectId, id: note.ref.id, expectedRevision: 3, text: 'C' }, key('revise-again'));
    assert.equal(read(edited.ref).restoredFrom, undefined);
    await core.close();
    core = await open();
    assert.deepEqual(core.history.restore(restoreNote, key('restore')), restored);
    assert.equal(read(edited.ref).payload.text, 'C');
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true });
  }
});
