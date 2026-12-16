import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { mountService } from '../../../apps/server/dist/index.js';

const key = idempotencyKey => ({ idempotencyKey });
const digest = data => createHash('sha256').update(data).digest('hex');
const tag = ref => ref.id + '/' + ref.revision;
const archive = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));

function inspect(workspace, output) {
  const directory = join(workspace, 'exports', output.packageId);
  const bytes = readFileSync(join(directory, 'manifest.json'));
  assert.equal(digest(bytes), output.sha256);
  const manifest = JSON.parse(bytes);
  assert.deepEqual(manifest, output.manifest);
  const refs = new Set(manifest.artifacts.map(item => tag(item.ref)));
  const assets = new Set(manifest.assets.map(item => item.sha256));
  function read(record) {
    const contents = readFileSync(join(directory, record.path));
    assert.equal(contents.length, record.byteLength);
    assert.equal(digest(contents), record.sha256);
    assert.equal(contents.includes('local-credential-marker'), false);
    return contents;
  }
  for (const file of manifest.assets) read(file);
  const documents = manifest.artifacts.map(item => {
    const doc = JSON.parse(read(item));
    assert.equal(tag(doc), tag(item.ref));
    for (const asset of doc.assets) assert(assets.has(asset.sha256));
    return doc;
  });
  const history = JSON.parse(read(manifest.history));
  function walk(value) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.id === 'string' && typeof value.revision === 'number') assert(refs.has(tag(value)), tag(value));
    Object.values(value).forEach(walk);
  }
  walk([documents, history, manifest.roots]);
  console.log(manifest.mode, output.packageId, 'revisions', refs.size, 'assets', assets.size,
    'comments', history.comments.length, 'snapshots', history.snapshots.length,
    'drafts', history.drafts.length, 'candidates', history.candidates.map(item => item.status));
  return { documents, history, directory };
}

async function setup(t) {
  const workspace = mkdtempSync(join(tmpdir(), 'ai4s-export-'));
  const owner = { actorId: 'owner', actorType: 'human', can: () => true };
  const agent = { actorId: 'editor', actorType: 'agent', hostId: 'host', sessionId: 'inbox', can: () => true };
  let identity = owner;
  const core = await createCore({ workspace, currentIdentity: () => identity });
  t.after(async () => { await core.close(); rmSync(workspace, { recursive: true, force: true }); });
  const { projectId } = core.projects.create({ name: 'Review' }, key('project'));
  const upload = core.uploads.stage({ projectId, bytes: archive });
  const imported = await core.operations.invoke('structure.import', { projectId, ...upload, name: '1HHO', format: 'mmCIF' }, key('archive'));
  const [structure] = imported.receipt.resultRefs;
  const { assets, payload } = core.artifacts.get({ projectId, ref: structure });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const anchor = { kind: 'molecular-object', parserVersion: payload.parserVersion, instance: payload.instance,
    granularity: 'atom', objectIds: [atoms[0].objectId] };
  const first = core.annotations.create({ projectId, anchor, label: 'Point', name: 'Note', text: 'Original' }, key('note')).ref;
  const scene = core.scenes.create({ projectId, name: 'Scene', scene: {
    structure, annotations: [first], measurements: [], display: { color: 'blue' },
  } }, key('scene')).ref;
  const update = expectedRevision => core.annotations.update({ projectId, id: first.id, expectedRevision, text: 'Revised' }, key('edit-' + expectedRevision));
  update(1);
  const destination = { targetHostId: agent.hostId, targetSessionId: agent.sessionId };
  const comment = { target: structure, message: 'Leave a review', scene, anchor };
  const { delivery } = core.comments.send({ projectId, ...destination, intent: 'edit', comment,
    editScope: { refs: [structure], kinds: ['annotation'] } }, key('send'));
  const request = { projectId, deliveryId: delivery.deliveryId };
  identity = agent;
  core.deliveries.connect({ projectId, ...destination, state: () => 'online',
    lookupIdentity: actorId => actorId === agent.actorId ? agent : owner, hasReceived: () => false, receive() {} });
  core.deliveries.acknowledge(request, key('ack'));
  const proposals = [];
  for (const name of ['draft', 'pending', 'rejected', 'accepted']) {
    const change = { action: 'create', kind: 'annotation', name, label: 'Point', text: 'Proposed ' + name };
    const { draft } = core.drafts.create({ ...request, change }, key(name));
    if (name === 'draft') continue;
    const { candidate } = core.drafts.submit({ projectId, draftId: draft.draftId,
      expectedRevision: draft.revision, digest: draft.digest }, key(name));
    proposals.push({ projectId, candidateId: candidate.candidateId, digest: candidate.digest });
  }
  identity = owner;
  core.candidates.reject({ ...proposals[1], reason: 'Review again' }, key('reject'));
  core.candidates.accept(proposals[2], key('accept'));
  core.comments.send({ projectId, ...destination, targetSessionId: 'offline', intent: 'ask', comment }, key('offline'));
  const data = Buffer.from('[{"rowId":"entry","values":{"resolution":2.1}}]');
  const { uploadId } = core.uploads.stage({ projectId, bytes: data });
  const { ref: result } = core.results.import({ projectId, uploadIds: [uploadId], manifest: {
    schemaVersion: 1, title: 'Entry', sourceKind: 'database', inputs: [structure], metrics: [], producer: { name: 'Archive' },
    files: [{ assetId: digest(data), sha256: digest(data), byteLength: data.length, mediaType: 'application/json' }],
  } }, key('result'));
  const { ref: evidence } = core.evidence.attach({ projectId, result, rowId: 'entry', fieldKey: 'resolution',
    sourceKind: 'database', source: '1HHO', sourceVersion: '2.3', limitations: [], interpretation: 'Existing record' }, key('evidence'));
  writeFileSync(join(workspace, 'host.json'), 'local-credential-marker');
  return { core, workspace, projectId, scene, evidence, first, structure, update,
    grant: can => { identity = { ...owner, can }; } };
}

test('frozen full, scoped and comments exports have independent, resolvable closures', async t => {
  const { core, workspace, projectId, scene, evidence, first, update } = await setup(t);
  const full = core.projects.export({ projectId });
  update(2);
  const complete = inspect(workspace, await full);
  assert.equal(complete.documents.filter(item => item.id === first.id).length, 2);
  assert.equal(core.artifacts.get({ projectId, ref: { ...first, revision: 3 } }).revision, 3);
  assert.equal(complete.history.drafts.length, 4);
  assert.deepEqual(complete.history.decisions.map(item => item.status), ['rejected', 'accepted']);
  assert.deepEqual(complete.history.candidates.map(c => c.status), ['submitted', 'rejected', 'accepted']);
  assert.ok(complete.history.deliveries.some(item => item.status === 'pending'));
  const minimal = { projectId, refs: [scene, evidence], mode: 'share' };
  const shared = inspect(workspace, await core.operations.call('project.export', minimal));
  assert.equal(shared.history.comments.length, 0);
  assert.equal(shared.documents.length, 5);
  assert.deepEqual(shared.documents.filter(doc => doc.id === first.id).map(doc => doc.revision), [1]);
  const service = await mountService({ core, discoveryDir: join(workspace, 'discovery') });
  const response = await fetch(service.url + '/v1/operations/project.export', {
    method: 'POST', headers: { authorization: 'Bearer ' + service.token, 'x-ai4s-protocol': '1', 'x-ai4s-workspace': service.workspaceId },
    body: JSON.stringify({ input: { ...minimal, includeComments: true }, version: '1.0.0' }),
  });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result.error));
  const discussion = inspect(workspace, result.output);
  assert.equal(discussion.history.comments.length, 2);
  assert.equal(discussion.history.snapshots.length, 2);
  assert.equal(discussion.history.deliveries.length, 0);
  const accepted = complete.history.decisions.find(item => item.status === 'accepted');
  const withReview = inspect(workspace, await core.projects.export({
    ...minimal, refs: [accepted.resultRef], includeHistory: true,
  }));
  assert.deepEqual(withReview.history.decisions, [accepted]);
  assert.deepEqual(withReview.history.candidates, []);
  assert.deepEqual(withReview.history.drafts, []);
  for (const bundle of [shared, discussion]) {
    assert.deepEqual(bundle.history.candidates, []);
    assert.deepEqual(bundle.history.drafts, []);
    assert.deepEqual(bundle.history.receipts, []);
    assert.ok(!JSON.stringify(bundle).includes('Proposed rejected'));
  }
  const evidenceDir = process.env.AI4S_EXPORT_EVIDENCE;
  if (evidenceDir) {
    mkdirSync(evidenceDir, { recursive: true });
    for (const [name, bundle] of Object.entries({ complete, shared, discussion })) {
      cpSync(bundle.directory, join(evidenceDir, name), { recursive: true, force: false, errorOnExist: true });
    }
  }
});

test('missing, unlicensed, denied and cancelled exports publish nothing and leave source intact', async t => {
  const { core, workspace, projectId, scene, structure, first, grant } = await setup(t);
  const input = { projectId, mode: 'share', refs: [scene] };
  const original = core.events.read({ projectId, after: 0 });
  const stale = { ...scene, revision: 100 };
  await assert.rejects(core.projects.export({ ...input, refs: [stale] }), { code: 'NOT_FOUND', missing: [tag(stale)] });
  const sha = digest(archive);
  const path = join(workspace, 'assets', 'sha256', sha.slice(0, 2), sha);
  renameSync(path, path + '.missing');
  try { await assert.rejects(core.projects.export(input), { code: 'NOT_FOUND', missing: [sha] }); }
  finally { renameSync(path + '.missing', path); }
  grant((permission, scope, ref) => permission !== 'artifact:distribute' || ref?.id !== structure.id);
  await assert.rejects(core.projects.export(input), { code: 'PERMISSION_DENIED', missing: [tag(structure)] });
  grant((permission, scope, ref) => permission !== 'artifact:read' || ref?.id !== first.id);
  await assert.rejects(core.projects.export(input), { code: 'PERMISSION_DENIED' });
  grant(() => true);
  const revoked = core.projects.export(input);
  grant(permission => permission !== 'project:export');
  await assert.rejects(revoked, { code: 'PERMISSION_DENIED' });
  grant(() => true);
  const controller = new AbortController();
  const pending = core.projects.export(input, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { code: 'CANCELLED' });
  assert.ok(!existsSync(join(workspace, 'exports')));
  assert.deepEqual(readdirSync(join(workspace, 'staging')), []);
  assert.deepEqual(core.events.read({ projectId, after: 0 }), original);
  assert.equal(core.artifacts.get({ projectId, ref: first }).payload.text, 'Original');
  console.log('Blocked missing revision, missing asset, distribution denial, permission denial and cancellation');
});
