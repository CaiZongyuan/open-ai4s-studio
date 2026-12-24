export const ARCHIVE_V1 = 'archive-v1' as const;
export const STRUCTURE_V2 = 'structure-v2' as const;
export const SUPPORTED_PARSER_VERSIONS = Object.freeze([ARCHIVE_V1, STRUCTURE_V2] as const);
export type ParserVersion = typeof SUPPORTED_PARSER_VERSIONS[number];

export const GRANULARITIES = Object.freeze(['atom', 'residue', 'chain', 'component'] as const);
export type Granularity = typeof GRANULARITIES[number];

export type StructureFormat = 'mmCIF' | 'PDB';
export type StructureRef = Readonly<{ id: string; revision: number }>;

export const IDENTITY_ERROR_CODES = Object.freeze([
  'INVALID_REFERENCE',
  'UNSUPPORTED_VERSION',
  'UNSUPPORTED_FORMAT',
  'UNSUPPORTED_FEATURE',
  'EMPTY_INPUT',
  'INVALID_INPUT',
  'UNSUPPORTED_SOURCE',
  'FORMAT_MISMATCH',
  'UNSUPPORTED_MODEL',
  'UNSUPPORTED_ASSEMBLY',
  'AMBIGUOUS_OPERATOR',
  'UNSUPPORTED_OPERATOR',
  'INVALID_ANCHOR',
  'INSTANCE_MISMATCH',
  'INVALID_OBJECT_SET',
  'OBJECT_NOT_FOUND',
  'AMBIGUOUS_OBJECT',
] as const);
export type IdentityErrorCode = typeof IDENTITY_ERROR_CODES[number];

export class IdentityError extends Error {
  readonly code: IdentityErrorCode;
  constructor(code: IdentityErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'IdentityError';
    this.code = code;
  }
}

export type Atom = Readonly<{
  objectId: string;
  atomRecordId: string;
  modelNumber: string;
  group: 'ATOM' | 'HETATM';
  authAsymId: string;
  authSeqId: string;
  authCompId: string;
  authAtomId: string;
  labelAsymId?: string;
  labelSeqId?: number;
  labelCompId?: string;
  labelAtomId?: string;
  insertionCode?: string;
  altLoc?: string;
  xyz: readonly number[];
}>;

export type AtomSource = Omit<Atom, 'objectId'>;

export type LoadOptions = {
  structure: StructureRef;
  format: StructureFormat;
  modelId?: string;
  assemblyId?: string;
  operatorId?: string;
  parserVersion?: string;
  symmetryExpansion?: string;
};

export type StructureInstance = Readonly<{
  structure: StructureRef;
  sha256: string;
  modelId: string;
  assemblyId?: string;
  operatorId?: string;
  instanceId: string;
  frameId: string;
  unit: 'angstrom';
}>;

export type MolecularAnchor = {
  kind: 'molecular-object';
  parserVersion: string;
  instance: StructureInstance;
  objectIds: string[];
  granularity: Granularity;
};

export type AssemblyOperatorInfo = Readonly<{
  id: string;
  operList: readonly string[];
  mvsInstanceId: string;
  asymIds: readonly string[];
  matrix: readonly number[];
  isIdentity: boolean;
  symmetryOperation?: string;
  type?: string;
}>;

export type AssemblyInfo = Readonly<{
  assemblyId: string;
  details?: string;
  operators: readonly AssemblyOperatorInfo[];
}>;

export type DataUsageRecord = Readonly<{
  id?: string;
  type?: string;
  name?: string;
  url?: string;
  details?: string;
}>;

export type StructureMetadata = Readonly<{
  entryId?: string;
  format: StructureFormat;
  availableModels: readonly string[];
  availableAssemblies: readonly AssemblyInfo[];
  selectedOperator?: AssemblyOperatorInfo;
  hasExperimentalRefine: boolean;
  dataUsage: readonly DataUsageRecord[];
}>;

export type StructureIndex = Readonly<{
  parserVersion: ParserVersion;
  instance: StructureInstance;
  atoms: readonly Atom[];
  metadata: StructureMetadata;
  anchor(ids: readonly string[], granularity: Granularity): MolecularAnchor;
  resolve(anchor: MolecularAnchor): Atom[];
  findAtom(query: Partial<Omit<Atom, 'xyz'>>): Atom;
}>;

export type CrossVersionAtomMapping =
  | Readonly<{
      status: 'unique';
      atomRecordId: string;
      sourceObjectId: string;
      targetObjectId: string;
    }>
  | Readonly<{
      status: 'missing';
      atomRecordId: string;
      sourceObjectId: string;
      reason: 'missing-target-record';
    }>
  | Readonly<{
      status: 'ambiguous';
      atomRecordId: string;
      sourceObjectId: string;
      reason: 'duplicate-source-record' | 'duplicate-target-record';
    }>
  | Readonly<{
      status: 'incompatible';
      atomRecordId: string;
      sourceObjectId: string;
      targetObjectId?: string;
      reason: 'atom-record-mismatch';
    }>;

export type CrossVersionIdentityMap = Readonly<{
  status: 'exact' | 'partial' | 'ambiguous' | 'incompatible';
  sourceParserVersion: ParserVersion;
  targetParserVersion: ParserVersion;
  sameStructureRef: boolean;
  reasons: readonly string[];
  entries: readonly CrossVersionAtomMapping[];
  unmatchedTargetObjectIds: readonly string[];
  summary: Readonly<{
    totalSource: number;
    totalTarget: number;
    matched: number;
    missing: number;
    ambiguous: number;
    incompatible: number;
    unmatchedTarget: number;
  }>;
}>;

export type AnchorVersionPair = Readonly<{
  atomRecordId: string;
  sourceObjectId: string;
  targetObjectId: string;
}>;

export type AnchorVersionMappingResult =
  | Readonly<{
      ok: true;
      status: 'mapped';
      sourceParserVersion: ParserVersion;
      targetParserVersion: ParserVersion;
      anchor: MolecularAnchor;
      pairs: readonly AnchorVersionPair[];
    }>
  | Readonly<{
      ok: false;
      status: 'missing' | 'ambiguous' | 'incompatible';
      sourceParserVersion: ParserVersion;
      targetParserVersion: ParserVersion;
      reasons: readonly string[];
      pairs: readonly AnchorVersionPair[];
      unmapped: readonly CrossVersionAtomMapping[];
    }>;
