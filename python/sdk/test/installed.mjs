import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { startService } from '../../../apps/server/dist/index.js';
import manifest from '../../../examples/fixtures/manifest.json' with { type: 'json' };

const evidence = process.argv[2];
const root = mkdtempSync(join(tmpdir(), 'ai4s-python-'));
const workspace = join(root, 'workspace');
const discoveryDir = join(root, 'discovery');
const python = join(root, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const run = promisify(execFile);
const uv = (...args) => execFileSync('uv', args, { cwd: root, stdio: 'inherit' });
const cli = resolve('apps/cli/dist/main.js');

function install() {
  uv('--version');
  uv('build', '--wheel', '--out-dir', root, resolve('python/sdk'));
  const wheel = readdirSync(root).find(name => name.endsWith('.whl'));
  const digest = createHash('sha256').update(readFileSync(join(root, wheel))).digest('hex');
  console.log(wheel, 'SHA-256', digest);
  uv('venv', '--python', '3.13', 'venv');
  uv('pip', 'install', '--python', python, '--offline', '--no-deps', wheel);
  uv('pip', 'list', '--python', python);
  copyFileSync('python/sdk/test/consumer.py', join(root, 'consumer.py'));
  copyFileSync('examples/fixtures/data/1HHO.cif', join(root, '1HHO.cif'));
  const [resolution] = manifest.entries['1HHO'].results;
  writeFileSync(join(root, 'table.json'), JSON.stringify([{ rowId: 'entry', values: { resolution: resolution.value, raw: '002.10' } }]));
  if (evidence) {
    mkdirSync(evidence, { recursive: true });
    copyFileSync(join(root, wheel), join(evidence, wheel));
    writeFileSync(join(evidence, 'sha256.txt'), digest + '  ' + wheel);
  }
}

async function consume(...args) {
  const { stdout } = await run(python, ['-I', '-X', 'utf8', 'consumer.py', ...args], { cwd: root, timeout: 30000 });
  process.stdout.write(stdout);
}
async function checkProtocol() {
  let writes = 0;
  const fixture = createServer((req, res) => {
    if (req.method !== 'GET') writes++;
    res.end(JSON.stringify({ version: 'fixture', protocol: { min: 2, max: 2 } }));
  });
  fixture.listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  try {
    await consume('protocol', 'http://127.0.0.1:' + fixture.address().port);
    assert.equal(writes, 0);
  } finally { await fixture[Symbol.asyncDispose](); }
}
async function verify() {
  let granted = true;
  const service = await startService({ workspace, discoveryDir, maxUploadBytes: 512 * 1024,
    currentIdentity: () => ({ actorId: 'local', can: () => granted }) });
  try {
    await consume('import');
    const { fixed, saved, request, result, events } = JSON.parse(readFileSync(join(root, 'readback.json')));
    assert.equal((await fetch(service.url + '/v1/health')).status, 200);
    async function call(id, input, key) {
      writeFileSync(join(root, 'input.json'), JSON.stringify(input));
      const args = [cli, 'operation', 'call', id, '--input', 'input.json', '--workspace', workspace, '--discovery-dir', discoveryDir, '--json'];
      if (key) args.push('--idempotency-key', key);
      const { stdout } = await run(process.execPath, args, { cwd: root, timeout: 15000 });
      return JSON.parse(stdout);
    }
    assert.deepEqual(await call('result.import', request, 'table'), saved);
    assert.deepEqual((await call('result.inspect', fixed)).output, result);
    const file = result.manifest.files[0];
    const binary = await call('asset.read', { projectId: fixed.projectId, assetId: file.assetId });
    assert.deepEqual(Buffer.from(binary.output.base64, 'base64'), readFileSync(join(root, 'table.json')));
    console.log('CLI readback', fixed.ref, result.manifest.sourceKind, result.manifest.metrics[0].unit, result.rows[0].values);
    granted = false;
    await consume('revoked');
    granted = true;
    const scope = { projectId: fixed.projectId };
    assert.deepEqual((await call('events.subscribe', { ...scope, after: 1 })).output.events, events);
    assert.deepEqual((await call('artifact.list', { ...scope, kind: 'result' })).output.refs, [fixed.ref]);
    console.log('One result, same receipt, same events after retry and revocation');
    if (evidence) {
      for (const file of ['table.json', 'readback.json']) copyFileSync(join(root, file), join(evidence, file));
    }
  } finally { await service.close(); }
}
try {
  install();
  await checkProtocol();
  await verify();
} finally { rmSync(root, { recursive: true, force: true, maxRetries: 3 }); }
