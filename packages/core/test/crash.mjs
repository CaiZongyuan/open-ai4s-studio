import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { createCore } from '@open-ai4s/core';
import { context, currentIdentity, sample } from './sample.mjs';

const [, , workspace, point] = process.argv;
const core = await createCore({ workspace, currentIdentity });
const input = await sample('second', '1AKE.cif');

function stop() {
  fs.writeSync(1, point);
  process.kill(process.pid, 'SIGKILL');
}

// Install probes only in this child, after workspace recovery.
if (point === 'before-rename') {
  fs.renameSync = stop;
  syncBuiltinESMExports();
} else {
  const exec = DatabaseSync.prototype.exec;
  DatabaseSync.prototype.exec = function (sql) {
    if (sql === 'COMMIT' && point === 'before-commit') stop();
    exec.call(this, sql);
    if (sql === 'COMMIT' && point === 'after-commit') stop();
  };
}
core.store.commitImport({ ...context, idempotencyKey: 'second' }, input);
throw new Error('Missed crash point');
