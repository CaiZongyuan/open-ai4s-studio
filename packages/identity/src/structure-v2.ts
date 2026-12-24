import { parseCifText } from 'molstar/lib/mol-io/reader/cif/text/parser.js';
import type { CifBlock, CifCategory, CifField } from 'molstar/lib/mol-io/reader/cif/data-model.js';
import { parsePDB } from 'molstar/lib/mol-io/reader/pdb/parser.js';
import {
  IdentityError,
  type AssemblyInfo,
  type AssemblyOperatorInfo,
  type AtomSource,
  type DataUsageRecord,
  type StructureFormat,
  type StructureMetadata,
} from './types.js';

// Mol* Column.ValueKinds.Present === 0 (NotPresent = 1, Unknown = 2)
const VALUE_PRESENT = 0;

const FLOAT_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const INT_RE = /^[+-]?\d+$/;
const UNSIGNED_INT_RE = /^\d+$/;
const HYBRID36_RE = /^[A-Za-z0-9]+$/;
const RANGE_RE = /^(\d+)-(\d+)$/;
const MAX_OPER_RANGE = 10000;
const MAX_PDB_SERIAL = 99999;

const IDENTITY_MATRIX: readonly number[] = Object.freeze([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);

export type ParsedStructureV2 = {
  atoms: AtomSource[];
  assemblyId?: string;
  operatorId?: string;
  instanceId: string;
  metadata: StructureMetadata;
};

type OperEntry = {
  id: string;
  matrix: readonly number[] | null;
  symmetryOperation?: string;
  type?: string;
};

function decodeUtf8Strict(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new IdentityError('INVALID_INPUT', 'Input is not valid UTF-8 text.');
  }
}

function tryParseStrictFloat(raw: string): number | undefined {
  if (!FLOAT_RE.test(raw)) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) return undefined;
  return value === 0 ? 0 : value;
}

function parseStrictFloat(raw: string, label: string): number {
  const value = tryParseStrictFloat(raw);
  if (value === undefined) {
    throw new IdentityError('INVALID_INPUT', `Invalid numeric value for ${label}: ${raw || '<empty>'}`);
  }
  return value;
}

function parseStrictInt(raw: string, label: string): number {
  if (!INT_RE.test(raw)) {
    throw new IdentityError('INVALID_INPUT', `Invalid integer value for ${label}: ${raw || '<empty>'}`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new IdentityError('INVALID_INPUT', `Out-of-range integer value for ${label}: ${raw}`);
  }
  return value;
}

function recordUniqueAtomId(
  byModel: Map<string, Set<string>>,
  modelNumber: string,
  atomRecordId: string,
  sourceLabel: string,
): void {
  let seen = byModel.get(modelNumber);
  if (!seen) {
    seen = new Set<string>();
    byModel.set(modelNumber, seen);
  }
  if (seen.has(atomRecordId)) {
    throw new IdentityError('INVALID_INPUT', `Duplicate ${sourceLabel} ${atomRecordId} in model ${modelNumber}.`);
  }
  seen.add(atomRecordId);
}

function looksLikePdb(text: string): boolean {
  let sawPdbRecord = false;
  for (const line of text.split(/\r?\n/, 200)) {
    const trimmed = line.trimStart();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (/^data_/i.test(trimmed)) return false;
    if (line.startsWith('HEADER    ') || line.startsWith('ATOM  ') || line.startsWith('HETATM') || /^MODEL\s+\d+/.test(line)) {
      sawPdbRecord = true;
    }
  }
  return sawPdbRecord;
}

function getCategory(block: CifBlock, name: string): CifCategory | undefined {
  if (Object.hasOwn(block.categories, name)) return block.categories[name];
  const target = name.toLowerCase();
  for (const key of block.categoryNames) {
    if (key.toLowerCase() === target) return block.categories[key];
  }
  return undefined;
}

function presentStr(field: CifField | undefined, row: number): string | undefined {
  if (!field || field.valueKind(row) !== VALUE_PRESENT) return undefined;
  const value = field.str(row);
  return value.length > 0 ? value : undefined;
}

function rejectUnterminatedQuote(value: string, label: string): string {
  if (value.startsWith("'") || value.startsWith('"')) {
    throw new IdentityError('INVALID_INPUT', `Unterminated quoted token in ${label}.`);
  }
  return value;
}

function multiplyMat4(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(16);
  for (let row = 0; row < 4; row++) {
    const r = row * 4;
    for (let col = 0; col < 4; col++) {
      const sum =
        a[r] * b[col] +
        a[r + 1] * b[4 + col] +
        a[r + 2] * b[8 + col] +
        a[r + 3] * b[12 + col];
      out[r + col] = Math.abs(sum) < 1e-12 ? 0 : sum;
    }
  }
  return out;
}

function isIdentityMatrix(matrix: readonly number[]): boolean {
  for (let i = 0; i < 16; i++) {
    if (Math.abs(matrix[i] - IDENTITY_MATRIX[i]) > 1e-9) return false;
  }
  return true;
}

export function parseOperExpression(expression: string): string[][] {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new IdentityError('INVALID_INPUT', 'Empty _pdbx_struct_assembly_gen.oper_expression.');
  }

  let groupStrings: string[];
  if (trimmed.includes('(') || trimmed.includes(')')) {
    const compact = trimmed.replace(/\s+/g, '');
    if (!/^(?:\([^()]+\))+$/.test(compact)) {
      throw new IdentityError('INVALID_INPUT', `Malformed assembly oper_expression: ${expression}`);
    }
    groupStrings = Array.from(compact.matchAll(/\(([^()]+)\)/g), match => match[1]);
  } else {
    groupStrings = [trimmed];
  }

  const parsedGroups: string[][] = [];
  for (const group of groupStrings) {
    const expanded: string[] = [];
    for (const rawItem of group.split(',')) {
      const item = rawItem.trim();
      if (!item) {
        throw new IdentityError('INVALID_INPUT', `Empty operator item in oper_expression: ${expression}`);
      }
      const range = RANGE_RE.exec(item);
      if (range) {
        const from = Number(range[1]);
        const to = Number(range[2]);
        if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from > to || to - from > MAX_OPER_RANGE) {
          throw new IdentityError('INVALID_INPUT', `Invalid operator range in oper_expression: ${item}`);
        }
        for (let i = from; i <= to; i++) expanded.push(String(i));
      } else {
        expanded.push(item);
      }
    }
    if (!expanded.length) {
      throw new IdentityError('INVALID_INPUT', `Empty operator group in oper_expression: ${expression}`);
    }
    parsedGroups.push(expanded);
  }

  // Left-to-right Cartesian product: (1,2)(3,4) -> [['1','3'], ['1','4'], ['2','3'], ['2','4']]
  let product: string[][] = [[]];
  for (const group of parsedGroups) {
    const next: string[][] = [];
    for (const prefix of product) {
      for (const op of group) next.push([...prefix, op]);
    }
    product = next;
  }
  return product;
}

function readOperList(block: CifBlock): Map<string, OperEntry> {
  const operList = getCategory(block, 'pdbx_struct_oper_list');
  const map = new Map<string, OperEntry>();
  if (!operList || !operList.rowCount) return map;

  const idField = operList.getField('id');
  const typeField = operList.getField('type');
  const symField = operList.getField('symmetry_operation');
  const matrixFields = [
    operList.getField('matrix[1][1]'), operList.getField('matrix[1][2]'), operList.getField('matrix[1][3]'), operList.getField('vector[1]'),
    operList.getField('matrix[2][1]'), operList.getField('matrix[2][2]'), operList.getField('matrix[2][3]'), operList.getField('vector[2]'),
    operList.getField('matrix[3][1]'), operList.getField('matrix[3][2]'), operList.getField('matrix[3][3]'), operList.getField('vector[3]'),
  ];

  for (let i = 0; i < operList.rowCount; i++) {
    const id = presentStr(idField, i);
    if (!id) continue;
    if (map.has(id)) {
      throw new IdentityError('INVALID_INPUT', `Duplicate _pdbx_struct_oper_list.id: ${id}.`);
    }
    let matrix: number[] | null = new Array<number>(16);
    for (let k = 0; k < 12; k++) {
      const raw = presentStr(matrixFields[k], i);
      const value = raw === undefined ? undefined : tryParseStrictFloat(raw);
      if (value === undefined) {
        matrix = null;
        break;
      }
      matrix[k] = value;
    }
    if (matrix) {
      matrix[12] = 0;
      matrix[13] = 0;
      matrix[14] = 0;
      matrix[15] = 1;
      Object.freeze(matrix);
    }
    map.set(id, {
      id,
      matrix,
      type: presentStr(typeField, i),
      symmetryOperation: presentStr(symField, i),
    });
  }
  return map;
}

function readAssemblies(block: CifBlock, strictForAssemblyId?: string): AssemblyInfo[] {
  const asmGen = getCategory(block, 'pdbx_struct_assembly_gen');
  if (!asmGen || !asmGen.rowCount) return [];

  const failIfRequested = (assemblyId: string | undefined, detail: string) => {
    if (strictForAssemblyId !== undefined && (assemblyId === undefined || assemblyId === strictForAssemblyId)) {
      throw new IdentityError('INVALID_INPUT', detail);
    }
  };

  const operMap = readOperList(block);
  const detailsById = new Map<string, string>();
  const asmCat = getCategory(block, 'pdbx_struct_assembly');
  if (asmCat) {
    const asmIdField = asmCat.getField('id');
    const detailsField = asmCat.getField('details');
    for (let i = 0; i < asmCat.rowCount; i++) {
      const id = presentStr(asmIdField, i);
      const details = presentStr(detailsField, i);
      if (id && details) detailsById.set(id, details);
    }
  }

  const assemblyIdField = asmGen.getField('assembly_id');
  const operExprField = asmGen.getField('oper_expression');
  const asymListField = asmGen.getField('asym_id_list');
  if (!assemblyIdField || !operExprField || !asymListField) {
    failIfRequested(undefined, 'Incomplete _pdbx_struct_assembly_gen table.');
    return [];
  }

  type OpBuilder = {
    id: string;
    operList: string[];
    matrix: readonly number[];
    asymIds: Set<string>;
    symmetryOperation?: string;
    type?: string;
  };
  const assemblyBuilders = new Map<string, Map<string, OpBuilder>>();

  for (let i = 0; i < asmGen.rowCount; i++) {
    const assemblyId = presentStr(assemblyIdField, i);
    const expr = presentStr(operExprField, i);
    const rawAsyms = presentStr(asymListField, i);
    if (!assemblyId || !expr || !rawAsyms) {
      failIfRequested(assemblyId, `Incomplete assembly generator row for assembly ${assemblyId ?? '<unknown>'}.`);
      continue;
    }

    const asymIds = rawAsyms.split(',').map(s => s.trim()).filter(Boolean);
    if (!asymIds.length) {
      failIfRequested(assemblyId, `Empty asym_id_list for assembly ${assemblyId}.`);
      continue;
    }

    let operTuples: string[][];
    try {
      operTuples = parseOperExpression(expr);
    } catch (error) {
      if (strictForAssemblyId !== undefined && assemblyId === strictForAssemblyId) throw error;
      continue;
    }

    let opBuilders = assemblyBuilders.get(assemblyId);
    if (!opBuilders) {
      opBuilders = new Map();
      assemblyBuilders.set(assemblyId, opBuilders);
    }

    for (const operList of operTuples) {
      let matrix: readonly number[] = IDENTITY_MATRIX;
      let valid = true;
      for (const opId of operList) {
        const oper = operMap.get(opId);
        if (!oper || !oper.matrix) {
          failIfRequested(assemblyId, `Assembly ${assemblyId} references invalid or undeclared operator ${opId}.`);
          valid = false;
          break;
        }
        matrix = multiplyMat4(matrix, oper.matrix);
      }
      if (!valid) continue;

      const canonicalId = operList.join('-');
      const existing = opBuilders.get(canonicalId);
      if (existing) {
        for (const asym of asymIds) existing.asymIds.add(asym);
      } else {
        const single = operList.length === 1 ? operMap.get(operList[0]) : undefined;
        opBuilders.set(canonicalId, {
          id: canonicalId,
          operList,
          matrix: Object.freeze([...matrix]),
          asymIds: new Set(asymIds),
          symmetryOperation: single?.symmetryOperation,
          type: single?.type,
        });
      }
    }
  }

  return Array.from(assemblyBuilders, ([assemblyId, opBuilders]) =>
    Object.freeze({
      assemblyId,
      details: detailsById.get(assemblyId),
      operators: Object.freeze(
        Array.from(opBuilders.values(), builder =>
          Object.freeze({
            id: builder.id,
            operList: Object.freeze([...builder.operList]),
            mvsInstanceId: 'ASM-' + builder.operList.join('-'),
            asymIds: Object.freeze([...builder.asymIds]),
            matrix: builder.matrix,
            isIdentity: isIdentityMatrix(builder.matrix),
            symmetryOperation: builder.symmetryOperation,
            type: builder.type,
          }),
        ),
      ),
    }),
  );
}

function readHasExperimentalRefine(block: CifBlock): boolean {
  const refine = getCategory(block, 'refine');
  if (!refine || !refine.rowCount) return false;
  const resHigh = refine.getField('ls_d_res_high');
  const rWork = refine.getField('ls_R_factor_R_work');
  for (let i = 0; i < refine.rowCount; i++) {
    if (presentStr(resHigh, i) !== undefined || presentStr(rWork, i) !== undefined) {
      return true;
    }
  }
  return false;
}

function readDataUsage(block: CifBlock): readonly DataUsageRecord[] {
  const usage = getCategory(block, 'pdbx_data_usage');
  if (!usage || !usage.rowCount) return Object.freeze([]);
  const idField = usage.getField('id');
  const typeField = usage.getField('type');
  const nameField = usage.getField('name');
  const urlField = usage.getField('url');
  const detailsField = usage.getField('details');
  const records: DataUsageRecord[] = [];
  for (let i = 0; i < usage.rowCount; i++) {
    records.push(Object.freeze({
      id: presentStr(idField, i),
      type: presentStr(typeField, i),
      name: presentStr(nameField, i),
      url: presentStr(urlField, i),
      details: presentStr(detailsField, i),
    }));
  }
  return Object.freeze(records);
}

async function parseMmCifV2(
  bytes: Uint8Array,
  options: { modelId: string; assemblyId?: string; operatorId?: string },
): Promise<ParsedStructureV2> {
  const text = decodeUtf8Strict(bytes);
  // Reject PDB passed as mmCIF before invoking Mol*'s CIF parser (avoids Mol* console.log noise on HEADER).
  if (looksLikePdb(text)) {
    throw new IdentityError('FORMAT_MISMATCH', 'Input appears to be PDB, not mmCIF.');
  }

  const parsed = await parseCifText(text).run();
  if (parsed.isError) {
    throw new IdentityError('INVALID_INPUT', parsed.message);
  }

  const blocks = parsed.result.blocks;
  if (!blocks.length) {
    throw new IdentityError('INVALID_INPUT', 'No CIF data block found.');
  }

  const atomBlocks = blocks
    .map(block => ({ block, atomSite: getCategory(block, 'atom_site') }))
    .filter((entry): entry is { block: CifBlock; atomSite: CifCategory } => entry.atomSite !== undefined);

  if (atomBlocks.length !== 1) {
    throw new IdentityError('INVALID_INPUT', `Expected exactly one _atom_site block, found ${atomBlocks.length}.`);
  }

  const { block, atomSite } = atomBlocks[0];
  if (!atomSite.rowCount) {
    throw new IdentityError('INVALID_INPUT', '_atom_site contains zero rows.');
  }

  const idField = atomSite.getField('id');
  const groupField = atomSite.getField('group_PDB');
  const labelAtomField = atomSite.getField('label_atom_id');
  const labelAltField = atomSite.getField('label_alt_id');
  const labelCompField = atomSite.getField('label_comp_id');
  const labelAsymField = atomSite.getField('label_asym_id');
  const labelSeqField = atomSite.getField('label_seq_id');
  const insCodeField = atomSite.getField('pdbx_PDB_ins_code');
  const xField = atomSite.getField('Cartn_x');
  const yField = atomSite.getField('Cartn_y');
  const zField = atomSite.getField('Cartn_z');
  const authSeqField = atomSite.getField('auth_seq_id');
  const authCompField = atomSite.getField('auth_comp_id');
  const authAsymField = atomSite.getField('auth_asym_id');
  const authAtomField = atomSite.getField('auth_atom_id');
  const modelNumField = atomSite.getField('pdbx_PDB_model_num');

  if (!idField || !xField || !yField || !zField || !labelAtomField || !labelCompField || !labelAsymField) {
    throw new IdentityError('INVALID_INPUT', 'Missing mandatory _atom_site columns.');
  }

  const availableModels: string[] = [];
  const seenModels = new Set<string>();
  const seenAtomIdsByModel = new Map<string, Set<string>>();
  const modelAtoms: AtomSource[] = [];

  for (let i = 0; i < atomSite.rowCount; i++) {
    const atomRecordId = presentStr(idField, i);
    if (!atomRecordId) {
      throw new IdentityError('INVALID_INPUT', `Missing _atom_site.id at row ${i + 1}.`);
    }
    rejectUnterminatedQuote(atomRecordId, '_atom_site.id');

    let group: 'ATOM' | 'HETATM' = 'ATOM';
    if (groupField) {
      const rawGroup = presentStr(groupField, i);
      if (rawGroup !== 'ATOM' && rawGroup !== 'HETATM') {
        throw new IdentityError('INVALID_INPUT', `Invalid _atom_site.group_PDB at row ${i + 1}: ${rawGroup ?? '<empty>'}`);
      }
      group = rawGroup;
    }

    const modelNumber = presentStr(modelNumField, i) ?? '1';
    rejectUnterminatedQuote(modelNumber, '_atom_site.pdbx_PDB_model_num');
    if (!seenModels.has(modelNumber)) {
      seenModels.add(modelNumber);
      availableModels.push(modelNumber);
    }
    recordUniqueAtomId(seenAtomIdsByModel, modelNumber, atomRecordId, '_atom_site.id');

    const rawX = presentStr(xField, i);
    const rawY = presentStr(yField, i);
    const rawZ = presentStr(zField, i);
    if (rawX === undefined || rawY === undefined || rawZ === undefined) {
      throw new IdentityError('INVALID_INPUT', `Missing coordinate at _atom_site.id ${atomRecordId}.`);
    }
    const x = parseStrictFloat(rawX, 'Cartn_x');
    const y = parseStrictFloat(rawY, 'Cartn_y');
    const z = parseStrictFloat(rawZ, 'Cartn_z');

    const labelAsymId = presentStr(labelAsymField, i);
    const labelCompId = presentStr(labelCompField, i);
    const labelAtomId = presentStr(labelAtomField, i);
    if (!labelAsymId || !labelCompId || !labelAtomId) {
      throw new IdentityError('INVALID_INPUT', `Missing label identifier at _atom_site.id ${atomRecordId}.`);
    }
    rejectUnterminatedQuote(labelAsymId, '_atom_site.label_asym_id');
    rejectUnterminatedQuote(labelCompId, '_atom_site.label_comp_id');
    rejectUnterminatedQuote(labelAtomId, '_atom_site.label_atom_id');

    const rawLabelSeq = presentStr(labelSeqField, i);
    const labelSeqId = rawLabelSeq === undefined ? undefined : parseStrictInt(rawLabelSeq, '_atom_site.label_seq_id');

    const authAsymId = presentStr(authAsymField, i) ?? labelAsymId;
    const authCompId = presentStr(authCompField, i) ?? labelCompId;
    const authAtomId = presentStr(authAtomField, i) ?? labelAtomId;
    const authSeqId = presentStr(authSeqField, i) ?? (labelSeqId !== undefined ? String(labelSeqId) : undefined);
    if (!authSeqId) {
      throw new IdentityError('INVALID_INPUT', `Missing sequence identifier at _atom_site.id ${atomRecordId}.`);
    }
    rejectUnterminatedQuote(authAsymId, '_atom_site.auth_asym_id');
    rejectUnterminatedQuote(authCompId, '_atom_site.auth_comp_id');
    rejectUnterminatedQuote(authAtomId, '_atom_site.auth_atom_id');
    rejectUnterminatedQuote(authSeqId, '_atom_site.auth_seq_id');

    const altLoc = presentStr(labelAltField, i);
    if (altLoc !== undefined) rejectUnterminatedQuote(altLoc, '_atom_site.label_alt_id');
    const insertionCode = presentStr(insCodeField, i);
    if (insertionCode !== undefined) rejectUnterminatedQuote(insertionCode, '_atom_site.pdbx_PDB_ins_code');

    if (modelNumber === options.modelId) {
      modelAtoms.push({
        group,
        atomRecordId,
        modelNumber,
        labelAsymId,
        labelSeqId,
        labelCompId,
        labelAtomId,
        authAsymId,
        authSeqId,
        authCompId,
        authAtomId,
        insertionCode,
        altLoc,
        xyz: [x, y, z],
      });
    }
  }

  if (!seenModels.has(options.modelId)) {
    throw new IdentityError('UNSUPPORTED_MODEL', `Model ${options.modelId} does not exist (available: ${availableModels.join(', ')}).`);
  }

  const availableAssemblies = readAssemblies(block, options.assemblyId);
  let resolvedAssemblyId: string | undefined;
  let resolvedOperatorId: string | undefined;
  let selectedOperator: AssemblyOperatorInfo | undefined;
  let selectedAtoms = modelAtoms;

  if (options.assemblyId !== undefined || options.operatorId !== undefined) {
    if (options.assemblyId === undefined) {
      throw new IdentityError('UNSUPPORTED_ASSEMBLY', 'operatorId requires an explicit assemblyId.');
    }
    const assembly = availableAssemblies.find(item => item.assemblyId === options.assemblyId);
    if (!assembly || !assembly.operators.length) {
      throw new IdentityError('UNSUPPORTED_ASSEMBLY', `Assembly ${options.assemblyId} is not declared.`);
    }
    if (options.operatorId === undefined) {
      if (assembly.operators.length > 1) {
        throw new IdentityError('AMBIGUOUS_OPERATOR', `Assembly ${options.assemblyId} defines multiple operators (${assembly.operators.map(o => o.id).join(', ')}).`);
      }
      selectedOperator = assembly.operators[0];
    } else {
      selectedOperator = assembly.operators.find(op => op.id === options.operatorId);
      if (!selectedOperator) {
        throw new IdentityError('UNSUPPORTED_OPERATOR', `Operator ${options.operatorId} is not declared for assembly ${options.assemblyId}.`);
      }
    }
    const allowedAsyms = new Set(selectedOperator.asymIds);
    selectedAtoms = modelAtoms.filter(atom => atom.labelAsymId !== undefined && allowedAsyms.has(atom.labelAsymId));
    if (!selectedAtoms.length) {
      throw new IdentityError('UNSUPPORTED_ASSEMBLY', `Assembly ${options.assemblyId} operator ${selectedOperator.id} selects zero atoms in model ${options.modelId}.`);
    }
    resolvedAssemblyId = assembly.assemblyId;
    resolvedOperatorId = selectedOperator.id;
  }

  const entryCat = getCategory(block, 'entry');
  const entryId = presentStr(entryCat?.getField('id'), 0) ?? (block.header || undefined);
  const instanceId = resolvedAssemblyId !== undefined
    ? `assembly:${resolvedAssemblyId}/operator:${resolvedOperatorId}`
    : 'deposited';

  const metadata: StructureMetadata = Object.freeze({
    entryId,
    format: 'mmCIF',
    availableModels: Object.freeze(availableModels),
    availableAssemblies: Object.freeze(availableAssemblies),
    selectedOperator,
    hasExperimentalRefine: readHasExperimentalRefine(block),
    dataUsage: readDataUsage(block),
  });

  return {
    atoms: selectedAtoms,
    assemblyId: resolvedAssemblyId,
    operatorId: resolvedOperatorId,
    instanceId,
    metadata,
  };
}

async function parsePdbV2(
  bytes: Uint8Array,
  options: { modelId: string; assemblyId?: string; operatorId?: string },
): Promise<ParsedStructureV2> {
  const text = decodeUtf8Strict(bytes);
  const parsed = await parsePDB(text).run();
  if (parsed.isError) {
    throw new IdentityError('INVALID_INPUT', parsed.message);
  }

  const { data, indices, count } = parsed.result.lines;

  for (let i = 0; i < count; i++) {
    const trimmed = data.substring(indices[2 * i], indices[2 * i + 1]).trimStart();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (/^data_/i.test(trimmed)) {
      throw new IdentityError('FORMAT_MISMATCH', 'Input appears to be mmCIF, not PDB.');
    }
    break;
  }

  if (options.assemblyId !== undefined || options.operatorId !== undefined) {
    throw new IdentityError('UNSUPPORTED_ASSEMBLY', 'Constrained PDB subset does not support biological assemblies; convert to mmCIF.');
  }

  let entryId: string | undefined;
  let inModel = false;
  let hasModelRecords = false;
  let sawBareAtoms = false;
  let currentModel: string | undefined;
  let currentModelAtomCount = 0;

  const availableModels: string[] = [];
  const seenModels = new Set<string>();
  const seenAtomIdsByModel = new Map<string, Set<string>>();
  const modelAtoms: AtomSource[] = [];

  for (let i = 0; i < count; i++) {
    const line = data.substring(indices[2 * i], indices[2 * i + 1]);

    if (entryId === undefined && line.startsWith('HEADER') && line.length >= 66) {
      const code = line.slice(62, 66).trim();
      if (code) entryId = code;
      continue;
    }

    if (/^MODEL(?:\s|$)/.test(line)) {
      if (inModel || sawBareAtoms) {
        throw new IdentityError('INVALID_INPUT', `Malformed MODEL structure at line ${i + 1}.`);
      }
      const rawModel = line.slice(6).trim();
      if (!UNSIGNED_INT_RE.test(rawModel)) {
        throw new IdentityError('INVALID_INPUT', `Invalid PDB MODEL number at line ${i + 1}: ${rawModel || '<empty>'}`);
      }
      const modelValue = Number(rawModel);
      if (!Number.isSafeInteger(modelValue) || modelValue < 1) {
        throw new IdentityError('INVALID_INPUT', `Out-of-range PDB MODEL number at line ${i + 1}: ${rawModel}`);
      }
      const modelNum = String(modelValue);
      if (seenModels.has(modelNum)) {
        throw new IdentityError('INVALID_INPUT', `Duplicate PDB MODEL ${modelNum} at line ${i + 1}.`);
      }
      seenModels.add(modelNum);
      availableModels.push(modelNum);
      inModel = true;
      hasModelRecords = true;
      currentModel = modelNum;
      currentModelAtomCount = 0;
      continue;
    }

    if (/^ENDMDL(?:\s|$)/.test(line)) {
      if (!inModel || currentModelAtomCount === 0) {
        throw new IdentityError('INVALID_INPUT', `Unexpected or empty ENDMDL at line ${i + 1}.`);
      }
      inModel = false;
      currentModel = undefined;
      continue;
    }

    if (line.startsWith('ATOM') && !line.startsWith('ATOM  ')) {
      throw new IdentityError('UNSUPPORTED_FORMAT', `PDB column overflow in record prefix at line ${i + 1}; convert to mmCIF.`);
    }

    if (!line.startsWith('ATOM  ') && !line.startsWith('HETATM')) continue;

    if (hasModelRecords && !inModel) {
      throw new IdentityError('INVALID_INPUT', `PDB atom record outside MODEL/ENDMDL block at line ${i + 1}.`);
    }

    const modelNumber = inModel ? currentModel! : '1';
    if (!inModel) {
      sawBareAtoms = true;
      if (!seenModels.has('1')) {
        seenModels.add('1');
        availableModels.push('1');
      }
    }

    if (line.length < 54) {
      throw new IdentityError('UNSUPPORTED_FORMAT', `PDB atom line shorter than 54 columns at line ${i + 1}; convert to mmCIF.`);
    }
    if (line[11] !== ' ' || line[20] !== ' ' || line.slice(27, 30) !== '   ') {
      throw new IdentityError('UNSUPPORTED_FORMAT', `PDB fixed-column overflow at line ${i + 1}; convert to mmCIF.`);
    }

    const rawSerial = line.slice(6, 11).trim();
    if (!rawSerial) {
      throw new IdentityError('INVALID_INPUT', `Missing PDB atom serial at line ${i + 1}.`);
    }
    if (!UNSIGNED_INT_RE.test(rawSerial)) {
      if (HYBRID36_RE.test(rawSerial)) {
        throw new IdentityError('UNSUPPORTED_FORMAT', `PDB Hybrid-36 serial ${rawSerial} (>99,999 atoms) at line ${i + 1}; convert to mmCIF.`);
      }
      throw new IdentityError('INVALID_INPUT', `Invalid PDB atom serial ${rawSerial} at line ${i + 1}.`);
    }
    const serialNumber = Number(rawSerial);
    if (!Number.isSafeInteger(serialNumber) || serialNumber < 1 || serialNumber > MAX_PDB_SERIAL) {
      throw new IdentityError('UNSUPPORTED_FORMAT', `PDB atom serial ${rawSerial} exceeds 99,999 at line ${i + 1}; convert to mmCIF.`);
    }

    currentModelAtomCount++;
    if (currentModelAtomCount > MAX_PDB_SERIAL) {
      throw new IdentityError('UNSUPPORTED_FORMAT', 'PDB model exceeds 99,999 atoms; convert to mmCIF.');
    }

    const canonicalSerial = String(serialNumber);
    recordUniqueAtomId(seenAtomIdsByModel, modelNumber, canonicalSerial, 'PDB atom serial');

    const authAtomId = line.slice(12, 16).trim();
    const authCompId = line.slice(17, 20).trim();
    if (!authAtomId || !authCompId) {
      throw new IdentityError('INVALID_INPUT', `Missing PDB atom or residue name at line ${i + 1}.`);
    }

    const authSeqId = line.slice(22, 26).trim();
    if (!authSeqId) {
      throw new IdentityError('INVALID_INPUT', `Missing PDB residue sequence number at line ${i + 1}.`);
    }
    if (!INT_RE.test(authSeqId)) {
      if (HYBRID36_RE.test(authSeqId)) {
        throw new IdentityError('UNSUPPORTED_FORMAT', `PDB Hybrid-36 residue sequence ${authSeqId} at line ${i + 1}; convert to mmCIF.`);
      }
      throw new IdentityError('INVALID_INPUT', `Invalid PDB residue sequence ${authSeqId} at line ${i + 1}.`);
    }

    const rawInsCode = line[26];
    if (rawInsCode >= '0' && rawInsCode <= '9') {
      throw new IdentityError('UNSUPPORTED_FORMAT', `PDB residue sequence overflow into insertion code column 27 at line ${i + 1}; convert to mmCIF.`);
    }

    const x = parseStrictFloat(line.slice(30, 38).trim(), 'PDB x');
    const y = parseStrictFloat(line.slice(38, 46).trim(), 'PDB y');
    const z = parseStrictFloat(line.slice(46, 54).trim(), 'PDB z');

    if (modelNumber === options.modelId) {
      modelAtoms.push({
        group: line.startsWith('ATOM  ') ? 'ATOM' : 'HETATM',
        atomRecordId: canonicalSerial,
        modelNumber,
        authAtomId,
        altLoc: line[16].trim() || undefined,
        authCompId,
        authAsymId: line[21].trim(),
        authSeqId,
        insertionCode: rawInsCode.trim() || undefined,
        xyz: [x, y, z],
      });
    }
  }

  if (inModel) {
    throw new IdentityError('INVALID_INPUT', 'Unclosed PDB MODEL record (missing ENDMDL).');
  }
  if (!availableModels.length) {
    throw new IdentityError('INVALID_INPUT', 'PDB input contains no ATOM or HETATM records.');
  }
  if (!seenModels.has(options.modelId)) {
    throw new IdentityError('UNSUPPORTED_MODEL', `Model ${options.modelId} does not exist (available: ${availableModels.join(', ')}).`);
  }

  const metadata: StructureMetadata = Object.freeze({
    entryId,
    format: 'PDB',
    availableModels: Object.freeze(availableModels),
    availableAssemblies: Object.freeze([]),
    hasExperimentalRefine: false,
    dataUsage: Object.freeze([]),
  });

  return {
    atoms: modelAtoms,
    instanceId: 'deposited',
    metadata,
  };
}

export async function readStructureV2(
  bytes: Uint8Array,
  options: { format: StructureFormat; modelId: string; assemblyId?: string; operatorId?: string },
): Promise<ParsedStructureV2> {
  return options.format === 'mmCIF' ? parseMmCifV2(bytes, options) : parsePdbV2(bytes, options);
}
