import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadStructure } from '@open-ai4s/identity';

const fixtures = new URL('../../../examples/fixtures/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', fixtures), 'utf8'));
const reference = await readFile(process.argv[2], 'utf8');
const rows = reference.trim().split('\n').map(line => JSON.parse(line));
for (const file of manifest.files) {
  const expected = rows.filter(([name]) => name === file.name).map(row => JSON.stringify(row)).sort();
  for (let run = 1; run <= 2; run++) {
    const bytes = await readFile(new URL('data/' + file.name, fixtures));
    const index = await loadStructure(bytes, { structure: { id: file.name, revision: 1 }, format: file.format });
    assert.equal(index.instance.sha256, file.sha256);
    assert.equal(index.instance.unit, 'angstrom');
    const actual = index.atoms.map(atom => JSON.stringify([
      file.name, atom.authAsymId, atom.authSeqId + (atom.insertionCode ?? ''),
      atom.authCompId, atom.authAtomId, atom.altLoc ?? '', ...atom.xyz,
    ])).sort();
    assert.deepEqual(actual, expected);
    console.log(file.name, 'load', run, actual.length, 'Gemmi keys and coordinates match');
  }
}
