import assert from 'node:assert/strict';
import { execFileSync, fork, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const root = mkdtempSync(join(tmpdir(), 'ai4s-packages-'));
const pnpm = process.env.npm_execpath;
const tsc = resolve('node_modules/typescript/bin/tsc');
const runtime = { PATH: '', SystemRoot: process.env.SystemRoot };

function install(unit, source) {
  const name = '@open-ai4s/' + unit;
  const cwd = join(root, unit);
  const archive = cwd + '.tgz';
  mkdirSync(cwd);
  execFileSync(process.execPath, [pnpm, 'pack', '--out', archive], { cwd: source, stdio: 'inherit' });
  const bytes = readFileSync(archive);
  console.log(name, bytes.length, 'bytes, sha256', createHash('sha256').update(bytes).digest('hex'));
  const manifest = { private: true, dependencies: { [name]: 'file:../' + unit + '.tgz' } };
  writeFileSync(join(cwd, 'package.json'), JSON.stringify(manifest));
  // Resolve the unpublished transitive dependency without installing Core at the top level.
  const settings = ['hoist: false', 'autoInstallPeers: false', 'packageImportMethod: copy', 'overrides:'];
  const contracts = JSON.parse(readFileSync('packages/contracts/package.json'));
  settings.push('  "@open-ai4s/contracts@' + contracts.version + '": file:../contracts.tgz');
  if (unit === 'server') {
    const { version } = JSON.parse(readFileSync('packages/core/package.json'));
    settings.push('  "@open-ai4s/core@' + version + '": file:../core.tgz');
  }
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), settings.join('\n'));
  execFileSync(process.execPath, [pnpm, 'install', '--prod', '--ignore-scripts', '--no-frozen-lockfile'], {
    cwd, stdio: 'inherit',
  });
  console.log(readFileSync(join(cwd, 'pnpm-lock.yaml'), 'utf8'));
  return cwd;
}

function checkTypes(cwd, name, entry) {
  writeFileSync(join(cwd, 'consumer.mts'), [
    'import { ' + entry + ' } from "' + name + '";',
    'const instance = await ' + entry + '({ workspace: "../workspace" });',
    'await instance.close();',
  ].join('\n'));
  const args = [tsc, '--strict', '--noEmit', '--module', 'NodeNext', 'consumer.mts'];
  console.log(name, 'checking public declarations');
  execFileSync(process.execPath, args, { cwd, env: runtime, stdio: 'inherit' });
  execFileSync(process.execPath, ['--no-global-search-paths', 'consumer.mts'], {
    cwd, env: runtime, stdio: 'inherit', timeout: 10000,
  });
  unlinkSync(join(cwd, 'node_modules', name, 'dist/index.d.ts'));
  const negative = spawnSync(process.execPath, args, { cwd, env: runtime, encoding: 'utf8' });
  assert.notEqual(negative.status, 0);
  assert.match(negative.stdout, /TS7016|TS2307/);
  assert.ok(negative.stdout.includes(name));
  console.log(name, 'missing declaration rejected', negative.stdout.split('\n')[0]);
}

function checkLibrary(cwd, state) {
  execFileSync(process.execPath, ['--no-global-search-paths', 'library.mjs', state], {
    cwd, env: runtime, stdio: 'inherit', timeout: 10000,
  });
}

function handoff(cwd, unit, phase) {
  const run = spawnSync(process.execPath, ['--no-global-search-paths', 'handoff.mjs', unit, phase], {
    cwd, env: runtime, encoding: 'utf8', timeout: 15000,
  });
  assert.ifError(run.error);
  process.stdout.write(run.stdout);
  if (phase === 'crash') {
    assert.match(run.stdout, /Verified before forced exit/);
    assert.notEqual(run.status, 0);
    console.log(' · Library terminated without close');
  } else assert.equal(run.status, 0, run.stderr);
}

async function checkService(cwd, library, phase) {
  const path = join(cwd, 'node_modules/@open-ai4s/server');
  const { bin, version } = JSON.parse(readFileSync(join(path, 'package.json')));
  const target = phase ? 'handoff' : 'workspace';
  const discovery = phase ? 'handoff-discovery' : 'discovery';
  const child = fork(join(path, bin['ai4s-server']), [join(root, target), join(root, discovery)], {
    cwd, env: runtime, execArgv: ['--no-global-search-paths'],
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'], timeout: 20000,
  });
  const exited = once(child, 'exit');
  try {
    const lines = createInterface({ input: child.stdout });
    const [url] = await Promise.race([once(lines, 'line'), exited]);
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const response = await fetch(url + '/v1/health', { signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200);
    const health = await response.json();
    assert.deepEqual(health, { version, protocol: { min: 1, max: 1 } });
    console.log(url, 'GET /v1/health', response.status, health);
    if (phase) {
      handoff(library, 'core', 'busy');
      handoff(cwd, 'server', phase);
    } else checkLibrary(library, 'busy');
  } finally {
    if (child.connected) child.disconnect();
    await exited;
  }
  assert.equal(child.exitCode, 0);
  console.log('Service stopped cleanly');
}

try {
  console.log(process.platform, process.arch, process.version, 'SQLite', process.versions.sqlite);
  execFileSync(process.execPath, [pnpm, 'pack', '--out', join(root, 'contracts.tgz')], {
    cwd: 'packages/contracts', stdio: 'inherit',
  });
  const library = install('core', 'packages/core');
  const server = install('server', 'apps/server');
  copyFileSync('tools/tests/packages/library.mjs', join(library, 'library.mjs'));
  copyFileSync('examples/fixtures/data/1HHO.cif', join(library, '1HHO.cif'));
  checkLibrary(library, 'free');
  await checkService(server, library);
  checkLibrary(library, 'free');
  for (const cwd of [library, server]) {
    copyFileSync('tools/tests/packages/handoff.mjs', join(cwd, 'handoff.mjs'));
  }
  copyFileSync('examples/fixtures/data/1HHO.cif', join(server, '1HHO.cif'));
  handoff(library, 'core', 'initial');
  await checkService(server, library, 'reverse');
  handoff(library, 'core', 'crash');
  await checkService(server, library, 'recover');
  writeFileSync(join(library, 'host.mjs'), "export { createCore } from '@open-ai4s/core';");
  copyFileSync('tools/tests/packages/service.mjs', join(server, 'service.mjs'));
  execFileSync(process.execPath, ['--no-global-search-paths', 'service.mjs'], {
    cwd: server, env: runtime, stdio: 'inherit', timeout: 60000,
  });
  checkTypes(library, '@open-ai4s/core', 'createCore');
  checkTypes(server, '@open-ai4s/server', 'startService');
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  console.log('Removed both installations, tarballs and workspace');
}
