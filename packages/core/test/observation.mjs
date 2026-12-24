import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';

test('observation freezes references, checks UTF-8 budget and rechecks authorization per page', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'observation-'));
  const admin = { actorId: 'host', can: () => true };
  let identity = admin;
  const core = await createCore({ workspace, currentIdentity: () => identity });
  try {
    const key = idempotencyKey => ({ idempotencyKey });
    const { projectId } = core.projects.create({ name: 'Demo' }, key('p'));
    const other = core.projects.create({ name: 'Other' }, key('other'));
    const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
    const { uploadId } = core.uploads.stage({ projectId, bytes });
    const imported = await core.operations.invoke('structure.import', {
      projectId, uploadId, name: '1HHO', format: 'mmCIF',
    }, key('structure'));
    const ref = imported.receipt.resultRefs[0];
    const structure = core.artifacts.get({ projectId, ref });
    const raw = core.assets.read({ projectId, assetId: structure.assets[1].assetId });
    const { atoms, instance } = JSON.parse(Buffer.from(raw.base64, 'base64'));
    const anchor = {
      kind: 'molecular-object', instance, granularity: 'atom', parserVersion: structure.payload.parserVersion, objectIds: [atoms[0].objectId],
    };
    const note = name => core.annotations.create({ projectId, name, anchor, label: 'A', text: '原文' }, key(name)).ref;
    const first = note('Alpha');
    const second = note('Beta');
    const current = () => core.artifacts.list({ projectId }).refs;
    const cursor = () => core.events.read({ projectId, after: 0 }).cursor;
    const before = current();
    const head = core.observations.bundle({ projectId, pageSize: 1 });
    const next = before[1].id === ref.id ? before[2] : before[1];
    core.annotations.update({ projectId, id: next.id, expectedRevision: 1, text: 'Edited' }, key('edit'));
    note('Later');
    const tail = core.operations.call('observation.bundle', { projectId, cursor: head.nextCursor });
    assert.deepEqual([...head.items, ...tail.items].flatMap(item => item.evidence), before);
    assert.equal(tail.items.find(item => item.artifact.id === next.id).artifact.payload.text, '原文');
    assert.equal(head.createdAt, tail.createdAt);
    assert.equal(head.observationId, tail.observationId);
    const fixed = current();
    const afterEdits = cursor();
    const request = { projectId, refs: [ref, first, second] };
    const full = core.observations.bundle(request);
    assert.equal(full.completeness, 'complete');
    const size = Buffer.byteLength(JSON.stringify(full));
    const limited = core.observations.bundle({ ...request, maxBytes: size - 1 });
    assert.ok(Buffer.byteLength(JSON.stringify(limited)) < size);
    assert.ok(limited.nextCursor);
    const remainder = core.observations.bundle({ projectId, cursor: limited.nextCursor });
    assert.deepEqual([...limited.items, ...remainder.items], full.items);
    assert.throws(() => core.observations.bundle({ projectId, maxBytes: 1 }), { code: 'LIMIT_EXCEEDED' });
    assert.throws(() => core.observations.bundle({ projectId: other.projectId, cursor: head.nextCursor }), { code: 'NOT_FOUND' });
    assert.throws(() => core.viewer.snapshot({ projectId }), { code: 'VIEWER_UNAVAILABLE' });
    const missing = { id: first.id, revision: 8 };
    const mixed = core.observations.bundle({ projectId, refs: [first, missing], visual: true });
    assert.deepEqual(mixed.items.map(item => item.status), ['ok', 'missing', 'unavailable']);
    assert.deepEqual(mixed.warnings, ['NOT_FOUND', 'VIEWER_UNAVAILABLE']);
    const noPixels = core.observations.bundle({ projectId, refs: [], visual: true, maxPixels: 0 });
    assert.equal(noPixels.items[0].code, 'LIMIT_EXCEEDED');
    const revocable = core.observations.bundle({ ...request, pageSize: 1, visual: true });
    identity = { actorId: 'reader', can: () => true };
    assert.throws(() => core.observations.bundle({ projectId, cursor: revocable.nextCursor }), { code: 'NOT_FOUND' });
    identity = { actorId: admin.actorId, can: (permission, scope, item) =>
      scope === projectId && permission !== 'viewer:snapshot' && item?.id !== second.id };
    const restricted = core.observations.bundle({ projectId, cursor: revocable.nextCursor });
    assert.deepEqual(restricted.items.map(item => item.status), ['ok', 'denied', 'denied']);
    assert.equal(JSON.stringify(restricted).includes(second.id), false);
    for (const item of restricted.items) assert.equal(item.operationVersion, '1.0.0');
    assert.throws(() => core.viewer.snapshot({ projectId }), { code: 'PERMISSION_DENIED' });
    const directory = core.operations.list({ projectId }).operations.map(op => op.id);
    assert.ok(directory.includes('observation.bundle') && !directory.includes('viewer.snapshot'));
    identity = admin;
    assert.deepEqual(current(), fixed);
    assert.equal(cursor(), afterEdits);
    console.log('Observation', head.observationId, 'revisions', before, 'bytes', size, 'events', afterEdits, mixed.warnings);
  } finally {
    await core.close();
    await rm(workspace, { recursive: true, force: true });
  }
});
