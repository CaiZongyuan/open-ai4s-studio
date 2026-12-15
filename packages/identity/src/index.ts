import { archives, readAtoms, type Atom } from './archive.js';
export type { Atom } from './archive.js';

const parserVersion = 'archive-v1';
const granularities = ['atom', 'residue', 'chain', 'component'] as const;
type Granularity = typeof granularities[number];
type StructureRef = Readonly<{ id: string; revision: number }>;

export type LoadOptions = {
  structure: StructureRef;
  format: 'mmCIF' | 'PDB';
  modelId?: string;
  assemblyId?: string;
  operatorId?: string;
  parserVersion?: string;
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

export class IdentityError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function loadStructure(input: Uint8Array, options: LoadOptions) {
  const { structure, format, assemblyId, operatorId, modelId = '1' } = options;
  if (!structure || typeof structure.id !== 'string' || !structure.id.trim() ||
      !Number.isSafeInteger(structure.revision) || structure.revision < 1) {
    throw new IdentityError('INVALID_REFERENCE');
  }
  const ref = Object.freeze({ id: structure.id, revision: structure.revision });
  if (options.parserVersion !== undefined && options.parserVersion !== parserVersion) {
    throw new IdentityError('UNSUPPORTED_VERSION');
  }
  if (modelId !== '1') throw new IdentityError('UNSUPPORTED_MODEL');
  if (format !== 'mmCIF' && format !== 'PDB') throw new IdentityError('UNSUPPORTED_FORMAT');
  if (!input.byteLength) throw new IdentityError('EMPTY_INPUT');
  const bytes = new Uint8Array(input);
  const sha256 = await digest(bytes);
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
    structure: ref, sha256, modelId, assemblyId, operatorId, instanceId,
    frameId: 'source:' + namespace, unit: 'angstrom',
  });
  const atoms = readAtoms(new TextDecoder().decode(bytes), format, namespace);
  const byId = new Map(atoms.map(atom => [atom.objectId, atom]));

  function resolve(anchor: MolecularAnchor): Atom[] {
    if (anchor?.kind !== 'molecular-object' || !granularities.includes(anchor.granularity)) {
      throw new IdentityError('INVALID_ANCHOR');
    }
    if (anchor.parserVersion !== parserVersion) throw new IdentityError('UNSUPPORTED_VERSION');
    const source = anchor.instance;
    if (source?.structure?.id !== ref.id || source.structure.revision !== ref.revision ||
        source.sha256 !== sha256 || source.modelId !== modelId || source.assemblyId !== assemblyId ||
        source.operatorId !== operatorId || source.instanceId !== instanceId ||
        source.frameId !== instance.frameId || source.unit !== instance.unit) {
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
      kind: 'molecular-object', parserVersion, instance, objectIds: [...ids], granularity,
    };
    resolve(value);
    return value;
  }

  function findAtom(query: Partial<Omit<Atom, 'xyz'>>): Atom {
    const terms = Object.entries(query);
    const matches = atoms.filter(atom => terms.every(([key, value]) =>
      Object.hasOwn(atom, key) && atom[key as keyof Atom] === value));
    if (!matches.length) throw new IdentityError('OBJECT_NOT_FOUND');
    if (matches.length > 1) throw new IdentityError('AMBIGUOUS_OBJECT');
    return matches[0];
  }

  return Object.freeze({ parserVersion, instance, atoms, anchor, resolve, findAtom });
}
