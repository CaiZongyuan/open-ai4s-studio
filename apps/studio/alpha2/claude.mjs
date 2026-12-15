import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { readFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export async function openSession(cwd, sessionId, log) {
  const executable = process.env.AI4S_CLAUDE ?? (process.platform === 'win32'
    ? join(process.env.APPDATA, 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe') : 'claude');
  const version = execFileSync(executable, ['--version'], { encoding: 'utf8', windowsHide: true }).trim();
  const skill = await readFile(new URL('../../../integrations/skills/scientific-artifacts/SKILL.md', import.meta.url), 'utf8');
  await copyFile(new URL('../../../integrations/skills/scientific-artifacts/adapter.mjs', import.meta.url), join(cwd, 'adapter.mjs'));
  const config = { mcpServers: { studio: { command: process.execPath, args: [join(cwd, 'adapter.mjs')], cwd } } };
  const allowed = ['mcp__studio__observe', 'mcp__studio__propose'];
  const proc = spawn(executable, ['-p', '--tools', '', '--allowedTools', ...allowed,
    '--permission-mode', 'dontAsk', '--strict-mcp-config', '--mcp-config', JSON.stringify(config),
    '--session-id', sessionId, '--no-session-persistence', '--setting-sources', 'user',
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--system-prompt', skill],
  { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  log('Claude Code', version);
  let turn;
  let error = 'CLI exited';
  proc.stderr.on('data', data => {
    if (/invalid|unknown|requires|option/i.test(data)) error = 'Invalid Claude Code options';
  });
  proc.on('exit', code => turn?.reject(Error(error + ' (' + code + ')')));
  const input = createInterface({ input: proc.stdout });
  input.on('line', line => {
    try {
      const row = JSON.parse(line);
      if (row.type === 'system' && row.subtype === 'init') {
        assert.equal(row.session_id, sessionId);
        const tools = row.tools.filter(t => t.startsWith('mcp__studio__'));
        log('Session', { model: row.model, sessionId, tools });
        assert.ok(allowed.every(name => tools.includes(name)), 'Missing Studio tools');
      }
      if (row.type === 'assistant') {
        for (const item of row.message.content) {
          if (item.type !== 'tool_use') continue;
          assert.ok(allowed.includes(item.name), 'Unapproved tool');
          turn.tools.push(item.name);
          log('Claude tool', item.name);
        }
      }
      if (row.type === 'result') {
        if (row.is_error) throw Error('Claude Code reported an error');
        log('Turn', { tools: turn.tools, elapsedMs: row.duration_ms, turns: row.num_turns });
        turn.resolve({ tools: turn.tools, result: row.result });
      }
    } catch (cause) { turn?.reject(cause); }
  });
  async function ask(prompt) {
    if (proc.exitCode !== null) throw Error('Claude Code unavailable');
    turn = { ...Promise.withResolvers(), tools: [] };
    const timeout = setTimeout(() => turn.reject(Error('Claude Code turn timed out')), 120000);
    try {
      proc.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } }) + '\n');
      return await turn.promise;
    } finally { clearTimeout(timeout); }
  }
  return {
    ask,
    async close() {
      proc.stdin.end();
      if (proc.exitCode === null) {
        const timer = setTimeout(() => proc.kill(), 4000);
        await new Promise(resolve => proc.once('exit', resolve));
        clearTimeout(timer);
      }
    },
  };
}
