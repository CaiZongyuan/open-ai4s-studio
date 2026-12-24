import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';
import type { OperationInput, OperationOutput, Receipt } from '@open-ai4s/contracts';
import { requireIdentity, authorize, type CurrentIdentity } from './access.js';
import { digest, fail } from './assets.js';

type Job = OperationOutput<'job.get'>;
type JobRef = OperationInput<'job.get'>;
type Context = { actorId: string; projectId: string; idempotencyKey: string };

export const jobSchema = `
  BEGIN IMMEDIATE;
  ALTER TABLE event ADD COLUMN job_id TEXT;
  ALTER TABLE event ADD COLUMN job_status TEXT;
  CREATE TABLE import_job (
    job_id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project,
    actor_id TEXT NOT NULL, request_key TEXT NOT NULL, digest TEXT NOT NULL,
    status TEXT NOT NULL, error_code TEXT, receipt_id TEXT REFERENCES receipt(receipt_id),
    source BLOB, total INTEGER NOT NULL, processed INTEGER NOT NULL DEFAULT 0,
    UNIQUE(project_id, actor_id, request_key)
  ) STRICT;
  CREATE TRIGGER queue_event AFTER INSERT ON import_job BEGIN
    INSERT INTO event(project_id, operation_id, receipt_id, job_id, job_status)
    VALUES (NEW.project_id, 'structure.import', lower(hex(randomblob(16))), NEW.job_id, NEW.status);
  END;
  CREATE TRIGGER status_event AFTER UPDATE OF status ON import_job WHEN NEW.status != 'succeeded' BEGIN
    INSERT INTO event(project_id, operation_id, receipt_id, job_id, job_status)
    VALUES (NEW.project_id, 'structure.import', lower(hex(randomblob(16))), NEW.job_id, NEW.status);
  END;
  PRAGMA user_version = 3;
  COMMIT;
`;

export function importJobs(db: DatabaseSync, currentIdentity?: CurrentIdentity) {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='job_cancel_receipt'").get()) {
    db.exec(`CREATE TABLE IF NOT EXISTS job_cancel_receipt (
      project_id TEXT, actor_id TEXT, request_key TEXT, content TEXT NOT NULL,
      PRIMARY KEY (project_id, actor_id, request_key)
    ) STRICT`);
  }
  // On recovery the original host must re-authorize and replay the request.
  if (db.prepare("SELECT 1 FROM import_job WHERE status='running' LIMIT 1").get()) {
    db.exec("UPDATE import_job SET status='queued', processed=0 WHERE status='running'");
  }

  function get({ projectId, jobId }: JobRef): Job {
    authorize(requireIdentity(currentIdentity), 'job:read', projectId);
    const job = db.prepare(`SELECT status, error_code, processed, total, content
      FROM import_job j LEFT JOIN receipt r USING(receipt_id)
      WHERE j.project_id=? AND job_id=?`).get(projectId, jobId);
    if (!job) {
      // Foreground imports already used the receipt ID as their job handle in v2.
      const completed = db.prepare(`SELECT content FROM receipt WHERE project_id=? AND receipt_id=?
        AND operation_id='structure.import'`).get(projectId, jobId);
      if (!completed) fail('NOT_FOUND', 'Unknown import job.', ['jobId']);
      return { jobId, status: 'succeeded', receipt: JSON.parse(String(completed.content)) };
    }
    return {
      jobId, status: job.status as Job['status'],
      processedBytes: Number(job.processed), totalBytes: Number(job.total),
      ...(job.error_code && { errorCode: job.error_code as Job['errorCode'] }),
      ...(job.content && { receipt: JSON.parse(String(job.content)) }),
    };
  }

  function acknowledge(jobId: string, requestDigest: string, operationVersion = '1.0.0') {
    const first = db.prepare(`SELECT receipt_id, sequence FROM event
      WHERE job_id=? AND job_status='queued' ORDER BY sequence LIMIT 1`).get(jobId);
    if (!first) fail('NOT_FOUND', 'Missing import acknowledgement.');
    const receipt: Receipt = {
      receiptId: String(first.receipt_id), operationId: 'structure.import', operationVersion,
      requestDigest, resultRefs: [], warnings: [], eventSequence: Number(first.sequence),
    };
    return { output: { jobId }, receipt };
  }

  function cancel(ref: JobRef, idempotencyKey?: string, operationVersion = '1.0.0') {
    const identity = requireIdentity(currentIdentity);
    authorize(identity, 'job:read', ref.projectId);
    authorize(identity, 'job:cancel', ref.projectId);
    if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || !idempotencyKey.trim())) {
      fail('INVALID_INPUT', 'Provide a non-empty cancellation key.');
    }
    const key = idempotencyKey === undefined ? 'job:' + ref.jobId : 'key:' + idempotencyKey;
    const requestDigest = digest(JSON.stringify(ref));
    const previous = db.prepare(`SELECT content FROM job_cancel_receipt
      WHERE project_id=? AND actor_id=? AND request_key=?`).get(ref.projectId, identity.actorId, key);
    if (previous) {
      const receipt: Receipt = JSON.parse(String(previous.content));
      if (receipt.requestDigest !== requestDigest || receipt.operationVersion !== operationVersion) {
        fail('INVALID_INPUT', 'Cancellation key used for another job.');
      }
      return { output: get(ref), receipt };
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(`UPDATE import_job SET status='cancelled', error_code='CANCELLED', source=NULL
        WHERE project_id=? AND job_id=? AND status IN ('queued','running')`).run(ref.projectId, ref.jobId);
      const output = get(ref);
      const receipt: Receipt = {
        receiptId: randomUUID(), operationId: 'job.cancel', operationVersion,
        requestDigest, resultRefs: [], warnings: [],
      };
      db.prepare('INSERT INTO job_cancel_receipt VALUES (?, ?, ?, ?)')
        .run(ref.projectId, identity.actorId, key, JSON.stringify(receipt));
      db.exec('COMMIT');
      return { output, receipt };
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }

  function finish(jobId: string, receipt: Receipt) {
    const result = db.prepare(`UPDATE import_job SET status='succeeded', receipt_id=?, source=NULL
      WHERE job_id=? AND status='running'`).run(receipt.receiptId, jobId);
    if (!result.changes) fail('CANCELLED', 'The import was cancelled before commit.');
    db.prepare("UPDATE event SET job_id=?, job_status='succeeded' WHERE receipt_id=?")
      .run(jobId, receipt.receiptId);
  }

  function jobDigest(requestDigest: string, operationVersion = '1.0.0') {
    return operationVersion === '1.0.0' ? requestDigest : digest(JSON.stringify([operationVersion, requestDigest]));
  }

  function lookup(context: Context, requestDigest: string, operationVersion = '1.0.0') {
    const job = db.prepare(`SELECT job_id, status, digest FROM import_job
      WHERE project_id=? AND actor_id=? AND request_key=?`)
      .get(context.projectId, context.actorId, context.idempotencyKey);
    if (!job) return;
    if (job.digest !== jobDigest(requestDigest, operationVersion)) {
      fail('INVALID_INPUT', 'Idempotency key already used for different input.');
    }
    return { jobId: String(job.job_id), status: String(job.status) };
  }

  function enqueue(context: Context, requestDigest: string, bytes: Uint8Array, operationVersion = '1.0.0') {
    const { projectId, actorId, idempotencyKey } = context;
    const jobId = randomUUID();
    const created = db.prepare(`INSERT INTO import_job(job_id, project_id, actor_id, request_key, digest, status, source, total)
      SELECT ?, project_id, ?, ?, ?, 'queued', ?, ? FROM project WHERE project_id=?`)
      .run(jobId, actorId, idempotencyKey, jobDigest(requestDigest, operationVersion), bytes, bytes.length, projectId);
    if (!created.changes) fail('NOT_FOUND', 'Unknown project.');
    return jobId;
  }

  async function run(jobId: string, context: Context, workspaceId: string, uploadId: string,
    publish: (bytes: Uint8Array) => Promise<Receipt>) {
    try {
      await setImmediate();
      if (!db.isOpen) return;
      const job = db.prepare(`UPDATE import_job SET status='running'
        WHERE job_id=? AND status='queued' RETURNING source`).get(jobId);
      if (!job) return;
      const source = job.source as Uint8Array;
      const hash = createHash('sha256');
      const advance = db.prepare("UPDATE import_job SET processed=? WHERE job_id=? AND status='running'");
      for (let offset = 0; offset < source.length; offset += 65536) {
        if (!db.isOpen) return;
        const current = requireIdentity(currentIdentity);
        authorize(current, 'structure:import', context.projectId);
        if (current.actorId !== context.actorId) fail('PERMISSION_DENIED', 'Import identity changed.');
        const end = Math.min(offset + 65536, source.length);
        hash.update(source.subarray(offset, end));
        if (!advance.run(end, jobId).changes) return;
        await setImmediate();
      }
      const expected = digest(JSON.stringify([workspaceId, context.projectId, context.actorId, hash.digest('hex')]));
      if (expected !== uploadId) fail('INVALID_INPUT', 'Staged bytes changed.');
      if (db.isOpen && advance.run(source.length, jobId).changes) await publish(source);
    } catch (error) {
      if (!db.isOpen) return;
      const code = error instanceof Error && 'code' in error ? String(error.code) : 'INVALID_INPUT';
      const known = ['INVALID_INPUT', 'UNSUPPORTED_FORMAT', 'UNSUPPORTED_ASSEMBLY', 'PERMISSION_DENIED', 'NOT_FOUND'];
      db.prepare(`UPDATE import_job SET status='failed', error_code=?, source=NULL
        WHERE job_id=? AND status='running'`).run(known.includes(code) ? code : 'INVALID_INPUT', jobId);
    }
  }

  return { get, cancel, acknowledge, finish, lookup, enqueue, run };
}
