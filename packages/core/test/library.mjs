import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { context, currentIdentity, sample } from './sample.mjs';

const denied = { code: 'PERMISSION_DENIED' };
const projectId = context.projectId;

function workspaceFor(t) {
  const root = mkdtempSync(join(tmpdir(), 'ai4s-library-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  return join(root, 'work');
}

test('project visibility and events follow current grants, including after revocation', async t => {
  const workspace = workspaceFor(t);
  let identity = currentIdentity();
  const core = await createCore({ workspace, currentIdentity: () => identity });
  const { store, projects, events } = core;
  const input = await sample('one', '1HHO.cif');
  try {
    const created = store.createProject(context, 'Alpha');
    const first = store.commitImport(context, input);
    store.createProject({ ...context, projectId: 'beta' }, 'Beta');
    const read = () => events.read({ projectId, after: 0 });
    assert.throws(() => store.commitImport({ ...context, actorId: 'forged' }, input), denied);
    identity = {
      actorId: 'reader',
      can: (permission, scope) => scope === projectId && ['project:read', 'events:read'].includes(permission),
    };
    assert.deepEqual(store.listProjects(), [projects.inspect({ projectId })]);
    assert.throws(() => projects.inspect({ projectId: 'beta' }), denied);
    assert.throws(() => events.read({ projectId: 'beta', after: 0 }), denied);
    assert.deepEqual(read().events.map(event => event.receiptId), [created.receiptId, first.receiptId]);
    assert.deepEqual(events.read({ projectId, after: 2 }), { events: [], cursor: 2 });
    assert.throws(() => events.read({ projectId, after: -1 }), { code: 'INVALID_INPUT' });
    console.log(identity.actorId, store.listProjects(), 'cursor', read().cursor);
    identity = { actorId: 'reader', can: () => false };
    assert.deepEqual(store.listProjects(), []);
    assert.throws(read, denied);
    assert.throws(() => projects.inspect({ projectId }), denied);
    assert.throws(() => store.readArtifact(projectId, first.resultRefs[0]), denied);
    assert.throws(() => store.readAsset(projectId, input.source.sha256), denied);
    assert.throws(() => store.listArtifacts(projectId), denied);
    assert.throws(() => store.listReceipts(projectId), denied);
    assert.throws(() => store.createProject({ ...context, actorId: 'reader' }, 'Alpha'), denied);
    assert.throws(() => store.commitImport({ ...context, actorId: 'reader' }, input), denied);
    console.log(identity.actorId, 'revoked, no visible projects or events');
  } finally {
    await core.close();
  }
  const anonymous = await createCore({ workspace });
  try {
    assert.throws(() => anonymous.store.listProjects(), denied);
  } finally {
    await anonymous.close();
  }
});

test('one writer through directory aliases, competing starts and abrupt exit', { timeout: 20000 }, async t => {
  const workspace = workspaceFor(t);
  const alias = workspace + '-alias';
  const host = await createCore({ workspace, currentIdentity });
  try {
    symlinkSync(workspace, alias, 'junction');
    for (const path of [workspace, alias]) {
      await assert.rejects(createCore({ workspace: path }), { code: 'WORKSPACE_BUSY' });
    }
    host.store.createProject(context, 'Alpha');
  } finally {
    await host.close();
  }
  await host.close();
  const children = [workspace, alias].map(path => fork(new URL('./contender.mjs', import.meta.url), [path], {
    execArgv: ['--expose-gc'],
    timeout: 15000,
  }));
  const exited = children.map(child => once(child, 'exit'));
  let receipt;
  try {
    await Promise.all(children.map(child => once(child, 'message')));
    const messages = children.map(child => once(child, 'message'));
    for (const child of children) child.send('open');
    const results = (await Promise.all(messages)).map(([message]) => message);
    assert.deepEqual(results.map(r => r.status).sort(), ['WORKSPACE_BUSY', 'owner']);
    receipt = results.find(r => r.status === 'owner').receipt;
    console.log('Concurrent open', results.map(r => r.status), receipt.receiptId);
    await assert.rejects(createCore({ workspace }), { code: 'WORKSPACE_BUSY' });
  } finally {
    for (const child of children) child.kill('SIGKILL');
    await Promise.all(exited);
  }
  const recovered = await createCore({ workspace, currentIdentity });
  try {
    const input = await sample('first', '1HHO.cif');
    assert.deepEqual(recovered.store.commitImport(context, input), receipt);
    const revision = recovered.store.readArtifact(projectId, receipt.resultRefs[0]);
    assert.deepEqual(recovered.store.readAsset(projectId, revision.index.assetId), input.index.bytes);
    const second = await sample('second', '1AKE.cif');
    const next = recovered.store.commitImport({ ...context, idempotencyKey: 'second' }, second);
    assert.equal(next.eventSequence, receipt.eventSequence + 1);
    const page = recovered.events.read({ projectId, after: receipt.eventSequence });
    assert.deepEqual(page.events.map(e => e.receiptId), [next.receiptId]);
    console.log('Reopened after SIGKILL', receipt.receiptId, 'continued cursor', page.cursor);
  } finally {
    await recovered.close();
  }
});
