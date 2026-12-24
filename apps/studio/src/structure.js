import { asset, refOf } from './api';

const letters = { ALA:'A', ARG:'R', ASN:'N', ASP:'D', CYS:'C', GLN:'Q', GLU:'E', GLY:'G', HIS:'H', ILE:'I',
  LEU:'L', LYS:'K', MET:'M', PHE:'F', PRO:'P', SER:'S', THR:'T', TRP:'W', TYR:'Y', VAL:'V' };
const waters = new Set(['HOH', 'DOD', 'WAT', 'H2O']);

export async function hydrate(projectId, docs, structure) {
  const { instance, format, parserVersion } = structure.payload;
  const group = docs.filter(d => d.kind === 'structure' &&
    d.payload.parserVersion === parserVersion &&
    d.payload.instance.sha256 === instance.sha256 &&
    d.payload.instance.modelId === instance.modelId &&
    d.payload.instance.assemblyId === instance.assemblyId);
  const indexes = new Map();
  const copies = {};
  for (const item of [...group.filter(item => item.id !== structure.id), structure]) {
    const bytes = await asset(projectId, item.assets[1].assetId);
    const { instance: source, atoms } = JSON.parse(new TextDecoder().decode(bytes));
    const byId = new Map(atoms.map(a => [a.objectId, a]));
    indexes.set(source.instanceId, { ...item.payload, atoms, byId });
    if (source.operatorId) copies[source.operatorId] = refOf(item);
  }
  const source = {
    ...refOf(structure),
    format,
    parserVersion,
    sha256: instance.sha256,
    modelId: instance.modelId,
    ...(instance.assemblyId !== undefined ? { assemblyId: instance.assemblyId } : {}),
    ...(instance.operatorId !== undefined ? { operatorId: instance.operatorId } : {}),
  };
  if (Object.keys(copies).length > 0) source.copies = copies;
  const current = indexes.get(instance.instanceId);
  const residues = new Map();
  const chains = new Map();
  const ligandMap = new Map();
  for (const atom of current.atoms) {
    if (atom.group === 'ATOM') {
      const key = [atom.authAsymId, atom.authSeqId, atom.insertionCode ?? '', atom.authCompId].join('/');
      if (!residues.has(key)) residues.set(key, {
        key, chain: atom.authAsymId, number: atom.authSeqId, insertionCode: atom.insertionCode,
        name: atom.authCompId, ids: [], letter: letters[atom.authCompId] ?? 'X',
      });
      const residue = residues.get(key);
      residue.ids.push(atom.objectId);
      if (!chains.has(atom.authAsymId)) chains.set(atom.authAsymId, new Set());
      chains.get(atom.authAsymId).add(residue);
    } else if (atom.group === 'HETATM' && !waters.has(atom.authCompId.toUpperCase())) {
      const key = [atom.authAsymId, atom.authCompId, atom.authSeqId, atom.insertionCode ?? ''].join('/');
      if (!ligandMap.has(key)) ligandMap.set(key, {
        key, chain: atom.authAsymId, number: atom.authSeqId, insertionCode: atom.insertionCode,
        name: atom.authCompId, ids: [],
      });
      ligandMap.get(key).ids.push(atom.objectId);
    }
  }
  const ligands = [...ligandMap.values()].sort((a, b) => b.ids.length - a.ids.length);
  return { indexes, source, structure, current,
    chains: Array.from(chains, ([name, entries]) => ({ name, residues: [...entries] })),
    ligands,
  };
}

export function anchorFor(index, objectIds, granularity) {
  if (!index) throw Error('UNRESOLVED_SELECTION');
  return { kind: 'molecular-object', instance: index.instance, parserVersion: index.parserVersion, objectIds, granularity };
}

export function pickOf(anchor) {
  return { instanceId: anchor.instance.instanceId, objectIds: anchor.objectIds, granularity: anchor.granularity };
}
