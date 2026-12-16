import assert from 'node:assert/strict';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { connect } from '@open-ai4s/sdk';
import { discoverService } from './app/node_modules/@open-ai4s/server/dist/index.js';
import { startStudio } from './app/server.mjs';

const [suite, output] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1440, height: 900 };
const page = await browser.newPage({ viewport, recordVideo: { dir: output, size: viewport } });
const capture = name => page.screenshot({ path: join(output, name + '.png') });
const key = idempotencyKey => ({ idempotencyKey });
const source = join(import.meta.dirname, 'source');
const target = join(import.meta.dirname, 'target');
async function open(workspace, run) {
  const location = { workspace, discoveryDir: join(workspace, 'discovery') };
  const studio = await startStudio(location);
  try {
    const client = await connect(await discoverService(location));
    try { return await run(client, studio.url); }
    finally { await client.close(); }
  } finally { await studio.close(); }
}
async function display(url, name, structure) {
  const request = page.waitForRequest(req => req.url() === url + '/call' &&
    req.postDataJSON().id === 'artifact.get' && req.postDataJSON().input.ref.id === structure.id);
  await page.goto(url);
  assert.deepEqual((await request).postDataJSON().input.ref, structure);
  await page.waitForSelector('.stage[data-ready=true]');
  await capture(name);
}
try {
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(join(suite, '63/example/host.html')).href);
  await page.waitForSelector('#view canvas');
  await page.click('#restore');
  await page.waitForFunction(() => window.demo.state()?.selection.objectIds.length === 1123);
  assert.deepEqual(await page.evaluate(() => window.demo.state().selection.objectIds),
    JSON.parse(readFileSync(join(suite, '63/example/restore.json')))[0].state.selection.objectIds);
  await capture('viewer');
  await page.click('#mount');
  await page.waitForSelector('#view canvas', { state: 'detached' });
  await page.context().setOffline(false);
  const original = await open(source, async (client, url) => {
    const { projectId } = await client.projects.create({ name: '1HHO · 外部项目' }, key('project'));
    const bytes = readFileSync(join(suite, '62/1HHO.cif'));
    const staged = await client.uploads.stage({ projectId, bytes });
    const { receipt } = await client.operations.invoke('structure.import', { ...staged, projectId, format: 'mmCIF', name: '1HHO.cif' }, key('structure'));
    const [ref] = receipt.resultRefs;
    const document = await client.artifacts.get({ projectId, ref });
    await display(url, 'original', ref);
    const { packageId } = await client.operations.call('project.export', { projectId });
    return { projectId, workspaceId: client.workspaceId, ref, document, packageId };
  });
  const { ref, packageId } = original;
  cpSync(join(source, 'exports', packageId), join(target, 'imports', packageId), { recursive: true });
  await open(target, async (client, url) => {
    const { projectId, origin } = await client.operations.call('project.import', { packageId });
    assert.equal(origin.projectId, original.projectId);
    assert.equal(origin.workspaceId, original.workspaceId);
    assert.notEqual(client.workspaceId, origin.workspaceId);
    assert.notEqual(projectId, origin.projectId);
    assert.deepEqual(await client.artifacts.get({ projectId, ref }), original.document);
    await assert.rejects(client.artifacts.get({ projectId, ref: { ...ref, revision: 99 } }), { code: 'NOT_FOUND' });
    await display(url, 'restored', ref);
    writeFileSync(join(output, 'transfer.json'), JSON.stringify({ origin, projectId, workspaceId: client.workspaceId, ref, packageId }, null, 2));
    console.log('Offline Viewer 1123 IDs, external SDK → Studio → local copy', ref, 'wrong revision rejected');
  });
} finally {
  await page.close();
  await browser.close();
}
