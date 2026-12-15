// One explicit local invocation per tool, performed by an independent interactive Codex session.
import assert from 'node:assert/strict';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';

export async function publish(path, data) {
  const temp = path + '.partial';
  await writeFile(temp, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
  await rename(temp, path);
}

export async function waitFor(path, timeout = 720000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { return JSON.parse(await readFile(path, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await setTimeout(200);
  }
  throw Error('Timed out waiting for a live review command');
}

if (import.meta.main) {
  const [, , dir, command, turn, deliveryId, reply, text] = process.argv;
  assert.ok(['observe', 'propose'].includes(command) && ['1', '2'].includes(turn));
  const { sessionId } = await waitFor(join(dir, 'session.json'));
  const path = join(dir, turn + '-' + command);
  const args = command === 'observe' ? {} : { deliveryId, reply, text };
  if (command === 'propose') assert.ok(reply && text && deliveryId);
  await publish(path + '.request', { sessionId, args });
  const response = await waitFor(path + '.response');
  assert.equal(response.sessionId, sessionId);
  console.log(JSON.stringify(response.data));
}
