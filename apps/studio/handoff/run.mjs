import { mkdir, readFile, appendFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { prepare } from './browser.mjs';
import { verify } from './verify.mjs';

if (!process.argv[2]) throw Error('Provide a new output directory.');
const dir = resolve(process.argv[2]);
const replay = process.argv.includes('--resume');
const location = { workspace: join(dir, 'workspace'), discoveryDir: join(dir, 'discovery') };
const start = performance.now();
async function record(stage, detail = {}) {
  const row = { at: new Date(), ms: Math.round(performance.now() - start), stage, ...detail };
  console.log(stage, row.ms);
  await appendFile(join(dir, 'timeline.jsonl'), JSON.stringify(row) + '\n');
}
if (!replay) await mkdir(dir);
await record(replay ? 'resume' : 'A3-start');
try {
  const snapshot = replay ? JSON.parse(await readFile(join(dir, 'snapshot.json'))) : await prepare(location, dir, record);
  await verify(location, dir, snapshot, record);
  await record('verified', { attempts: 1, correct: 1, manualRebuilds: 0, participants: 0 });
} catch (error) {
  await record('failed', { attempts: 1, correct: 0 });
  throw error;
}
