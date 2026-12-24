import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createCore } from '../../core/dist/index.js';
import { mountService } from '../../../apps/server/dist/index.js';

const output = process.argv[2];
if (output) await mkdir(output, { recursive: true });
const workspace = await mkdtemp(join(tmpdir(), 'ai4s-bridge-'));
let identity = { actorId: 'host', can: () => true };
const core = await createCore({ workspace, currentIdentity: () => identity });
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1240, height: 660 };
const page = await browser.newPage({ viewport, offline: true,
  recordVideo: output ? { dir: output, size: viewport } : undefined });
const key = idempotencyKey => ({ idempotencyKey });
const errors = [];
page.on('pageerror', error => errors.push(error.message));

async function setup() {
  const { projectId } = core.projects.create({ name: 'Demo' }, key('demo'));
  const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
  const upload = core.uploads.stage({ projectId, bytes });
  const { receipt } = await core.operations.invoke('structure.import', {
    projectId, ...upload, format: 'mmCIF', name: '1HHO',
  }, key('import'));
  const [structure] = receipt.resultRefs;
  const { payload, assets } = core.artifacts.get({ projectId, ref: structure });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const picks = ['A', 'B'].map(labelAsymId => ({
    instanceId: payload.instance.instanceId, granularity: 'chain',
    objectIds: atoms.filter(atom => atom.labelAsymId === labelAsymId).map(atom => atom.objectId).sort(),
  }));
  const content = { structure, annotations: [], measurements: [], display: { representation: 'cartoon' } };
  const scene = core.scenes.create({ projectId, name: 'Review', scene: content }, key('scene')).ref;
  const html = await readFile('test/bridge.html');
  const js = await readFile('dist/index.js');
  await page.route('**/*', route => {
    const module = route.request().url().endsWith('viewer.js');
    return route.fulfill({ contentType: (module ? 'text/javascript' : 'text/html') + '; charset=utf-8', body: module ? js : html });
  });
  await page.goto('http://127.0.0.1/');
  const source = { ...structure, format: 'mmCIF', parserVersion: payload.parserVersion, modelId: payload.instance.modelId, sha256: assets[0].sha256 };
  await page.evaluate(data => window.openViews(data), { source, picks, projectId, scene, bytes: bytes.toString('base64') });
  return { projectId, scene, structure, picks, content };
}

async function checkpoint(name) {
  await page.waitForTimeout(500);
  if (output) await page.screenshot({ path: join(output, name + '.png') });
  const state = await page.evaluate(() => [human.viewState(), agent.viewState()]);
  return state;
}

async function verify() {
  const { projectId, scene, structure, picks } = await setup();
  const cursor = core.events.read({ projectId, after: 0 }).cursor;
  const count = core.artifacts.list({ projectId });
  const [initial] = await checkpoint('initial');
  await page.locator('#agent [tabindex]').press('ArrowRight');
  const [user, agent] = await checkpoint('independent');
  assert.deepEqual(user, initial);
  assert.notDeepEqual(agent.camera, user.camera);
  assert.deepEqual(agent.selection.objectIds, picks[1].objectIds);
  await page.click('#follow');
  const [following, source] = await checkpoint('follow');
  assert.deepEqual(following.camera, source.camera);
  assert.deepEqual(following.selection, source.selection);
  await page.click('#stop');
  await page.locator('#agent [tabindex]').press('ArrowDown');
  await page.evaluate(() => agent.select(picks[0]));
  const [stopped, updated] = await checkpoint('stop');
  assert.deepEqual(stopped, following);
  assert.notDeepEqual(stopped.camera, updated.camera);
  assert.deepEqual(updated.selection.objectIds, picks[0].objectIds);
  console.log('Independent, explicit follow and stop passed');

  const viewerId = 'agent-view';
  const request = { projectId, viewerId, maxBytes: 1048576 };
  const visual = { ...request, refs: [scene, structure], visual: true };
  const readOnly = { actorId: 'reviewer', can: (permission, id) => id === projectId &&
    ['operation:read', 'project:read', 'artifact:read', 'viewer:snapshot', 'events:read'].includes(permission) };
  identity = readOnly;
  const capture = () => page.evaluate(() => agent.capture());
  const grant = { projectId, viewerId, actorId: identity.actorId, scene, capture };
  const detach = core.viewer.attach(grant);
  const direct = await core.viewer.snapshot(request);
  assert.equal(direct.rendererVersion, '5.14.0');
  assert.equal(direct.frameId, updated.frameId);
  assert.deepEqual(direct.camera, updated.camera);
  assert.deepEqual(direct.selection, updated.selection);
  assert.deepEqual(direct.scene, scene);
  assert.deepEqual(direct.sources, [scene, structure]);
  assert.ok(Buffer.from(direct.base64, 'base64').length > 10000, 'Capture is blank');
  if (output) await writeFile(join(output, 'agent.png'), Buffer.from(direct.base64, 'base64'));
  const service = await mountService({ core, discoveryDir: join(workspace, 'discovery') });
  try {
    const response = await fetch(service.url + '/v1/operations/observation.bundle', {
      method: 'POST', headers: { authorization: 'Bearer ' + service.token, 'x-ai4s-protocol': '1', 'x-ai4s-workspace': service.workspaceId },
      body: JSON.stringify({ input: visual }),
    });
    assert.equal(response.status, 200);
    const { output: bundle } = await response.json();
    assert.equal(bundle.completeness, 'complete');
    assert.deepEqual(bundle.items.map(item => item.status), ['ok', 'ok', 'ok']);
    assert.deepEqual(bundle.items[2].image.selection, JSON.parse(JSON.stringify(direct.selection)));
    assert.deepEqual(bundle.items[2].evidence, [scene, structure]);
    if (output) await writeFile(join(output, 'bundle.json'), JSON.stringify(bundle));
    console.log('HTTP bundle', bundle.observationId, direct.scene, direct.width, direct.height, direct.frameId);
  } finally { await service.close(); }
  assert.throws(() => core.projects.create({ name: 'No write' }, key('no')), { code: 'PERMISSION_DENIED' });
  await assert.rejects(core.viewer.snapshot({ ...request, maxPixels: 1 }), { code: 'LIMIT_EXCEEDED' });
  assert.equal((await core.observations.bundle({ ...visual, maxPixels: 1 })).items.at(-1).status, 'limit');
  const first = await core.observations.bundle({ ...visual, pageSize: 2 });
  detach();
  const wrong = core.viewer.attach({ ...grant, capture: () => page.evaluate(() => human.capture()) });
  await assert.rejects(core.viewer.snapshot(request), { code: 'VIEWER_UNAVAILABLE' });
  wrong();
  const revoke = core.viewer.attach(grant);
  const continued = await core.observations.bundle({ projectId, cursor: first.nextCursor });
  assert.equal(continued.items[0].code, 'VIEWER_UNAVAILABLE');
  revoke();
  const missing = await core.observations.bundle(visual);
  assert.deepEqual(missing.items.map(item => item.status), ['ok', 'ok', 'unavailable']);
  assert.throws(() => core.viewer.snapshot(request), { code: 'VIEWER_UNAVAILABLE' });
  for (const event of ['switch', 'close', 'revoke']) {
    const gate = Promise.withResolvers();
    const cancel = core.viewer.attach({ ...grant, capture: () => gate.promise });
    const pending = core.viewer.snapshot(request);
    const rejected = assert.rejects(pending, { code: event === 'revoke' ? 'PERMISSION_DENIED' : 'VIEWER_UNAVAILABLE' });
    if (event === 'switch') core.viewer.attach({ ...grant, projectId: 'other' });
    if (event === 'close') cancel();
    if (event === 'revoke') identity = { actorId: 'reviewer', can: p => p !== 'viewer:snapshot' };
    gate.resolve(await capture());
    await rejected;
    cancel();
    identity = readOnly;
    console.log(event, 'late frame discarded');
  }
  assert.equal(core.events.read({ projectId, after: 0 }).cursor, cursor);
  assert.deepEqual(core.artifacts.list({ projectId }), count);
  assert.deepEqual(errors, []);
}
try { await verify(); }
finally {
  await page.close();
  await browser.close();
  await core.close();
  await rm(workspace, { recursive: true, force: true });
}
