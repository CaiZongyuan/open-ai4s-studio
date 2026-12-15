import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { before, after, test } from 'node:test';
import { createCore } from '@open-ai4s/core';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const root = mkdtempSync(join(tmpdir(), 'ai4s-copy-'));
const fixtures = process.env.AI4S_IMPORT_FIXTURES ?? join(root, 'original');
const key = idempotencyKey => ({ idempotencyKey });
const owner = { actorId: 'recipient', actorType: 'human', can: () => true };
let current = owner;
const open = workspace => createCore({ workspace, currentIdentity: () => current });

before(() => {
  if (!process.env.AI4S_IMPORT_FIXTURES) {
    const env = { ...process.env, AI4S_EXPORT_EVIDENCE: fixtures };
    delete env.NODE_TEST_CONTEXT;
    execFileSync(process.execPath, ['--test', 'packages/core/test/export.mjs'], {
      env, timeout: 60000,
    });
  }
});
after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));

function stage(workspace, name, edit) {
  const source = join(fixtures, name);
  const manifest = read(join(source, 'manifest.json'));
  if (edit) edit(manifest);
  const data = JSON.stringify(manifest);
  const packageId = hash(data);
  const path = join(workspace, 'imports', packageId);
  cpSync(source, path, { recursive: true });
  writeFileSync(join(path, 'manifest.json'), data);
  return { path, packageId, manifest };
}

for (const name of ['complete', 'shared', 'discussion']) {
  test('immutable offline recovery: ' + name, async () => {
    const workspace = join(root, name);
    const { path, packageId, manifest } = stage(workspace, name);
    const input = { packageId, importId: 'transfer' };
    let core = await open(workspace);
    try {
      const [first, replay] = await Promise.all([1, 2].map(() => core.operations.invoke('project.import', input)));
      assert.deepEqual(replay, first);
      const { projectId, origin, workspaceId, refs } = first.output;
      assert.deepEqual(origin, { projectId: manifest.project.projectId, workspaceId: manifest.workspaceId });
      assert.notEqual(origin.projectId, projectId);
      assert.notEqual(origin.workspaceId, workspaceId);
      assert.equal(refs.length, manifest.artifacts.length);
      await core.close();
      core = await open(workspace);
      assert.deepEqual(await core.operations.invoke('project.import', input), first);
      const copy = await core.projects.import({ ...input, newCopy: true }, key('independent'));
      assert.notEqual(copy.projectId, projectId);
      assert.deepEqual(await core.projects.import({ ...input, newCopy: true }, key('independent')), copy);
      assert.equal(core.projects.list().projects.length, 2);
      const history = read(join(path, manifest.history.path));
      const info = core.projects.inspect({ projectId, includeHistory: true });
      assert.deepEqual(info.imported, first.output);
      assert.deepEqual(info.history, history);
      assert.equal(core.comments.list({ projectId }).comments.length, history.comments.length);
      for (const item of manifest.artifacts) {
        const document = core.artifacts.get({ projectId, ref: item.ref });
        assert.deepEqual(document, read(join(path, item.path)));
        for (const dep of item.dependencies) assert.equal(core.artifacts.get({ projectId, ref: dep }).id, dep.id);
        for (const asset of document.assets) {
          const bytes = core.assets.read({ projectId, assetId: asset.assetId });
          assert.equal(hash(Buffer.from(bytes.base64, 'base64')), asset.sha256);
        }
        if (document.kind === 'result') assert.equal(core.results.inspect({ projectId, ref: item.ref }).rows[0].rowId, 'entry');
      }
      const scene = manifest.artifacts.find(entry => entry.kind === 'scene').ref;
      const original = core.artifacts.get({ projectId, ref: scene });
      assert.equal(core.artifacts.get({ projectId, ref: original.payload.annotations[0] }).payload.text, 'Original');
      core.scenes.save({ projectId, id: scene.id, expectedRevision: scene.revision,
        scene: { ...original.payload, display: { color: 'red' } } }, key('edit'));
      assert.deepEqual(core.artifacts.list({ projectId: copy.projectId, kind: 'scene' }).refs, [scene]);
      if (name === 'complete') {
        assert.equal(history.drafts.length, 4);
        assert.equal(history.candidates.length, 3);
        const pending = history.deliveries.find(item => item.status === 'pending');
        assert.throws(() => core.deliveries.get({ projectId, deliveryId: pending.deliveryId }), { code: 'NOT_FOUND' });
        const submitted = history.candidates.find(item => item.status === 'submitted');
        assert.throws(() => core.candidates.accept({ projectId, candidateId: submitted.candidateId, digest: submitted.digest },
          key('old-decision')), { code: 'NOT_FOUND' });
        assert.equal(core.comments.list({ projectId }).deliveries.length, 0);
        const transfer = await core.projects.export({ projectId });
        const preserved = read(join(workspace, 'exports', transfer.packageId, transfer.manifest.history.path));
        assert.deepEqual(preserved.drafts, history.drafts);
        assert.deepEqual(preserved.candidates, history.candidates);
        assert.deepEqual(preserved.deliveries, history.deliveries);
      }
      current = { actorId: owner.actorId, can: permission => permission === 'project:read' };
      assert.throws(() => core.projects.inspect({ projectId, includeHistory: true }), { code: 'PERMISSION_DENIED' });
      await assert.rejects(async () => core.projects.import(input), { code: 'PERMISSION_DENIED' });
      console.log(name, origin, 'copy', projectId, 'revisions', refs.length, 'snapshots', history.snapshots.length,
        'drafts', history.drafts.length, 'historical deliveries', history.deliveries.length);
    } finally { current = owner; await core.close(); }
  });
}

test('invalid packages never publish a project', async () => {
  const workspace = join(root, 'rejections');
  const core = await open(workspace);
  try {
    for (const [field, code, edit] of [
      ['schemaVersion', 'UNSUPPORTED_FORMAT', m => { m.schemaVersion = 99; }],
      ['artifacts.path', 'INVALID_INPUT', m => { m.artifacts[0].path = '../invalid'; }],
      ['assets.path', 'INVALID_INPUT', m => { m.assets[0].path = '/external'; }],
      ['license', 'PERMISSION_DENIED', m => { m.artifacts[0].license = 'restricted'; }],
      ['digest', 'INVALID_INPUT', m => { m.artifacts[0].sha256 = '0'.repeat(64); }],
      ['dependency', 'NOT_FOUND', m => { m.roots.push({ id: 'missing', revision: 1 }); }],
    ]) {
      const { packageId } = stage(workspace, 'complete', edit);
      await assert.rejects(core.projects.import({ packageId }), { code });
      console.log(field, code);
    }
    const { packageId, path, manifest } = stage(workspace, 'complete');
    const asset = join(path, manifest.assets[0].path);
    truncateSync(asset, 257 * 1024 * 1024);
    await assert.rejects(core.projects.import({ packageId }), { code: 'LIMIT_EXCEEDED' });
    rmSync(asset);
    await assert.rejects(core.projects.import({ packageId }), { code: 'NOT_FOUND' });
    assert.deepEqual(core.projects.list().projects, []);
    console.log('Oversize and missing asset blocked. Zero partial projects.');
  } finally { await core.close(); }
});

test('v7 workspace migration preserves its existing project before importing a copy', async () => {
  const workspace = join(root, 'migration');
  const core = await open(workspace);
  const original = core.projects.create({ name: 'Original' }, key('original'));
  await core.close();
  const db = new DatabaseSync(join(workspace, 'core.sqlite'));
  db.exec('DROP TABLE project_copy; PRAGMA user_version=7');
  db.close();
  const migrated = await open(workspace);
  try {
    const { packageId } = stage(workspace, 'shared');
    await migrated.projects.import({ packageId });
    assert.deepEqual(migrated.projects.inspect({ projectId: original.projectId }), original);
  } finally { await migrated.close(); }
});
