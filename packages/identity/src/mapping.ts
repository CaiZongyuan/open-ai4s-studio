import {
  IdentityError,
  type AnchorVersionMappingResult,
  type AnchorVersionPair,
  type Atom,
  type CrossVersionAtomMapping,
  type CrossVersionIdentityMap,
  type MolecularAnchor,
  type StructureIndex,
} from './types.js';

function atomsSemanticallyEqual(a: Atom, b: Atom): boolean {
  return (
    a.atomRecordId === b.atomRecordId &&
    a.modelNumber === b.modelNumber &&
    a.group === b.group &&
    a.authAsymId === b.authAsymId &&
    a.authSeqId === b.authSeqId &&
    a.authCompId === b.authCompId &&
    a.authAtomId === b.authAtomId &&
    a.labelAsymId === b.labelAsymId &&
    a.labelSeqId === b.labelSeqId &&
    a.labelCompId === b.labelCompId &&
    a.labelAtomId === b.labelAtomId &&
    a.insertionCode === b.insertionCode &&
    a.altLoc === b.altLoc &&
    a.xyz.length === b.xyz.length &&
    a.xyz[0] === b.xyz[0] &&
    a.xyz[1] === b.xyz[1] &&
    a.xyz[2] === b.xyz[2]
  );
}

function indexByRecordId(atoms: readonly Atom[]): Map<string, Atom[]> {
  const grouped = new Map<string, Atom[]>();
  for (const atom of atoms) {
    let list = grouped.get(atom.atomRecordId);
    if (!list) {
      list = [];
      grouped.set(atom.atomRecordId, list);
    }
    list.push(atom);
  }
  return grouped;
}

function instanceCompatibilityReasons(source: StructureIndex, target: StructureIndex): string[] {
  const reasons: string[] = [];
  if (source.instance.sha256 !== target.instance.sha256) reasons.push('sha256-mismatch');
  if (source.instance.modelId !== target.instance.modelId) reasons.push('model-mismatch');
  if (
    source.instance.assemblyId !== target.instance.assemblyId ||
    source.instance.operatorId !== target.instance.operatorId ||
    source.instance.instanceId !== target.instance.instanceId
  ) {
    reasons.push('instance-mismatch');
  }
  if (source.instance.unit !== target.instance.unit) reasons.push('unit-mismatch');
  return reasons;
}

function classifyAtomMapping(
  sourceAtom: Atom,
  sourceByRecord: Map<string, Atom[]>,
  targetByRecord: Map<string, Atom[]>,
): CrossVersionAtomMapping {
  const sourcePeers = sourceByRecord.get(sourceAtom.atomRecordId) ?? [];
  if (sourcePeers.length > 1) {
    return Object.freeze({
      status: 'ambiguous',
      atomRecordId: sourceAtom.atomRecordId,
      sourceObjectId: sourceAtom.objectId,
      reason: 'duplicate-source-record',
    });
  }

  const targetMatches = targetByRecord.get(sourceAtom.atomRecordId);
  if (!targetMatches || targetMatches.length === 0) {
    return Object.freeze({
      status: 'missing',
      atomRecordId: sourceAtom.atomRecordId,
      sourceObjectId: sourceAtom.objectId,
      reason: 'missing-target-record',
    });
  }

  if (targetMatches.length > 1) {
    return Object.freeze({
      status: 'ambiguous',
      atomRecordId: sourceAtom.atomRecordId,
      sourceObjectId: sourceAtom.objectId,
      reason: 'duplicate-target-record',
    });
  }

  const targetAtom = targetMatches[0];
  if (!atomsSemanticallyEqual(sourceAtom, targetAtom)) {
    return Object.freeze({
      status: 'incompatible',
      atomRecordId: sourceAtom.atomRecordId,
      sourceObjectId: sourceAtom.objectId,
      targetObjectId: targetAtom.objectId,
      reason: 'atom-record-mismatch',
    });
  }

  return Object.freeze({
    status: 'unique',
    atomRecordId: sourceAtom.atomRecordId,
    sourceObjectId: sourceAtom.objectId,
    targetObjectId: targetAtom.objectId,
  });
}

export function mapStructureIdentity(
  sourceIndex: StructureIndex,
  targetIndex: StructureIndex,
): CrossVersionIdentityMap {
  const sameStructureRef =
    sourceIndex.instance.structure.id === targetIndex.instance.structure.id &&
    sourceIndex.instance.structure.revision === targetIndex.instance.structure.revision;
  const reasons = instanceCompatibilityReasons(sourceIndex, targetIndex);

  if (reasons.length) {
    return Object.freeze({
      status: 'incompatible',
      sourceParserVersion: sourceIndex.parserVersion,
      targetParserVersion: targetIndex.parserVersion,
      sameStructureRef,
      reasons: Object.freeze(reasons),
      entries: Object.freeze([]),
      unmatchedTargetObjectIds: Object.freeze(targetIndex.atoms.map(atom => atom.objectId)),
      summary: Object.freeze({
        totalSource: sourceIndex.atoms.length,
        totalTarget: targetIndex.atoms.length,
        matched: 0,
        missing: 0,
        ambiguous: 0,
        incompatible: 0,
        unmatchedTarget: targetIndex.atoms.length,
      }),
    });
  }

  const sourceByRecord = indexByRecordId(sourceIndex.atoms);
  const targetByRecord = indexByRecordId(targetIndex.atoms);
  const matchedTargets = new Set<string>();
  const entries: CrossVersionAtomMapping[] = [];

  let matched = 0;
  let missing = 0;
  let ambiguous = 0;
  let incompatible = 0;

  for (const sourceAtom of sourceIndex.atoms) {
    const entry = classifyAtomMapping(sourceAtom, sourceByRecord, targetByRecord);
    entries.push(entry);
    if (entry.status === 'unique') {
      matched++;
      matchedTargets.add(entry.targetObjectId);
    } else if (entry.status === 'missing') {
      missing++;
    } else if (entry.status === 'ambiguous') {
      ambiguous++;
    } else {
      incompatible++;
    }
  }

  const unmatchedTargetObjectIds = targetIndex.atoms
    .filter(atom => !matchedTargets.has(atom.objectId))
    .map(atom => atom.objectId);

  const entryReasons = new Set<string>();
  for (const entry of entries) {
    if (entry.status !== 'unique') entryReasons.add(entry.reason);
  }
  if (unmatchedTargetObjectIds.length > 0) entryReasons.add('unmatched-target-records');

  const status =
    incompatible > 0 ? 'incompatible'
      : ambiguous > 0 ? 'ambiguous'
        : missing > 0 || unmatchedTargetObjectIds.length > 0 ? 'partial'
          : 'exact';

  return Object.freeze({
    status,
    sourceParserVersion: sourceIndex.parserVersion,
    targetParserVersion: targetIndex.parserVersion,
    sameStructureRef,
    reasons: Object.freeze([...entryReasons]),
    entries: Object.freeze(entries),
    unmatchedTargetObjectIds: Object.freeze(unmatchedTargetObjectIds),
    summary: Object.freeze({
      totalSource: sourceIndex.atoms.length,
      totalTarget: targetIndex.atoms.length,
      matched,
      missing,
      ambiguous,
      incompatible,
      unmatchedTarget: unmatchedTargetObjectIds.length,
    }),
  });
}

export function mapAnchorVersion(
  sourceIndex: StructureIndex,
  targetIndex: StructureIndex,
  anchor: MolecularAnchor,
): AnchorVersionMappingResult {
  let sourceAtoms: Atom[];
  try {
    sourceAtoms = sourceIndex.resolve(anchor);
  } catch (error) {
    const code = error instanceof IdentityError ? error.code : 'INVALID_ANCHOR';
    return Object.freeze({
      ok: false,
      status: 'incompatible',
      sourceParserVersion: sourceIndex.parserVersion,
      targetParserVersion: targetIndex.parserVersion,
      reasons: Object.freeze([`source-anchor:${code}`]),
      pairs: Object.freeze([]),
      unmapped: Object.freeze([]),
    });
  }

  const compatReasons = instanceCompatibilityReasons(sourceIndex, targetIndex);
  if (compatReasons.length) {
    return Object.freeze({
      ok: false,
      status: 'incompatible',
      sourceParserVersion: sourceIndex.parserVersion,
      targetParserVersion: targetIndex.parserVersion,
      reasons: Object.freeze(compatReasons),
      pairs: Object.freeze([]),
      unmapped: Object.freeze([]),
    });
  }

  const sourceByRecord = indexByRecordId(sourceIndex.atoms);
  const targetByRecord = indexByRecordId(targetIndex.atoms);
  const pairs: AnchorVersionPair[] = [];
  const unmapped: CrossVersionAtomMapping[] = [];
  const mappedIds: string[] = [];
  const seenMappedIds = new Set<string>();

  for (const sourceAtom of sourceAtoms) {
    const entry = classifyAtomMapping(sourceAtom, sourceByRecord, targetByRecord);
    if (entry.status !== 'unique') {
      unmapped.push(entry);
      continue;
    }
    if (seenMappedIds.has(entry.targetObjectId)) {
      unmapped.push(Object.freeze({
        status: 'ambiguous',
        atomRecordId: sourceAtom.atomRecordId,
        sourceObjectId: sourceAtom.objectId,
        reason: 'duplicate-target-record',
      }));
      continue;
    }
    seenMappedIds.add(entry.targetObjectId);
    mappedIds.push(entry.targetObjectId);
    pairs.push(Object.freeze({
      atomRecordId: entry.atomRecordId,
      sourceObjectId: entry.sourceObjectId,
      targetObjectId: entry.targetObjectId,
    }));
  }

  if (unmapped.length > 0) {
    const hasIncompatible = unmapped.some(item => item.status === 'incompatible');
    const hasAmbiguous = unmapped.some(item => item.status === 'ambiguous');
    const status = hasIncompatible ? 'incompatible' : hasAmbiguous ? 'ambiguous' : 'missing';
    const reasons = [...new Set(unmapped.map(item => (item.status === 'unique' ? '' : item.reason)).filter(Boolean))];
    return Object.freeze({
      ok: false,
      status,
      sourceParserVersion: sourceIndex.parserVersion,
      targetParserVersion: targetIndex.parserVersion,
      reasons: Object.freeze(reasons),
      pairs: Object.freeze(pairs),
      unmapped: Object.freeze(unmapped),
    });
  }

  return Object.freeze({
    ok: true,
    status: 'mapped',
    sourceParserVersion: sourceIndex.parserVersion,
    targetParserVersion: targetIndex.parserVersion,
    anchor: targetIndex.anchor(mappedIds, anchor.granularity),
    pairs: Object.freeze(pairs),
  });
}
