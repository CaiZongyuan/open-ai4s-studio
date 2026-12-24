import type { Artifact, ArtifactRef, OperationInput, OperationOutput } from '@open-ai4s/contracts';
import type { Identity } from './access.js';
import { fail } from './assets.js';
import { resolveSelection } from './selection.js';
import type { openStore } from './store.js';

type Evidence = Extract<Artifact, { kind: 'evidence' }>;

export function evidenceOperations(storage: ReturnType<typeof openStore>, engineVersion: string) {
  function table(projectId: string, result: ArtifactRef) {
    const document = storage.readRevision(projectId, result);
    if (!('kind' in document) || document.kind !== 'result') fail('INVALID_INPUT', 'Choose a fixed result.', ['result']);
    return document.payload;
  }

  function attach(input: OperationInput<'evidence.attach'>, identity: Identity, options: { version?: string; idempotencyKey?: string }) {
    if (!options.idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    const { projectId, ...citation } = input;
    const { result, rowId, fieldKey, anchor } = citation;
    if (!citation.sourceVersion && !citation.retrievedAt) {
      fail('INVALID_INPUT', 'Give the source version or retrieval date.', ['sourceVersion', 'retrievedAt']);
    }
    const { manifest, rows, fields } = table(projectId, result);
    const row = rows.find(item => item.rowId === rowId);
    if (!row) fail('NOT_FOUND', 'Unknown row in this result revision.', ['rowId']);
    const file = manifest.files.find(item => item.assetId === row.assetId);
    if (!file) fail('NOT_FOUND', 'Missing original file.', ['result']);
    const payload: Evidence['payload'] = {
      ...citation, file, resultSourceKind: manifest.sourceKind, producer: manifest.producer, link: row.link,
    };
    if (fieldKey !== undefined) {
      const field = fields.find(item => item.key === fieldKey);
      if (!field || !Object.hasOwn(row.values, fieldKey)) fail('NOT_FOUND', 'Unknown field in this row.', ['fieldKey']);
      const metric = manifest.metrics.find(item => item.key === fieldKey);
      payload.field = { ...field, value: row.values[fieldKey], ...(metric && { metric }) };
    }
    const sources = [result];
    if (anchor) {
      if (row.link.status !== 'unique') fail('AMBIGUOUS_MAPPING', 'A unique row mapping is required.', ['anchor']);
      const resolved = resolveSelection(storage, { projectId, anchor }).anchor;
      if (resolved.objectIds.length !== 1 || resolved.objectIds[0] !== row.link.objectId) {
        fail('UNRESOLVED_SELECTION', 'Choose the exact mapped object.', ['anchor.objectIds']);
      }
      payload.anchor = resolved;
      sources.push(resolved.instance.structure);
    }
    const context = { projectId, actorId: identity.actorId, idempotencyKey: options.idempotencyKey };
    const receipt = storage.saveDerived(context, citation.source, { kind: 'evidence', sources, payload, engineVersion }, options.version);
    return { output: { ref: receipt.resultRefs[0] }, receipt };
  }

  function list(input: OperationInput<'evidence.list'>, identity: Identity): OperationOutput<'evidence.list'> {
    const { projectId, result, rowId } = input;
    const { rows } = table(projectId, result);
    if (rowId !== undefined && !rows.some(row => row.rowId === rowId)) {
      fail('NOT_FOUND', 'Unknown row in this result revision.', ['rowId']);
    }
    const entries = storage.evidenceRefs(projectId, result, rowId).map(ref => {
      if (identity.can('artifact:read', projectId, ref) !== true) return;
      const doc = storage.readRevision(projectId, ref);
      if (!('kind' in doc) || doc.kind !== 'evidence') fail('INVALID_INPUT', 'Invalid evidence reference.');
      return { ref, authorId: doc.provenance.actorId, createdAt: doc.provenance.createdAt, payload: doc.payload };
    }).filter(item => item !== undefined);
    return { entries };
  }
  return { attach, list };
}
