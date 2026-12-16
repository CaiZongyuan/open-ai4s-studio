import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setImmediate, setTimeout } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createCore } from '@open-ai4s/core';
import { currentIdentity } from './sample.mjs';

const projectId = 'alpha';
const archive = readFileSync(new URL('../../../examples/fixtures/data/1AKE.cif', import.meta.url));
const options = { idempotencyKey: 'first', background: true };

async function setup(t, identity = currentIdentity) {
  const workspace = mkdtempSync(join(tmpdir(), 'ai4s-jobs-'));
  const core = await createCore({ workspace, currentIdentity: identity });
  t.after(async () => {
    await core.close();
    rmSync(workspace, { recursive: true, force: true, maxRetries: 3 });
  });
  core.store.createProject({ actorId: 'local', projectId, idempotencyKey: 'p' }, 'Alpha');
  const input = { ...core.uploads.stage({ projectId, bytes: archive }), projectId, name: '1AKE', format: 'mmCIF' };
  return { workspace, core, input };
}

async function terminal(core, ref) {
  for (let i = 0; i < 200; i++) {
    const job = core.jobs.get(ref);
    if (job.status !== 'queued' && job.status !== 'running') return job;
    await setTimeout(10);
  }
  assert.fail('Job did not finish');
}

test('invoke replays queue and cancellation acknowledgements across restart and rejects key reuse', async t => {
  const { workspace, core, input } = await setup(t);
  const submit = instance => instance.operations.invoke('structure.import', input, options);
  const queued = await submit(core);
  const ref = { projectId, ...queued.output };
  const cancel = (instance, target = ref) => instance.operations.invoke('job.cancel', target, { idempotencyKey: 'cancel' });
  const replay = await submit(core);
  const cancelled = cancel(core);
  assert.deepEqual(cancel(core), cancelled);
  assert.deepEqual(replay, queued);
  assert.equal(cancelled.output.status, 'cancelled');
  const next = await core.structures.import({ ...input, ...core.uploads.stage({ projectId, bytes: archive }) }, {
    ...options, idempotencyKey: 'other',
  });
  assert.throws(() => cancel(core, { projectId, ...next }), { code: 'INVALID_INPUT' });
  assert.equal(core.jobs.get({ projectId, ...next }).status, 'queued');
  await core.close();
  const reopened = await createCore({ workspace, currentIdentity });
  try {
    assert.deepEqual(await submit(reopened), queued);
    assert.deepEqual(cancel(reopened), cancelled);
    assert.throws(() => cancel(reopened, { projectId, ...next }), { code: 'INVALID_INPUT' });
  } finally {
    await reopened.close();
  }
});

test('second client cancels during import, reconnects and filters job history', async t => {
  const session = new AsyncLocalStorage();
  const { core, input } = await setup(t, () => session.getStore() ?? currentIdentity());
  const reader = { actorId: 'reviewer', can: (p, scope) => scope === projectId &&
    ['events:read', 'job:read', 'job:cancel'].includes(p) };
  const { jobId } = await core.structures.import(input, options);
  const ref = { projectId, jobId };
  const initial = core.events.read({ projectId, after: 0 });
  assert.equal(initial.events.at(-1).status, 'queued');
  await setImmediate();
  session.run(reader, () => {
    const running = core.operations.call('job.get', ref);
    assert.equal(running.status, 'running');
    assert.ok(running.processedBytes > 0 && running.processedBytes < archive.length);
    console.log('Active job', running);
    const stopped = core.operations.call('job.cancel', ref);
    assert.equal(stopped.status, 'cancelled');
    assert.deepEqual(core.jobs.cancel(ref), stopped);
  });
  await setImmediate();
  const resumed = session.run(reader, () => core.operations.call('events.subscribe', { projectId, after: initial.cursor }));
  assert.deepEqual(resumed.events.map(event => event.status), ['running', 'cancelled']);
  assert.deepEqual(core.events.read({ projectId, after: resumed.cursor }).events, []);
  assert.deepEqual([...initial.events, ...resumed.events], core.events.read({ projectId, after: 0 }).events);
  console.log('Reconnect from', initial.cursor, resumed);
  const restricted = { actorId: 'restricted', can: p => p === 'events:read' };
  session.run(restricted, () => {
    assert.throws(() => core.jobs.get(ref), { code: 'PERMISSION_DENIED' });
    assert.throws(() => core.jobs.cancel(ref), { code: 'PERMISSION_DENIED' });
    assert.deepEqual(core.events.read({ projectId, after: 1 }), { events: [], cursor: 1 });
  });
  assert.equal((await core.structures.import(input, options)).jobId, jobId);
  assert.equal(core.jobs.get(ref).status, 'cancelled');
  assert.deepEqual(core.artifacts.list({ projectId }).refs, []);
  assert.throws(() => core.jobs.get({ projectId: 'other', jobId }), { code: 'NOT_FOUND' });
});

test('replay of interrupted work uses durable bytes and a single final receipt', async t => {
  const { workspace, core } = await setup(t);
  await core.close();
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('job-crash.mjs', import.meta.url)), workspace, projectId], {
    encoding: 'utf8', timeout: 15000,
  });
  assert.ifError(child.error);
  assert.notEqual(child.status, 0);
  const { input, options, state } = JSON.parse(child.stdout);
  assert.equal(state.status, 'running');
  const ref = { projectId, jobId: state.jobId };
  const recovered = await createCore({ workspace, currentIdentity });
  try {
    assert.equal(recovered.jobs.get(ref).status, 'queued');
    const attempts = await Promise.all([recovered.structures.import(input, options), recovered.structures.import(input, options)]);
    assert.ok(attempts.every(item => item.jobId === ref.jobId));
    await assert.rejects(recovered.structures.import({ ...input, name: 'Other' }, options), { code: 'INVALID_INPUT' });
    const job = await terminal(recovered, ref);
    assert.equal(job.status, 'succeeded');
    assert.equal(job.processedBytes, archive.length);
    assert.deepEqual(recovered.jobs.cancel(ref), job);
    const replay = await recovered.operations.invoke('structure.import', input, options);
    assert.equal(replay.receipt.eventSequence, 2);
    assert.deepEqual(recovered.jobs.get(ref).receipt, job.receipt);
    assert.deepEqual(recovered.artifacts.list({ projectId }).refs, job.receipt.resultRefs);
    const events = recovered.events.read({ projectId, after: 0 }).events;
    assert.deepEqual(events.slice(1).map(event => event.status), ['queued', 'running', 'queued', 'running', 'succeeded']);
    assert.equal(events.at(-1).sequence, job.receipt.eventSequence);
    console.log('After SIGKILL', job);
  } finally {
    await recovered.close();
  }
});

test('two actors have independent idempotency scopes and stable terminal results', async t => {
  const session = new AsyncLocalStorage();
  const { workspace, core } = await setup(t, () => session.getStore() ?? currentIdentity());
  const actors = ['one', 'two'].map(actorId => ({ actorId, can: () => true }));
  const runs = await Promise.all(actors.map(actor => session.run(actor, async () => {
    const upload = core.uploads.stage({ projectId, bytes: archive });
    const input = { projectId, ...upload, format: 'mmCIF', name: 'Test' };
    const queued = await core.operations.invoke('structure.import', input, options);
    const ref = { projectId, ...queued.output };
    const job = await terminal(core, ref);
    assert.equal(job.status, 'succeeded');
    assert.deepEqual(core.jobs.cancel(ref), job);
    return { actor, input, job, queued };
  })));
  assert.notEqual(runs[0].job.jobId, runs[1].job.jobId);
  await core.close();
  const reopened = await createCore({ workspace, currentIdentity: () => session.getStore() });
  try {
    for (const { actor, input, job, queued } of runs) {
      await session.run(actor, async () => {
        const replay = await reopened.operations.invoke('structure.import', input, options);
        assert.equal(replay.output.jobId, job.jobId);
        assert.deepEqual(replay, queued);
        assert.deepEqual(reopened.jobs.get({ projectId, jobId: job.jobId }).receipt, job.receipt);
        await assert.rejects(reopened.structures.import({ ...input, name: 'conflict' }, options), { code: 'INVALID_INPUT' });
        assert.equal(reopened.artifacts.list({ projectId }).refs.length, 2);
      });
    }
  } finally {
    await reopened.close();
  }
});

test('cancellation after the last block still prevents publication', async t => {
  const { core, input } = await setup(t);
  const ref = { projectId, ...await core.structures.import(input, options) };
  for (let i = 0; i < 20 && core.jobs.get(ref).processedBytes < archive.length; i++) await setImmediate();
  assert.equal(core.jobs.get(ref).processedBytes, archive.length);
  assert.equal(core.jobs.cancel(ref).status, 'cancelled');
  await setImmediate();
  assert.deepEqual(core.artifacts.list({ projectId }).refs, []);
});

test('revocation during work prevents publication', async t => {
  let granted = true;
  const { core, input } = await setup(t, () => ({ actorId: 'local', can: p => granted || p !== 'structure:import' }));
  const handle = await core.structures.import(input, options);
  await setImmediate();
  granted = false;
  const failed = await terminal(core, { projectId, ...handle });
  assert.equal(failed.status, 'failed');
  assert.equal(failed.errorCode, 'PERMISSION_DENIED');
  assert.deepEqual(core.artifacts.list({ projectId }).refs, []);
  await assert.rejects(async () => core.structures.import(input, options), { code: 'PERMISSION_DENIED' });
});
