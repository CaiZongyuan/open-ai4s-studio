import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Artifact, ArtifactRef, ArtifactSchemaRegistry, OperationInput, OperationOutput } from '@open-ai4s/contracts';
import type { Identity } from './access.js';
import { digest, fail } from './assets.js';
import type { Commit } from './comments.js';

type Candidate = OperationOutput<'draft.submit'>['candidate'];
type Decision = OperationOutput<'candidate.accept'>['decision'];
type Input = OperationInput<'candidate.accept'> | OperationInput<'candidate.reject'>;

export function reviewer(identity: Identity) {
  return identity.actorType === 'human' && identity.hostId === undefined && identity.sessionId === undefined;
}

export function decisionStore(db: DatabaseSync, commit: Commit,
  get: (projectId: string, candidateId: string) => Candidate,
  append: (projectId: string, value: Artifact) => ArtifactRef[],
  schemaRegistry: ArtifactSchemaRegistry<Artifact>) {
  return function decide(input: Input, identity: Identity, idempotencyKey: string, engineVersion: string,
    validate: (candidate: Candidate) => void, operationVersion = '1.0.0') {
    const { actorId } = identity;
    const { projectId, candidateId } = input;
    const proposal = get(projectId, candidateId);
    const { baseline } = proposal;
    const rejecting = 'reason' in input;
    const operationId = rejecting ? 'candidate.reject' : 'candidate.accept';
    const requestDigest = digest(JSON.stringify(input));
    const refs = [proposal.anchor.instance.structure, ...proposal.references];
    if (!reviewer(identity) || actorId === proposal.authorId ||
        refs.some(ref => identity.can('artifact:read', projectId, ref) !== true) ||
        identity.can('candidate:review', projectId, baseline) !== true ||
        identity.can('candidate:read', projectId, baseline) !== true ||
        (!rejecting && identity.can('artifact:write', projectId, baseline) !== true)) {
      fail('PERMISSION_DENIED', 'An independent human reviewer with access to the fixed scope is required.');
    }
    const receipt = commit({ projectId, actorId, idempotencyKey }, operationId, requestDigest, () => {
      const candidate = get(projectId, candidateId);
      if (candidate.digest !== input.digest) fail('INVALID_INPUT', 'Review the original candidate digest.', ['digest']);
      if (candidate.status !== 'submitted') {
        throw Object.assign(new Error('This candidate already has a decision.'), {
          code: 'CANDIDATE_ALREADY_DECIDED', decision: candidate.decision, missing: [],
        });
      }
      const decidedAt = new Date().toISOString();
      const decision: Decision = {
        candidateId, digest: candidate.digest, decidedAt, reviewerId: actorId,
        status: rejecting ? 'rejected' : 'accepted',
      };
      if (rejecting) {
        decision.reason = input.reason;
      } else {
        validate(candidate);
        const provenance = {
          actorId, createdAt: decidedAt, operationId, operationVersion,
          parametersHash: requestDigest, engineVersion, inputs: [baseline],
        };
        const { change } = candidate;
        if (change.action === 'create') {
          const resultRef = { id: randomUUID(), revision: 1 };
          append(projectId, {
            ...resultRef, schemaVersion: schemaRegistry.defaultVersion('annotation') as 1, kind: 'annotation',
            name: change.name, provenance,
            sources: [baseline], assets: [], payload: { anchor: candidate.anchor, text: change.text, label: change.label },
          });
          decision.resultRef = resultRef;
        } else {
          const current = db.prepare(`SELECT content, revision FROM revision WHERE project_id=? AND id=?
            ORDER BY revision DESC LIMIT 1`).get(projectId, baseline.id);
          if (!current) fail('NOT_FOUND', 'Missing update target.', ['baseline']);
          if (current.revision !== baseline.revision) {
            throw Object.assign(new Error('Review the newer target revision.'), {
              code: 'REVISION_CONFLICT', missing: [], conflict: {
                currentRef: { id: baseline.id, revision: Number(current.revision) },
                expectedRevision: baseline.revision, requestDigest,
              },
            });
          }
          const parsed = schemaRegistry.safeRead(JSON.parse(String(current.content)));
          if (!parsed.success) {
            if (parsed.reason === 'unsupported-version') {
              fail('UNSUPPORTED_FORMAT', 'Unsupported artifact schema version.', ['schemaVersion']);
            }
            fail('INVALID_INPUT', 'Invalid stored artifact revision.', ['baseline']);
          }
          const { restoredFrom, ...original } = parsed.data;
          const resultRef = { id: baseline.id, revision: baseline.revision + 1 };
          const revision = { ...resultRef, provenance: { ...provenance, inputs: [baseline, ...original.sources] } };
          if (original.kind === 'annotation' && change.kind === 'annotation') {
            append(projectId, {
              ...original, ...revision, schemaVersion: schemaRegistry.defaultVersion('annotation') as 1,
              payload: { ...original.payload, text: change.text },
            });
          } else if (original.kind === 'scene' && change.kind === 'scene') {
            append(projectId, {
              ...original, ...revision, schemaVersion: schemaRegistry.defaultVersion('scene') as 1,
              payload: { ...original.payload, display: change.display },
            });
          } else fail('INVALID_INPUT', 'Candidate target type changed.', ['baseline']);
          decision.resultRef = resultRef;
        }
      }
      const result = db.prepare(`UPDATE candidate SET status=?, decision=?
        WHERE project_id=? AND candidate_id=? AND status='submitted'`)
        .run(decision.status, JSON.stringify(decision), projectId, candidateId);
      if (!result.changes) fail('CANDIDATE_ALREADY_DECIDED', 'Read the existing decision.');
      return decision.resultRef ? [decision.resultRef] : [];
    }, undefined, [], operationVersion);
    const decision = get(projectId, candidateId).decision!;
    return { output: { decision }, receipt };
  };
}
