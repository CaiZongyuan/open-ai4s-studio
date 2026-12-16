import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { operationError } from '@open-ai4s/contracts';

async function prepare(core, projectId) {
  const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
  const { uploadId } = core.uploads.stage({ projectId, bytes });
  const result = await core.operations.invoke('structure.import', {
    projectId, uploadId, format: 'mmCIF', name: '1HHO',
  }, { idempotencyKey: 'structure' });
  const { assets, payload } = core.artifacts.get({ projectId, ref: result.receipt.resultRefs[0] });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  return {
    kind: 'molecular-object', instance: payload.instance, parserVersion: payload.parserVersion,
    granularity: 'atom', objectIds: [atoms[0].objectId],
  };
}

test('two editors from revision one publish once, replay before conflict checks and respect revocation', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'ai4s-edit-'));
  const actor = new AsyncLocalStorage();
  const admin = { actorId: 'owner', can: () => true };
  const open = () => createCore({ workspace, currentIdentity: () => actor.getStore() ?? admin });
  let core = await open();
  try {
    const { projectId } = core.projects.create({ name: 'Review' }, { idempotencyKey: 'project' });
    const anchor = await prepare(core, projectId);
    const input = { projectId, name: 'Note', label: 'Site', anchor, text: 'Original' };
    const options = { idempotencyKey: 'save-1' };
    const created = core.operations.invoke('annotation.create', input, options);
    const { ref } = created.output;
    const original = core.artifacts.get({ projectId, ref });
    const editors = ['alice', 'bob'].map(actorId => ({
      actorId, can: (permission, scope) => scope === projectId && ['artifact:read', 'artifact:write'].includes(permission),
    }));
    const requests = editors.map(editor => Object.freeze({
      projectId, id: ref.id, expectedRevision: ref.revision, text: editor.actorId + ' proposal',
    }));
    const submit = i => core.operations.invoke('annotation.update', requests[i], options);
    const gate = Promise.withResolvers();
    const pending = editors.map((editor, i) => actor.run(editor, async () => {
      await gate.promise;
      return submit(i);
    }));
    gate.resolve();
    const outcomes = await Promise.allSettled(pending);
    assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1);
    const won = outcomes.findIndex(outcome => outcome.status === 'fulfilled');
    const lost = 1 - won;
    const result = outcomes[won].value;
    const error = outcomes[lost].reason;
    const currentRef = { id: ref.id, revision: 2 };
    assert.deepEqual(result.output.ref, currentRef);
    assert.equal(error.code, 'REVISION_CONFLICT');
    const requestHash = i => createHash('sha256').update(JSON.stringify(requests[i])).digest('hex');
    assert.deepEqual(error.conflict, { currentRef, expectedRevision: 1, requestDigest: requestHash(lost) });
    operationError.parse({ code: error.code, message: error.message, missing: error.missing, conflict: error.conflict });
    assert.equal(result.receipt.requestDigest, requestHash(won));
    assert.deepEqual(actor.run(editors[won], () => submit(won)), result);
    assert.equal(result.receipt.eventSequence, created.receipt.eventSequence + 1);
    const current = core.artifacts.get({ projectId, ref: error.conflict.currentRef });
    assert.equal(current.payload.text, requests[won].text);
    assert.equal(current.provenance.actorId, editors[won].actorId);
    assert.deepEqual(current.payload.anchor, original.payload.anchor);
    assert.deepEqual(current.provenance.inputs, [ref, anchor.instance.structure]);
    assert.deepEqual(current.sources, original.sources);
    console.log('Concurrent edits', requests, 'key', options.idempotencyKey, 'winner', result.receipt, error.code, error.conflict);
    await core.close();
    core = await open();
    assert.deepEqual(core.operations.invoke('annotation.create', input, options), created);
    assert.deepEqual(actor.run(editors[won], () => submit(won)), result);
    actor.run(editors[won], () => {
      assert.deepEqual(core.annotations.update(requests[won], options), result.output);
      assert.throws(() => core.annotations.update(requests[lost], options), { code: 'INVALID_INPUT' });
    });
    assert.throws(() => actor.run(editors[lost], () => submit(lost)), { code: 'REVISION_CONFLICT' });
    for (const revoked of ['artifact:write', 'artifact:read']) {
      const identity = { actorId: editors[won].actorId, can: permission => permission !== revoked };
      actor.run(identity, () => {
        assert.throws(() => submit(won), { code: 'PERMISSION_DENIED' });
        const visible = core.operations.list({ projectId }).operations;
        assert.ok(!visible.some(item => item.id.startsWith('annotation.')));
      });
    }
    assert.deepEqual(core.artifacts.get({ projectId, ref }), original);
    assert.deepEqual(core.artifacts.get({ projectId, ref: currentRef }), current);
    assert.deepEqual(core.artifacts.list({ projectId, kind: 'annotation' }).refs, [currentRef]);
    const changes = core.events.read({ projectId, after: created.receipt.eventSequence }).events;
    assert.deepEqual(changes.map(change => change.receiptId), [result.receipt.receiptId]);
    console.log('Restarted with original and revised text', original.payload.text, current.payload.text, changes);
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true, maxRetries: 3 });
  }
});
