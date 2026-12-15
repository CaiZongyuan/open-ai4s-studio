import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { invoke } from '../../../integrations/skills/scientific-artifacts/adapter.mjs';
import { publish, waitFor } from './receiver.mjs';

export async function openCodex(cwd, sessionId, log, dir, model) {
  const version = execFileSync('codex', ['--version'], { encoding: 'utf8', windowsHide: true }).trim();
  const tools = ['observe', 'propose'];
  log('Codex runtime', { installedBinary: version, modelReportedBy: 'operator', transport: 'local receiver + sci-artifact' });
  await publish(join(dir, 'session.json'), { sessionId, tools, model });
  console.log('Ready for Codex receiver', sessionId);
  let turn = 0;
  return {
    async ask() {
      if (!turn) {
        // The first request registers the live participant before Studio sends A.
        const first = await waitFor(join(dir, '1-observe.request'));
        assert.equal(first.sessionId, sessionId);
        log('Session', { model, sessionId, tools });
        turn++;
        return { tools: [] };
      }
      const calls = [];
      let result;
      for (const command of tools) {
        const path = join(dir, turn + '-' + command);
        const request = await waitFor(path + '.request');
        assert.equal(request.sessionId, sessionId);
        log('Codex tool', { command, turn });
        const data = await invoke(command, request.args, cwd);
        await publish(path + '.response', { sessionId, data });
        if (command === 'propose') result = data.candidateId;
        calls.push(command);
      }
      log('Turn', { turn, tools: calls });
      turn++;
      return { tools: calls, result };
    },
    async close() {},
  };
}
