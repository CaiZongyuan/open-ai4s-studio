import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { measure } from '../dist/measurement.js';
import packageInfo from '../package.json' with { type: 'json' };
import { currentIdentity } from './sample.mjs';

// T3 mathematical tolerance, and 1HHO coordinate precision (three decimals in Å).
const mathTolerance = 1e-5;
const archiveTolerance = 0.001;
const gemmiDistance = 34.72525544902442;

function point(instance, objectId, parserVersion = 'archive-v1') {
  return { kind: 'molecular-object', instance, objectIds: [objectId], parserVersion, granularity: 'atom' };
}

test('3D hand calculation and missing coordinates at the index boundary', () => {
  const instance = { structure: { id: 'example', revision: 1 }, frameId: 'example', unit: 'angstrom' };
  const atoms = [{ objectId: 'a', xyz: [1, 1, 1] }, { objectId: 'b', xyz: [4, 5, 13] }];
  const storage = { readIndex: () => ({ instance, atoms, parserVersion: 'archive-v1' }) };
  const input = { projectId: 'demo', from: point(instance, 'a'), to: point(instance, 'b') };
  assert.ok(Math.abs(measure(storage, input).payload.value - 13) <= mathTolerance);
  for (const invalid of [undefined, [1, 2], [1, 2, NaN]]) {
    atoms[1].xyz = invalid;
    assert.throws(() => measure(storage, input), { code: 'UNRESOLVED_SELECTION', missing: ['to.xyz'] });
  }
});

async function endpoints(core, projectId, operatorId) {
  const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
  const { uploadId } = core.uploads.stage({ projectId, bytes });
  const imported = await core.operations.invoke('structure.import', {
    projectId, uploadId, format: 'mmCIF', name: '1HHO', assemblyId: '1', operatorId,
  }, { idempotencyKey: operatorId });
  const ref = imported.receipt.resultRefs[0];
  const { assets, payload } = core.artifacts.get({ projectId, ref });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  return ['2240', '2285'].map(record => point(payload.instance, atoms.find(a => a.atomRecordId === record).objectId, payload.parserVersion));
}

test('saved endpoints survive restart, replay and rejected cross-frame measurements', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'ai4s-measure-'));
  let identity = currentIdentity();
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  let core = await open();
  try {
    const { projectId } = core.projects.create({ name: 'Demo' }, { idempotencyKey: 'project' });
    const anchors = await endpoints(core, projectId, '1');
    const [copy] = await endpoints(core, projectId, '2');
    const [from, to] = anchors.map((anchor, i) => core.selections.save({
      projectId, name: 'Point ' + i, anchor,
    }, { idempotencyKey: 'point-' + i }).ref);
    const input = { projectId, name: 'HEM FE distance', from, to };
    const options = { idempotencyKey: 'distance' };
    const result = core.operations.invoke('measurement.create', input, options);
    const { ref, ...payload } = result.output;
    assert.deepEqual(result.receipt.resultRefs, [ref]);
    assert.deepEqual([payload.from, payload.to], anchors);
    assert.equal(payload.frameId, anchors[0].instance.frameId);
    assert.equal(payload.unit, 'angstrom');
    assert.equal(payload.algorithmVersion, 'euclidean-3d-v1');
    assert.ok(Math.abs(payload.value - gemmiDistance) <= archiveTolerance);
    console.log(ref, payload.value, payload.unit, payload.frameId, payload.algorithmVersion);
    await core.close();
    core = await open();
    assert.deepEqual(core.measurements.create(input, options), result.output);
    const artifact = core.artifacts.get({ projectId, ref });
    assert.deepEqual(artifact.payload, payload);
    assert.deepEqual(artifact.sources, [from, to]);
    assert.deepEqual(artifact.provenance.inputs, [from, to]);
    assert.equal(artifact.provenance.engineVersion, packageInfo.version);
    const bad = to => core.measurements.create({ ...input, to }, { idempotencyKey: 'bad' });
    assert.throws(() => bad(copy), { code: 'FRAME_MISMATCH' });
    console.log('FRAME_MISMATCH', payload.frameId, copy.instance.frameId);
    assert.throws(() => bad({ ...to, revision: 2 }), { code: 'NOT_FOUND' });
    assert.throws(() => bad({ ...anchors[0], objectIds: anchors.flatMap(a => a.objectIds) }), { code: 'AMBIGUOUS_MAPPING' });
    assert.throws(() => bad({ ...anchors[0], granularity: 'chain' }), { code: 'AMBIGUOUS_MAPPING' });
    assert.equal(core.events.read({ projectId, after: result.receipt.eventSequence }).events.length, 0);
    for (const permission of ['artifact:read', 'artifact:write']) {
      identity = { actorId: 'local', can: p => ['project:read', 'operation:read', permission].includes(p) };
      assert.ok(!core.operations.list({ projectId }).operations.some(item => item.id === 'measurement.create'));
      assert.throws(() => core.measurements.create(input, options), { code: 'PERMISSION_DENIED' });
    }
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true, maxRetries: 3 });
  }
});
