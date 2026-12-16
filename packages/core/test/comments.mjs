import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { currentIdentity } from './sample.mjs';

const key = idempotencyKey => ({ idempotencyKey });
const destination = { targetHostId: 'offline-host', targetSessionId: 'original-session', intent: 'ask' };

async function prepare(core) {
  const { projectId } = core.projects.create({ name: 'Discussion' }, key('project'));
  const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
  const { uploadId } = core.uploads.stage({ projectId, bytes });
  const imported = await core.operations.invoke('structure.import', {
    projectId, name: '1HHO', uploadId, format: 'mmCIF', assemblyId: '1', operatorId: '1',
  }, key('archive'));
  const target = imported.receipt.resultRefs[0];
  const doc = core.artifacts.get({ projectId, ref: target });
  const raw = core.assets.read({ projectId, assetId: doc.assets[1].assetId });
  const { instance, atoms } = JSON.parse(Buffer.from(raw.base64, 'base64'));
  const pick = record => ({
    instance, parserVersion: doc.payload.parserVersion, kind: 'molecular-object', granularity: 'atom',
    objectIds: [atoms.find(atom => atom.atomRecordId === record).objectId],
  });
  const scene = core.scenes.create({ projectId, name: 'View', scene: {
    structure: target, annotations: [], measurements: [], display: {},
  } }, key('scene')).ref;
  const comment = { target, scene, anchor: pick('2240'), message: 'Inspect this site.' };
  return { projectId, comment, b: pick('2285') };
}

test('offline handoff freezes A, retains a plain comment and replays one delivery after restart', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'handoff-'));
  let identity = currentIdentity();
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  let core = await open();
  try {
    const { projectId, comment, b } = await prepare(core);
    const state = () => core.events.read({ projectId, after: 0 });
    const original = state().cursor;
    const resources = core.artifacts.list({ projectId });
    const note = core.comments.create({ projectId, ...comment }, key('local')).comment;
    assert.equal(note.authorId, identity.actorId);
    assert.deepEqual(core.comments.list({ projectId }), { comments: [note], deliveries: [] });
    const input = { projectId, comment, ...destination };
    const view = structuredClone(input);
    const sent = core.operations.invoke('comment.send', view, key('ask'));
    view.comment.anchor.objectIds[0] = b.objectIds[0];
    assert.deepEqual(core.selections.resolve({ projectId, anchor: view.comment.anchor }).anchor, b);
    const { delivery } = sent.output;
    assert.equal(delivery.status, 'pending');
    assert.deepEqual(delivery.selectionSnapshot.anchor, comment.anchor);
    assert.deepEqual(delivery.selectionSnapshot.scene, comment.scene);
    const old = core.comments.send({ projectId, commentId: note.commentId, ...destination }, key('existing'));
    assert.equal(old.comment.commentId, note.commentId);
    assert.deepEqual(old.delivery.selectionSnapshot.anchor, comment.anchor);
    await core.close();
    core = await open();
    assert.deepEqual(core.operations.invoke('comment.send', input, key('ask')), sent);
    assert.deepEqual(core.comments.send({ projectId, commentId: note.commentId, ...destination }, key('existing')), old);
    for (const filter of [{ deliveryId: delivery.deliveryId }, { commentId: delivery.commentId }]) {
      const page = core.operations.call('comment.list', { projectId, ...filter });
      assert.deepEqual(page, { comments: [sent.output.comment], deliveries: [delivery] });
      const anchor = page.deliveries[0].selectionSnapshot.anchor;
      assert.deepEqual(core.selections.resolve({ projectId, anchor }).anchor, comment.anchor);
    }
    assert.deepEqual(core.artifacts.list({ projectId }), resources);
    assert.deepEqual(core.artifacts.list({ projectId, kind: 'selection' }).refs, []);
    assert.equal(state().cursor, original + 3);
    console.log('A/B after reopen', comment.anchor.objectIds, b.objectIds, 'snapshot', delivery.selectionSnapshot.snapshotId,
      'delivery', delivery.deliveryId, 'receipt', sent.receipt.receiptId, 'events', state().cursor);
    const prior = core.comments.list({ projectId });
    const invalid = { code: 'INVALID_INPUT' };
    assert.throws(() => core.comments.send(view, key('ask')), invalid);
    assert.throws(() => core.comments.send({ ...input, expiresAt: '2000-01-01T00:00:00Z' }, key('expired')), invalid);
    assert.throws(() => core.comments.send({ ...input, commentId: note.commentId }, key('both')), invalid);
    assert.throws(() => core.comments.send({ ...input, comment: { ...comment, authorId: 'someone' } }, key('author')), invalid);
    assert.throws(() => core.comments.send({ ...input, comment: { ...comment, permissions: ['artifact:write'] } }, key('body')), invalid);
    const editScope = { refs: [comment.target], kinds: ['annotation'] };
    assert.throws(() => core.comments.send({ ...input, editScope }, key('escalate')), invalid);
    assert.throws(() => core.comments.send({ ...input, intent: 'edit' }, key('scope')), invalid);
    identity = { actorId: 'local', can: (permission, _, ref) => ref?.id !== comment.target.id };
    assert.deepEqual(core.comments.list({ projectId }), { comments: [], deliveries: [] });
    assert.throws(() => core.comments.send(input, key('ask')), { code: 'PERMISSION_DENIED' });
    identity = { actorId: 'local', can: (permission, _, ref, target) => !target && permission !== 'comment:edit' };
    assert.throws(() => core.comments.send(input, key('ask')), { code: 'PERMISSION_DENIED' });
    identity = currentIdentity();
    assert.deepEqual(core.comments.list({ projectId }), prior);
    assert.equal(state().cursor, original + 3);
    const other = core.projects.create({ name: 'Other' }, key('other'));
    assert.throws(() => core.comments.send({ ...input, projectId: other.projectId }, key('foreign')), { code: 'NOT_FOUND' });
    assert.deepEqual(core.comments.list({ projectId: other.projectId }), { comments: [], deliveries: [] });
    const edit = core.comments.send({ ...input, intent: 'edit', editScope }, key('edit'));
    assert.deepEqual(edit.delivery.editScope, editScope);
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true });
  }
});
