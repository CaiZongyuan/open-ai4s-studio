import type { DatabaseSync } from 'node:sqlite';
import type { OperationInput, OperationOutput } from '@open-ai4s/contracts';
import { digest, fail } from './assets.js';
import { readable, type Commit, type discussion } from './comments.js';
import { requireIdentity, type CurrentIdentity, type DeliveryAdapter, type Identity } from './access.js';

type Target = OperationInput<'delivery.get'>;
type Delivery = OperationOutput<'comment.send'>['delivery'];
type Comment = OperationOutput<'comment.create'>['comment'];
type Envelope = { comment: Comment; delivery: Delivery };

export const deliverySchema = `
  BEGIN IMMEDIATE;
  ALTER TABLE delivery ADD COLUMN origin TEXT;
  ALTER TABLE delivery ADD COLUMN progress TEXT NOT NULL DEFAULT '{}';
  PRAGMA user_version = 5;
  COMMIT;
`;

type Session = { adapter: DeliveryAdapter; actorId: string };
const addressed = (identity: Identity, destination: Pick<Delivery, 'targetHostId' | 'targetSessionId'>) =>
  identity.hostId === destination.targetHostId && identity.sessionId === destination.targetSessionId;

export function deliveryQueue(db: DatabaseSync, origin: string, records: ReturnType<typeof discussion>,
  commit: Commit, currentIdentity?: CurrentIdentity) {
  const sessions = new Map<string, Session>();
  const route = (projectId: string, destination: Pick<Delivery, 'targetHostId' | 'targetSessionId'>) =>
    JSON.stringify([projectId, destination.targetHostId, destination.targetSessionId]);

  function lookup(ref: Target): Envelope {
    const { comments, deliveries } = records.read(ref);
    if (!deliveries[0]) fail('NOT_FOUND', 'Unknown delivery.', ['deliveryId']);
    return { comment: comments[0], delivery: deliveries[0] };
  }

  function authorized(ref: Target, identity: Identity, permission: string) {
    const envelope = lookup(ref);
    const { comment, delivery } = envelope;
    const isHost = addressed(identity, delivery) && identity.actorId === delivery.receiverId;
    const isSender = !identity.hostId && !identity.sessionId && identity.actorId === delivery.senderId;
    const authorizedSender = isSender && (permission === 'delivery:read' || permission === 'delivery:cancel');
    const authorizedHost = isHost && permission !== 'delivery:cancel';
    if (!(authorizedSender || authorizedHost) || !readable(identity, comment) ||
        identity.can(permission, ref.projectId, comment.target, delivery) !== true) {
      fail('PERMISSION_DENIED', 'Check the authorized sender or target session.');
    }
    return envelope;
  }

  function transition(ref: Target, actorId: string, idempotencyKey: string, operation: string,
    from: Delivery['status'], status: Delivery['status'], progress: Partial<Delivery>, operationVersion = '1.0.0') {
    const { projectId, deliveryId } = ref;
    return commit({ projectId, actorId, idempotencyKey }, operation, digest(JSON.stringify(ref)), () => {
      const changed = db.prepare(`UPDATE delivery SET status=?, progress=json_patch(progress, ?)
        WHERE project_id=? AND delivery_id=? AND status=?`)
        .run(status, JSON.stringify(progress), projectId, deliveryId, from);
      if (!changed.changes) fail('REVISION_CONFLICT', 'Read the current delivery state before proceeding.');
      return [];
    }, undefined, [], operationVersion);
  }

  function processOne(ref: Target, session: Session, legacy: boolean) {
    const { adapter, actorId } = session;
    const { delivery, comment } = lookup(ref);
    if (!['pending', 'delivered'].includes(delivery.status)) return;
    const row = db.prepare('SELECT origin FROM delivery WHERE project_id=? AND delivery_id=?')
      .get(ref.projectId, ref.deliveryId);
    if (row?.origin !== origin && !(legacy && row?.origin === null)) return;
    const status = adapter.state();
    const stop = (state: 'expired' | 'failed', statusReason: string) =>
      transition(ref, actorId, ref.deliveryId, 'delivery.' + state, delivery.status, state, { statusReason });
    if (delivery.expiresAt && Date.parse(delivery.expiresAt) <= Date.now()) return stop('expired', 'EXPIRED');
    if (status === 'deleted') return stop('failed', 'SESSION_DELETED');
    if (status !== 'online') return;
    const sender = adapter.lookupIdentity(delivery.senderId);
    const receiver = adapter.lookupIdentity(actorId);
    if (!sender || sender.actorId !== delivery.senderId || !readable(sender, comment) ||
        sender.can('comment:send', ref.projectId, comment.target, delivery) !== true ||
        sender.can('comment:write', ref.projectId) !== true || sender.can('comment:read', ref.projectId) !== true ||
        delivery.editScope?.refs.some(item => sender.can('comment:edit', ref.projectId, item, delivery) !== true) ||
        !receiver || receiver.actorId !== actorId || !addressed(receiver, delivery) || !readable(receiver, comment) ||
        receiver.can('delivery:receive', ref.projectId, comment.target, delivery) !== true ||
        receiver.can('comment:read', ref.projectId) !== true) {
      return stop('failed', 'PERMISSION_DENIED');
    }
    if (delivery.status === 'pending') {
      // Claim the durable host inbox before notifying the session. A concurrent cancel can only win before this commit.
      transition(ref, actorId, ref.deliveryId, 'delivery.delivered', 'pending', 'delivered', {
        receiverId: actorId, receivedAt: new Date().toISOString(),
      });
    } else if (delivery.receiverId !== actorId) return;
    if (!adapter.hasReceived(ref.deliveryId)) adapter.receive(lookup(ref));
  }

  function wake(projectId: string, delivery: Delivery, legacy = false) {
    const session = sessions.get(route(projectId, delivery));
    if (!session) return;
    try { processOne({ projectId, deliveryId: delivery.deliveryId }, session, legacy); }
    catch (error) {
      // An adapter can disconnect after accepting a notification. Reconcile by delivery ID on reconnect.
      if (error instanceof Error && 'code' in error && error.code === 'REVISION_CONFLICT') return;
      sessions.delete(route(projectId, delivery));
    }
  }

  function connect(adapter: DeliveryAdapter, options: { legacyDeliveryIds?: string[] } = {}) {
    const identity = requireIdentity(currentIdentity);
    const { projectId } = adapter;
    if (!addressed(identity, adapter) || identity.can('delivery:receive', projectId, undefined, adapter) !== true) {
      fail('PERMISSION_DENIED', 'Connect only as the authorized host and session.');
    }
    const key = route(projectId, adapter);
    const session = { adapter, actorId: identity.actorId };
    sessions.set(key, session);
    for (const delivery of records.read({ projectId }).deliveries) {
      if (route(projectId, delivery) === key) wake(projectId, delivery, options.legacyDeliveryIds?.includes(delivery.deliveryId));
    }
    return () => { if (sessions.get(key) === session) sessions.delete(key); };
  }

  function get(ref: Target, identity: Identity) {
    return { delivery: authorized(ref, identity, 'delivery:read').delivery };
  }

  function change(ref: Target, identity: Identity, key: string, action: 'acknowledge' | 'cancel', operationVersion = '1.0.0') {
    const { delivery } = authorized(ref, identity, 'delivery:' + action);
    if (['pending', 'delivered'].includes(delivery.status) && delivery.expiresAt && Date.parse(delivery.expiresAt) <= Date.now()) {
      transition(ref, identity.actorId, ref.deliveryId, 'delivery.expired', delivery.status, 'expired', { statusReason: 'EXPIRED' });
    }
    const ack = action === 'acknowledge';
    const receipt = transition(ref, identity.actorId, key, 'delivery.' + action,
      ack ? 'delivered' : 'pending', ack ? 'acknowledged' : 'cancelled',
      ack ? { acknowledgedAt: new Date().toISOString() } : {}, operationVersion);
    return { output: { delivery: lookup(ref).delivery }, receipt };
  }

  function reply(input: OperationInput<'comment.reply'>, identity: Identity, idempotencyKey: string, operationVersion = '1.0.0') {
    const { projectId, deliveryId, message } = input;
    const { delivery, comment } = authorized({ projectId, deliveryId }, identity, 'comment:reply');
    if (delivery.status !== 'acknowledged') fail('REVISION_CONFLICT', 'Acknowledge the delivery before replying.');
    const actorId = identity.actorId;
    const commentId = digest(JSON.stringify([projectId, 'comment.reply', actorId, idempotencyKey]));
    const receipt = commit({ actorId, projectId, idempotencyKey }, 'comment.reply', digest(JSON.stringify(input)), () => {
      const response: Comment = {
        ...comment, parentCommentId: comment.commentId, deliveryId, commentId,
        authorId: actorId, createdAt: new Date().toISOString(), message,
      };
      db.prepare('INSERT INTO comment VALUES (?, ?, ?)').run(projectId, commentId, JSON.stringify(response));
      return [];
    }, undefined, [], operationVersion);
    return { output: { comment: records.read({ projectId, commentId }).comments[0] }, receipt };
  }

  return { connect, wake, get, change, reply, clear: () => sessions.clear() };
}
