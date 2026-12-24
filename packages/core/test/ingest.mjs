import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCore } from '@open-ai4s/core';
import { context, currentIdentity, sample } from './sample.mjs';
import manifest from '../../../examples/fixtures/manifest.json' with { type: 'json' };

const bytesOf = name => readFileSync(new URL('../../../examples/fixtures/data/' + name, import.meta.url));

function makeWorkspace(t) {
  const workspace = mkdtempSync(join(tmpdir(), 'ai4s-ingest-'));
  t.after(() => rmSync(workspace, { recursive: true, force: true, maxRetries: 3 }));
  return workspace;
}

function read(core, projectId, asset) {
  const result = core.assets.read({ projectId, assetId: asset.assetId });
  assert.deepEqual(result.asset, asset);
  return Buffer.from(result.base64, 'base64');
}

test('raw imports cannot publish caller-supplied structure metadata', async t => {
  const core = await createCore({ workspace: makeWorkspace(t), currentIdentity });
  try {
    const { projectId } = context;
    core.store.createProject(context, 'Raw');
    const raw = await sample('legacy', '1HHO.cif');
    const { instance, atoms } = JSON.parse(raw.index.bytes);
    assert.equal(atoms.length, 2396);
    const details = {
      requestDigest: '0'.repeat(64),
      payload: { instance, atomCount: 1, format: 'mmCIF', parserVersion: 'archive-v1', indexVersion: '1' },
    };
    assert.throws(() => core.store.commitImport(context, { ...raw, details }), { code: 'INVALID_INPUT' });
    assert.deepEqual(core.store.listArtifacts(projectId), []);
    const saved = core.store.commitImport(context, raw);
    assert.equal(core.store.readArtifact(projectId, saved.resultRefs[0]).details, undefined);
    assert.deepEqual(core.artifacts.list({ projectId }), { refs: [] });
  } finally {
    await core.close();
  }
});

test('frozen sources, normalized index, receipts and assembly instances survive restart', async t => {
  const workspace = makeWorkspace(t);
  const core = await createCore({ workspace, currentIdentity });
  const { projectId } = core.projects.create({ name: 'Samples' }, { idempotencyKey: 'project' });
  const records = [];
  try {
    for (const file of manifest.files) {
      const bytes = bytesOf(file.name);
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      bytes.fill(0);
      const input = { projectId, uploadId, name: file.name, format: file.format };
      const options = { idempotencyKey: file.name };
      const result = await core.operations.invoke('structure.import', input, options);
      const ref = result.receipt.resultRefs[0];
      const artifact = core.artifacts.get({ projectId, ref });
      assert.equal(artifact.assets[0].sha256, file.sha256);
      assert.equal(artifact.provenance.parametersHash, result.receipt.requestDigest);
      assert.equal(artifact.payload.parserVersion, 'structure-v2');
      assert.equal(artifact.payload.atomCount, manifest.entries[file.accession].atomSites);
      assert.deepEqual(artifact.payload.instance.structure, ref);
      assert.equal(artifact.payload.instance.unit, 'angstrom');
      records.push({ input, result, artifact, options, ref });
    }
    const ids = [];
    for (const operatorId of ['1', '2']) {
      const { uploadId } = core.uploads.stage({ projectId, bytes: bytesOf('1HHO.cif') });
      const result = await core.operations.invoke('structure.import', {
        projectId, uploadId, format: 'mmCIF', name: '1HHO', assemblyId: '1', operatorId,
      }, { idempotencyKey: 'operator-' + operatorId });
      const artifact = core.artifacts.get({ projectId, ref: result.receipt.resultRefs[0] });
      const index = JSON.parse(read(core, projectId, artifact.assets[1]));
      assert.equal(index.instance.operatorId, operatorId);
      const iron = index.atoms.find(atom => atom.atomRecordId === '2240');
      assert.deepEqual([iron.authAsymId, iron.authSeqId, iron.authAtomId], ['A', '143', 'FE']);
      ids.push(iron.objectId);
    }
    assert.notEqual(ids[0], ids[1]);
  } finally {
    await core.close();
  }
  const reopened = await createCore({ workspace, currentIdentity });
  try {
    for (const { input, options, result, artifact, ref } of records) {
      assert.deepEqual(await reopened.operations.invoke('structure.import', input, options), result);
      assert.deepEqual(reopened.operations.call('artifact.get', { projectId, ref }), artifact);
      assert.deepEqual(reopened.structures.inspect({ projectId, ref }), artifact.payload);
      assert.deepEqual(read(reopened, projectId, artifact.assets[0]), bytesOf(input.name));
      const index = JSON.parse(read(reopened, projectId, artifact.assets[1]));
      assert.deepEqual(index.instance, artifact.payload.instance);
      assert.equal(new Set(index.atoms.map(atom => atom.objectId)).size, artifact.payload.atomCount);
      if (process.env.AI4S_REFERENCE_FILE) {
        const expected = readFileSync(process.env.AI4S_REFERENCE_FILE, 'utf8').trim().split('\n')
          .map(line => JSON.parse(line)).filter(([name]) => name === input.name).map(row => JSON.stringify(row));
        const actual = index.atoms.map(atom => JSON.stringify([
          input.name, atom.authAsymId, atom.authSeqId + (atom.insertionCode ?? ''),
          atom.authCompId, atom.authAtomId, atom.altLoc ?? '', ...atom.xyz,
        ]));
        assert.deepEqual(actual.sort(), expected.sort());
        console.log('Independent reference matched', input.name, actual.length);
      }
      console.log(input.name, ref, artifact.payload, 'receipt', result.receipt.receiptId);
    }
    assert.equal(reopened.artifacts.list({ projectId, kind: 'structure' }).refs.length, 5);
  } finally {
    await reopened.close();
  }
});

test('reject damaged inputs and cross-project uploads without publishing a revision', async t => {
  let identity = currentIdentity();
  const core = await createCore({ workspace: makeWorkspace(t), currentIdentity: () => identity });
  try {
    const { projectId } = core.projects.create({ name: 'Alpha' }, { idempotencyKey: 'A' });
    const other = core.projects.create({ name: 'Other' }, { idempotencyKey: 'B' });
    const stage = bytes => core.uploads.stage({ projectId, bytes });
    assert.throws(() => stage(new Uint8Array()), { code: 'INVALID_INPUT', missing: ['bytes'] });
    const input = { projectId, name: 'Input', format: 'mmCIF', ...stage(bytesOf('1HHO.cif')) };
    const options = { idempotencyKey: 'one' };
    for (const [change, code, field] of [
      [stage(bytesOf('1HHO.cif').subarray(1)), 'INVALID_INPUT', 'source'],
      [{ ...stage(bytesOf('1HHO.cif').subarray(1)), parserVersion: 'archive-v1' }, 'UNSUPPORTED_FORMAT', 'sha256'],
      [{ format: 'xyz' }, 'UNSUPPORTED_FORMAT', 'format'],
      [{ format: 'PDB' }, 'UNSUPPORTED_FORMAT', 'format'],
      [{ assemblyId: '2' }, 'UNSUPPORTED_ASSEMBLY', 'assemblyId'],
      [{ assemblyId: '1' }, 'UNSUPPORTED_ASSEMBLY', 'operatorId'],
      [{ projectId: other.projectId }, 'NOT_FOUND', 'uploadId'],
    ]) {
      await assert.rejects(async () => core.structures.import({ ...input, ...change }, options), { code, missing: [field] });
      console.log('Rejected', code, field);
    }
    const pending = core.structures.import(input, options);
    identity = { actorId: 'local', can: () => false };
    await assert.rejects(pending, { code: 'PERMISSION_DENIED' });
    identity = currentIdentity();
    assert.deepEqual(core.artifacts.list({ projectId }), { refs: [] });
    assert.equal(core.events.read({ projectId, after: 0 }).events.length, 1);
    assert.deepEqual(core.projects.inspect({ projectId: other.projectId }), other);
  } finally {
    await core.close();
  }
});
