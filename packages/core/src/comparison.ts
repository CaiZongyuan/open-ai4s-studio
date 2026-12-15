import type { Identity } from './access.js';
import type { OperationInput, OperationOutput } from '@open-ai4s/contracts';
import { fail } from './assets.js';
import { checkRead, classify } from './mapping.js';
import type { openStore } from './store.js';

type Comparison = OperationOutput<'comparison.inspect'>;

// A row-major display transform must keep independent axes and homogeneous points.
function usableMatrix(matrix: number[]) {
  const [a, b, c, , d, e, f, , g, h, i] = matrix;
  const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return Number.isFinite(determinant) && determinant !== 0 &&
    matrix[12] === 0 && matrix[13] === 0 && matrix[14] === 0 && matrix[15] === 1;
}

export function comparisonOperations(storage: ReturnType<typeof openStore>, engineVersion: string) {
  function create(input: OperationInput<'comparison.create'>, identity: Identity, options: { idempotencyKey?: string }) {
    const { projectId, name, ...record } = input;
    const { from, to, transform, pairs, objectIds } = record;
    if (!options.idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    if (from.id === to.id) fail('INVALID_INPUT', 'Choose two distinct structure resources.', ['to']);
    checkRead(identity, projectId, from);
    checkRead(identity, projectId, to);
    const left = storage.readIndex(projectId, from);
    const right = storage.readIndex(projectId, to);
    const available = new Set(left.atoms.map(atom => atom.objectId));
    const missingIds = objectIds.flatMap((id, i) => available.has(id) ? [] : ['objectIds.' + i]);
    if (missingIds.length) fail('UNRESOLVED_SELECTION', 'Check the declared source range.', missingIds);
    const rows = classify(objectIds, pairs, new Set(right.atoms.map(atom => atom.objectId)));
    const missing = rows.filter(row => row.status === 'missing').length;
    const ambiguous = rows.filter(row => row.status === 'ambiguous').length;
    const coverage = { missing, ambiguous, total: rows.length, matched: rows.length - missing - ambiguous };
    const reasons: string[] = [];
    if (missing) reasons.push('missing-correspondence');
    if (ambiguous) reasons.push('ambiguous-correspondence');
    if (!transform) reasons.push('missing-transform');
    else {
      if (transform.direction !== 'from-to') reasons.push('unknown-direction');
      if (transform.unit !== left.instance.unit || transform.unit !== right.instance.unit) reasons.push('unit-mismatch');
      if (transform.fromFrame !== left.instance.frameId || transform.toFrame !== right.instance.frameId) reasons.push('frame-mismatch');
      if (!usableMatrix(transform.matrix)) reasons.push('invalid-matrix');
    }
    const payload: Comparison = {
      ...record, fromDigest: left.instance.sha256, toDigest: right.instance.sha256, rows, coverage,
      mode: reasons.length ? 'side-by-side' : 'overlay', reasons,
    };
    const context = { projectId, actorId: identity.actorId, idempotencyKey: options.idempotencyKey };
    const receipt = storage.saveDerived(context, name, { kind: 'comparison', payload, sources: [from, to], engineVersion });
    return { output: { ref: receipt.resultRefs[0] }, receipt };
  }

  function inspect(input: OperationInput<'comparison.inspect'>, identity: Identity): Comparison {
    const { projectId, ref } = input;
    checkRead(identity, projectId, ref);
    const doc = storage.readRevision(projectId, ref);
    if (!('kind' in doc) || doc.kind !== 'comparison') fail('INVALID_INPUT', 'Choose a comparison.', ['ref']);
    const record = doc.payload;
    for (const side of ['from', 'to'] as const) {
      const pinned = record[side];
      checkRead(identity, projectId, pinned);
      const current = input[side];
      if (current && (current.id !== pinned.id || current.revision !== pinned.revision)) {
        record.reasons.push(side + '-changed');
        record.mode = 'side-by-side';
      }
    }
    return record;
  }
  return { create, inspect };
}
