import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { text } from 'node:stream/consumers';
import plan from './plan.json' with { type: 'json' };

const executable = process.env.AI4S_CLAUDE ?? (process.platform === 'win32'
  ? join(process.env.APPDATA, 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe') : 'claude');
export const version = () => execFileSync(executable, ['--version'], { encoding: 'utf8' }).trim();
const prompt = 'Use only read then submit, once each. Copy all returned fields exactly into submit and add one short Chinese display annotation containing the selected count and source revision. Only existing facts, no interpretation. Report the candidate ID or failure and stop.';

export async function evaluate(cwd, row, handle) {
  const nonce = randomUUID();
  const server = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/' + nonce) return res.writeHead(403).end();
    try {
      const data = JSON.parse(await text(req));
      if (row.calls.length >= plan.budget.tools) throw Error('TOOL_LIMIT');
      row.calls.push(data.name);
      const result = JSON.stringify(await handle(data.name, data.arguments));
      if (Buffer.byteLength(result) > plan.budget.observationBytes) throw Error('BYTE_LIMIT');
      res.end(result);
    } catch (error) {
      row.error = error.code ?? error.message;
      res.writeHead(400).end('ACTION_FAILED');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const command = { command: process.execPath, args: [join(import.meta.dirname, 'adapter.mjs')] };
  const args = ['-p', 'Verify the fixed display selection HEM ' + row.target + ' in the public CC0 archive.',
    '--session-id', row.session, '--tools', '', '--allowedTools', 'mcp__display__read', 'mcp__display__submit',
    '--max-turns', String(plan.budget.turns), '--max-budget-usd', String(plan.budget.maxUsd),
    '--no-session-persistence', '--permission-mode', 'dontAsk', '--setting-sources', 'user',
    '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { display: command } }),
    '--system-prompt', prompt, '--output-format', 'stream-json', '--verbose'];
  try {
    const child = spawn(executable, args, { cwd, windowsHide: true, timeout: plan.budget.seconds * 1000,
      stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env,
        AI4S_BENCH: 'http://127.0.0.1:' + server.address().port + '/' + nonce } });
    const exit = once(child, 'exit');
    for await (const line of createInterface({ input: child.stdout })) {
      const item = JSON.parse(line);
      if (item.type === 'system' && item.subtype === 'init') {
        row.model = item.model;
        row.sameSession = item.session_id === row.session;
      }
      if (item.type === 'assistant') row.responses++;
      if (item.type !== 'result') continue;
      row.turns = item.num_turns;
      row.costUsd = item.total_cost_usd ?? null;
      row.usage = item.usage ?? null;
      row.tokens = row.usage && ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens']
        .reduce((total, name) => total + (row.usage[name] ?? 0), 0);
      row.hostSuccess = !item.is_error && item.subtype === 'success';
      row.returnedCandidate = !!row.candidateId && item.result?.includes(row.candidateId);
    }
    const [status, signal] = await exit;
    if (status !== 0 || !row.hostSuccess) row.error ??= signal ?? 'HOST_FAILED';
  } finally {
    server.closeAllConnections();
    await server[Symbol.asyncDispose]();
  }
}
