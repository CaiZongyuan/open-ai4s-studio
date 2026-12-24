import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import type { ArtifactRef, OperationInput, OperationOutput, Receipt } from '@open-ai4s/contracts';
import { digest, fail } from './assets.js';
import type { Identity } from './access.js';
import { resolveSelection } from './selection.js';
import type { openStore } from './store.js';

type Comment = OperationOutput<'comment.create'>['comment'];
type Delivery = OperationOutput<'comment.send'>['delivery'];
type Context = { projectId: string; actorId: string; idempotencyKey: string };
export type Commit = (
  context: Context,
  operation: string,
  digest: string,
  publish: () => ArtifactRef[],
  jobId?: string,
  warnings?: string[],
  operationVersion?: string,
) => Receipt;

export const commentSchema = `
  BEGIN IMMEDIATE;
  CREATE TABLE comment (
    project_id TEXT REFERENCES project, comment_id TEXT, content TEXT NOT NULL,
    PRIMARY KEY(project_id, comment_id)
  ) STRICT;
  CREATE TABLE delivery (
    project_id TEXT, delivery_id TEXT, comment_id TEXT NOT NULL,
    status TEXT NOT NULL, content TEXT NOT NULL,
    PRIMARY KEY(project_id, delivery_id),
    FOREIGN KEY(project_id, comment_id) REFERENCES comment
  ) STRICT;
  PRAGMA user_version = 4;
  COMMIT;
`;

export function discussion(db: DatabaseSync, commit: Commit, origin: string) {
  function read({ projectId, commentId, deliveryId }: OperationInput<'comment.list'>) {
    const rows = db.prepare(`SELECT c.content AS comment, d.content AS delivery, d.status, d.progress
      FROM comment c LEFT JOIN delivery d USING (project_id, comment_id)
      WHERE project_id=? AND (? IS NULL OR comment_id=?) AND (? IS NULL OR delivery_id=?)
      ORDER BY c.rowid, d.rowid`).all(projectId, commentId ?? null, commentId ?? null, deliveryId ?? null, deliveryId ?? null);
    const comments = new Map<string, Comment>();
    const deliveries: Delivery[] = [];
    for (const row of rows) {
      const comment: Comment = JSON.parse(String(row.comment));
      comments.set(comment.commentId, comment);
      if (row.delivery) deliveries.push({
        ...JSON.parse(String(row.delivery)), ...JSON.parse(String(row.progress)), status: row.status,
      });
    }
    return { comments: [...comments.values()], deliveries };
  }

  function write(context: Context, input: object, comment: Comment, delivery?: Delivery, existing = false, operationVersion = '1.0.0') {
    const operation = delivery ? 'comment.send' : 'comment.create';
    return commit(context, operation, digest(JSON.stringify(input)), () => {
      if (!existing) db.prepare('INSERT INTO comment VALUES (?, ?, ?)')
        .run(context.projectId, comment.commentId, JSON.stringify(comment));
      if (delivery) {
        if (delivery.expiresAt && Date.parse(delivery.expiresAt) <= Date.now()) {
          fail('INVALID_INPUT', 'Choose a future expiration time.', ['expiresAt']);
        }
        db.prepare('INSERT INTO delivery(project_id,delivery_id,comment_id,status,content,origin) VALUES (?, ?, ?, ?, ?, ?)')
          .run(context.projectId, delivery.deliveryId, comment.commentId, delivery.status, JSON.stringify(delivery), origin);
      }
      return [];
    }, undefined, [], operationVersion);
  }
  function original(projectId: string, deliveryId: string): Delivery {
    const row = db.prepare('SELECT content FROM delivery WHERE project_id=? AND delivery_id=?').get(projectId, deliveryId);
    if (!row) fail('NOT_FOUND', 'Unknown delivery.', ['deliveryId']);
    return JSON.parse(String(row.content));
  }
  return { read, write, original };
}

export function readable(identity: Identity, comment: Comment) {
  const canRead = (ref: ArtifactRef) => identity.can('artifact:read', comment.projectId, ref) === true;
  return canRead(comment.target) && (!comment.scene || canRead(comment.scene));
}

function same(a: ArtifactRef, b: ArtifactRef) {
  return a.id === b.id && a.revision === b.revision;
}

export function comments(storage: ReturnType<typeof openStore>) {
  const { discussion, workspaceId } = storage;

  function compose(context: Context, body: OperationInput<'comment.create'>, commentId: string, identity: Identity): Comment {
    const { projectId, actorId } = context;
    const { target, scene, message } = body;
    const comment: Comment = {
      schemaVersion: 1, projectId, commentId, authorId: actorId, target, message, anchor: body.anchor,
      ...(scene && { scene }),
    };
    if (!readable(identity, comment)) fail('PERMISSION_DENIED', 'Comment references require read access.');
    if (!same(target, body.anchor.instance.structure)) fail('INVALID_INPUT', 'Choose the anchored structure.', ['target']);
    comment.anchor = resolveSelection(storage, body).anchor;
    if (scene) {
      const document = storage.readRevision(projectId, scene);
      if (!('kind' in document) || document.kind !== 'scene' || !same(document.payload.structure, target)) {
        fail('INVALID_INPUT', 'Choose the matching scene revision.', ['scene']);
      }
    }
    return comment;
  }

  function create(input: OperationInput<'comment.create'>, identity: Identity, idempotencyKey: string, operationVersion = '1.0.0') {
    const context = { projectId: input.projectId, actorId: identity.actorId, idempotencyKey };
    const commentId = digest(JSON.stringify([workspaceId, 'comment.create', context]));
    const comment = compose(context, input, commentId, identity);
    const receipt = discussion.write(context, input, comment, undefined, false, operationVersion);
    return { output: { comment }, receipt };
  }

  function send(input: OperationInput<'comment.send'>, identity: Identity, idempotencyKey: string, operationVersion = '1.0.0') {
    const { projectId, intent, editScope, targetHostId, targetSessionId, expiresAt } = input;
    if (!!input.comment === !!input.commentId) fail('INVALID_INPUT', 'Provide a new comment or a comment ID.', ['comment']);
    const context = { projectId, actorId: identity.actorId, idempotencyKey };
    const deliveryId = digest(JSON.stringify([workspaceId, 'comment.send', context]));
    const comment = input.comment
      ? compose(context, { projectId, ...input.comment }, digest('comment:' + deliveryId), identity)
      : discussion.read({ projectId, commentId: input.commentId }).comments[0];
    if (!comment) fail('NOT_FOUND', 'Unknown project comment.', ['commentId']);
    const destination = { targetHostId, targetSessionId };
    if (!readable(identity, comment) || identity.can('comment:send', projectId, comment.target, destination) !== true) {
      fail('PERMISSION_DENIED', 'Check the original source and destination grants.');
    }
    if ((intent === 'edit') !== !!editScope) fail('INVALID_INPUT', 'Only edit requests require an explicit scope.', ['editScope']);
    if (editScope) {
      for (const ref of editScope.refs) {
        if (identity.can('artifact:read', projectId, ref) !== true || identity.can('comment:edit', projectId, ref, destination) !== true) {
          fail('PERMISSION_DENIED', 'Check the edit grants.');
        }
        if (same(ref, comment.target) || (comment.scene && same(ref, comment.scene))) continue;
        const source = storage.readRevision(projectId, ref);
        if (!('kind' in source) || source.kind !== 'annotation' || !editScope.kinds.includes('annotation') ||
            !isDeepStrictEqual(source.payload.anchor, comment.anchor)) {
          fail('INVALID_INPUT', 'Use a fixed annotation on the original anchor.', ['editScope.refs']);
        }
      }
    }
    const delivery: Delivery = {
      deliveryId, commentId: comment.commentId, senderId: identity.actorId, ...destination, intent,
      status: 'pending', expiresAt, editScope,
      selectionSnapshot: {
        snapshotId: randomUUID(), capturedAt: new Date().toISOString(), anchor: comment.anchor, scene: comment.scene,
      },
    };
    const receipt = discussion.write(context, input, comment, delivery, !!input.commentId, operationVersion);
    const saved = discussion.original(projectId, deliveryId);
    return { output: { comment, delivery: saved }, receipt };
  }

  function list(input: OperationInput<'comment.list'>, identity: Identity) {
    const result = discussion.read(input);
    const target = identity.hostId || identity.sessionId;
    const allowed = result.deliveries.filter(item => !target || (
      identity.hostId === item.targetHostId && identity.sessionId === item.targetSessionId &&
      identity.actorId === item.receiverId && ['delivered', 'acknowledged'].includes(item.status)
    ));
    const linked = new Set(allowed.map(item => item.commentId));
    const comments = result.comments.filter(comment => readable(identity, comment) &&
      (!target || linked.has(comment.commentId) || comment.authorId === identity.actorId));
    const visible = new Set(comments.map(comment => comment.commentId));
    const deliveries = allowed.filter(delivery => visible.has(delivery.commentId));
    return { comments, deliveries };
  }
  return { create, send, list };
}
