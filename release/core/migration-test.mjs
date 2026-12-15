import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createCore } from '@open-ai4s/core';

// Isolated copy of the populated handoff. Recreate the original v1 layout.
cpSync('../handoff', '../legacy', { recursive: true });
const path = '../legacy/core.sqlite';
const db = new DatabaseSync(path);
try {
  db.exec('DROP TABLE project_copy; DROP TABLE candidate; DROP TABLE draft; DROP TABLE delivery; DROP TABLE comment');
  db.exec('DROP TABLE import_job; ALTER TABLE event DROP COLUMN job_status; ALTER TABLE event DROP COLUMN job_id; DROP TABLE workspace; PRAGMA user_version = 1');
} finally { db.close(); }
execFileSync(process.execPath, ['migrate.mjs', '../legacy'], { stdio: 'inherit' });
const migrated = await createCore({ workspace: '../legacy', currentIdentity: () => ({ actorId: 'local', can: () => true }) });
try {
  const { projectId, writes, documents, events } = JSON.parse(readFileSync('../core.json'));
  for (const document of documents) {
    const { id, revision } = document;
    assert.deepEqual(migrated.artifacts.get({ projectId, ref: { id, revision } }), document);
  }
  assert.deepEqual(migrated.events.read({ projectId, after: 0 }), events);
  const last = writes.at(-1);
  assert.deepEqual(migrated.operations.invoke(last.id, last.input, { idempotencyKey: last.key }), last.result);
  const data = migrated.assets.read({ projectId, assetId: documents[0].assets[0].assetId });
  assert.deepEqual(Buffer.from(data.base64, 'base64'), readFileSync('1HHO.cif'));
} finally { await migrated.close(); }
const next = new DatabaseSync(path);
try {
  assert.equal(next.prepare('PRAGMA user_version').get().user_version, 8);
  next.exec('PRAGMA user_version = 99');
} finally { next.close(); }
await assert.rejects(createCore({ workspace: '../legacy' }), { code: 'UNSUPPORTED_VERSION' });
console.log('Migrated v1 to v8, preserved fixed revisions, raw bytes, receipt and events; refused v99');
