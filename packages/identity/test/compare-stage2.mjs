import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { STRUCTURE_V2, loadStructure } from '@open-ai4s/identity';

const args = process.argv.slice(2);
const referencePath = args[0];
if (!referencePath) {
  throw new Error('Usage: node packages/identity/test/compare-stage2.mjs <reference.jsonl> [--benchmark-dir <dir>]');
}
const benchFlag = args.indexOf('--benchmark-dir');
const benchmarkDir = benchFlag >= 0 ? args[benchFlag + 1] : undefined;

const stage2Root = new URL('../../../examples/fixtures/stage2/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', stage2Root), 'utf8'));

// Index Gemmi oracle rows by fileName -> sorted canonical JSON lines
const oracleByFile = new Map();
const referenceText = await readFile(referencePath, 'utf8');
let totalOracleRows = 0;
for (const rawLine of referenceText.split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line) continue;
  totalOracleRows++;
  const row = JSON.parse(line);
  const fileName = row[0];
  let list = oracleByFile.get(fileName);
  if (!list) {
    list = [];
    oracleByFile.set(fileName, list);
  }
  list.push(JSON.stringify(row));
}
for (const list of oracleByFile.values()) list.sort();

const targets = manifest.files.filter(file => {
  if (file.format === 'PAE-JSON') return false;
  if (file.tier === 'bundled') return true;
  if (file.tier === 'benchmark-fetch' && benchmarkDir) return true;
  return false;
});

let verifiedRows = 0;
const timings = [];

for (const file of targets) {
  const expected = oracleByFile.get(file.name);
  assert.ok(expected && expected.length === file.atomSites, `Missing or mismatched oracle rows for ${file.name}`);

  const filePath = file.tier === 'bundled'
    ? new URL('data/' + file.name, stage2Root)
    : resolve(benchmarkDir, file.name);
  const bytes = await readFile(filePath);
  const actual = [];
  let totalMs = 0;

  for (const modelNum of file.models) {
    const t0 = performance.now();
    const index = await loadStructure(bytes, {
      structure: { id: file.name, revision: 1 },
      format: file.format,
      modelId: String(modelNum),
      parserVersion: STRUCTURE_V2,
    });
    totalMs += performance.now() - t0;
    assert.equal(index.instance.sha256, file.sha256, `${file.name}: sha256 mismatch`);
    assert.equal(index.instance.unit, 'angstrom');
    assert.deepEqual(index.metadata.availableModels, file.models.map(String));

    for (const atom of index.atoms) {
      actual.push(JSON.stringify([
        file.name,
        Number(atom.modelNumber),
        atom.authAsymId,
        atom.authSeqId + (atom.insertionCode ?? ''),
        atom.authCompId,
        atom.authAtomId,
        atom.altLoc ?? '',
        ...atom.xyz,
      ]));
    }
  }

  actual.sort();
  assert.equal(actual.length, expected.length, `${file.name}: row count mismatch`);
  for (let i = 0; i < actual.length; i++) {
    if (actual[i] !== expected[i]) {
      assert.equal(actual[i], expected[i], `${file.name}: row mismatch at sorted index ${i}`);
    }
  }

  verifiedRows += actual.length;
  timings.push({ file: file.name, tier: file.tier, format: file.format, models: file.models.length, rows: actual.length, ms: Number(totalMs.toFixed(1)) });
  console.log(`MATCH ${file.name} (${file.tier}, ${file.format}, ${file.models.length} model(s)): ${actual.length} rows matched Gemmi 100% in ${totalMs.toFixed(1)} ms`);

  // Extra assembly verification for 7VH8.cif (operators 1 and 2)
  if (file.name === '7VH8.cif') {
    for (const opId of ['1', '2']) {
      const asm = await loadStructure(bytes, {
        structure: { id: file.name, revision: 1 },
        format: 'mmCIF',
        assemblyId: '1',
        operatorId: opId,
        parserVersion: STRUCTURE_V2,
      });
      const asmActual = asm.atoms.map(atom => JSON.stringify([
        file.name,
        Number(atom.modelNumber),
        atom.authAsymId,
        atom.authSeqId + (atom.insertionCode ?? ''),
        atom.authCompId,
        atom.authAtomId,
        atom.altLoc ?? '',
        ...atom.xyz,
      ])).sort();
      assert.deepEqual(asmActual, expected);
      console.log(`MATCH 7VH8.cif assembly 1 operator ${opId} (${asm.metadata.selectedOperator.mvsInstanceId}): ${asmActual.length} rows matched Gemmi 100%`);
    }
  }
}

assert.equal(verifiedRows, totalOracleRows, `Expected to verify all ${totalOracleRows} oracle rows, verified ${verifiedRows}`);
console.log(`ALL ${verifiedRows} Gemmi oracle rows verified 100% across ${targets.length} structure file(s).`);
console.log('TIMINGS_JSON=' + JSON.stringify(timings));
