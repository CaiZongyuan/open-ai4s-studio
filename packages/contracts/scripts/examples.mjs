import { createHash } from 'node:crypto';

// Contract inputs only. Project IDs and upload handles are illustrative.
const scope = { projectId: 'demo' };
const named = { ...scope, name: 'A' };
const ref = { id: 'archive', revision: 1 };
const fixed = { ...scope, ref };
const scene = { structure: ref, annotations: [], measurements: [], display: {} };
const job = { ...scope, jobId: 'import-1' };
const namespace = '0ddb5dab5a2cfb6c922a9978655da28c79ac58b73caff5482af5b266ccdfb5a7';
const anchor = {
  kind: 'molecular-object', parserVersion: 'archive-v1', granularity: 'atom',
  instance: {
    structure: ref, modelId: '1', assemblyId: '1', operatorId: '1',
    instanceId: 'assembly:1/operator:1', unit: 'angstrom',
    sha256: '4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434',
    frameId: 'source:' + namespace,
  },
  objectIds: [namespace + '.2240'],
};
const first = { id: 'scene', revision: 1 };
function displayExample(kind) {
  const file = JSON.stringify({ kind, accession: 'display', source: 'archive', version: '1', numbering: 'source',
    rows: [{ rowId: 'row-1', number: '1', label: 'A' }] });
  return { ...named, file, sha256: createHash('sha256').update(file).digest('hex'), structure: ref,
    method: 'declared', pairs: [] };
}
export const examples = {
  'project.import': { packageId: '0'.repeat(64) },
  'project.export': { ...scope, mode: 'share', refs: [first] },
  'result.import': { ...scope, uploadIds: ['staged'], manifest: {
    schemaVersion: 1, sourceKind: 'database', title: 'Archived records', inputs: [ref],
    files: [{ assetId: 'f'.repeat(64), sha256: 'f'.repeat(64), byteLength: 42, mediaType: 'application/json' }],
    producer: { name: 'Example', version: '1' }, metrics: [],
  } },
  'result.inspect': { ...scope, ref: { id: 'result', revision: 1 } },
  'evidence.attach': { ...scope, result: { id: 'result', revision: 1 }, rowId: 'entry', sourceKind: 'database',
    source: 'wwPDB archive', sourceVersion: '2.3', interpretation: 'Archived display value', limitations: [] },
  'evidence.list': { ...scope, result: { id: 'result', revision: 1 }, rowId: 'entry' },
  'sequence.import': displayExample('sequence'),
  'chemical.import': displayExample('chemical'),
  'mapping.inspect': { ...scope, ref: { id: 'map', revision: 1 } },
  'comparison.create': { ...named, from: ref, to: { id: 'second', revision: 1 }, source: 'archive',
    method: 'declared', version: '1', objectIds: anchor.objectIds, pairs: [] },
  'comparison.inspect': { ...scope, ref: { id: 'comparison', revision: 1 } },
  'operation.list': scope,
  'operation.describe': { ...scope, id: 'artifact.get', version: '1.0.0' },
  'workspace.inspect': {},
  'project.list': {},
  'project.create': { name: 'Demo' },
  'project.inspect': scope,
  'artifact.list': scope,
  'artifact.get': fixed,
  'asset.read': { ...scope, assetId: 'source' },
  'structure.import': { ...named, uploadId: 'upload-1', format: 'mmCIF', assemblyId: '1', operatorId: '1' },
  'structure.inspect': fixed,
  'selection.resolve': { ...scope, anchor },
  'selection.save': { ...named, anchor },
  'selection.get': { ...scope, ref: { id: 'selection', revision: 1 } },
  'measurement.create': { ...named, from: anchor, to: { ...anchor, objectIds: [namespace + '.2285'] } },
  'annotation.create': { ...named, anchor, label: 'A', text: 'Check source' },
  'annotation.update': { ...scope, id: 'annotation', expectedRevision: 1, text: 'Reviewed' },
  'scene.create': { ...named, scene },
  'scene.save': { ...scope, id: 'scene', expectedRevision: 1, scene },
  'history.diff': { ...scope, from: first, to: { id: 'scene', revision: 2 } },
  'history.restore': { ...scope, ref: first, expectedRevision: 2 },
  'scene.exportMVS': { ...scope, ref: first },
  'job.get': job,
  'job.cancel': job,
  'events.subscribe': { ...scope, after: 0 },
  'observation.bundle': { ...scope, refs: [ref], pageSize: 10, maxBytes: 65536, visual: true },
  'viewer.snapshot': { ...scope, viewerId: 'session', maxPixels: 2073600 },
  'comment.create': { ...scope, target: ref, anchor, message: 'Review the selected site.' },
  'comment.send': { ...scope, commentId: 'comment', intent: 'ask', targetHostId: 'host', targetSessionId: 'session' },
  'comment.list': { ...scope, commentId: 'comment' },
  'delivery.get': { ...scope, deliveryId: 'delivery' },
  'delivery.acknowledge': { ...scope, deliveryId: 'delivery' },
  'delivery.cancel': { ...scope, deliveryId: 'delivery' },
  'comment.reply': { ...scope, deliveryId: 'delivery', message: 'Reviewed.' },
  'draft.create': { ...scope, deliveryId: 'delivery', change: {
    action: 'create', kind: 'annotation', name: 'Note', label: 'A', text: 'Proposed',
  } },
  'draft.apply': { ...scope, draftId: 'draft', expectedRevision: 1, change: {
    action: 'update', kind: 'scene', target: first, display: { color: 'blue' },
  } },
  'draft.submit': { ...scope, draftId: 'draft', expectedRevision: 2, digest: 'a'.repeat(64) },
  'candidate.accept': { ...scope, candidateId: 'candidate', digest: 'a'.repeat(64) },
  'candidate.reject': { ...scope, candidateId: 'candidate', digest: 'a'.repeat(64), reason: 'Needs context' },
  'record.archive': { ...scope, name: 'Review', candidateId: 'candidate', observationId: 'observation', externalRunId: 'run-1' },
};
