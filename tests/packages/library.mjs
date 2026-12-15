import { Server } from 'node:net';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

Server.prototype.listen = () => assert.fail('Library opened a port');
const { createCore } = await import('@open-ai4s/core');
const projectId = 'demo';
const admin = { actorId: 'host', can: () => true };
let identity = admin;
const opening = createCore({ workspace: '../workspace', currentIdentity: () => identity });
if (process.argv[2] === 'busy') {
  await assert.rejects(opening, { code: 'WORKSPACE_BUSY' });
  console.log('Library refused a second writer with WORKSPACE_BUSY');
} else {
  const core = await opening;
  const catalog = core.operations.list();
  assert.ok(catalog.operations.some(operation => operation.id === 'project.create'));
  assert.deepEqual(core.operations.call('workspace.inspect', {}), core.workspace.inspect());
  console.log('Installed operations', catalog.operations.map(item => item.id));
  const receipt = core.store.createProject({ projectId, actorId: admin.actorId, idempotencyKey: 'demo' }, 'Demo');
  assert.equal(core.projects.inspect({ projectId }).name, 'Demo');
  const bytes = readFileSync('1HHO.cif');
  const { uploadId } = core.uploads.stage({ projectId, bytes });
  const imported = await core.operations.invoke('structure.import', {
    projectId, uploadId, name: '1HHO', format: 'mmCIF',
  }, { idempotencyKey: 'archive' });
  const ref = imported.receipt.resultRefs[0];
  const artifact = core.artifacts.get({ projectId, ref });
  assert.equal(artifact.payload.atomCount, 2396);
  const asset = core.assets.read({ projectId, assetId: artifact.assets[0].assetId });
  assert.deepEqual(Buffer.from(asset.base64, 'base64'), bytes);
  console.log('Installed structure', ref, asset.asset.sha256);
  const index = core.assets.read({ projectId, assetId: artifact.assets[1].assetId });
  const { atoms, instance } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const anchor = {
    kind: 'molecular-object', instance, parserVersion: artifact.payload.parserVersion,
    granularity: 'atom', objectIds: [atoms[0].objectId],
  };
  const saved = core.selections.save({ projectId, name: 'A', anchor }, { idempotencyKey: 'selection' });
  assert.deepEqual(core.operations.call('selection.get', { projectId, ...saved }), { anchor });
  console.log('Installed selection', saved.ref);
  const to = { ...anchor, objectIds: [atoms[1].objectId] };
  const distance = core.measurements.create({ projectId, name: 'Distance', from: saved.ref, to }, {
    idempotencyKey: 'measurement',
  });
  assert.equal(distance.unit, 'angstrom');
  const stored = core.artifacts.get({ projectId, ref: distance.ref });
  assert.equal(stored.payload.value, distance.value);
  console.log('Installed measurement', distance.ref, distance.value, distance.unit);
  const initial = core.annotations.create({ projectId, name: 'Note', label: 'A', text: 'First', anchor }, {
    idempotencyKey: 'note',
  });
  const edited = core.annotations.update({
    projectId, id: initial.ref.id, expectedRevision: initial.ref.revision, text: 'Revised',
  }, { idempotencyKey: 'edit' });
  assert.equal(core.artifacts.get({ projectId, ...initial }).payload.text, 'First');
  assert.equal(core.artifacts.get({ projectId, ...edited }).payload.text, 'Revised');
  console.log('Installed annotation revisions', initial.ref, edited.ref);
  const scene = {
    structure: ref, selection: saved.ref, annotations: [initial.ref], measurements: [distance.ref], display: { color: 'blue' },
  };
  const first = core.scenes.create({ projectId, name: 'View', scene }, { idempotencyKey: 'scene' });
  const revised = core.scenes.save({
    projectId, id: first.ref.id, expectedRevision: 1, scene: { ...scene, display: { color: 'red' } },
  }, { idempotencyKey: 'save' });
  const diff = core.history.diff({ projectId, from: first.ref, to: revised.ref });
  assert.deepEqual(diff.changedPaths, ['/payload/display']);
  const restored = core.history.restore({ projectId, ref: first.ref, expectedRevision: 2 }, { idempotencyKey: 'restore' });
  assert.deepEqual(core.artifacts.get({ projectId, ref: restored.ref }).payload, scene);
  console.log('Installed scene history', diff, restored);
  const { cursor } = core.events.read({ projectId, after: 0 });
  assert.equal(cursor, receipt.eventSequence + 8);
  console.log(admin.actorId, projectId, 'cursor', cursor);
  identity = { actorId: 'guest', can: () => false };
  assert.deepEqual(core.store.listProjects(), []);
  assert.throws(() => core.projects.inspect({ projectId }), { code: 'PERMISSION_DENIED' });
  assert.throws(() => core.events.read({ projectId, after: 0 }), { code: 'PERMISSION_DENIED' });
  console.log(identity.actorId, 'project and events denied');
  await core.close();
  console.log('Library opened and closed without listening');
}
