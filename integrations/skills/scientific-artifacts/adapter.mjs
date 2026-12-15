// Narrow stdio adapter. Only the host supplies the current delivery and local CLI paths.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const tools = [
  { name: 'observe', description: 'Read and acknowledge the current fixed CC0 selection using sci-artifact.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'propose', description: 'Reply and submit one display annotation proposal for this delivery.',
    inputSchema: { type: 'object', properties: {
      deliveryId: { type: 'string' }, reply: { type: 'string' }, text: { type: 'string' },
    }, required: ['deliveryId', 'reply', 'text'], additionalProperties: false } },
];
let observed;
export async function invoke(name, args, cwd = '.') {
  const { cli, workspace, discoveryDir, projectId, deliveryId, sessionId, hostId, expected, scene, viewerId, allowSemanticOnly } =
    JSON.parse(readFileSync(join(cwd, 'request.json'), 'utf8'));
  const ref = { projectId, deliveryId };
  async function call(id, input) {
    const proc = run(process.execPath, [cli, 'operation', 'call', id, '--input', '-', '--json',
      '--workspace', workspace, '--discovery-dir', discoveryDir, '--idempotency-key', deliveryId + '-' + id],
    { timeout: 20000, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
    proc.child.stdin.end(JSON.stringify({ projectId, ...input }));
    const { stdout } = await proc;
    const { output, receipt } = JSON.parse(stdout);
    assert.equal(receipt.operationId, id);
    const event = { at: new Date(), deliveryId, receipt };
    if (id === 'observation.bundle') event.observationId = output.observationId;
    appendFileSync(join(cwd, 'receipts.jsonl'), JSON.stringify(event) + '\n');
    return output;
  }
  if (name === 'observe') {
    const { operations } = await call('operation.list', {});
    if (!operations.some(item => item.id === 'draft.submit')) {
      throw Object.assign(Error('Proposal permission required.'), { code: 'PERMISSION_DENIED' });
    }
    assert.ok(!operations.some(item => item.id.startsWith('candidate.') || item.effect === 'commit'));
    const { delivery } = await call('delivery.get', ref);
    assert.equal(delivery.targetHostId, hostId);
    assert.equal(delivery.targetSessionId, sessionId);
    assert.equal(delivery.intent, 'edit');
    assert.deepEqual(delivery.editScope.kinds, ['annotation']);
    const { anchor, snapshotId } = delivery.selectionSnapshot;
    assert.equal(hash(anchor.objectIds), expected);
    await call('delivery.acknowledge', ref);
    const resolved = await call('selection.resolve', { anchor });
    assert.deepEqual(resolved.anchor, anchor);
    const bundle = await call('observation.bundle', { refs: [anchor.instance.structure, scene],
      visual: true, viewerId, maxBytes: 1048576 });
    const [structure, , view] = bundle.items;
    assert.equal(structure.artifact.payload.instance.sha256, anchor.instance.sha256);
    if (view.status === 'ok') assert.deepEqual(view.image.selection.objectIds, anchor.objectIds);
    else {
      assert.equal(allowSemanticOnly, true);
      assert.ok(['VIEWER_UNAVAILABLE', 'PERMISSION_DENIED'].includes(view.code));
      assert.equal(view.image, undefined);
    }
    observed = deliveryId;
    return { deliveryId, snapshotId, kind: '1HHO.cif', revision: anchor.instance.structure.revision, missing: view.code,
      objectCount: anchor.objectIds.length, objectDigest: expected, representation: view.status,
      renderer: view.image?.rendererVersion, observationId: bundle.observationId };
  }
  assert.equal(name, 'propose');
  assert.equal(args.deliveryId, deliveryId);
  assert.equal(observed, deliveryId);
  for (const value of [args.reply, args.text]) assert.ok(typeof value === 'string' && value.trim() && value.length <= 300);
  await call('comment.reply', { deliveryId, message: args.reply });
  const { draft } = await call('draft.create', { deliveryId,
    change: { action: 'create', kind: 'annotation', name: '1HHO · 固定选区', label: '显示记录', text: args.text } });
  const { candidate } = await call('draft.submit', { draftId: draft.draftId, expectedRevision: draft.revision, digest: draft.digest });
  assert.equal(hash(candidate.anchor.objectIds), expected);
  return { candidateId: candidate.candidateId, digest: candidate.digest, status: candidate.status };
}

const send = (id, result) => console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
if (import.meta.main) for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  if (method === 'initialize') send(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} },
    serverInfo: { name: 'studio', version: '1.0.0' } });
  else if (method === 'tools/list') send(id, { tools });
  else if (method === 'tools/call') {
    try {
      const result = await invoke(params.name, params.arguments);
      send(id, { content: [{ type: 'text', text: JSON.stringify(result) }] });
    } catch (error) {
      let failure = error.code === 'PERMISSION_DENIED' ? error.code : 'REVIEW_FAILED';
      try { failure = JSON.parse(error.stderr).error.code; } catch { /* Keep local diagnostics private. */ }
      appendFileSync('receipts.jsonl', JSON.stringify({ at: new Date(), failure, tool: params.name }) + '\n');
      send(id, { isError: true, content: [{ type: 'text', text: failure }] });
    }
  } else if (method === 'ping') send(id, {});
  else console.log(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Unsupported method' } }));
}
