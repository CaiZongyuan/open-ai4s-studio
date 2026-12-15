// Regenerate the bounded, transcript-free compatibility extract only from verified recordings.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { digest, read, repo } from '../common.mjs';

const folders = process.argv.slice(2);
assert.equal(folders.length, 2, 'Pass the Claude Code and Codex runtime evidence directories.');
const report = JSON.parse(execFileSync(process.execPath, [join(repo, 'apps/studio/alpha2/compare.mjs'), ...folders]));
const hosts = report.hosts.map((entry, index) => {
  const file = name => join(folders[index], name);
  const proof = read(file('proof.json'));
  const tasks = entry.tasks.map(task => {
    const candidate = proof.decisions.find(value => value.candidateId === task.candidate);
    const review = proof.archives.find(value => value.decision.candidateId === task.candidate);
    assert.deepEqual(review.decision, candidate.decision);
    const submit = proof.receipts.findIndex(receipt => receipt.receiptId === review.receipts[0].receiptId);
    const trace = proof.receipts.slice(submit - 3, submit + 2);
    assert.deepEqual(trace.map(r => r.operationId), ['delivery.acknowledge', 'comment.reply', 'draft.create', 'draft.submit',
      task.decision === 'accepted' ? 'candidate.accept' : 'candidate.reject']);
    assert.equal(trace.at(-1).receiptId, review.receipts[1].receiptId);
    return { ...task, count: candidate.anchor.objectIds.length, receipts: trace.map(r => r.receiptId) };
  });
  const files = ['proof.json', 'timeline.jsonl', 'studio.webm', index ? 'codex.webm' : 'claude.webm'];
  return { host: entry.host, version: entry.runtime, model: entry.model, revision: entry.revision,
    transport: index ? 'local receiver' : 'stdio MCP', mode: entry.mode, participants: entry.participants,
    evidence: Object.fromEntries(files.map(name => [name, digest(file(name))])), tasks };
});
console.log(JSON.stringify({ protocol: 1, operationVersion: '1.0.0', permissions: report.hosts[0].permissions,
  required: report.hosts[0].commands, hosts }, null, 2));
