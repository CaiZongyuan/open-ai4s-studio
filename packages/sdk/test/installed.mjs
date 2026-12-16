import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCore } from '../../core/dist/index.js';
import * as host from '../../../apps/server/dist/index.js';

const root = await mkdtemp(join(tmpdir(), 'sdk-consumer-'));
const location = { workspace: join(root, 'data'), discoveryDir: join(root, 'discovery') };
const consumer = join(root, 'consumer');
const moduleAt = relative => import(pathToFileURL(join(consumer, relative)).href);

async function install() {
  await mkdir(consumer);
  const pnpm = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit' });
  pnpm('--dir', '../contracts', 'pack', '--out', join(root, 'contracts.tgz'));
  pnpm('pack', '--out', join(root, 'sdk.tgz'));
  await writeFile(join(consumer, 'package.json'), JSON.stringify({ private: true,
    dependencies: { '@open-ai4s/sdk': 'file:../sdk.tgz' } }));
  await writeFile(join(consumer, 'pnpm-workspace.yaml'), [
    'hoist: false', 'autoInstallPeers: false', 'overrides:', '  "@open-ai4s/contracts": file:../contracts.tgz',
  ].join('\n'));
  pnpm('--dir', consumer, 'install', '--prod', '--ignore-scripts', '--no-frozen-lockfile');
  await copyFile('test/consumer.mts', join(consumer, 'consumer.mts'));
  execFileSync(process.execPath, [resolve('../../node_modules/typescript/bin/tsc'), '--noEmit', '--strict',
    '--module', 'NodeNext', 'consumer.mts'], { cwd: consumer, stdio: 'inherit' });
  console.log('Isolated TypeScript consumer compiled');
}

async function verify() {
  const { importFile } = await moduleAt('consumer.mts');
  const { connect, connectWorkspace } = await moduleAt('node_modules/@open-ai4s/sdk/dist/index.js');
  const owner = await connectWorkspace(location, host);
  const connection = await host.discoverService(location);
  const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
  const { projectId, ref, resource, generic, source, imported, replay } = await importFile(connection, bytes);
  assert.deepEqual(generic, resource);
  assert.deepEqual(replay, imported);
  assert.deepEqual(Buffer.from(source), bytes);
  const headers = { authorization: 'Bearer ' + connection.token,
    'x-ai4s-protocol': '1', 'x-ai4s-workspace': connection.workspaceId };
  const raw = await fetch(connection.url + '/v1/artifacts/' + ref.id + '/revisions/' + ref.revision + '?projectId=' + projectId, { headers });
  assert.deepEqual(await raw.json(), resource);
  console.log('Service', owner.health, 'fixed revision', ref, 'SHA-256', resource.assets[0].sha256);
  const peer = await connectWorkspace(location, host);
  assert.equal(peer.workspaceId, owner.workspaceId);
  const { events } = await peer.events.read({ projectId, after: 0 });
  const first = peer.events.subscribe({ projectId, after: 0 });
  assert.deepEqual((await first.next()).value, events[0]);
  await first.return();
  const resumed = peer.events.subscribe({ projectId, after: events[0].sequence });
  assert.deepEqual((await resumed.next()).value, events[1]);
  await peer.close();
  assert.equal((await resumed.next()).done, true);
  console.log('SSE cursor', events[0].sequence, 'resumed', events[1].sequence, 'client closed');
  await assert.rejects(owner.artifacts.get({ projectId, ref: { ...ref, revision: 2 } }), { code: 'NOT_FOUND' });
  await assert.rejects(owner.operations.invokeDynamic('missing.operation', {}), { code: 'NOT_FOUND' });
  await owner.close();
  assert.equal(await host.discoverService(location), undefined);

  let allowed = true;
  const core = await createCore({ workspace: location.workspace,
    currentIdentity: () => ({ actorId: 'local', can: () => allowed }) });
  try {
    await assert.rejects(connectWorkspace(location, host), { code: 'WORKSPACE_BUSY' });
    const mounted = await host.mountService({ core, discoveryDir: location.discoveryDir });
    const client = await connectWorkspace(location, host);
    assert.deepEqual(await client.artifacts.get({ projectId, ref }), resource);
    allowed = false;
    await assert.rejects(client.artifacts.get({ projectId, ref }), { code: 'PERMISSION_DENIED' });
    await client.close();
    assert.equal((await host.discoverService(location)).url, mounted.url);
  } finally { await core.close(); }
  console.log('Idle, reuse, busy, mounted recovery, revocation passed');

  let writes = 0;
  const incompatible = createServer((req, res) => {
    if (req.method !== 'GET') writes++;
    res.end(JSON.stringify({ version: 'fixture', protocol: { min: 2, max: 2 } }));
  });
  incompatible.listen(0, '127.0.0.1');
  await once(incompatible, 'listening');
  try {
    const url = 'http://127.0.0.1:' + incompatible.address().port;
    await assert.rejects(connect({ ...connection, url }), { status: 426, missing: ['protocol'] });
    assert.equal(writes, 0);
  } finally { await incompatible[Symbol.asyncDispose](); }
  console.log('Protocol mismatch fixture: zero writes');
}

try {
  await install();
  await verify();
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
