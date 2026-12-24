import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { OperationInput, OperationOutput } from '@open-ai4s/contracts';
import { digest, fail } from './assets.js';
import type { Identity } from './access.js';
import type { Commit } from './comments.js';
import type { openStore } from './store.js';
import { resolveSelection } from './selection.js';

type Draft = OperationOutput<'draft.create'>['draft'];
type Candidate = OperationOutput<'draft.submit'>['candidate'];
type Write = OperationInput<'draft.create'> | OperationInput<'draft.apply'>;
type Context = { projectId: string; actorId: string; idempotencyKey: string };

export const proposalSchema = `
  BEGIN IMMEDIATE;
  CREATE TABLE draft (
    project_id TEXT REFERENCES project, draft_id TEXT, revision INTEGER,
    author_id TEXT NOT NULL, operation_id TEXT NOT NULL, request_key TEXT NOT NULL, content TEXT NOT NULL,
    PRIMARY KEY(project_id, draft_id, revision), UNIQUE(project_id, author_id, operation_id, request_key)
  ) STRICT;
  CREATE TABLE candidate (
    project_id TEXT, candidate_id TEXT, delivery_id TEXT NOT NULL, status TEXT NOT NULL,
    draft_id TEXT NOT NULL, revision INTEGER NOT NULL, content TEXT NOT NULL,
    PRIMARY KEY(project_id, candidate_id), UNIQUE(project_id, draft_id, revision),
    FOREIGN KEY(project_id, draft_id, revision) REFERENCES draft,
    FOREIGN KEY(project_id, delivery_id) REFERENCES delivery
  ) STRICT;
  PRAGMA user_version = 6;
  COMMIT;
`;

function checked(value: Draft) {
  const { digest: hash, ...body } = value;
  if (digest(JSON.stringify(body)) !== hash) fail('INVALID_INPUT', 'The stored draft digest changed.', ['digest']);
  return value;
}

export function proposalStore(db: DatabaseSync, commit: Commit) {
  function read(projectId: string, draftId: string, revision: number): Draft {
    const row = db.prepare('SELECT content FROM draft WHERE project_id=? AND draft_id=? AND revision=?')
      .get(projectId, draftId, revision);
    if (!row) fail('NOT_FOUND', 'Unknown draft revision.', ['draftId', 'expectedRevision']);
    return checked(JSON.parse(String(row.content)));
  }

  function latest(projectId: string, draftId: string, revision: number) {
    const row = db.prepare(`SELECT draft.revision, candidate_id FROM draft LEFT JOIN candidate
      USING(project_id, draft_id, revision) WHERE project_id=? AND draft_id=? ORDER BY revision DESC LIMIT 1`)
      .get(projectId, draftId);
    if (row?.revision !== revision) fail('REVISION_CONFLICT', 'The draft changed.', ['expectedRevision']);
    return !!row.candidate_id;
  }

  function save(context: Context, input: Write, body: Omit<Draft, 'draftId' | 'revision' | 'digest'>, operationVersion = '1.0.0') {
    const { projectId, actorId, idempotencyKey } = context;
    const operationId = 'draftId' in input ? 'draft.apply' : 'draft.create';
    const receipt = commit(context, operationId, digest(JSON.stringify(input)), () => {
      let draftId: string = randomUUID();
      let revision = 1;
      if ('draftId' in input && !latest(projectId, input.draftId, input.expectedRevision)) {
        draftId = input.draftId;
        revision = input.expectedRevision + 1;
      }
      const content = { ...body, draftId, revision };
      const draft = { ...content, digest: digest(JSON.stringify(content)) };
      db.prepare('INSERT INTO draft VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(projectId, draftId, revision, actorId, operationId, idempotencyKey, JSON.stringify(draft));
      return [];
    }, undefined, [], operationVersion);
    const row = db.prepare(`SELECT content FROM draft
      WHERE project_id=? AND author_id=? AND operation_id=? AND request_key=?`)
      .get(projectId, actorId, operationId, idempotencyKey);
    return { output: { draft: checked(JSON.parse(String(row!.content))) }, receipt };
  }

  function decode(content: string): Candidate {
    const candidate: Candidate = JSON.parse(content);
    const { candidateId, submittedAt, status, ...draft } = candidate;
    checked(draft);
    return candidate;
  }

  function submit(context: Context, input: OperationInput<'draft.submit'>, draft: Draft, operationVersion = '1.0.0') {
    const { projectId, draftId, expectedRevision } = input;
    if (input.digest !== draft.digest) fail('INVALID_INPUT', 'Verify the draft digest before submission.', ['digest']);
    const receipt = commit(context, 'draft.submit', digest(JSON.stringify(input)), () => {
      if (latest(projectId, draftId, expectedRevision)) fail('REVISION_CONFLICT', 'This draft was already submitted.');
      const candidate: Candidate = {
        ...draft, candidateId: randomUUID(), submittedAt: new Date().toISOString(), status: 'submitted',
      };
      db.prepare(`INSERT INTO candidate(project_id, candidate_id, delivery_id, status, draft_id, revision, content)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(projectId, candidate.candidateId, draft.deliveryId, candidate.status, draftId, expectedRevision, JSON.stringify(candidate));
      return [];
    }, undefined, [], operationVersion);
    const row = db.prepare('SELECT content FROM candidate WHERE project_id=? AND draft_id=? AND revision=?')
      .get(projectId, draftId, expectedRevision);
    return { output: { candidate: decode(String(row!.content)) }, receipt };
  }

  function list(projectId: string, deliveryId: string) {
    return db.prepare('SELECT candidate_id FROM candidate WHERE project_id=? AND delivery_id=? ORDER BY rowid')
      .all(projectId, deliveryId).map(row => get(projectId, String(row.candidate_id)));
  }
  function get(projectId: string, candidateId: string): Candidate {
    const row = db.prepare('SELECT content, status, decision FROM candidate WHERE project_id=? AND candidate_id=?')
      .get(projectId, candidateId);
    if (!row) fail('NOT_FOUND', 'Unknown candidate in this project.', ['candidateId']);
    const candidate = decode(String(row.content));
    if (candidate.projectId !== projectId || candidate.candidateId !== candidateId) {
      fail('INVALID_INPUT', 'Candidate reference changed.', ['candidateId']);
    }
    candidate.status = row.status as Candidate['status'];
    if (row.decision) candidate.decision = JSON.parse(String(row.decision));
    return candidate;
  }
  return { read, save, submit, list, get };
}

export function proposals(storage: ReturnType<typeof openStore>) {
  const { drafts, deliveries } = storage;

  function prepare(projectId: string, deliveryId: string, change: Draft['change'], identity: Identity, submitting = false) {
    const { delivery } = deliveries.get({ projectId, deliveryId }, identity);
    const { selectionSnapshot, editScope } = delivery;
    if (delivery.status !== 'acknowledged' || delivery.intent !== 'edit' || !editScope ||
        delivery.receiverId !== identity.actorId || delivery.targetHostId !== identity.hostId ||
        delivery.targetSessionId !== identity.sessionId || !editScope.kinds.includes(change.kind) ||
        (delivery.expiresAt && Date.parse(delivery.expiresAt) <= Date.now())) {
      fail('PERMISSION_DENIED', 'This session requires an active edit request.');
    }
    const baseline = change.action === 'create' ? selectionSnapshot.anchor.instance.structure : change.target;
    const references = editScope.refs;
    if (!references.some(ref => ref.id === baseline.id && ref.revision === baseline.revision) ||
        references.some(ref => identity.can('artifact:read', projectId, ref) !== true) ||
        identity.can('draft:write', projectId, baseline, delivery) !== true ||
        (submitting && identity.can('draft:submit', projectId, baseline, delivery) !== true)) {
      fail('PERMISSION_DENIED', 'Use an explicitly authorized target revision.');
    }
    const { anchor } = resolveSelection(storage, { projectId, anchor: selectionSnapshot.anchor });
    let before = null;
    if (change.action === 'update') {
      const revision = storage.readRevision(projectId, baseline);
      if (!('kind' in revision) || revision.kind !== change.kind) fail('INVALID_INPUT', 'Incorrect target kind.', ['change.target']);
      before = revision.kind === 'annotation' ? revision.payload.text : revision.payload.display;
    }
    return {
      projectId, deliveryId, authorId: identity.actorId, snapshotId: selectionSnapshot.snapshotId,
      baseline, anchor, references, change, before,
      validation: { scope: 'verified', baseline: 'verified', anchor: 'verified' } as const,
    };
  }

  function write(input: Write, identity: Identity, idempotencyKey: string, operationVersion = '1.0.0') {
    const { projectId, change } = input;
    let deliveryId: string;
    if ('draftId' in input) {
      const original = drafts.read(projectId, input.draftId, input.expectedRevision);
      if (original.authorId !== identity.actorId) fail('PERMISSION_DENIED', 'Draft owner required.');
      deliveryId = original.deliveryId;
    } else {
      deliveryId = input.deliveryId;
    }
    const body = prepare(projectId, deliveryId, change, identity);
    return drafts.save({ projectId, actorId: identity.actorId, idempotencyKey }, input, body, operationVersion);
  }

  function submit(input: OperationInput<'draft.submit'>, identity: Identity, idempotencyKey: string, operationVersion = '1.0.0') {
    const { projectId, draftId, expectedRevision } = input;
    const draft = drafts.read(projectId, draftId, expectedRevision);
    if (draft.authorId !== identity.actorId) fail('PERMISSION_DENIED', 'Draft owner required.');
    const body = prepare(projectId, draft.deliveryId, draft.change, identity, true);
    if (digest(JSON.stringify({ ...body, draftId, revision: expectedRevision })) !== draft.digest) {
      fail('INVALID_INPUT', 'Draft baseline or scope changed.', ['digest']);
    }
    return drafts.submit({ projectId, actorId: identity.actorId, idempotencyKey }, input, draft, operationVersion);
  }
  return { write, submit };
}
