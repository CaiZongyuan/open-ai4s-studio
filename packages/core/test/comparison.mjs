import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { mountService } from '../../../apps/server/dist/index.js';

const key = idempotencyKey => ({ idempotencyKey });
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const identityMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

async function load(core, projectId, name, format, records) {
  const bytes = readFileSync(new URL('../../../examples/fixtures/data/' + name, import.meta.url));
  const upload = core.uploads.stage({ projectId, bytes });
  const result = await core.operations.invoke('structure.import', { projectId, name, format, ...upload }, key(name));
  const [ref] = result.receipt.resultRefs;
  const { payload, assets } = core.artifacts.get({ projectId, ref });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const ids = records.map(record => atoms.find(atom => atom.atomRecordId === record).objectId);
  return { ref, frame: payload.instance.frameId, ids, digest: sha256(bytes) };
}

test('two archive representations retain explicit correspondences, immutable sources and display-only fallback', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'comparison-'));
  const owner = { actorId: 'reviewer', can: () => true };
  let identity = owner;
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  let core = await open();
  try {
    const { projectId } = core.projects.create({ name: 'Archive' }, key('project'));
    // Frozen record pairs from #15. The same archival object uses different serial numbers.
    const left = await load(core, projectId, '1HHO.cif', 'mmCIF', ['2240', '2285']);
    const right = await load(core, projectId, '1HHO.pdb', 'PDB', ['2242', '2287']);
    const pairs = left.ids.map((rowId, i) => ({ rowId, objectId: right.ids[i] }));
    const transform = { direction: 'from-to', unit: 'angstrom', fromFrame: left.frame,
      toFrame: right.frame, matrix: identityMatrix };
    const input = { projectId, name: 'Display comparison', from: left.ref, to: right.ref, objectIds: left.ids,
      source: 'wwPDB 1HHO', method: 'supplied display record', version: '1', pairs, transform };
    const result = core.operations.invoke('comparison.create', input, key('fixed'));
    const query = { projectId, ref: result.output.ref, from: left.ref, to: right.ref };
    const record = core.comparisons.inspect(query);
    assert.deepEqual(record.coverage, { matched: 2, total: 2, missing: 0, ambiguous: 0 });
    assert.deepEqual(record.rows, pairs.map(pair => ({ ...pair, status: 'unique' })));
    assert.deepEqual(record.transform, transform);
    assert.equal(record.mode, 'overlay');
    assert.deepEqual([record.fromDigest, record.toDigest], [left.digest, right.digest]);
    const gap = core.comparisons.create({ ...input, pairs: [] }, key('gap'));
    const collision = core.comparisons.create({ ...input, pairs: pairs.map(p => ({ ...p, objectId: right.ids[0] })) }, key('duplicate'));
    assert.throws(() => core.comparisons.create({ ...input, objectIds: right.ids }, key('range')), { code: 'UNRESOLVED_SELECTION' });
    for (const [reason, change] of [
      ['missing-transform', undefined], ['unknown-direction', { ...transform, direction: 'unknown' }],
      ['frame-mismatch', { ...transform, fromFrame: right.frame }], ['unit-mismatch', { ...transform, unit: 'unknown' }],
      ['invalid-matrix', { ...transform, matrix: identityMatrix.with(15, 0) }],
      ['invalid-matrix', { ...transform, matrix: identityMatrix.with(0, 0) }],
    ]) {
      const created = core.comparisons.create({ ...input, transform: change }, key(JSON.stringify(change) ?? reason));
      const view = core.comparisons.inspect({ projectId, ...created });
      assert.equal(view.mode, 'side-by-side');
      assert.ok(view.reasons.includes(reason));
    }
    // Synthetic display point only. Row-major matrix with translation (2, -3, 5).
    const matrix = identityMatrix.with(3, 2).with(7, -3).with(11, 5);
    const synthetic = core.comparisons.create({ ...input, source: 'synthetic display test',
      transform: { ...transform, matrix } }, key('synthetic'));
    const saved = core.comparisons.inspect({ projectId, ...synthetic }).transform.matrix;
    const point = [1, 2, 3, 1];
    [3, -1, 8].forEach((expected, row) => {
      const value = point.reduce((sum, p, col) => sum + p * saved[row * 4 + col], 0);
      assert.ok(Math.abs(value - expected) <= 1e-5);
    });
    await core.close();
    core = await open();
    const service = await mountService({ core, discoveryDir: join(workspace, 'services') });
    async function invoke(id, input, idempotencyKey) {
      const response = await fetch(service.url + '/v1/operations/' + id, {
        method: 'POST', headers: { authorization: 'Bearer ' + service.token,
          'x-ai4s-protocol': '1', 'x-ai4s-workspace': service.workspaceId },
        body: JSON.stringify({ input, idempotencyKey, version: '1.0.0' }), signal: AbortSignal.timeout(5000),
      });
      return response.json();
    }
    assert.deepEqual(await invoke('comparison.create', input, 'fixed'), result);
    assert.deepEqual((await invoke('comparison.inspect', query)).output, record);
    for (const [handle, field] of [[gap, 'missing'], [collision, 'ambiguous']]) {
      const scoped = { projectId, ...handle };
      const view = (await invoke('comparison.inspect', scoped)).output;
      assert.deepEqual(view, core.comparisons.inspect(scoped));
      assert.equal(view.mode, 'side-by-side');
      assert.equal(view.coverage[field], 2);
      assert.equal(view.coverage.matched, 0);
      console.log(view.mode, view.reasons, view.coverage);
    }
    const changed = core.comparisons.inspect({ ...query, to: { ...right.ref, revision: 2 } });
    assert.equal(changed.mode, 'side-by-side');
    assert.deepEqual(changed.to, right.ref);
    assert.deepEqual(core.comparisons.inspect(query), record);
    for (const endpoint of [left, right]) {
      const doc = core.artifacts.get({ projectId, ref: endpoint.ref });
      const raw = core.assets.read({ projectId, assetId: doc.assets[0].assetId });
      assert.equal(sha256(Buffer.from(raw.base64, 'base64')), endpoint.digest);
    }
    const fixed = { projectId, ref: query.ref };
    const observation = { projectId, refs: [query.ref] };
    for (const restricted of [left.ref, right.ref, query.ref]) {
      identity = { actorId: owner.actorId, can: (permission, scope, ref) => ref?.id !== restricted.id };
      assert.throws(() => core.comparisons.inspect(query), { code: 'PERMISSION_DENIED' });
      assert.throws(() => core.artifacts.get(fixed), { code: 'PERMISSION_DENIED' });
      for (const [id, request] of [['comparison.inspect', query], ['artifact.get', fixed]]) {
        const response = await invoke(id, request);
        assert.equal(response.error.code, 'PERMISSION_DENIED');
        assert.ok(!JSON.stringify(response).includes(restricted.id));
      }
      const bundle = await core.observations.bundle(observation);
      assert.deepEqual((await invoke('observation.bundle', observation)).output.items, bundle.items);
      assert.equal(bundle.items[0].status, 'denied');
      assert.deepEqual(bundle.items[0].evidence, []);
      assert.equal(bundle.items[0].artifact, undefined);
      assert.ok(!JSON.stringify(bundle).includes(restricted.id));
    }
    identity = owner;
    assert.deepEqual(core.artifacts.get(fixed).payload, record);
    console.log(record.mode, record.source, record.version, record.coverage, record.transform, left.digest, right.digest);
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true });
  }
});
