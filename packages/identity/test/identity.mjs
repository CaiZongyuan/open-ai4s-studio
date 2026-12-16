import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadStructure } from '@open-ai4s/identity';

const options = { structure: { id: 'archive', revision: 1 }, format: 'mmCIF' };
const data = new URL('../../../examples/fixtures/data/', import.meta.url);
const hho = await readFile(new URL('1HHO.cif', data));
const assembly = { ...options, assemblyId: '1', operatorId: '1' };

test('two reloads preserve every source record and JSON anchor', async () => {
  for (const name of ['1HHO.cif', '1HHO.pdb', '1AKE.cif']) {
    const format = name.endsWith('.pdb') ? 'PDB' : 'mmCIF';
    const load = async () => loadStructure(await readFile(new URL(name, data)), { ...options, format });
    const first = await load();
    const second = await load();
    assert.equal(first.atoms.length, name === '1AKE.cif' ? 3816 : 2396);
    const saved = first.anchor(first.atoms.map(atom => atom.objectId), 'atom');
    assert.deepEqual(second.resolve(JSON.parse(JSON.stringify(saved))), first.atoms);
    if (format === 'PDB') assert.equal(first.atoms[0].labelAsymId, undefined);
  }
});

test('archive-v1 frozen anchor, nonpolymer without labelSeqId, and two operators', async () => {
  const one = await loadStructure(hho, assembly);
  const two = await loadStructure(hho, { ...assembly, operatorId: '2' });
  const old = {
    kind: 'molecular-object', parserVersion: 'archive-v1', granularity: 'atom',
    instance: {
      structure: { id: 'archive', revision: 1 }, modelId: '1', assemblyId: '1', operatorId: '1',
      instanceId: 'assembly:1/operator:1', unit: 'angstrom',
      sha256: '4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434',
      frameId: 'source:0ddb5dab5a2cfb6c922a9978655da28c79ac58b73caff5482af5b266ccdfb5a7',
    },
    objectIds: ['0ddb5dab5a2cfb6c922a9978655da28c79ac58b73caff5482af5b266ccdfb5a7.2240'],
  };
  const [atom] = one.resolve(old);
  assert.equal(atom.labelSeqId, undefined);
  assert.deepEqual([atom.labelAsymId, atom.authAsymId, atom.authSeqId, atom.authAtomId], ['D', 'A', '143', 'FE']);
  const replica = two.findAtom({ atomRecordId: '2240' });
  assert.notEqual(replica.objectId, atom.objectId);
  for (const index of [one, two]) {
    console.log(index.instance.instanceId, 'HEM A 143 FE', index.findAtom({ atomRecordId: '2240' }).objectId);
  }
  assert.throws(() => two.resolve(old), { code: 'INSTANCE_MISMATCH' });
  assert.throws(() => two.anchor(old.objectIds, 'atom'), { code: 'OBJECT_NOT_FOUND' });
  assert.throws(() => one.resolve({ ...old, parserVersion: 'other' }), { code: 'UNSUPPORTED_VERSION' });
  const revised = await loadStructure(hho, { ...assembly, structure: { id: 'archive', revision: 2 } });
  assert.throws(() => revised.resolve(old), { code: 'INSTANCE_MISMATCH' });
  assert.throws(() => one.anchor([atom.objectId, atom.objectId], 'chain'), { code: 'INVALID_OBJECT_SET' });
});

test('missing and ambiguous author identifiers and alternate sites', async () => {
  const index = await loadStructure(await readFile(new URL('1AKE.cif', data)), options);
  const lookup = { authAsymId: 'A', authSeqId: '167', authAtomId: 'CD' };
  assert.throws(() => index.findAtom(lookup), { code: 'AMBIGUOUS_OBJECT' });
  assert.equal(index.findAtom({ ...lookup, altLoc: 'B' }).atomRecordId, '1289');
  assert.throws(() => index.findAtom({ ...lookup, altLoc: 'Z' }), { code: 'OBJECT_NOT_FOUND' });
  assert.throws(() => index.findAtom({ authSeqId: '215', authAtomId: 'PA' }), { code: 'AMBIGUOUS_OBJECT' });
});

test('unknown input, model and assembly fail explicitly', async () => {
  for (const [override, code] of [
    [{ format: 'xyz' }, 'UNSUPPORTED_FORMAT'],
    [{ format: 'PDB' }, 'FORMAT_MISMATCH'],
    [{ modelId: '2' }, 'UNSUPPORTED_MODEL'],
    [{ assemblyId: '2' }, 'UNSUPPORTED_ASSEMBLY'],
    [{ assemblyId: '1' }, 'AMBIGUOUS_OPERATOR'],
    [{ assemblyId: '1', operatorId: '3' }, 'UNSUPPORTED_OPERATOR'],
  ]) {
    await assert.rejects(loadStructure(hho, { ...options, ...override }), { code });
  }
  await assert.rejects(loadStructure(hho.subarray(1), options), { code: 'UNSUPPORTED_SOURCE' });
  await assert.rejects(loadStructure(new Uint8Array(), options), { code: 'EMPTY_INPUT' });
});
