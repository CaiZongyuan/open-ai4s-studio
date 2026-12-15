import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createCore } from '@open-ai4s/core';
import { context, currentIdentity, sample } from './sample.mjs';

const original = await sample('first', '1HHO.cif');
const incoming = await sample('second', '1AKE.cif');
const next = { ...context, idempotencyKey: 'second' };

function scratch(t) {
  const workspace = mkdtempSync(join(tmpdir(), 'ai4s-store-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true, maxRetries: 3 }));
  return workspace;
}

function inventory(workspace) {
  const folder = join(workspace, 'assets', 'sha256');
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name));
}

function verify(store, projectId, receipt, input) {
  assert.deepEqual(receipt.resultRefs, [{ id: input.id, revision: 1 }]);
  const revision = store.readArtifact(projectId, receipt.resultRefs[0]);
  assert.equal(revision.parserVersion, input.parserVersion);
  for (const role of ['source', 'index']) {
    const { bytes, ...metadata } = input[role];
    assert.deepEqual(revision[role], { ...metadata, assetId: metadata.sha256 });
    assert.deepEqual(store.readAsset(projectId, revision[role].assetId), bytes);
  }
}

test('deduplicates bytes across projects, scopes references, rejects invalid retries', async t => {
  const workspace = scratch(t);
  const core = await createCore({ workspace, currentIdentity });
  t.after(() => core.close());
  const { store } = core;
  const beta = { ...context, projectId: 'beta' };
  const second = await sample('different-id', '1HHO.cif');
  const project = store.createProject(context, 'Alpha');
  assert.deepEqual(store.createProject(context, 'Alpha'), project);
  store.createProject(beta, 'Beta');
  assert.equal(store.listProjects().length, 2);
  const first = store.commitImport(context, original);
  assert.throws(() => store.readAsset(beta.projectId, original.source.sha256), { code: 'NOT_FOUND' });
  const other = store.commitImport(beta, second);
  verify(store, context.projectId, first, original);
  verify(store, beta.projectId, other, second);
  assert.equal(inventory(workspace).length, 3);
  console.log('Two projects, one source, two distinct indexes', original.source.sha256);
  assert.throws(() => store.commitImport(context, incoming), { code: 'INVALID_INPUT' });
  assert.throws(() => store.commitImport(next, original), { code: 'REVISION_CONFLICT' });
  const bad = { ...incoming, index: { ...incoming.index, sha256: original.index.sha256 } };
  assert.throws(() => store.commitImport(next, bad), { code: 'INVALID_INPUT' });
  assert.equal(inventory(workspace).length, 3);
  assert.deepEqual(store.listReceipts(context.projectId), [project, first]);
  await core.close();
  assert.throws(() => store.commitImport(next, incoming));
});

for (const point of ['before-rename', 'before-commit', 'after-commit']) {
  test('recover after SIGKILL ' + point, async t => {
    const workspace = scratch(t);
    const initial = await createCore({ workspace, currentIdentity });
    const project = initial.store.createProject(context, 'Alpha');
    const first = initial.store.commitImport(context, original);
    await initial.close();
    const child = spawnSync(process.execPath, [fileURLToPath(new URL('crash.mjs', import.meta.url)), workspace, point], {
      encoding: 'utf8', timeout: 15000,
    });
    assert.ifError(child.error);
    assert.equal(child.stdout, point, child.stderr);
    assert.notEqual(child.status, 0);
    const cache = join(workspace, 'cache');
    mkdirSync(cache, { recursive: true });
    writeFileSync(join(cache, 'preview'), 'discard');
    rmSync(cache, { recursive: true });
    const restored = await createCore({ workspace, currentIdentity });
    const receipts = restored.store.listReceipts(context.projectId);
    const committed = point === 'after-commit';
    assert.deepEqual(receipts.slice(0, 2), [project, first]);
    assert.deepEqual(receipts.map(r => r.eventSequence), committed ? [1, 2, 3] : [1, 2]);
    assert.deepEqual(restored.store.listArtifacts(context.projectId), receipts.flatMap(r => r.resultRefs));
    verify(restored.store, context.projectId, first, original);
    if (committed) {
      verify(restored.store, context.projectId, receipts[2], incoming);
    } else {
      assert.throws(() => restored.store.readAsset(context.projectId, incoming.source.sha256), { code: 'NOT_FOUND' });
    }
    console.log(point, JSON.stringify({
      before: [project.receiptId, first.receiptId],
      recovered: receipts,
      assets: restored.store.listArtifacts(context.projectId).map(ref => {
        const { source, index } = restored.store.readArtifact(context.projectId, ref);
        return { ref, source: source.sha256, index: index.sha256 };
      }),
    }, null, 2));
    await restored.close();
    const files = inventory(workspace);
    const staging = join(workspace, 'staging');
    const pending = readdirSync(staging).map(name => join(staging, name));
    assert.equal(files.length, point === 'before-rename' ? 2 : 4);
    assert.equal(pending.length, point === 'before-rename' ? 1 : 0);
    for (const path of [...files, ...pending]) utimesSync(path, 1, 1);
    const reopened = await createCore({ workspace, currentIdentity });
    try {
      assert.equal(inventory(workspace).length, committed ? 4 : 2);
      assert.deepEqual(readdirSync(staging), []);
      verify(reopened.store, context.projectId, first, original);
      const retry = reopened.store.commitImport(next, incoming);
      if (committed) assert.deepEqual(retry, receipts[2]);
      verify(reopened.store, context.projectId, retry, incoming);
      assert.deepEqual(reopened.store.listReceipts(context.projectId), [project, first, retry]);
      console.log('Retry verified', retry.receiptId, incoming.source.sha256, incoming.index.sha256);
    } finally {
      await reopened.close();
    }
  });
}
