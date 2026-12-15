import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { mountService } from '../../../apps/server/dist/index.js';
import archive from '../../../fixtures/manifest.json' with { type: 'json' };

const key = idempotencyKey => ({ idempotencyKey });
const hash = data => createHash('sha256').update(data).digest('hex');
function describe(bytes, mediaType) {
  const sha256 = hash(bytes);
  return { sha256, assetId: sha256, byteLength: bytes.length, mediaType };
}

test('read pinned external results after restart through Library and HTTP', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'results-'));
  const owner = { actorId: 'editor', can: () => true };
  let identity = owner;
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  let core = await open();
  try {
    const { projectId } = core.projects.create({ name: 'Records' }, key('p'));
    const stage = bytes => core.uploads.stage({ projectId, bytes }).uploadId;
    const raw = readFileSync(new URL('../../../fixtures/data/1HHO.cif', import.meta.url));
    const imported = await core.operations.invoke('structure.import', {
      projectId, name: 'Archive', format: 'mmCIF', uploadId: stage(raw),
    }, key('structure'));
    const [structure] = imported.receipt.resultRefs;
    const doc = core.artifacts.get({ projectId, ref: structure });
    const index = core.assets.read({ projectId, assetId: doc.assets[1].assetId });
    const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
    const file = JSON.stringify({ kind: 'sequence', source: 'Display test', version: '1', accession: '1HHO',
      numbering: 'display', rows: ['x', 'y'].map(rowId => ({ rowId, label: rowId, number: rowId })) });
    const { mapping } = core.sequences.import({ projectId, structure, name: 'Test', file, sha256: hash(file),
      method: 'supplied', pairs: ['x','y','y'].map((rowId, i) => ({ rowId, objectId: atoms[i].objectId })),
    }, key('map'));
    const original = archive.entries['1HHO'];
    const table = Buffer.from(JSON.stringify([{ rowId: 'entry', values: {
      resolution: original.results[0].value, work: original.results[1].value, tokens: '002.10',
    } }], null, 2));
    const extras = Buffer.from(['x', 'y', 'absent'].map(targetRowId => JSON.stringify({
      rowId: 'display-' + targetRowId, targetRowId, values: { marker: targetRowId },
    })).join('\n'));
    const files = [describe(table, 'application/json'), describe(extras, 'application/x-ndjson')];
    const manifest = {
      schemaVersion: 1, sourceKind: 'database', title: '1HHO entry with display test rows', inputs: [structure],
      files, mapping, producer: { name: 'Archive example', version: original.revision, externalRunId: 'sample-1' },
      sourceUri: archive.files[0].source, methodReference: 'archive fields', limitations: ['Entry-wide values only'],
      metrics: [{ key: 'resolution', label: 'Resolution', definition: original.results[0].field, unit: 'Å',
        direction: 'none', uncertainty: 'unknown' }, { key: 'work', label: 'R', definition: original.results[1].field, unit: '1' }],
    };
    const input = { projectId, manifest, uploadIds: [stage(table), stage(extras)] };
    const before = core.events.read({ projectId, after: 0 });
    const broken = Buffer.from('invalid json');
    assert.throws(() => core.results.import({ ...input, uploadIds: [input.uploadIds[0], stage(broken)] }, key('broken')),
      { code: 'INVALID_INPUT', missing: ['manifest.files.1'] });
    assert.throws(() => core.results.import({ ...input, uploadIds: [input.uploadIds[0], stage(broken)],
      manifest: { ...manifest, files: [files[0], describe(broken, 'application/json')] } }, key('broken')),
    { code: 'INVALID_INPUT' });
    assert.throws(() => core.results.import({ ...input, manifest: { ...manifest, inputs: [{ ...structure, revision: 2 }] } },
      key('stale')), { code: 'NOT_FOUND' });
    assert.deepEqual(core.events.read({ projectId, after: 0 }), before);
    assert.deepEqual(core.artifacts.list({ projectId, kind: 'result' }).refs, []);
    const saved = core.operations.invoke('result.import', input, key('result'));
    assert.deepEqual(saved.receipt.warnings, ['UNLINKED_ROWS', 'UNKNOWN_FIELDS']);
    const query = { projectId, ref: saved.output.ref };
    const payload = core.results.inspect(query);
    assert.deepEqual(payload.manifest, manifest);
    assert.equal(payload.rows[0].values.tokens, '002.10');
    assert.equal(payload.fields.find(field => field.key === 'tokens').semantics, 'unknown');
    assert.deepEqual(payload.rows.map(row => row.link.status), ['missing', 'unique', 'ambiguous', 'missing']);
    assert.equal(payload.rows[1].link.objectId, atoms[0].objectId);
    assert.equal(payload.rows[2].link.reason, 'multiple-pairs');
    assert.equal(payload.rows[3].link.reason, 'unknown-target');
    assert.deepEqual(core.artifacts.get(query).provenance.inputs, [structure, mapping]);
    console.log(saved.output.ref, payload.fields, payload.rows.map(row => [row.rowId, row.link]), saved.receipt);
    await core.close();
    core = await open();
    const service = await mountService({ core, discoveryDir: join(workspace, 'services') });
    const headers = { authorization: 'Bearer ' + service.token, 'x-ai4s-workspace': service.workspaceId, 'x-ai4s-protocol': '1' };
    const post = async (path, body) => (await fetch(service.url + '/v1/' + path, {
      method: 'POST', headers, body, signal: AbortSignal.timeout(5000),
    })).json();
    const invoke = (id, input, idempotencyKey) => post('operations/' + id, JSON.stringify({ version: '1.0.0', input, idempotencyKey }));
    assert.deepEqual(await invoke('result.import', input, 'result'), saved);
    assert.deepEqual((await invoke('result.inspect', query)).output, payload);
    for (const [i, bytes] of [table, extras].entries()) {
      const { output } = await invoke('asset.read', { projectId, assetId: files[i].assetId });
      assert.deepEqual(Buffer.from(output.base64, 'base64'), bytes);
    }
    for (const sourceKind of ['experimental', 'computational', 'literature', 'human-annotation', 'unknown']) {
      const { uploadId } = await post('uploads?projectId=' + projectId, table);
      const other = await invoke('result.import', { projectId, uploadIds: [uploadId],
        manifest: { ...manifest, title: 'Source class fixture', files: [files[0]], sourceKind, mapping: undefined } }, sourceKind);
      assert.equal(core.results.inspect({ projectId, ref: other.output.ref }).manifest.sourceKind, sourceKind);
      console.log(sourceKind, other.output.ref);
    }
    identity = { actorId: owner.actorId, can: (permission, scope, ref) => ref?.id !== structure.id };
    for (const id of ['result.inspect', 'artifact.get']) {
      assert.equal((await invoke(id, query)).error.code, 'PERMISSION_DENIED');
    }
    assert.equal((await invoke('result.import', input, 'result')).error.code, 'PERMISSION_DENIED');
    assert.equal((await invoke('asset.read', { projectId, assetId: files[1].assetId })).error.code, 'PERMISSION_DENIED');
    assert.equal((await core.observations.bundle({ projectId, refs: [query.ref] })).items[0].status, 'denied');
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true });
  }
});
