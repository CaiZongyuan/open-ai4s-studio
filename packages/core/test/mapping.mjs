import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCore } from '@open-ai4s/core';
import { mountService } from '../../../apps/server/dist/index.js';

const hash = file => createHash('sha256').update(file).digest('hex');
const key = idempotencyKey => ({ idempotencyKey });

test('explicit display links give identical results in Library and HTTP after restart', async () => {
  const workspace = mkdtempSync(join(tmpdir(), 'mapping-'));
  const owner = { actorId: 'editor', can: () => true };
  let identity = owner;
  const open = () => createCore({ workspace, currentIdentity: () => identity });
  let core = await open();
  try {
    const { projectId } = core.projects.create({ name: 'Archive' }, key('archive'));
    const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
    const upload = core.uploads.stage({ projectId, bytes });
    const imported = await core.operations.invoke('structure.import', {
      projectId, ...upload, format: 'mmCIF', name: '1HHO',
    }, key('input'));
    const [structure] = imported.receipt.resultRefs;
    const archive = core.artifacts.get({ projectId, ref: structure });
    const index = core.assets.read({ projectId, assetId: archive.assets[1].assetId });
    const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
    const records = new Map(atoms.map(atom => [atom.atomRecordId, atom.objectId]));
    const examples = [];
    for (const kind of ['sequence', 'chemical']) {
      const primary = kind === 'sequence' ? '1' : '2240';
      const rows = ['source', 'gap', 'both', 'also', 'multi', 'gone', 'dup', 'dup'].map((rowId, i) => ({
        rowId, number: i === 1 ? primary : String(100 + i), label: 'Display ' + rowId,
        ...(kind === 'sequence' ? { chain: 'A' } : { conformer: 'deposited', stereo: 'unknown', position: [i, 0] }),
      }));
      const details = kind === 'sequence' ? { features: [{ rowId: 'source', label: 'display marker' }] }
        : { edges: [{ from: 'source', to: 'gap', label: 'display link' }] };
      const file = JSON.stringify({ kind, accession: '1HHO', source: 'synthetic display example over wwPDB 1HHO.cif',
        version: '2.3', numbering: 'external display row', rows, ...details }, null, 2);
      const pairs = [
        { rowId: 'source', objectId: records.get(primary) },
        { rowId: 'both', objectId: records.get('2') }, { rowId: 'also', objectId: records.get('2') },
        { rowId: 'multi', objectId: records.get('3') }, { rowId: 'multi', objectId: records.get('4') },
        { rowId: 'gone', objectId: 'absent' }, { rowId: 'dup', objectId: records.get('5') },
      ];
      const input = { projectId, name: kind, file, sha256: hash(file), structure, method: 'supplied links', pairs };
      const id = kind + '.import';
      const result = core.operations.invoke(id, input, key(kind));
      const { ref, mapping } = result.output;
      assert.deepEqual(result.receipt.resultRefs, [ref, mapping]);
      const query = { projectId, ref: mapping, from: ref, to: structure };
      const map = core.mappings.inspect(query);
      assert.deepEqual(map.coverage, { matched: 1, total: 8 });
      assert.deepEqual(map.rows[0], { status: 'unique', ...pairs[0] });
      assert.deepEqual(map.rows.slice(1).map(row => row.reason), [
        'no-pair', 'reverse-collision', 'reverse-collision', 'multiple-pairs', 'unknown-object', 'duplicate-row', 'duplicate-row',
      ]);
      assert.ok(map.rows.slice(1).every(row => !('objectId' in row)));
      for (const side of ['from', 'to']) {
        assert.throws(() => core.mappings.inspect({ ...query, [side]: { ...query[side], revision: 2 } }),
          { code: 'REVISION_CONFLICT', missing: [side] });
      }
      assert.throws(() => core.operations.call(id, { ...input, file: file + ' ' }, key('bad')), { code: 'INVALID_INPUT' });
      assert.throws(() => core.operations.call(id, { ...input, pairs: [] }, key(kind)), { code: 'INVALID_INPUT' });
      console.log(kind, ref, mapping, map.coverage, map.rows);
      examples.push({ id, kind, input, query, result, map });
    }
    await core.close();
    core = await open();
    const service = await mountService({ core, discoveryDir: join(workspace, 'services') });
    const invoke = async (id, input, idempotencyKey) => {
      const response = await fetch(service.url + '/v1/operations/' + id, {
        method: 'POST', headers: { authorization: 'Bearer ' + service.token,
          'x-ai4s-protocol': '1', 'x-ai4s-workspace': service.workspaceId },
        body: JSON.stringify({ input, idempotencyKey, version: '1.0.0' }), signal: AbortSignal.timeout(5000),
      });
      return response.json();
    };
    for (const { id, kind, input, query, result, map } of examples) {
      assert.deepEqual(await invoke(id, input, kind), result);
      assert.deepEqual((await invoke('mapping.inspect', query)).output, map);
      const raw = core.artifacts.get({ projectId, ref: query.from });
      const asset = core.assets.read({ projectId, assetId: raw.assets[0].assetId });
      assert.equal(Buffer.from(asset.base64, 'base64').toString(), input.file);
      assert.deepEqual(raw.payload, JSON.parse(input.file));
      assert.deepEqual(core.artifacts.get({ projectId, ref: query.ref }).sources, [query.from, query.to]);
      const fresh = await invoke(id, { ...input, pairs: [] }, 'independent-' + kind);
      const noLinks = core.mappings.inspect({ projectId, ref: fresh.output.mapping });
      assert.equal(noLinks.coverage.matched, 0);
      assert.equal(noLinks.rows[1].reason, 'no-pair');
      identity = { actorId: owner.actorId, can: (permission, scope, ref) =>
        permission !== 'artifact:write' && ref?.id !== query.to.id };
      assert.equal((await invoke('mapping.inspect', query)).error.code, 'PERMISSION_DENIED');
      assert.equal((await invoke('artifact.get', { projectId, ref: query.ref })).error.code, 'PERMISSION_DENIED');
      const bundle = await core.observations.bundle({ projectId, refs: [query.ref] });
      assert.equal(bundle.items[0].status, 'denied');
      assert.ok(!JSON.stringify(bundle).includes(query.to.id));
      assert.equal((await invoke(id, input, kind)).error.code, 'PERMISSION_DENIED');
      identity = owner;
    }
    assert.equal(core.artifacts.list({ projectId, kind: 'mapping' }).refs.length, 4);
    console.log('HTTP replay and original files matched. Endpoint and write permissions rechecked.');
  } finally {
    await core.close();
    rmSync(workspace, { recursive: true, force: true });
  }
});
