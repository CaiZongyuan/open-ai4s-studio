import { createCore } from '@open-ai4s/core';
import { readFileSync, writeSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { currentIdentity } from './sample.mjs';

const [, , workspace, projectId] = process.argv;
const core = await createCore({ workspace, currentIdentity });
const bytes = readFileSync(new URL('../../../examples/fixtures/data/1AKE.cif', import.meta.url));
const { uploadId } = core.uploads.stage({ projectId, bytes });
const input = { projectId, uploadId, name: '1AKE', format: 'mmCIF' };
const options = { idempotencyKey: 'interrupted', background: true };
const { jobId } = await core.structures.import(input, options);
await setImmediate();
const state = core.jobs.get({ projectId, jobId });
writeSync(1, JSON.stringify({ input, options, state }));
process.kill(process.pid, 'SIGKILL');
