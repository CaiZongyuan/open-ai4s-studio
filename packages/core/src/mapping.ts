import { displayFile, type ArtifactRef, type OperationInput, type OperationOutput } from '@open-ai4s/contracts';
import type { Identity } from './access.js';
import { digest, fail } from './assets.js';
import type { openStore } from './store.js';

type Input = OperationInput<'sequence.import'>;
type Mapping = OperationOutput<'mapping.inspect'>;
type Row = Mapping['rows'][number];

export function checkRead(identity: Identity, projectId: string, ref: ArtifactRef) {
  if (identity.can('artifact:read', projectId, ref) !== true) fail('PERMISSION_DENIED', 'Mapping endpoint unavailable.');
}

export function classify(rowIds: string[], pairs: Input['pairs'], known: Set<string>) {
  const records = Map.groupBy(rowIds, id => id);
  const forward = Map.groupBy(pairs, pair => pair.rowId);
  const reverse = Map.groupBy(pairs, pair => pair.objectId);
  const unknown = pairs.flatMap((pair, i) => records.has(pair.rowId) ? [] : ['pairs.' + i + '.rowId']);
  if (unknown.length) fail('INVALID_INPUT', 'Link references a row absent from the file.', unknown);
  return rowIds.map((rowId): Row => {
    if (records.get(rowId)!.length > 1) return { rowId, status: 'ambiguous', reason: 'duplicate-row' };
    const links = forward.get(rowId);
    if (!links) return { rowId, status: 'missing', reason: 'no-pair' };
    if (links.length !== 1) return { rowId, status: 'ambiguous', reason: 'multiple-pairs' };
    const { objectId } = links[0];
    if (!known.has(objectId)) return { rowId, status: 'missing', reason: 'unknown-object' };
    if (reverse.get(objectId)!.length > 1) return { rowId, status: 'ambiguous', reason: 'reverse-collision' };
    return { rowId, status: 'unique', objectId };
  });
}

export function mappingOperations(storage: ReturnType<typeof openStore>) {
  function importer(kind: 'sequence' | 'chemical') {
    return (input: Input, identity: Identity, options: { idempotencyKey?: string }) => {
      const { projectId, structure, method, pairs, file, sha256, name } = input;
      if (!options.idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
      checkRead(identity, projectId, structure);
      const bytes = Buffer.from(file);
      if (bytes.length > 512 * 1024) fail('LIMIT_EXCEEDED', 'Use a display file up to 512 KiB.', ['file']);
      if (digest(bytes) !== sha256) fail('INVALID_INPUT', 'File digest mismatch.', ['sha256']);
      let parsed: unknown;
      try { parsed = JSON.parse(file); }
      catch { fail('INVALID_INPUT', 'Expected UTF-8 JSON display records.', ['file']); }
      const result = displayFile.safeParse(parsed);
      if (!result.success || result.data.kind !== kind) fail('INVALID_INPUT', 'Check display file and kind.', ['file']);
      const payload = result.data;
      const ids = new Set(payload.rows.map(row => row.rowId));
      if (payload.kind === 'sequence' && payload.features?.some(feature => !ids.has(feature.rowId))) {
        fail('INVALID_INPUT', 'Feature references a missing row.', ['file.features']);
      }
      if (payload.kind === 'chemical' && payload.edges?.some(edge => !ids.has(edge.from) || !ids.has(edge.to))) {
        fail('INVALID_INPUT', 'Edge references a missing row.', ['file.edges']);
      }
      const { atoms } = storage.readIndex(projectId, structure);
      const rows = classify(payload.rows.map(row => row.rowId), pairs, new Set(atoms.map(atom => atom.objectId)));
      const coverage = { matched: rows.filter(row => row.status === 'unique').length, total: rows.length };
      const context = { projectId, actorId: identity.actorId, idempotencyKey: options.idempotencyKey };
      const original = { bytes, byteLength: bytes.length, sha256, mediaType: 'application/json' };
      const receipt = storage.saveMapping(context, name, digest(JSON.stringify(input)), original,
        payload, { to: structure, source: payload.source,
          method, pairs, rows, coverage, direction: 'resource-to-structure' });
      const [ref, mapping] = receipt.resultRefs;
      return { output: { ref, mapping }, receipt };
    };
  }

  function inspect(input: OperationInput<'mapping.inspect'>, identity: Identity): Mapping {
    const { projectId, ref } = input;
    checkRead(identity, projectId, ref);
    const doc = storage.readRevision(projectId, ref);
    if (!('kind' in doc) || doc.kind !== 'mapping') fail('INVALID_INPUT', 'Choose a mapping revision.', ['ref']);
    for (const side of ['from', 'to'] as const) {
      const expected = doc.payload[side];
      checkRead(identity, projectId, expected);
      const supplied = input[side];
      if (supplied && (expected.id !== supplied.id || expected.revision !== supplied.revision)) {
        fail('REVISION_CONFLICT', 'Use the original mapping endpoints.', [side]);
      }
    }
    return doc.payload;
  }
  return { importer, inspect };
}
