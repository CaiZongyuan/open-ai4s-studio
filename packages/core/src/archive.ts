import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Artifact, ArtifactRef, ArtifactSchemaRegistry, OperationInput, OperationOutput, Receipt } from '@open-ai4s/contracts';
import type { Identity } from './access.js';
import { digest, fail } from './assets.js';
import type { Commit } from './comments.js';
import type { openStore } from './store.js';
import type { observations } from './observation.js';

type RecordDoc = Extract<Artifact, { kind: 'research-record' }>;
type Candidate = OperationOutput<'draft.submit'>['candidate'];
type Archive = OperationInput<'record.archive'>;
const same = (a: ArtifactRef, b: ArtifactRef) => a.id === b.id && a.revision === b.revision;

export function archiveStore(db: DatabaseSync, commit: Commit,
  append: (projectId: string, document: Artifact) => ArtifactRef[],
  schemaRegistry: ArtifactSchemaRegistry<Artifact>) {
  function receipt(projectId: string, operation: string, input: object): Receipt {
    const row = db.prepare(`SELECT content FROM receipt WHERE project_id=? AND operation_id=?
      AND json_extract(content, '$.requestDigest')=?`).get(projectId, operation, digest(JSON.stringify(input)));
    if (!row) fail('NOT_FOUND', 'Missing review receipt.', [operation]);
    return JSON.parse(String(row.content));
  }

  function reviewReceipts(candidate: Candidate) {
    const { projectId, candidateId, draftId, revision: expectedRevision, digest, decision } = candidate;
    const submission = receipt(projectId, 'draft.submit', { projectId, draftId, expectedRevision, digest });
    const review = { projectId, candidateId, digest };
    const outcome = decision?.status === 'accepted'
      ? receipt(projectId, 'candidate.accept', review)
      : receipt(projectId, 'candidate.reject', { ...review, reason: decision?.reason });
    return [submission, outcome];
  }

  function save(input: Archive, actorId: string, idempotencyKey: string,
    freeze: () => Pick<RecordDoc, 'payload' | 'sources'>, operationVersion = '1.0.0') {
    const { projectId, name } = input;
    const parametersHash = digest(JSON.stringify(input));
    const operationId = 'record.archive';
    return commit({ projectId, actorId, idempotencyKey }, operationId, parametersHash, () => {
      const { sources, payload } = freeze();
      return append(projectId, {
        id: randomUUID(), revision: 1, schemaVersion: schemaRegistry.defaultVersion('research-record') as 1,
        name, kind: 'research-record', assets: [], sources, payload,
        provenance: { actorId, operationId, operationVersion, createdAt: new Date().toISOString(), inputs: sources, parametersHash },
      });
    }, undefined, [], operationVersion);
  }
  return { save, reviewReceipts };
}

export function archive(storage: ReturnType<typeof openStore>, recorded: ReturnType<typeof observations>['recorded'],
  input: Archive, identity: Identity, idempotencyKey: string, operationVersion = '1.0.0') {
  const { projectId, candidateId, observationId, externalRunId } = input;
  const candidate = storage.drafts.get(projectId, candidateId);
  const { decision, deliveryId, baseline, authorId, snapshotId, submittedAt } = candidate;
  if (!decision) fail('REVISION_CONFLICT', 'Wait for the review decision.', ['candidateId']);
  const { delivery } = storage.deliveries.get({ projectId, deliveryId }, identity);
  if (delivery.selectionSnapshot.snapshotId !== snapshotId || decision.digest !== candidate.digest) {
    fail('INVALID_INPUT', 'Review evidence does not match the snapshot.', ['candidateId']);
  }
  const refs = [...candidate.references, candidate.anchor.instance.structure];
  if (decision.resultRef) refs.push(decision.resultRef);
  if (refs.some(ref => identity.can('artifact:read', projectId, ref) !== true) ||
      identity.can('candidate:read', projectId, baseline) !== true) {
    fail('PERMISSION_DENIED', 'Review references are unavailable.');
  }
  const receipt = storage.archives.save(input, identity.actorId, idempotencyKey, () => {
    const observation = recorded(projectId, observationId, identity.actorId);
    const observed = observation.items.filter(item => item.status === 'ok').flatMap(item => item.evidence);
    if (!observed.some(ref => same(ref, baseline) || same(ref, candidate.anchor.instance.structure))) {
      fail('INVALID_INPUT', 'Observe the original fixed source or baseline.', ['observationId']);
    }
    for (const ref of observed) {
      if (identity.can('artifact:read', projectId, ref) !== true) fail('PERMISSION_DENIED', 'Observation scope changed.');
      refs.push(ref);
    }
    const sources = [...new Map(refs.map(ref => [JSON.stringify(ref), ref])).values()];
    const review = {
      deliveryId, commentId: delivery.commentId, snapshotId, baseline, proposalAuthor: authorId,
      submittedAt, decision, externalRunId, receipts: storage.archives.reviewReceipts(candidate),
    };
    return { sources, payload: { observation, review, unavailable: [] } };
  }, operationVersion);
  return { output: { ref: receipt.resultRefs[0] }, receipt };
}

export function scopeArchive(document: RecordDoc, projectId: string, identity: Identity, exists: (ref: ArtifactRef) => boolean) {
  const { payload } = document;
  const hidden = new Set<string>();
  document.sources = document.sources.filter((ref, i) => {
    const allowed = identity.can('artifact:read', projectId, ref) === true;
    if (allowed && exists(ref)) return true;
    hidden.add(JSON.stringify(ref));
    payload.unavailable.push({ field: 'sources.' + i, code: allowed ? 'NOT_FOUND' : 'PERMISSION_DENIED' });
    return false;
  });
  document.provenance.inputs = document.sources;
  const review = payload.review;
  if (review && (hidden.size || ['candidate:read', 'delivery:read', 'comment:read', 'events:read']
    .some(permission => identity.can(permission, projectId, review.baseline) !== true))) {
    delete payload.review;
    payload.unavailable.push({ field: 'review', code: 'PERMISSION_DENIED' });
  }
  payload.observation.items = payload.observation.items.map(item => {
    const denied = item.evidence.some(ref => identity.can('artifact:read', projectId, ref) !== true);
    if (!denied && !item.evidence.some(ref => hidden.has(JSON.stringify(ref)))) return item;
    return {
      operationId: item.operationId, operationVersion: item.operationVersion, evidence: [],
      status: denied ? 'denied' : 'missing', code: denied ? 'PERMISSION_DENIED' : 'NOT_FOUND',
      reason: 'This evidence is unavailable in the current scope.',
    };
  });
  if (payload.unavailable.length) payload.observation.completeness = 'partial';
  return document;
}
