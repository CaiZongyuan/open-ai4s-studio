import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';

const key = idempotencyKey => ({ idempotencyKey });
const denied = { code: 'PERMISSION_DENIED' };
const invalid = { code: 'INVALID_INPUT' };
const human = { actorId: 'person', can: () => true };
const agent = { actorId: 'agent', hostId: 'host', sessionId: 'session', can: permission => [
  'operation:read', 'project:read', 'artifact:read', 'comment:read', 'delivery:receive',
  'delivery:read', 'delivery:acknowledge', 'draft:write', 'draft:submit',
].includes(permission) };

test('scoped proposals freeze original references and fork independently without updating formal history', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'proposals-'));
  let identity = human;
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  let core = await open();
  try {
    const { projectId } = core.projects.create({ name: 'Demo' }, key('project'));
    const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
    const upload = core.uploads.stage({ projectId, bytes });
    const imported = await core.operations.invoke('structure.import', {
      projectId, ...upload, name: '1HHO', format: 'mmCIF',
    }, key('import'));
    const target = imported.receipt.resultRefs[0];
    const structure = core.artifacts.get({ projectId, ref: target });
    const raw = core.assets.read({ projectId, assetId: structure.assets[1].assetId });
    const { atoms, instance } = JSON.parse(Buffer.from(raw.base64, 'base64'));
    const anchor = { kind: 'molecular-object', instance, parserVersion: structure.payload.parserVersion, granularity: 'atom', objectIds: [atoms[0].objectId] };
    const note = { projectId, anchor, name: 'Note', label: 'A', text: 'Original' };
    const annotation = core.annotations.create(note, key('note')).ref;
    const outside = core.annotations.create(note, key('outside')).ref;
    const scene = core.scenes.create({ projectId, name: 'View', scene: {
      structure: target, annotations: [annotation], measurements: [], display: { color: 'blue' },
    } }, key('scene')).ref;
    const read = ref => core.artifacts.get({ projectId, ref });
    const original = read(annotation);
    const baseline = core.artifacts.list({ projectId });
    const destination = { targetHostId: agent.hostId, targetSessionId: agent.sessionId };
    const send = { projectId, ...destination, comment: { target, anchor, scene, message: 'Review' } };
    const editScope = { kinds: ['annotation', 'scene'], refs: [target, annotation, scene] };
    const { delivery } = core.comments.send({ ...send, intent: 'edit', editScope }, key('edit'));
    const ask = core.comments.send({ ...send, intent: 'ask' }, key('ask')).delivery;
    const ref = { projectId, deliveryId: delivery.deliveryId };
    identity = agent;
    core.deliveries.connect({ projectId, ...destination, state: () => 'online',
      lookupIdentity: id => id === agent.actorId ? agent : human, hasReceived: () => false, receive() {},
    });
    core.deliveries.acknowledge(ref, key('ack'));
    core.deliveries.acknowledge({ projectId, deliveryId: ask.deliveryId }, key('ack-ask'));
    const change = { action: 'create', kind: 'annotation', name: 'Proposal', label: 'A', text: 'First' };
    const create = (change, id) => core.drafts.create({ ...ref, change }, key(id)).draft;
    const apply = (draft, change, id) => core.drafts.apply({
      projectId, draftId: draft.draftId, expectedRevision: draft.revision, change,
    }, key(id)).draft;
    const submit = (draft, id) => core.operations.invoke('draft.submit', {
      projectId, draftId: draft.draftId, expectedRevision: draft.revision, digest: draft.digest,
    }, key(id));
    assert.throws(() => core.annotations.create(note, key('direct')), denied);
    assert.throws(() => core.drafts.create({ ...ref, deliveryId: ask.deliveryId, change }, key('bad')), denied);
    const edit = { action: 'update', kind: 'annotation', target: annotation, text: 'Changed' };
    assert.throws(() => create({ ...edit, target: outside }, 'scope'), denied);
    assert.throws(() => create({ ...edit, target: { ...annotation, revision: 2 } }, 'rev'), denied);
    const first = create(change, 'new');
    const revised = apply(first, { ...change, text: 'Second' }, 'modify');
    assert.equal(revised.revision, 2);
    assert.throws(() => submit(first, 'stale'), { code: 'REVISION_CONFLICT' });
    assert.throws(() => submit({ ...revised, digest: '0'.repeat(64) }, 'forged'), invalid);
    const submitted = submit(revised, 'submit');
    const { candidate } = submitted.output;
    assert.deepEqual(candidate.baseline, target);
    assert.deepEqual(candidate.anchor, anchor);
    assert.equal(candidate.digest, revised.digest);
    assert.equal(candidate.before, null);
    assert.equal(candidate.status, 'submitted');
    const fork = apply(revised, { ...change, text: 'Third' }, 'fork');
    assert.notEqual(fork.draftId, revised.draftId);
    assert.deepEqual(submit(revised, 'submit'), submitted);
    const updated = submit(create(edit, 'update'), 'submit-update').output.candidate;
    assert.deepEqual(updated.baseline, annotation);
    assert.equal(updated.before, 'Original');
    const sceneEdit = submit(create({ action: 'update', kind: 'scene', target: scene, display: { color: 'red' } }, 'view'), 'submit-view').output.candidate;
    assert.deepEqual(sceneEdit.baseline, scene);
    assert.deepEqual(sceneEdit.before, { color: 'blue' });
    console.log('Proposed', [candidate, updated, sceneEdit].map(item => [item.change.action, item.change.kind, item.baseline, item.digest]));
    await core.close();
    core = await open();
    assert.deepEqual(submit(revised, 'submit'), submitted);
    identity = { ...agent, can: permission => permission !== 'draft:submit' };
    assert.throws(() => submit(revised, 'submit'), denied);
    identity = { ...agent, can: (permission, _, targetRef) => permission !== 'draft:submit' || !targetRef };
    assert.throws(() => submit(revised, 'submit'), denied);
    identity = human;
    assert.throws(() => submit(revised, 'submit'), denied);
    const review = core.deliveries.get(ref).candidates;
    assert.deepEqual(review, [candidate, updated, sceneEdit]);
    assert.equal(review[0].change.text, 'Second');
    assert.deepEqual(read(annotation), original);
    assert.deepEqual(core.artifacts.list({ projectId }), baseline);
    const submissions = core.events.read({ projectId, after: 0 }).events.filter(event => event.operationId === 'draft.submit');
    assert.equal(submissions.length, 3);
    console.log('Human review after restart', review.length, 'proposals, formal revisions unchanged', submissions.map(e => e.receiptId));
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true });
  }
});
