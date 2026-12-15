import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { receipt, operations as definitions, getOperation } from '@open-ai4s/contracts';
import catalog from '@open-ai4s/contracts/catalog.json' with { type: 'json' };
import { createRegistry } from '../dist/registry.js';
import { currentIdentity, context, sample } from './sample.mjs';

const version = '1.0.0';
const denied = { code: 'PERMISSION_DENIED' };
const invalid = { code: 'INVALID_INPUT' };
const absent = { code: 'NOT_FOUND' };
const input = { name: 'Dataset' };
const options = { version, idempotencyKey: 'create-demo' };

function scratch(t) {
  const workspace = mkdtempSync(join(tmpdir(), 'ai4s-registry-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true, maxRetries: 3 }));
  return workspace;
}

test('dispatch matches authorized discovery, revocation and persisted receipts', async t => {
  const workspace = scratch(t);
  let identity = { ...currentIdentity(), actorType: 'human' };
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  const core = await open();
  const { operations, projects, events } = core;
  const workspaceInfo = core.workspace.inspect();
  assert.deepEqual(operations.call('workspace.inspect', {}), workspaceInfo);
  const admin = operations.list().operations;
  console.log('Admin', admin.map(item => item.id));
  assert.deepEqual(admin.map(item => item.id).sort(), catalog.operations.map(item => item.id).sort());
  for (const item of admin) {
    assert.deepEqual(item, catalog.operations.find(entry => entry.id === item.id));
    assert.deepEqual(operations.describe({ id: item.id, version }), item);
  }
  assert.throws(() => operations.call('project.create', input, { ...options, version: '2' }), absent);
  assert.throws(() => operations.call('project.create', { ...input, actorId: 'host' }, options), invalid);
  assert.throws(() => operations.call('project.create', input), invalid);
  assert.deepEqual(projects.list(), { projects: [] });
  const result = operations.invoke('project.create', input, options);
  const { projectId } = result.output;
  receipt.parse(result.receipt);
  assert.deepEqual(projects.create(input, options), result.output);
  assert.deepEqual(operations.call('project.inspect', { projectId }), projects.inspect({ projectId }));
  assert.deepEqual(projects.list(), { projects: [result.output] });
  assert.throws(() => projects.create({ name: 'Changed' }, options), invalid);
  assert.equal(events.read({ projectId, after: 0 }).events.length, 1);
  const hidden = projects.create({ name: 'Separate' }, { idempotencyKey: 'other' });
  identity = {
    actorId: 'reader',
    can: (permission, scope) => scope === projectId &&
      ['operation:read', 'project:read', 'events:read'].includes(permission),
  };
  const reader = operations.list({ projectId }).operations;
  console.log('Reader', reader.map(item => item.id));
  assert.deepEqual(reader.map(item => item.id), [
    'operation.list', 'operation.describe', 'project.list', 'project.inspect', 'events.subscribe',
  ]);
  for (const item of reader) {
    assert.deepEqual(operations.describe({ id: item.id, version, projectId }), item);
  }
  assert.deepEqual(operations.call('project.list', {}), { projects: [result.output] });
  assert.throws(() => operations.describe({ id: 'project.create', version, projectId }), absent);
  assert.throws(() => operations.list({ projectId: hidden.projectId }), denied);
  assert.throws(() => operations.call('events.subscribe', { projectId: hidden.projectId, after: 0 }), denied);
  assert.throws(() => operations.call('unbound.test', {}), absent);
  identity = { actorId: 'local', can: () => false };
  const stale = admin.find(item => item.id === 'project.create');
  assert.throws(() => operations.call(stale.id, input, options), denied);
  assert.throws(() => operations.list({ projectId }), denied);
  assert.throws(() => operations.describe({ id: 'project.inspect', version, projectId }), denied);
  assert.throws(() => events.read({ projectId, after: 0 }), denied);
  console.log('Revoked prior writer, replay denied');
  await core.close();
  identity = currentIdentity();
  assert.throws(() => core.workspace.inspect(), denied);
  const reopened = await open();
  try {
    assert.deepEqual(reopened.workspace.inspect(), workspaceInfo);
    assert.deepEqual(reopened.operations.invoke('project.create', input, options), result);
    assert.equal(reopened.projects.list().projects.length, 2);
    assert.equal(reopened.events.read({ projectId, after: 0 }).cursor, result.receipt.eventSequence);
  } finally {
    await reopened.close();
  }
});

test('a newly bound test operation is discovered and validated without a separate list', t => {
  const registry = createRegistry({ store: { listProjects: () => [] } }, currentIdentity);
  const id = 'test.status';
  definitions.push({ ...getOperation('job.get', version), id });
  t.after(() => definitions.pop());
  let calls = 0;
  registry.bind(id, () => {
    calls++;
    return { output: { jobId: 'demo', status: 'running' } };
  });
  assert.throws(() => registry.bind(id, () => {}), /Duplicate operation/);
  const { operations } = registry;
  assert.ok(operations.call('operation.list', {}).operations.some(entry => entry.id === id));
  assert.throws(() => operations.call(id, {}, { version: '2' }), absent);
  assert.throws(() => operations.call(id, {}), invalid);
  assert.equal(calls, 0);
  assert.equal(operations.call(id, { projectId: 'demo', jobId: 'demo' }).status, 'running');
  assert.equal(calls, 1);
  console.log('Test binding discovered and invoked once', id);
});

test('opening a v1 workspace preserves references, source bytes and event history', async t => {
  const workspace = scratch(t);
  const original = await createCore({ workspace, currentIdentity });
  const data = await sample('old', '1HHO.cif');
  const created = original.store.createProject(context, 'First');
  const saved = original.store.commitImport(context, data);
  await original.close();
  // Restore the original schema before workspace identity and job tracking.
  const db = new DatabaseSync(join(workspace, 'core.sqlite'));
  db.exec('DROP TABLE candidate; DROP TABLE draft; DROP TABLE delivery; DROP TABLE comment');
  db.exec('DROP TABLE import_job; ALTER TABLE event DROP COLUMN job_status; ALTER TABLE event DROP COLUMN job_id; DROP TABLE workspace; PRAGMA user_version = 1');
  db.close();
  const migrated = await createCore({ workspace, currentIdentity });
  try {
    const { projectId } = context;
    assert.equal(migrated.projects.inspect({ projectId }).name, 'First');
    const revision = migrated.store.readArtifact(projectId, saved.resultRefs[0]);
    assert.deepEqual(migrated.store.readAsset(projectId, revision.source.assetId), data.source.bytes);
    assert.deepEqual(migrated.store.listReceipts(projectId), [created, saved]);
    assert.ok(migrated.workspace.inspect().workspaceId);
  } finally {
    await migrated.close();
  }
});
