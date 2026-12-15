import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const [claude, codex] = process.argv.slice(2);
if (!claude || !codex) throw Error('Provide the Claude Code and Codex runtime evidence directories.');

function inspect(dir, expectedHost, clip) {
  const proof = JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8'));
  const timeline = readFileSync(join(dir, 'timeline.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.equal(proof.hostId, expectedHost);
  assert.ok(statSync(join(dir, 'studio.webm')).size > 0);
  assert.ok(statSync(join(dir, clip)).size > 0);
  const sessions = timeline.filter(row => row.stage === 'Session');
  assert.ok(sessions.length && sessions.every(row => row.data.sessionId === proof.sessionId));
  const commands = ['operation.list', 'delivery.get', 'delivery.acknowledge', 'selection.resolve',
    'observation.bundle', 'comment.reply', 'draft.create', 'draft.submit'];
  const completed = proof.history.deliveries.filter(item => item.status === 'acknowledged');
  assert.equal(completed.length, 2);
  assert.equal(proof.history.deliveries.filter(item => item.status === 'cancelled').length, 1);
  assert.equal(proof.archives.length, 2);
  assert.equal(timeline.filter(row => row.stage === '撤权检查').length, 2);
  const tasks = completed.map((item, index) => {
    assert.equal(item.targetSessionId, proof.sessionId);
    assert.equal(item.targetHostId, expectedHost);
    const calls = timeline.filter(row => row.data?.deliveryId === item.deliveryId);
    assert.deepEqual(calls.map(row => row.stage), commands);
    const candidate = proof.decisions.find(change => change.deliveryId === item.deliveryId);
    assert.deepEqual(candidate.anchor, item.selectionSnapshot.anchor);
    assert.equal(candidate.authorId, item.receiverId);
    assert.notEqual(candidate.decision.reviewerId, item.receiverId);
    assert.ok(proof.archives.some(record => record.decision.candidateId === candidate.candidateId));
    for (const row of calls.filter(row => ['delivery.acknowledge', 'comment.reply', 'draft.submit'].includes(row.stage))) {
      assert.ok(proof.receipts.some(receipt => receipt.receiptId === row.data.receipt.receiptId));
    }
    const marker = candidate.anchor;
    assert.equal(marker.objectIds.length, 43);
    assert.equal(new Set(marker.objectIds).size, 43);
    if (expectedHost === 'Codex runtime') {
      const read = command => JSON.parse(readFileSync(join(dir, (index + 1) + '-' + command), 'utf8'));
      const observation = read('observe.response');
      const request = read('propose.request');
      const reply = read('propose.response');
      for (const row of [observation, request, reply]) assert.equal(row.sessionId, proof.sessionId);
      assert.equal(request.args.deliveryId, item.deliveryId);
      assert.equal(request.args.text, candidate.change.text);
      assert.ok(proof.history.comments.some(c => c.deliveryId === item.deliveryId && c.message === request.args.reply));
      assert.equal(reply.data.candidateId, candidate.candidateId);
      assert.equal(reply.data.digest, candidate.digest);
      assert.equal(observation.data.snapshotId, item.selectionSnapshot.snapshotId);
      assert.equal(observation.data.objectDigest, createHash('sha256').update(JSON.stringify(marker.objectIds)).digest('hex'));
    }
    return { source: marker.instance.sha256, revision: marker.instance.structure.revision,
      instance: marker.instance.instanceId, snapshot: item.selectionSnapshot.snapshotId,
      candidate: candidate.candidateId, decision: candidate.decision.status, reviewer: candidate.decision.reviewerId };
  });
  if (proof.mode === 'automation') assert.deepEqual(tasks.map(t => t.decision), ['accepted', 'rejected']);
  const runtime = timeline.find(row => row.stage === expectedHost).data;
  return { host: proof.hostId, runtime, revision: proof.revision, session: proof.sessionId,
    model: sessions[0].data.model, mode: proof.mode, participants: proof.participants,
    permissions: proof.permissions, commands, tasks };
}

const left = inspect(claude, 'Claude Code', 'claude.webm');
const right = inspect(codex, 'Codex runtime', 'codex.webm');
assert.notEqual(left.session, right.session);
assert.deepEqual(left.permissions, right.permissions);
assert.deepEqual(left.commands, right.commands);
const scopes = item => item.tasks.map(({ source, revision, instance }) => ({ source, revision, instance }));
assert.deepEqual(scopes(left), scopes(right));
console.log(JSON.stringify({ hosts: [left, right] }, null, 2));
