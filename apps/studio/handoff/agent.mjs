import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';

export async function checkAgent(dir, cli, location, pin, expected, record) {
  const cwd = join(dir, 'receiver');
  await mkdir(cwd, { recursive: true });
  await copyFile(new URL('./receiver.mjs', import.meta.url), join(cwd, 'receiver.mjs'));
  await writeFile(join(cwd, 'read.mjs'), [
    "import { receive, summary } from './receiver.mjs';",
    'const args = JSON.parse(process.env.AI4S_READ_ARGS);',
    'console.log(JSON.stringify(summary(await receive(...args))));',
  ].join('\n'));
  const executable = process.env.AI4S_CLAUDE ?? (process.platform === 'win32'
    ? join(process.env.APPDATA, 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe') : 'claude');
  const command = 'node read.mjs';
  const prompt = 'Execute exactly node read.mjs once with Bash to read a CC0 public 1HHO selection using the local sci-artifact CLI. Return its one JSON line verbatim, no other text. No other commands.';
  const args = ['-p', prompt, '--tools', 'Bash', '--allowedTools', 'Bash(' + command + ')',
    '--permission-mode', 'dontAsk', '--strict-mcp-config', '--no-session-persistence', '--setting-sources', 'user',
    '--system-prompt', 'Verify a public CC0 example with the specified read-only command only.',
    '--output-format', 'stream-json', '--verbose'];
  const run = promisify(execFile);
  await record('external-start');
  let stdout;
  try {
    ({ stdout } = await run(executable, args, { cwd, timeout: 90000, maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, AI4S_READ_ARGS: JSON.stringify([cli, location, pin]) } }));
  } catch (error) {
    const diagnostic = String(error.stdout) + String(error.stderr);
    const reasons = ['not logged in', 'rate_limit', 'API Error', 'quota', 'permission denied', 'authentication_error'];
    const reason = error.killed ? 'timeout' : reasons.find(s => diagnostic.toLowerCase().includes(s.toLowerCase())) ?? String(error.code);
    await record('external-failed', { reason });
    throw Error('External CLI failed: ' + reason);
  }
  const rows = stdout.trim().split('\n').map(line => JSON.parse(line));
  const tool = rows.flatMap(row => row.message?.content ?? []).find(item => item.type === 'tool_use' &&
    item.name === 'Bash' && item.input?.command === command);
  const final = rows.find(row => row.type === 'result');
  assert.ok(tool, 'External harness did not call the read-only CLI');
  assert.ok(final?.result?.includes(expected.digest), 'External response missing CLI digest');
  const proof = { host: 'Claude Code', command, tools: ['sci-artifact workspace inspect', 'sci-artifact selection get'],
    pin, reply: JSON.parse(final.result.trim()) };
  assert.deepEqual(proof.reply, expected);
  await writeFile(join(dir, 'agent.json'), JSON.stringify(proof, null, 2));
  await record('external-verified', expected);
}
