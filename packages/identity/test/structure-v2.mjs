import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  ARCHIVE_V1,
  IdentityError,
  STRUCTURE_V2,
  SUPPORTED_PARSER_VERSIONS,
  loadStructure,
  mapAnchorVersion,
  mapStructureIdentity,
} from '@open-ai4s/identity';
import { coreBundled, writeSbom } from '../../../tools/release/common.mjs';

const stage1Data = new URL('../../../examples/fixtures/data/', import.meta.url);
const stage2Root = new URL('../../../examples/fixtures/stage2/', import.meta.url);
const stage2Data = new URL('data/', stage2Root);
const stage2Negatives = new URL('negatives/', stage2Root);
const manifest = JSON.parse(await readFile(new URL('manifest.json', stage2Root), 'utf8'));

const enc = new TextEncoder();
const ref = { id: 'stage2-test', revision: 1 };

function semanticSignature(atom) {
  return {
    atomRecordId: atom.atomRecordId,
    modelNumber: atom.modelNumber,
    group: atom.group,
    authAsymId: atom.authAsymId,
    authSeqId: atom.authSeqId,
    authCompId: atom.authCompId,
    authAtomId: atom.authAtomId,
    labelAsymId: atom.labelAsymId,
    labelSeqId: atom.labelSeqId,
    labelCompId: atom.labelCompId,
    labelAtomId: atom.labelAtomId,
    insertionCode: atom.insertionCode,
    altLoc: atom.altLoc,
    xyz: [...atom.xyz],
  };
}

test('parser version constants, defaults, and strict archive-v1 <-> structure-v2 isolation', async () => {
  assert.equal(ARCHIVE_V1, 'archive-v1');
  assert.equal(STRUCTURE_V2, 'structure-v2');
  assert.deepEqual(SUPPORTED_PARSER_VERSIONS, ['archive-v1', 'structure-v2']);

  const hho = await readFile(new URL('1HHO.cif', stage1Data));
  const v1Default = await loadStructure(hho, { structure: ref, format: 'mmCIF' });
  const v1Explicit = await loadStructure(hho, { structure: ref, format: 'mmCIF', parserVersion: ARCHIVE_V1 });
  const v2 = await loadStructure(hho, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 });

  assert.equal(v1Default.parserVersion, ARCHIVE_V1);
  assert.equal(v1Explicit.parserVersion, ARCHIVE_V1);
  assert.equal(v2.parserVersion, STRUCTURE_V2);
  assert.equal(v1Default.instance.frameId, v1Explicit.instance.frameId);
  assert.notEqual(v1Default.instance.frameId, v2.instance.frameId);

  const hemV1 = v1Default.findAtom({ atomRecordId: '2240' });
  const hemV2 = v2.findAtom({ atomRecordId: '2240' });
  assert.notEqual(hemV1.objectId, hemV2.objectId);
  assert.deepEqual(semanticSignature(hemV1), semanticSignature(hemV2));

  const anchorV1 = v1Default.anchor([hemV1.objectId], 'atom');
  const anchorV2 = v2.anchor([hemV2.objectId], 'atom');

  // Strict cross-version isolation: NEVER silently reinterpret across parser versions
  assert.throws(() => v2.resolve(anchorV1), { name: 'IdentityError', code: 'UNSUPPORTED_VERSION' });
  assert.throws(() => v1Default.resolve(anchorV2), { name: 'IdentityError', code: 'UNSUPPORTED_VERSION' });
  assert.throws(() => v2.anchor(anchorV1.objectIds, 'atom'), { name: 'IdentityError', code: 'OBJECT_NOT_FOUND' });

  // Unknown parser version fails closed
  for (const badVersion of ['structure-v3', 'v2', '']) {
    await assert.rejects(
      loadStructure(hho, { structure: ref, format: 'mmCIF', parserVersion: badVersion }),
      { name: 'IdentityError', code: 'UNSUPPORTED_VERSION' },
    );
  }
});

test('2ZC9.cif and 2ZC9.reordered.cif produce identical semantic atoms and unique byte-bound namespaces', async () => {
  const origBytes = await readFile(new URL('2ZC9.cif', stage2Data));
  const reordBytes = await readFile(new URL('2ZC9.reordered.cif', stage2Data));

  const orig = await loadStructure(origBytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 });
  const reord = await loadStructure(reordBytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 });

  assert.equal(orig.atoms.length, 2657);
  assert.equal(reord.atoms.length, 2657);
  assert.notEqual(orig.instance.sha256, reord.instance.sha256);
  assert.notEqual(orig.instance.frameId, reord.instance.frameId);
  assert.deepEqual(orig.atoms.map(semanticSignature), reord.atoms.map(semanticSignature));

  // Verify insertion codes, altLocs, non-polymer ligand 22U with empty labelSeqId, and metadata
  const insResidues = new Set(
    orig.atoms
      .filter(a => a.insertionCode !== undefined)
      .map(a => `${a.authAsymId}:${a.authSeqId}${a.insertionCode}`),
  );
  assert.equal(insResidues.size, 37);
  assert.equal(orig.atoms.filter(a => a.altLoc !== undefined).length, 26);

  const lig22U = orig.atoms.filter(a => a.authCompId === '22U');
  assert.equal(lig22U.length, 27);
  assert.ok(lig22U.every(a => a.group === 'HETATM' && a.labelSeqId === undefined));
  assert.equal(new Set(lig22U.map(a => a.atomRecordId)).size, 27);

  assert.equal(orig.metadata.hasExperimentalRefine, true);
  assert.deepEqual(orig.metadata.availableModels, ['1']);
  assert.equal(orig.metadata.availableAssemblies.length, 1);
  assert.equal(orig.metadata.availableAssemblies[0].assemblyId, '1');

  // Single-operator assembly resolves uniquely with or without explicit operatorId
  const asmExplicit = await loadStructure(origBytes, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1', operatorId: '1',
  });
  const asmImplicit = await loadStructure(origBytes, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1',
  });
  assert.equal(asmImplicit.instance.operatorId, '1');
  assert.equal(asmImplicit.instance.instanceId, 'assembly:1/operator:1');
  assert.equal(asmImplicit.instance.frameId, asmExplicit.instance.frameId);
  assert.equal(asmImplicit.atoms.length, 2657);

  // JSON anchor roundtrip
  const saved = orig.anchor(lig22U.map(a => a.objectId), 'component');
  const reloaded = await loadStructure(origBytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 });
  assert.deepEqual(reloaded.resolve(JSON.parse(JSON.stringify(saved))), lig22U);
});

test('7VH8.cif multi-operator biological assembly and 1AKE.cif asym_id_list filtering', async () => {
  const bytes7vh8 = await readFile(new URL('7VH8.cif', stage2Data));
  const dep = await loadStructure(bytes7vh8, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 });
  assert.equal(dep.atoms.length, 2800);
  assert.equal(dep.atoms.filter(a => a.altLoc !== undefined).length, 44);
  assert.equal(dep.atoms.filter(a => a.authCompId === '4WI').length, 35);
  assert.equal(dep.metadata.hasExperimentalRefine, true);
  assert.equal(dep.metadata.availableAssemblies.length, 1);
  assert.deepEqual(dep.metadata.availableAssemblies[0].operators.map(o => o.id), ['1', '2']);
  assert.deepEqual(dep.metadata.availableAssemblies[0].operators.map(o => o.mvsInstanceId), ['ASM-1', 'ASM-2']);

  // Omitting operatorId on multi-op assembly fails closed with AMBIGUOUS_OPERATOR
  await assert.rejects(
    loadStructure(bytes7vh8, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1' }),
    { name: 'IdentityError', code: 'AMBIGUOUS_OPERATOR' },
  );

  const op1 = await loadStructure(bytes7vh8, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1', operatorId: '1',
  });
  const op2 = await loadStructure(bytes7vh8, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1', operatorId: '2',
  });
  assert.equal(op1.atoms.length, 2800);
  assert.equal(op2.atoms.length, 2800);
  assert.equal(op1.instance.instanceId, 'assembly:1/operator:1');
  assert.equal(op2.instance.instanceId, 'assembly:1/operator:2');
  assert.equal(op1.metadata.selectedOperator?.isIdentity, true);
  assert.equal(op2.metadata.selectedOperator?.isIdentity, false);
  assert.deepEqual(op2.metadata.selectedOperator?.matrix, [
    -1, 0, 0, 0,
    0, -1, 0, 63.256,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
  // Source xyz remain deposited coordinates; frameId isolates instances
  assert.deepEqual(op1.atoms[0].xyz, dep.atoms[0].xyz);
  assert.deepEqual(op2.atoms[0].xyz, dep.atoms[0].xyz);
  assert.notEqual(op1.instance.frameId, op2.instance.frameId);
  const op1Anchor = op1.anchor([op1.atoms[0].objectId], 'atom');
  assert.throws(() => op2.resolve(op1Anchor), { name: 'IdentityError', code: 'INSTANCE_MISMATCH' });

  // 1AKE.cif: assembly 1 uses label_asym_id A,C,E (1,966 atoms); assembly 2 uses B,D,F (1,850 atoms)
  const bytes1ake = await readFile(new URL('1AKE.cif', stage1Data));
  const akeAsm1 = await loadStructure(bytes1ake, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1',
  });
  const akeAsm2 = await loadStructure(bytes1ake, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '2',
  });
  assert.equal(akeAsm1.atoms.length, 1966);
  assert.equal(akeAsm2.atoms.length, 1850);
  assert.deepEqual([...new Set(akeAsm1.atoms.map(a => a.labelAsymId))].sort(), ['A', 'C', 'E']);
  assert.deepEqual([...new Set(akeAsm2.atoms.map(a => a.labelAsymId))].sort(), ['B', 'D', 'F']);
});

test('general mmCIF oper_expression supports ranges, Cartesian products, and multi-row assembly_gen', async () => {
  const cif = `data_SYNTH_ASM
_entry.id SYNTH_ASM
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.label_atom_id
_atom_site.label_alt_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.pdbx_PDB_ins_code
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.auth_seq_id
_atom_site.auth_comp_id
_atom_site.auth_asym_id
_atom_site.auth_atom_id
_atom_site.pdbx_PDB_model_num
ATOM 1 CA . ALA A 1 ? 1.0 2.0 3.0 1 ALA A CA 1
ATOM 2 CA . GLY B 1 ? 4.0 5.0 6.0 1 GLY B CA 1
loop_
_pdbx_struct_assembly_gen.assembly_id
_pdbx_struct_assembly_gen.oper_expression
_pdbx_struct_assembly_gen.asym_id_list
1 (1,2)(3-4) A
1 1-2 B
loop_
_pdbx_struct_oper_list.id
_pdbx_struct_oper_list.type
_pdbx_struct_oper_list.matrix[1][1]
_pdbx_struct_oper_list.matrix[1][2]
_pdbx_struct_oper_list.matrix[1][3]
_pdbx_struct_oper_list.vector[1]
_pdbx_struct_oper_list.matrix[2][1]
_pdbx_struct_oper_list.matrix[2][2]
_pdbx_struct_oper_list.matrix[2][3]
_pdbx_struct_oper_list.vector[2]
_pdbx_struct_oper_list.matrix[3][1]
_pdbx_struct_oper_list.matrix[3][2]
_pdbx_struct_oper_list.matrix[3][3]
_pdbx_struct_oper_list.vector[3]
1 'identity' 1 0 0 0 0 1 0 0 0 0 1 0
2 'translate-x' 1 0 0 10 0 1 0 0 0 0 1 0
3 'translate-y' 1 0 0 0 0 1 0 20 0 0 1 0
4 'invert-z' 1 0 0 0 0 1 0 0 0 0 -1 5
`;
  const bytes = enc.encode(cif);
  const dep = await loadStructure(bytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 });
  assert.deepEqual(
    dep.metadata.availableAssemblies[0].operators.map(o => o.id),
    ['1-3', '1-4', '2-3', '2-4', '1', '2'],
  );

  // Operator 2-4 = M(2) * M(4): translate x +10 after invert-z +5 -> [1,0,0,10, 0,1,0,0, 0,0,-1,5, 0,0,0,1]
  const op24 = await loadStructure(bytes, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1', operatorId: '2-4',
  });
  assert.equal(op24.instance.instanceId, 'assembly:1/operator:2-4');
  assert.equal(op24.metadata.selectedOperator?.mvsInstanceId, 'ASM-2-4');
  assert.deepEqual(op24.metadata.selectedOperator?.operList, ['2', '4']);
  assert.deepEqual(op24.metadata.selectedOperator?.matrix, [
    1, 0, 0, 10,
    0, 1, 0, 0,
    0, 0, -1, 5,
    0, 0, 0, 1,
  ]);
  // Only chain A belongs to (1,2)(3-4)
  assert.deepEqual(op24.atoms.map(a => a.labelAsymId), ['A']);

  // Operator 2 only includes chain B from the second assembly_gen row
  const op2 = await loadStructure(bytes, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1', operatorId: '2',
  });
  assert.deepEqual(op2.atoms.map(a => a.labelAsymId), ['B']);

  // Non-commuting Cartesian product: rotZ90 (op 1) vs transX10 (op 2)
  // (1)(2) = M(rotZ90) * M(transX10) -> translation [0, 10, 0]
  // (2)(1) = M(transX10) * M(rotZ90) -> translation [10, 0, 0]
  const nonCommutingCif = `data_NON_COMMUTING
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.label_atom_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.auth_seq_id
_atom_site.auth_comp_id
_atom_site.auth_asym_id
_atom_site.auth_atom_id
_atom_site.pdbx_PDB_model_num
ATOM 1 CA ALA A 1 1.0 0.0 0.0 1 ALA A CA 1
loop_
_pdbx_struct_assembly_gen.assembly_id
_pdbx_struct_assembly_gen.oper_expression
_pdbx_struct_assembly_gen.asym_id_list
1 (1)(2) A
2 (2)(1) A
loop_
_pdbx_struct_oper_list.id
_pdbx_struct_oper_list.matrix[1][1]
_pdbx_struct_oper_list.matrix[1][2]
_pdbx_struct_oper_list.matrix[1][3]
_pdbx_struct_oper_list.vector[1]
_pdbx_struct_oper_list.matrix[2][1]
_pdbx_struct_oper_list.matrix[2][2]
_pdbx_struct_oper_list.matrix[2][3]
_pdbx_struct_oper_list.vector[2]
_pdbx_struct_oper_list.matrix[3][1]
_pdbx_struct_oper_list.matrix[3][2]
_pdbx_struct_oper_list.matrix[3][3]
_pdbx_struct_oper_list.vector[3]
1 0 -1 0 0 1 0 0 0 0 0 1 0
2 1  0 0 10 0 1 0 0 0 0 1 0
`;
  const ncBytes = enc.encode(nonCommutingCif);
  const rotThenTrans = await loadStructure(ncBytes, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1', operatorId: '1-2',
  });
  const transThenRot = await loadStructure(ncBytes, {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '2', operatorId: '2-1',
  });
  assert.deepEqual(rotThenTrans.metadata.selectedOperator?.matrix, [
    0, -1, 0, 0,
    1, 0, 0, 10,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
  assert.deepEqual(transThenRot.metadata.selectedOperator?.matrix, [
    0, -1, 0, 10,
    1, 0, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
});

test('1E0L.cif and 1E0L.pdb multi-model parity across all 10 models', async () => {
  const cifBytes = await readFile(new URL('1E0L.cif', stage2Data));
  const pdbBytes = await readFile(new URL('1E0L.pdb', stage2Data));
  const expectedModels = Array.from({ length: 10 }, (_, idx) => String(idx + 1));

  // Default modelId loads model 1
  const defaultCif = await loadStructure(cifBytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 });
  const defaultPdb = await loadStructure(pdbBytes, { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 });
  assert.equal(defaultCif.instance.modelId, '1');
  assert.equal(defaultPdb.instance.modelId, '1');
  assert.deepEqual(defaultCif.metadata.availableModels, expectedModels);
  assert.deepEqual(defaultPdb.metadata.availableModels, expectedModels);
  assert.equal(defaultCif.metadata.hasExperimentalRefine, false);

  for (const modelId of expectedModels) {
    const cif = await loadStructure(cifBytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, modelId });
    const pdb = await loadStructure(pdbBytes, { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2, modelId });
    assert.equal(cif.atoms.length, 597);
    assert.equal(pdb.atoms.length, 597);
    assert.ok(pdb.atoms.every(a =>
      a.labelAsymId === undefined && a.labelSeqId === undefined && a.labelCompId === undefined && a.labelAtomId === undefined));

    const key = a => [a.modelNumber, a.group, a.authAsymId, a.authSeqId, a.insertionCode ?? '', a.authCompId, a.authAtomId, a.altLoc ?? '', ...a.xyz];
    assert.deepEqual(cif.atoms.map(key), pdb.atoms.map(key));
  }
});

test('AF-P01116-F1-model_v6.cif and minimal predicted mmCIF without _refine or auth_* headers', async () => {
  const afBytes = await readFile(new URL('AF-P01116-F1-model_v6.cif', stage2Data));
  const af = await loadStructure(afBytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 });
  assert.equal(af.atoms.length, 1517);
  assert.equal(af.metadata.entryId, 'AF-P01116-F1');
  assert.equal(af.metadata.hasExperimentalRefine, false);
  assert.deepEqual(af.metadata.availableAssemblies, []);
  const license = af.metadata.dataUsage.find(u => u.type === 'license');
  assert.equal(license?.name, 'CC-BY-4.0');
  assert.equal(license?.url, 'https://creativecommons.org/licenses/by/4.0/');

  // Minimal Boltz/Chai-style predicted mmCIF omitting _refine, assembly tables, and auth_* columns
  const minimalPredicted = `data_BOLTZ_PRED
loop_
_atom_site.id
_atom_site.label_atom_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
1 N MET A 1 1.250 -2.500 3.750
2 CA MET A 1 2.100 -1.900 4.200
`;
  const pred = await loadStructure(enc.encode(minimalPredicted), {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2,
  });
  assert.equal(pred.atoms.length, 2);
  assert.equal(pred.atoms[0].group, 'ATOM');
  assert.equal(pred.atoms[0].authAsymId, 'A');
  assert.equal(pred.atoms[0].authSeqId, '1');
  assert.equal(pred.atoms[0].authCompId, 'MET');
  assert.equal(pred.atoms[0].authAtomId, 'N');
  assert.equal(pred.metadata.hasExperimentalRefine, false);
});

test('all 5 manifest negative files fail closed with exact IdentityError codes', async () => {
  assert.equal(manifest.negatives.length, 5);
  for (const neg of manifest.negatives) {
    const bytes = await readFile(new URL(neg.name, stage2Negatives));
    await assert.rejects(
      loadStructure(bytes, { structure: ref, format: neg.format, parserVersion: STRUCTURE_V2 }),
      error => {
        assert.ok(error instanceof IdentityError, `${neg.name}: expected IdentityError`);
        assert.equal(error.code, neg.expectedError, `${neg.name}: expected ${neg.expectedError}, got ${error.code}`);
        return true;
      },
    );
  }
});

test('all 7 manifest negativeRequests and extra fail-closed boundary cases', async () => {
  assert.equal(manifest.negativeRequests.length, 7);
  // Note: @open-ai4s/identity distinguishes UNSUPPORTED_OPERATOR for an undeclared operator on a
  // declared assembly (consistent with archive-v1 and mapped by @open-ai4s/core to UNSUPPORTED_ASSEMBLY).
  const identityCodeOverrides = {
    'undefined-operator-cif': 'UNSUPPORTED_OPERATOR',
  };

  for (const req of manifest.negativeRequests) {
    const bytes = await readFile(new URL(req.file, stage2Data));
    const expectedCode = identityCodeOverrides[req.id] ?? req.expectedError;
    const parserVersion = req.request.parserVersion ?? STRUCTURE_V2;
    await assert.rejects(
      loadStructure(bytes, {
        structure: ref,
        format: req.format,
        parserVersion,
        ...req.request,
      }),
      error => {
        assert.ok(error instanceof IdentityError, `${req.id}: expected IdentityError`);
        assert.equal(error.code, expectedCode, `${req.id}: expected ${expectedCode}, got ${error.code}`);
        return true;
      },
    );
  }

  // Additional strict fail-closed negative cases
  const dupCif = `data_DUP
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.label_atom_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.auth_seq_id
_atom_site.auth_comp_id
_atom_site.auth_asym_id
_atom_site.auth_atom_id
_atom_site.pdbx_PDB_model_num
ATOM 1 N ALA A 1 1.0 2.0 3.0 1 ALA A N 1
ATOM 1 CA ALA A 1 2.0 3.0 4.0 1 ALA A CA 1
`;
  await assert.rejects(
    loadStructure(enc.encode(dupCif), { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'INVALID_INPUT' },
  );

  // Model 1 absent when only model 2 exists -> default modelId '1' must fail with UNSUPPORTED_MODEL
  const onlyModel2 = dupCif.replace('ATOM 1 N', 'ATOM 1 N').replace('ATOM 1 CA', 'ATOM 2 CA').replaceAll(' 1\n', ' 2\n');
  await assert.rejects(
    loadStructure(enc.encode(onlyModel2), { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'UNSUPPORTED_MODEL' },
  );
  const explicitModel2 = await loadStructure(enc.encode(onlyModel2), {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, modelId: '2',
  });
  assert.equal(explicitModel2.atoms.length, 2);

  // Truncated PDB line alone (<54 chars) -> UNSUPPORTED_FORMAT
  const shortPdb = 'ATOM      1  N   ALA A   1      11.104  13.207\nEND\n';
  await assert.rejects(
    loadStructure(enc.encode(shortPdb), { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'UNSUPPORTED_FORMAT' },
  );

  // Duplicate PDB serial within same model -> INVALID_INPUT
  const dupPdb =
    'ATOM      1  N   ALA A   1      11.104  13.207   2.100  1.00 20.00           N  \n' +
    'ATOM      1  CA  ALA A   1      12.560  13.207   2.100  1.00 20.00           C  \n' +
    'END\n';
  await assert.rejects(
    loadStructure(enc.encode(dupPdb), { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'INVALID_INPUT' },
  );

  // Unclosed PDB MODEL -> INVALID_INPUT
  const unclosedModelPdb =
    'MODEL        1\n' +
    'ATOM      1  N   ALA A   1      11.104  13.207   2.100  1.00 20.00           N  \n';
  await assert.rejects(
    loadStructure(enc.encode(unclosedModelPdb), { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'INVALID_INPUT' },
  );

  // Format mismatch in both directions
  const cif2zc9 = await readFile(new URL('2ZC9.cif', stage2Data));
  const pdb1e0l = await readFile(new URL('1E0L.pdb', stage2Data));
  await assert.rejects(
    loadStructure(cif2zc9, { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'FORMAT_MISMATCH' },
  );
  await assert.rejects(
    loadStructure(pdb1e0l, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'FORMAT_MISMATCH' },
  );

  // operatorId without assemblyId -> UNSUPPORTED_ASSEMBLY
  await assert.rejects(
    loadStructure(cif2zc9, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, operatorId: '1' }),
    { name: 'IdentityError', code: 'UNSUPPORTED_ASSEMBLY' },
  );

  // Invalid UTF-8 / binary bytes -> INVALID_INPUT
  await assert.rejects(
    loadStructure(new Uint8Array([0xff, 0xfe, 0x00, 0x80]), { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'INVALID_INPUT' },
  );

  // PDB huge MODEL number overflowing safe integer -> INVALID_INPUT
  const hugeModelPdb =
    'MODEL 9999999999999999999999\n' +
    'ATOM      1  N   ALA A   1      11.104  13.207   2.100  1.00 20.00           N  \n' +
    'ENDMDL\nEND\n';
  await assert.rejects(
    loadStructure(enc.encode(hugeModelPdb), { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'INVALID_INPUT' },
  );

  // PDB canonical duplicate serials ('00001' vs '1') within same model -> INVALID_INPUT
  const zeroPaddedDupPdb =
    'ATOM  00001  N   ALA A   1      11.104  13.207   2.100  1.00 20.00           N  \n' +
    'ATOM      1  CA  ALA A   1      12.560  13.207   2.100  1.00 20.00           C  \n' +
    'END\n';
  await assert.rejects(
    loadStructure(enc.encode(zeroPaddedDupPdb), { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'INVALID_INPUT' },
  );

  // PDB 5-digit resSeq spilling ASCII digit '0' into insertion code col 27 -> UNSUPPORTED_FORMAT
  const resSeqOverflowPdb =
    'ATOM      1  N   ALA A10000     11.104  13.207   2.100  1.00 20.00           N  \n' +
    'END\n';
  await assert.rejects(
    loadStructure(enc.encode(resSeqOverflowPdb), { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'UNSUPPORTED_FORMAT' },
  );

  // Duplicate _pdbx_struct_oper_list.id -> INVALID_INPUT
  const dupOperCif = `data_DUP_OPER
loop_
_atom_site.group_PDB
_atom_site.id
_atom_site.label_atom_id
_atom_site.label_comp_id
_atom_site.label_asym_id
_atom_site.label_seq_id
_atom_site.Cartn_x
_atom_site.Cartn_y
_atom_site.Cartn_z
_atom_site.auth_seq_id
_atom_site.auth_comp_id
_atom_site.auth_asym_id
_atom_site.auth_atom_id
_atom_site.pdbx_PDB_model_num
ATOM 1 CA ALA A 1 1.0 2.0 3.0 1 ALA A CA 1
loop_
_pdbx_struct_assembly_gen.assembly_id
_pdbx_struct_assembly_gen.oper_expression
_pdbx_struct_assembly_gen.asym_id_list
1 1 A
loop_
_pdbx_struct_oper_list.id
_pdbx_struct_oper_list.matrix[1][1]
_pdbx_struct_oper_list.matrix[1][2]
_pdbx_struct_oper_list.matrix[1][3]
_pdbx_struct_oper_list.vector[1]
_pdbx_struct_oper_list.matrix[2][1]
_pdbx_struct_oper_list.matrix[2][2]
_pdbx_struct_oper_list.matrix[2][3]
_pdbx_struct_oper_list.vector[2]
_pdbx_struct_oper_list.matrix[3][1]
_pdbx_struct_oper_list.matrix[3][2]
_pdbx_struct_oper_list.matrix[3][3]
_pdbx_struct_oper_list.vector[3]
1 1 0 0 0 0 1 0 0 0 0 1 0
1 1 0 0 5 0 1 0 0 0 0 1 0
`;
  await assert.rejects(
    loadStructure(enc.encode(dupOperCif), { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2 }),
    { name: 'IdentityError', code: 'INVALID_INPUT' },
  );
});

test('explicit opt-in cross-version mapping (positive, mismatch, missing, and ambiguous cases)', async () => {
  const hhoCif = await readFile(new URL('1HHO.cif', stage1Data));
  const hhoPdb = await readFile(new URL('1HHO.pdb', stage1Data));

  // Positive: 1HHO.cif assembly 1 operator 1, archive-v1 rev 1 <-> structure-v2 rev 2
  const v1Op1 = await loadStructure(hhoCif, {
    structure: { id: '1hho', revision: 1 }, format: 'mmCIF', parserVersion: ARCHIVE_V1, assemblyId: '1', operatorId: '1',
  });
  const v2Op1 = await loadStructure(hhoCif, {
    structure: { id: '1hho', revision: 2 }, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1', operatorId: '1',
  });

  const fullMap = mapStructureIdentity(v1Op1, v2Op1);
  assert.equal(fullMap.status, 'exact');
  assert.equal(fullMap.sameStructureRef, false);
  assert.equal(fullMap.summary.matched, 2396);
  assert.equal(fullMap.summary.missing, 0);
  assert.equal(fullMap.summary.ambiguous, 0);
  assert.equal(fullMap.summary.incompatible, 0);
  assert.equal(fullMap.summary.unmatchedTarget, 0);

  const v1Fe = v1Op1.findAtom({ atomRecordId: '2240' });
  const v1Anchor = v1Op1.anchor([v1Fe.objectId], 'atom');
  const mapped = mapAnchorVersion(v1Op1, v2Op1, v1Anchor);
  assert.equal(mapped.ok, true);
  assert.equal(mapped.status, 'mapped');
  assert.equal(mapped.anchor.parserVersion, STRUCTURE_V2);
  assert.equal(v1Anchor.parserVersion, ARCHIVE_V1); // original untouched
  const [resolvedV2] = v2Op1.resolve(mapped.anchor);
  assert.equal(resolvedV2.atomRecordId, '2240');
  assert.equal(resolvedV2.authCompId, 'HEM');

  // Reverse mapping structure-v2 -> archive-v1 works symmetrically
  const reverse = mapAnchorVersion(v2Op1, v1Op1, mapped.anchor);
  assert.equal(reverse.ok, true);
  assert.deepEqual(v1Op1.resolve(reverse.anchor), [v1Fe]);

  // Positive PDB cross-version mapping
  const pdbV1 = await loadStructure(hhoPdb, { structure: ref, format: 'PDB', parserVersion: ARCHIVE_V1 });
  const pdbV2 = await loadStructure(hhoPdb, { structure: ref, format: 'PDB', parserVersion: STRUCTURE_V2 });
  assert.equal(mapStructureIdentity(pdbV1, pdbV2).status, 'exact');

  // Negative: different operator (instance mismatch)
  const v2Op2 = await loadStructure(hhoCif, {
    structure: { id: '1hho', revision: 2 }, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1', operatorId: '2',
  });
  const opMismatch = mapAnchorVersion(v1Op1, v2Op2, v1Anchor);
  assert.equal(opMismatch.ok, false);
  assert.equal(opMismatch.status, 'incompatible');
  assert.ok(opMismatch.reasons.includes('instance-mismatch'));

  // Negative: different raw SHA-256 (even semantically identical 2ZC9 vs 2ZC9.reordered!)
  const zcOrig = await loadStructure(await readFile(new URL('2ZC9.cif', stage2Data)), {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2,
  });
  const zcReord = await loadStructure(await readFile(new URL('2ZC9.reordered.cif', stage2Data)), {
    structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2,
  });
  const shaMismatch = mapStructureIdentity(zcOrig, zcReord);
  assert.equal(shaMismatch.status, 'incompatible');
  assert.ok(shaMismatch.reasons.includes('sha256-mismatch'));

  // Negative: different modelId
  const e0lBytes = await readFile(new URL('1E0L.cif', stage2Data));
  const m1 = await loadStructure(e0lBytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, modelId: '1' });
  const m2 = await loadStructure(e0lBytes, { structure: ref, format: 'mmCIF', parserVersion: STRUCTURE_V2, modelId: '2' });
  const modelMismatch = mapStructureIdentity(m1, m2);
  assert.equal(modelMismatch.status, 'incompatible');
  assert.ok(modelMismatch.reasons.includes('model-mismatch'));

  // Negative: anchor does not match sourceIndex
  const badSourceAnchor = mapAnchorVersion(v2Op1, v1Op1, v1Anchor);
  assert.equal(badSourceAnchor.ok, false);
  assert.equal(badSourceAnchor.status, 'incompatible');
  assert.deepEqual(badSourceAnchor.reasons, ['source-anchor:UNSUPPORTED_VERSION']);

  // Negative: missing target record
  const missingTarget = { ...v2Op1, atoms: v2Op1.atoms.filter(a => a.atomRecordId !== '2240') };
  const missingResult = mapAnchorVersion(v1Op1, missingTarget, v1Anchor);
  assert.equal(missingResult.ok, false);
  assert.equal(missingResult.status, 'missing');
  assert.deepEqual(missingResult.reasons, ['missing-target-record']);

  // Negative: ambiguous duplicate target atomRecordId
  const dupTarget = { ...v2Op1, atoms: [...v2Op1.atoms, { ...resolvedV2, objectId: resolvedV2.objectId + '.dup' }] };
  const ambiguousResult = mapAnchorVersion(v1Op1, dupTarget, v1Anchor);
  assert.equal(ambiguousResult.ok, false);
  assert.equal(ambiguousResult.status, 'ambiguous');
  assert.deepEqual(ambiguousResult.reasons, ['duplicate-target-record']);

  // Negative: atom record semantic mismatch (altered xyz under same atomRecordId)
  const alteredTarget = {
    ...v2Op1,
    atoms: v2Op1.atoms.map(a => (a.atomRecordId === '2240' ? { ...a, xyz: [0, 0, 0] } : a)),
  };
  const mismatchResult = mapAnchorVersion(v1Op1, alteredTarget, v1Anchor);
  assert.equal(mismatchResult.ok, false);
  assert.equal(mismatchResult.status, 'incompatible');
  assert.deepEqual(mismatchResult.reasons, ['atom-record-mismatch']);
});

test('release SBOM includes bundled @open-ai4s/identity and molstar@5.14.0 without unbundled transitive deps', async () => {
  const coreDir = fileURLToPath(new URL('../../core', import.meta.url));
  const diskMetafile = join(coreDir, coreBundled['@open-ai4s/core'].metafile);
  let bundledConfig = coreBundled;
  if (!existsSync(diskMetafile)) {
    const coreRequire = createRequire(join(coreDir, 'package.json'));
    const esbuild = coreRequire('esbuild');
    const result = await esbuild.build({
      absWorkingDir: coreDir,
      entryPoints: ['src/ingest.ts'],
      bundle: true,
      platform: 'node',
      format: 'esm',
      external: ['./access.js', './assets.js'],
      outfile: 'dist/ingest.js',
      write: false,
      metafile: true,
    });
    bundledConfig = { '@open-ai4s/core': { metafile: result.metafile, output: 'dist/ingest.js' } };
  }

  const releaseTargets = [
    { name: 'core', paths: ['packages/contracts', 'packages/core', 'apps/server'] },
    { name: 'clients', paths: ['packages/sdk', 'apps/cli'] },
    { name: 'agent', paths: ['integrations/skills/scientific-artifacts', 'packages/contracts', 'packages/core', 'apps/server', 'packages/sdk', 'apps/cli'] },
  ];
  const forbiddenTransitives = ['express', 'react-markdown', 'micromark-factory-destination', 'swagger-ui-dist'];

  const scratchRoot = await mkdtemp(join(tmpdir(), 'ai4s-sbom-check-'));
  try {
    for (const target of releaseTargets) {
      const outDir = await mkdtemp(join(scratchRoot, target.name + '-'));
      const sbom = writeSbom(outDir, target.paths, bundledConfig);
      const notices = await readFile(join(outDir, 'THIRD_PARTY_NOTICES.txt'), 'utf8');

      const identity = sbom.components.find(c => c.name === '@open-ai4s/identity');
      const molstar = sbom.components.find(c => c.name === 'molstar' && c.version === '5.14.0');
      const coreEntry = sbom.dependencies.find(d => d.ref.startsWith('@open-ai4s/core@'));

      assert.ok(identity, `${target.name}: missing @open-ai4s/identity component`);
      assert.ok(molstar, `${target.name}: missing molstar@5.14.0 component`);
      assert.equal(molstar.licenses[0].license.name, 'MIT', `${target.name}: molstar license must be MIT`);
      assert.ok(coreEntry?.dependsOn.includes(identity['bom-ref']), `${target.name}: core missing identity dep`);
      assert.ok(coreEntry?.dependsOn.includes(molstar['bom-ref']), `${target.name}: core missing molstar dep`);
      assert.match(notices, /molstar@5\.14\.0\nMIT\n/, `${target.name}: missing molstar MIT notice`);

      for (const forbidden of forbiddenTransitives) {
        assert.equal(
          sbom.components.some(c => c.name === forbidden),
          false,
          `${target.name}: unexpected unbundled molstar dependency ${forbidden} in SBOM`,
        );
        assert.equal(notices.includes(forbidden), false, `${target.name}: unexpected ${forbidden} in notices`);
      }
    }
  } finally {
    await rm(scratchRoot, { recursive: true, force: true });
  }
});
