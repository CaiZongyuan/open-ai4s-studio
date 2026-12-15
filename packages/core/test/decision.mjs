import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { loadStructure } from '@open-ai4s/identity';
import { mountService } from '../../../apps/server/dist/index.js';

const key = idempotencyKey => ({ idempotencyKey });
const human = actorId => ({ actorId, actorType: 'human', can: () => true });
const alice = human('alice');
const bob = human('bob');
const agent = { actorId: 'agent', actorType: 'agent', hostId: 'host', sessionId: 'session', can: () => true };
const denied = { code: 'PERMISSION_DENIED' };
const bytes = readFileSync(new URL('../../../fixtures/data/1HHO.cif', import.meta.url));
const create = { action: 'create', kind: 'annotation', name: 'New', text: 'Suggested', label: 'Site' };

// The current importer creates revision 1. Seed historical revisions with the real archive parser.
async function seedRevision(workspace, projectId, original, revision) {
  const structure = { id: original.id, revision };
  const { instance, atoms } = await loadStructure(bytes, { structure, format: 'mmCIF' });
  const data = Buffer.from(JSON.stringify({ instance, atoms }));
  const sha256 = createHash('sha256').update(data).digest('hex');
  const path = join(workspace, 'assets', 'sha256', sha256.slice(0, 2));
  mkdirSync(path, { recursive: true });
  writeFileSync(join(path, sha256), data);
  const db = new DatabaseSync(join(workspace, 'core.sqlite'));
  try {
    const doc = JSON.parse(db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1')
      .get(projectId, original.id).content);
    doc.revision = revision;
    doc.index = { ...doc.index, sha256, assetId: sha256, byteLength: data.length };
    doc.details.payload.instance = instance;
    db.prepare('INSERT INTO revision VALUES (?, ?, ?, ?)').run(projectId, original.id, revision, JSON.stringify(doc));
    for (const asset of [doc.source, doc.index]) {
      db.prepare('INSERT INTO asset_ref VALUES (?, ?, ?, ?)').run(projectId, original.id, revision, asset.sha256);
    }
  } finally { db.close(); }
}

async function setup(t) {
  const workspace = mkdtempSync(join(tmpdir(), 'review-'));
  const actors = new AsyncLocalStorage();
  const open = () => createCore({ workspace, currentIdentity: () => actors.getStore() ?? alice });
  let core = await open();
  t.after(async () => {
    await core.close();
    rmSync(workspace, { recursive: true, force: true });
  });
  const { projectId } = core.projects.create({ name: 'Demo' }, key('demo'));
  const stage = core.uploads.stage({ projectId, bytes });
  const imported = await core.operations.invoke('structure.import', { ...stage, projectId, name: '1HHO', format: 'mmCIF' }, key('import'));
  const [first] = imported.receipt.resultRefs;
  await core.close();
  for (const revision of [2, 3]) await seedRevision(workspace, projectId, first, revision);
  core = await open();
  const target = { id: first.id, revision: 3 };
  const doc = core.artifacts.get({ projectId, ref: target });
  const { atoms, instance } = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: doc.assets[1].assetId }).base64, 'base64'));
  const anchor = { kind: 'molecular-object', instance, parserVersion: 'archive-v1', objectIds: [atoms[0].objectId], granularity: 'atom' };
  const comment = { anchor, target, message: 'Please review.' };
  const original = core.annotations.create({ projectId, name: 'N', text: '1', label: 'A', anchor }, key('note')).ref;
  for (const rev of [1, 2]) core.annotations.update({ projectId, id: original.id, expectedRevision: rev, text: String(rev + 1) }, key('edit' + rev));
  const note = { id: original.id, revision: 3 };
  const scene = core.scenes.create({ projectId, name: 'View', scene: {
    structure: target, annotations: [note], measurements: [], display: { color: 'blue' },
  } }, key('scene')).ref;
  const destination = { targetHostId: agent.hostId, targetSessionId: agent.sessionId };
  const { delivery } = core.comments.send({ projectId, ...destination, intent: 'edit', comment: { ...comment, scene },
    editScope: { refs: [target, note, scene], kinds: ['annotation', 'scene'] },
  }, key('ask'));
  const request = { projectId, deliveryId: delivery.deliveryId };
  let received = 0;
  actors.run(agent, () => {
    core.deliveries.connect({ projectId, ...destination, state: () => 'online',
      lookupIdentity: id => id === agent.actorId ? agent : alice, hasReceived: () => received > 0, receive() { received++; },
    });
    core.deliveries.acknowledge(request, key('ack'));
  });
  function propose(name, change) {
    return actors.run(agent, () => {
      const { draft } = core.drafts.create({ ...request, change }, key(name));
      const { candidate } = core.drafts.submit({ projectId, draftId: draft.draftId,
        expectedRevision: draft.revision, digest: draft.digest }, key(name));
      return { projectId, candidateId: candidate.candidateId, digest: candidate.digest };
    });
  }
  return {
    get core() { return core; }, actors, projectId, target, first, note, scene, workspace, propose, comment,
    get received() { return received; },
    async restart() { await core.close(); core = await open(); },
    list: () => core.deliveries.get(request).candidates,
    read: ref => core.artifacts.get({ projectId, ref }),
    events: () => core.events.read({ projectId, after: 0 }).events,
  };
}

for (const winner of ['accept', 'reject']) {
  test('one terminal decision with ' + winner + ' first, persistent replay and no self-review', async t => {
    const app = await setup(t);
    const input = app.propose('new', create);
    const guest = { actorId: 'guest', can: () => true };
    for (const identity of [agent, guest, { ...agent, actorType: 'human' }]) {
      const directory = app.actors.run(identity, () => app.core.operations.list({ projectId: app.projectId }));
      assert.ok(!directory.operations.some(entry => entry.id.startsWith('candidate.')));
    }
    await app.core.close();
    await seedRevision(app.workspace, app.projectId, app.first, 4);
    await app.restart();
    const reason = 'Insufficient context';
    const decide = action => app.core.operations.invoke('candidate.' + action,
      action === 'accept' ? input : { ...input, reason }, key('decision'));
    for (const identity of [agent, human('agent'), { actorId: 'guest', can: () => true },
      { ...alice, can: permission => permission !== 'candidate:review' },
      { ...alice, can: (_, projectId, ref) => ref?.id !== app.target.id }]) {
      assert.throws(() => app.actors.run(identity, () => decide('accept')), denied);
    }
    assert.throws(() => app.core.candidates.accept({ ...input, digest: '0'.repeat(64) }, key('wrong')), { code: 'INVALID_INPUT' });
    assert.throws(() => app.core.candidates.reject({ ...input, reason: ' ' }, key('bad')), { code: 'INVALID_INPUT' });
    assert.throws(() => app.core.candidates.accept({ ...input, projectId: 'other' }, key('wrong')), { code: 'NOT_FOUND' });
    const count = app.events().length;
    const gate = Promise.withResolvers();
    const loser = winner === 'accept' ? 'reject' : 'accept';
    const calls = [winner, loser].map((action, i) => app.actors.run(i ? bob : alice, async () => {
      await gate.promise;
      return decide(action);
    }));
    gate.resolve();
    const [won, lost] = await Promise.allSettled(calls);
    assert.equal(won.status, 'fulfilled');
    assert.equal(lost.reason.code, 'CANDIDATE_ALREADY_DECIDED');
    const { decision } = won.value.output;
    assert.deepEqual(lost.reason.decision, decision);
    assert.equal(app.events().length, count + 1);
    assert.equal(decision.reviewerId, 'alice');
    assert.deepEqual(app.list()[0].decision, decision);
    assert.equal(app.read(app.target).revision, 3);
    if (winner === 'accept') {
      const created = app.read(decision.resultRef);
      assert.equal(created.revision, 1);
      assert.notEqual(created.id, app.target.id);
      assert.deepEqual(created.sources, [app.target]);
      assert.deepEqual(created.payload.anchor, app.comment.anchor);
    } else {
      assert.equal(decision.reason, reason);
      assert.equal(won.value.receipt.resultRefs.length, 0);
    }
    await app.restart();
    assert.deepEqual(decide(winner), won.value);
    assert.throws(() => app.actors.run(bob, () => decide(loser)), { code: 'CANDIDATE_ALREADY_DECIDED', decision });
    assert.equal(app.events().length, count + 1);
    console.log('Seeded source v3/v4', decision, lost.reason.code, won.value.receipt.receiptId);
  });
}

test('comments do not stale a proposal, edits do; restore preserves the earlier decision', async t => {
  const app = await setup(t);
  const { projectId, note, scene } = app;
  const edit = { action: 'update', kind: 'annotation', target: note, text: 'Accepted' };
  const fresh = app.propose('change', edit);
  const stale = app.propose('stale', edit);
  app.core.comments.create({ projectId, ...app.comment }, key('discussion'));
  const result = app.core.operations.invoke('candidate.accept', fresh, key('change'));
  const { decision } = result.output;
  assert.deepEqual(decision.resultRef, { id: note.id, revision: 4 });
  assert.deepEqual(result.receipt.resultRefs, [decision.resultRef]);
  assert.equal(app.read(note).payload.text, '3');
  assert.equal(app.read(decision.resultRef).payload.text, 'Accepted');
  const count = app.events().length;
  assert.throws(() => app.core.candidates.accept(stale, key('stale')), error => {
    assert.equal(error.code, 'REVISION_CONFLICT');
    assert.deepEqual(error.conflict.currentRef, decision.resultRef);
    assert.equal(error.conflict.expectedRevision, 3);
    return true;
  });
  assert.equal(app.list()[1].status, 'submitted');
  assert.equal(app.events().length, count);
  const restored = app.core.history.restore({ projectId, ref: note, expectedRevision: 4 }, key('restore'));
  assert.equal(app.read(restored.ref).payload.text, '3');
  assert.deepEqual(app.core.operations.invoke('candidate.accept', fresh, key('change')), result);
  assert.deepEqual(app.list()[0].decision, decision);
  const view = app.propose('scene-change', { action: 'update', kind: 'scene', target: scene, display: { color: 'red' } });
  const changed = app.core.candidates.accept(view, key('view')).decision.resultRef;
  assert.equal(app.read(changed).payload.display.color, 'red');
  assert.equal(app.read(scene).payload.display.color, 'blue');
  console.log('Annotation v3 → v4, REVISION_CONFLICT, restore v5', decision, changed);
});

test('event failure rolls back decision and revision; HTTP exposes one existing decision', async t => {
  const app = await setup(t);
  const input = app.propose('attempt', create);
  const before = app.events();
  await app.core.close();
  const db = new DatabaseSync(join(app.workspace, 'core.sqlite'));
  db.exec(`CREATE TRIGGER fail_event BEFORE INSERT ON event WHEN NEW.operation_id='candidate.accept'
    BEGIN SELECT RAISE(ABORT, 'injected event failure'); END;`);
  db.close();
  await app.restart();
  assert.throws(() => app.core.candidates.accept(input, key('try')), /injected event failure/);
  assert.deepEqual(app.events(), before);
  assert.equal(app.list()[0].status, 'submitted');
  assert.deepEqual(app.core.artifacts.list({ projectId: app.projectId, kind: 'annotation' }).refs, [app.note]);
  const reject = { ...input, reason: 'Keep the original' };
  const decided = app.actors.run(bob, () => app.core.operations.invoke('candidate.reject', reject, key('retry')));
  const service = await mountService({ core: app.core, discoveryDir: join(app.workspace, 'services') });
  const response = await fetch(service.url + '/v1/operations/candidate.accept', {
    method: 'POST', headers: { authorization: 'Bearer ' + service.token,
      'x-ai4s-protocol': '1', 'x-ai4s-workspace': service.workspaceId },
    body: JSON.stringify({ input, idempotencyKey: 'try' }), signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 409);
  const { error } = await response.json();
  assert.equal(error.code, 'CANDIDATE_ALREADY_DECIDED');
  assert.deepEqual(error.decision, decided.output.decision);
  assert.equal(app.events().length, before.length + 1);
  assert.throws(() => app.actors.run(bob, () => app.core.candidates.reject({ ...reject, reason: 'Other' }, key('retry'))), { code: 'INVALID_INPUT' });
  assert.throws(() => app.actors.run({ ...bob, can: p => p !== 'artifact:read' }, () => app.core.candidates.reject(reject, key('retry'))), denied);
});

test('archive fixed accepted and rejected handoffs; replay original evidence via HTTP without new work', async t => {
  const app = await setup(t);
  const { projectId, target, note } = app;
  const privateRef = { id: 'restricted-reference', revision: 1 };
  const refs = [target, note, { id: note.id, revision: 99 }, privateRef];
  const observer = { ...alice, can: (permission, scope, ref) => ref?.id !== privateRef.id };
  const observed = await app.actors.run(observer, () => app.core.observations.bundle({ projectId, refs, visual: true }));
  const accept = app.propose('accept', create);
  const reject = app.propose('reject', { ...create, text: 'Different' });
  const request = { projectId, name: 'Review', observationId: observed.observationId,
    externalRunId: 'test-run-1', candidateId: accept.candidateId };
  const archive = () => app.core.operations.invoke('record.archive', request, key('archive'));
  assert.throws(archive, { code: 'REVISION_CONFLICT' });
  const yes = app.core.candidates.accept(accept, key('approve'));
  const no = app.core.candidates.reject({ ...reject, reason: 'Missing information' }, key('decline'));
  const before = app.events().length;
  assert.throws(() => app.core.records.archive({ ...request, transcript: 'private' }, key('extra')), { code: 'INVALID_INPUT' });
  assert.throws(() => app.core.records.archive({ ...request, observationId: 'unknown' }, key('bad')), { code: 'NOT_FOUND' });
  const recorded = archive();
  const mount = () => mountService({ core: app.core, discoveryDir: join(app.workspace, 'service') });
  const call = async (service, id, input, idempotencyKey) => {
    const response = await fetch(service.url + '/v1/operations/' + id, {
      method: 'POST', headers: { authorization: 'Bearer ' + service.token,
        'x-ai4s-protocol': '1', 'x-ai4s-workspace': service.workspaceId },
      body: JSON.stringify({ input, idempotencyKey }), signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  let service = await mount();
  const rejected = await call(service, 'record.archive', { ...request, candidateId: reject.candidateId }, 'rejected');
  assert.equal(app.events().length, before + 2);
  assert.deepEqual(app.read(recorded.output.ref).payload.review.decision, yes.decision);
  assert.deepEqual(app.read(rejected.output.ref).payload.review.decision, no.decision);
  const frozen = app.read(recorded.output.ref);
  assert.equal(frozen.kind, 'research-record');
  assert.equal(frozen.payload.review.externalRunId, 'test-run-1');
  assert.deepEqual(frozen.payload.review.receipts.map(r => r.operationId), ['draft.submit', 'candidate.accept']);
  assert.equal(frozen.payload.review.proposalAuthor, agent.actorId);
  assert.equal(frozen.payload.review.decision.reviewerId, alice.actorId);
  assert.deepEqual(frozen.payload.observation.warnings, ['NOT_FOUND', 'PERMISSION_DENIED', 'VIEWER_UNAVAILABLE']);
  assert.deepEqual(frozen.payload.observation.items.map(item => item.status), ['ok', 'ok', 'missing', 'denied', 'unavailable']);
  assert.equal(JSON.stringify(frozen).includes(privateRef.id), false);
  assert.equal(JSON.stringify(frozen).includes(app.comment.message), false);
  assert.equal(app.received, 1);
  const later = app.core.annotations.update({ projectId, id: note.id, expectedRevision: 3, text: 'New text' }, key('later'));
  const events = app.events();
  await app.restart();
  service = await mount();
  assert.deepEqual(archive(), recorded);
  assert.deepEqual((await call(service, 'artifact.get', { projectId, ...recorded.output })).output, frozen);
  assert.equal(app.read(later.ref).payload.text, 'New text');
  assert.equal(app.read(note).payload.text, '3');
  const limited = { ...alice, can: (permission, scope, ref) => ref?.id !== note.id };
  const partial = app.actors.run(limited, () => app.read(recorded.output.ref));
  assert.ok(partial.payload.unavailable.some(item => item.code === 'PERMISSION_DENIED'));
  assert.equal(JSON.stringify(partial).includes(note.id), false);
  assert.equal(partial.payload.review, undefined);
  assert.throws(() => app.actors.run(limited, archive), denied);
  assert.deepEqual(app.read(recorded.output.ref), frozen);
  assert.deepEqual(app.events(), events);
  assert.equal(app.received, 1);
  console.log('Archive replay', recorded.output.ref, rejected.output.ref, frozen.payload.review.decision,
    frozen.payload.observation.warnings, 'receive count', app.received, 'events', events.length);
});
