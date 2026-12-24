import { archiveMetadata, archives, readAtoms } from './archive.js';
import { readStructureV2 } from './structure-v2.js';
import {
  ARCHIVE_V1,
  GRANULARITIES,
  IdentityError,
  STRUCTURE_V2,
  SUPPORTED_PARSER_VERSIONS,
  type Atom,
  type Granularity,
  type LoadOptions,
  type MolecularAnchor,
  type ParserVersion,
  type StructureIndex,
  type StructureInstance,
  type StructureMetadata,
  type StructureRef,
} from './types.js';

export {
  ARCHIVE_V1,
  GRANULARITIES,
  IDENTITY_ERROR_CODES,
  IdentityError,
  STRUCTURE_V2,
  SUPPORTED_PARSER_VERSIONS,
} from './types.js';
export type {
  AnchorVersionMappingResult,
  AnchorVersionPair,
  AssemblyInfo,
  AssemblyOperatorInfo,
  Atom,
  CrossVersionAtomMapping,
  CrossVersionIdentityMap,
  DataUsageRecord,
  Granularity,
  IdentityErrorCode,
  LoadOptions,
  MolecularAnchor,
  ParserVersion,
  StructureFormat,
  StructureIndex,
  StructureInstance,
  StructureMetadata,
  StructureRef,
} from './types.js';
export { mapAnchorVersion, mapStructureIdentity } from './mapping.js';

async function digest(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function buildIndex(
  parserVersion: ParserVersion,
  ref: StructureRef,
  instance: StructureInstance,
  atoms: readonly Atom[],
  metadata: StructureMetadata,
): StructureIndex {
  const byId = new Map(atoms.map(atom => [atom.objectId, atom]));

  function resolve(anchor: MolecularAnchor): Atom[] {
    if (anchor?.kind !== 'molecular-object' || !GRANULARITIES.includes(anchor.granularity)) {
      throw new IdentityError('INVALID_ANCHOR');
    }
    if (anchor.parserVersion !== parserVersion) {
      throw new IdentityError('UNSUPPORTED_VERSION');
    }
    const source = anchor.instance;
    if (
      source?.structure?.id !== ref.id ||
      source.structure.revision !== ref.revision ||
      source.sha256 !== instance.sha256 ||
      source.modelId !== instance.modelId ||
      source.assemblyId !== instance.assemblyId ||
      source.operatorId !== instance.operatorId ||
      source.instanceId !== instance.instanceId ||
      source.frameId !== instance.frameId ||
      source.unit !== instance.unit
    ) {
      throw new IdentityError('INSTANCE_MISMATCH');
    }
    const ids = anchor.objectIds;
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) {
      throw new IdentityError('INVALID_OBJECT_SET');
    }
    return Array.from(ids, id => {
      const atom = byId.get(id);
      if (!atom) throw new IdentityError('OBJECT_NOT_FOUND');
      return atom;
    });
  }

  function anchor(ids: readonly string[], granularity: Granularity): MolecularAnchor {
    const value: MolecularAnchor = {
      kind: 'molecular-object',
      parserVersion,
      instance,
      objectIds: [...ids],
      granularity,
    };
    resolve(value);
    return value;
  }

  function findAtom(query: Partial<Omit<Atom, 'xyz'>>): Atom {
    const terms = Object.entries(query);
    const matches = atoms.filter(atom =>
      terms.every(([key, value]) => Object.hasOwn(atom, key) && atom[key as keyof Atom] === value));
    if (!matches.length) throw new IdentityError('OBJECT_NOT_FOUND');
    if (matches.length > 1) throw new IdentityError('AMBIGUOUS_OBJECT');
    return matches[0];
  }

  return Object.freeze({ parserVersion, instance, atoms, metadata, anchor, resolve, findAtom });
}

export async function loadStructure(input: Uint8Array, options: LoadOptions): Promise<StructureIndex> {
  const { structure, format, assemblyId, operatorId, modelId = '1', symmetryExpansion } = options;
  if (
    !structure ||
    typeof structure.id !== 'string' ||
    !structure.id.trim() ||
    !Number.isSafeInteger(structure.revision) ||
    structure.revision < 1
  ) {
    throw new IdentityError('INVALID_REFERENCE');
  }
  const ref: StructureRef = Object.freeze({ id: structure.id, revision: structure.revision });

  const requestedVersion = options.parserVersion ?? ARCHIVE_V1;
  if (!(SUPPORTED_PARSER_VERSIONS as readonly string[]).includes(requestedVersion)) {
    throw new IdentityError('UNSUPPORTED_VERSION');
  }
  const parserVersion = requestedVersion as ParserVersion;

  if (symmetryExpansion !== undefined && symmetryExpansion !== 'none') {
    throw new IdentityError('UNSUPPORTED_FEATURE', `Unsupported symmetryExpansion: ${symmetryExpansion}`);
  }
  if (format !== 'mmCIF' && format !== 'PDB') {
    throw new IdentityError('UNSUPPORTED_FORMAT');
  }
  if (!(input instanceof Uint8Array) || !input.byteLength) {
    throw new IdentityError('EMPTY_INPUT');
  }

  const bytes = new Uint8Array(input);
  const sha256 = await digest(bytes);

  if (parserVersion === ARCHIVE_V1) {
    if (modelId !== '1') throw new IdentityError('UNSUPPORTED_MODEL');
    const archive = archives.find(file => file.sha256 === sha256);
    if (!archive) throw new IdentityError('UNSUPPORTED_SOURCE');
    if (archive.format !== format) throw new IdentityError('FORMAT_MISMATCH');
    if (assemblyId !== undefined || operatorId !== undefined) {
      if (archive.name !== '1HHO.cif' || assemblyId !== '1') throw new IdentityError('UNSUPPORTED_ASSEMBLY');
      if (operatorId === undefined) throw new IdentityError('AMBIGUOUS_OPERATOR');
      if (operatorId !== '1' && operatorId !== '2') throw new IdentityError('UNSUPPORTED_OPERATOR');
    }

    const instanceId = assemblyId ? 'assembly:1/operator:' + operatorId : 'deposited';
    const namespace = await digest(new TextEncoder().encode(JSON.stringify([parserVersion, ref, sha256, modelId, instanceId])));
    const instance: StructureInstance = Object.freeze({
      structure: ref,
      sha256,
      modelId,
      assemblyId,
      operatorId,
      instanceId,
      frameId: 'source:' + namespace,
      unit: 'angstrom',
    });
    const atoms = readAtoms(new TextDecoder().decode(bytes), format, namespace);
    const metadata = archiveMetadata(archive.name, format, assemblyId, operatorId);
    return buildIndex(parserVersion, ref, instance, atoms, metadata);
  }

  // structure-v2
  if (typeof modelId !== 'string' || !modelId.trim()) {
    throw new IdentityError('UNSUPPORTED_MODEL');
  }
  const parsed = await readStructureV2(bytes, { format, modelId, assemblyId, operatorId });
  const namespace = await digest(
    new TextEncoder().encode(JSON.stringify([parserVersion, ref, sha256, modelId, parsed.instanceId])),
  );
  const instance: StructureInstance = Object.freeze({
    structure: ref,
    sha256,
    modelId,
    assemblyId: parsed.assemblyId,
    operatorId: parsed.operatorId,
    instanceId: parsed.instanceId,
    frameId: 'source:' + namespace,
    unit: 'angstrom',
  });
  const atoms = Object.freeze(
    parsed.atoms.map(site => {
      Object.freeze(site.xyz);
      return Object.freeze({ ...site, objectId: namespace + '.' + site.atomRecordId });
    }),
  );
  return buildIndex(parserVersion, ref, instance, atoms, parsed.metadata);
}
