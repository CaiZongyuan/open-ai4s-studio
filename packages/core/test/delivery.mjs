import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createCore } from '@open-ai4s/core';

const key = idempotencyKey => ({ idempotencyKey });
const projectId = 'demo';
const host = { actorId: 'agent', hostId: 'host', sessionId: 'session', can: () => true };
const sender = { actorId: 'person', can: () => true };
const denied = { code: 'PERMISSION_DENIED' };

async function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'delivery-'));
  const workspace = join(root, 'workspace');
  let identity = sender;
  const open = path => createCore({ workspace: path ?? workspace, currentIdentity: () => identity });
  let core = await open();
  t.after(async () => {
    await core.close();
    rmSync(root, { recursive: true, force: true });
  });
  core.store.createProject({ projectId, actorId: sender.actorId, idempotencyKey: 'create' }, 'Demo');
  const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
  const { uploadId } = core.uploads.stage({ projectId, bytes });
  const result = await core.operations.invoke('structure.import', { projectId, uploadId, name: 'Demo', format: 'mmCIF' }, key('import'));
  const target = result.receipt.resultRefs[0];
  const structure = core.artifacts.get({ projectId, ref: target });
  const index = core.assets.read({ projectId, assetId: structure.assets[1].assetId });
  const { atoms, instance } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const anchor = { kind: 'molecular-object', instance, parserVersion: structure.payload.parserVersion, granularity: 'atom', objectIds: [atoms[0].objectId] };
  const input = {
    projectId, comment: { message: 'Read A', anchor, target }, intent: 'ask',
    targetHostId: host.hostId, targetSessionId: host.sessionId,
  };
  const inbox = new Map();
  const adapter = {
    projectId, targetHostId: host.hostId, targetSessionId: host.sessionId,
    state: () => 'online', lookupIdentity: id => id === sender.actorId ? sender : host,
    hasReceived: id => inbox.has(id), receive: envelope => inbox.set(envelope.delivery.deliveryId, envelope),
  };
  return {
    input, workspace, get core() { return core; }, adapter, inbox,
    as(user) { identity = user; },
    async reopen(path) { await core.close(); core = await open(path); },
    send(id, change) {
      const { delivery } = core.comments.send({ ...input, ...change }, key(id));
      return { deliveryId: delivery.deliveryId, projectId };
    },
  };
}

test('original host replays once across lost notification and separate session acknowledgement', async t => {
  const app = await fixture(t);
  const ref = app.send('send');
  const original = app.core.deliveries.get(ref).delivery;
  assert.equal(original.status, 'pending');
  await app.reopen();
  app.as({ ...host, sessionId: 'wrong' });
  assert.throws(() => app.core.deliveries.connect(app.adapter), denied);
  app.core.deliveries.connect({ ...app.adapter, targetSessionId: 'wrong' });
  assert.equal(app.inbox.size, 0);
  app.as(host);
  let count = 0;
  const lost = { ...app.adapter, receive(envelope) {
    count++;
    app.adapter.receive(envelope);
    throw new Error('Notification confirmation lost');
  } };
  app.core.deliveries.connect(lost);
  assert.equal(app.core.deliveries.get(ref).delivery.status, 'delivered');
  assert.deepEqual(app.inbox.get(ref.deliveryId).delivery.selectionSnapshot, original.selectionSnapshot);
  await app.reopen();
  app.core.deliveries.connect(lost);
  assert.equal(count, 1);
  app.as(sender);
  assert.throws(() => app.core.deliveries.cancel(ref, key('late')), { code: 'REVISION_CONFLICT' });
  assert.throws(() => app.core.deliveries.acknowledge(ref, key('ack')), denied);
  app.as({ ...host, sessionId: 'wrong' });
  assert.throws(() => app.core.deliveries.get(ref), denied);
  assert.deepEqual(app.core.comments.list({ projectId }).deliveries, []);
  app.as(host);
  const reply = () => app.core.operations.invoke('comment.reply', { ...ref, message: 'Reviewed' }, key('reply'));
  assert.throws(reply, { code: 'REVISION_CONFLICT' });
  const ack = () => app.core.operations.invoke('delivery.acknowledge', ref, key('ack'));
  const receipt = ack();
  assert.equal(receipt.output.delivery.status, 'acknowledged');
  assert.deepEqual(ack(), receipt);
  const answered = reply();
  assert.deepEqual(answered.output.comment.anchor, original.selectionSnapshot.anchor);
  assert.equal(answered.output.comment.authorId, host.actorId);
  await app.reopen();
  assert.deepEqual(ack(), receipt);
  assert.deepEqual(reply(), answered);
  app.core.deliveries.connect(lost);
  app.as(sender);
  assert.deepEqual(app.core.comments.send(app.input, key('send')).delivery, original);
  const events = app.core.events.read({ projectId, after: 2 }).events.map(event => event.operationId);
  assert.deepEqual(events, ['comment.send', 'delivery.delivered', 'delivery.acknowledge', 'comment.reply']);
  assert.equal(count, 1);
  console.log('One inbox notification', original.deliveryId, original.selectionSnapshot.snapshotId, events);
});

test('cancel, expiration, deletion, revocation and migrated copies prevent automatic delivery', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const app = await fixture(t);
  const cancelled = app.send('cancel');
  const expiry = app.send('expiry', { expiresAt: new Date(Date.now() + 200).toISOString() });
  const deleted = app.send('deleted', { targetSessionId: 'deleted' });
  const revoked = app.send('revoked', { targetSessionId: 'revoked' });
  const eligible = app.send('eligible');
  const original = app.core.deliveries.cancel(cancelled, key('cancel'));
  assert.deepEqual(app.core.deliveries.cancel(cancelled, key('cancel')), original);
  await app.core.close();
  const copy = app.workspace + '-copy';
  cpSync(app.workspace, copy, { recursive: true });
  await app.reopen(copy);
  app.as(host);
  app.core.deliveries.connect(app.adapter);
  assert.equal(app.inbox.size, 0);
  await app.reopen();
  t.mock.timers.tick(250);
  app.core.deliveries.connect(app.adapter);
  for (const sessionId of ['deleted', 'revoked']) {
    const user = { ...host, sessionId };
    app.as(user);
    app.core.deliveries.connect({ ...app.adapter, targetSessionId: sessionId,
      state: () => sessionId === 'deleted' ? 'deleted' : 'online', lookupIdentity: id => id === user.actorId ? user : undefined });
  }
  app.as(sender);
  const states = [cancelled, expiry, deleted, revoked, eligible].map(ref => app.core.deliveries.get(ref).delivery);
  assert.deepEqual(states.map(item => item.status), ['cancelled', 'expired', 'failed', 'failed', 'delivered']);
  assert.equal(app.inbox.size, 1);
  assert.ok(app.inbox.has(eligible.deliveryId));
  console.log('Delivery outcomes', states.map(item => item.statusReason ?? item.status));
});

test('online admission occurs after send commits and cancellation cannot displace an accepted item', async t => {
  const app = await fixture(t);
  app.as(host);
  const disconnect = app.core.deliveries.connect(app.adapter);
  app.as(sender);
  const ref = app.send('active');
  assert.equal(app.inbox.size, 1);
  assert.equal(app.core.deliveries.get(ref).delivery.status, 'delivered');
  assert.throws(() => app.core.deliveries.cancel(ref, key('cancel')), { code: 'REVISION_CONFLICT' });
  disconnect();
  const pending = app.send('offline');
  assert.equal(app.core.deliveries.get(pending).delivery.status, 'pending');
  app.core.deliveries.cancel(pending, key('cancel-before-connect'));
  app.as(host);
  app.core.deliveries.connect(app.adapter);
  assert.equal(app.inbox.size, 1);
});

test('v4 pending rows require explicit authorized replay', async t => {
  const app = await fixture(t);
  const ref = app.send('legacy');
  await app.core.close();
  const db = new DatabaseSync(join(app.workspace, 'core.sqlite'));
  db.exec('DROP TABLE candidate; DROP TABLE draft; ALTER TABLE delivery DROP COLUMN origin; ALTER TABLE delivery DROP COLUMN progress; PRAGMA user_version=4');
  db.close();
  await app.reopen();
  app.as(host);
  app.core.deliveries.connect(app.adapter);
  assert.equal(app.inbox.size, 0);
  app.core.deliveries.connect(app.adapter, { legacyDeliveryIds: [ref.deliveryId] });
  assert.equal(app.inbox.size, 1);
});
