import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createCore } from '../../core/dist/index.js';

const evidence = process.argv[2];
if (evidence) await mkdir(evidence, { recursive: true });
const workspace = await mkdtemp(join(tmpdir(), 'ai4s-scene-'));
const open = () => createCore({ workspace, currentIdentity: () => ({ actorId: 'reviewer', can: () => true }) });
let core = await open();
const { projectId } = core.projects.create({ name: 'Scene' }, { idempotencyKey: 'scene' });
const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
const external = await readFile('../../apps/mol-spike/1HHO.mvsj', 'utf8');
const refs = [];
const failures = [];
const browser = await chromium.launch({ channel: 'chrome' });
const invoke = (id, input) => core.operations.call(id, { ...input, projectId });

async function prepare() {
  const { uploadId } = core.uploads.stage({ projectId, bytes });
  const imported = await core.operations.invoke('structure.import', {
    projectId, name: '1HHO', format: 'mmCIF', uploadId, assemblyId: '1', operatorId: '2',
  }, { idempotencyKey: 'structure' });
  const structure = imported.receipt.resultRefs[0];
  const { assets, payload } = invoke('artifact.get', { ref: structure });
  const index = invoke('asset.read', { assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const ids = atoms.filter(a => a.labelAsymId === 'B').map(a => a.objectId).sort();
  assert.equal(ids.length, 1123);
  const anchor = { kind: 'molecular-object', parserVersion: payload.parserVersion, instance: payload.instance,
    granularity: 'chain', objectIds: ids };
  const { ref: selection } = core.selections.save({ projectId, name: 'B', anchor }, { idempotencyKey: 'selection' });
  const scene = { structure, selection, annotations: [], measurements: [], display: {} };
  return { scene, ids };
}

const files = new Map([
  ['/', ['../../apps/studio/scene/index.html', 'text/html']],
  ['/page.js', ['../../apps/studio/scene/page.js', 'text/javascript']],
  ['/inspector/inspector.css', ['../../apps/studio/inspector/inspector.css', 'text/css']],
  ['/viewer.js', ['dist/index.js', 'text/javascript']],
]);
const status = (page, text) => page.locator('output').filter({ hasText: text }).waitFor({ timeout: 12000 });
const importMVS = (page, text) => page.setInputFiles('#file', {
  name: 'scene.mvsj', mimeType: 'application/json', buffer: Buffer.from(text),
});
async function pageFor(host, start) {
  const viewport = { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport, offline: true,
    recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
  page.on('pageerror', error => failures.push(error.message));
  page.on('console', message => { if (message.type() === 'error') console.error(message.text()); });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1' || !files.has(url.pathname)) {
      failures.push('External request: ' + url.href);
      return route.abort();
    }
    const [path, type] = files.get(url.pathname);
    const body = (await readFile(path, 'utf8')).replace('@open-ai4s/molecular-viewer', './viewer.js');
    return route.fulfill({ body, contentType: type + ';charset=utf-8' });
  });
  await page.exposeFunction('project', () => ({ projectId, refs, start, scene: host.scene }));
  await page.exposeFunction('sceneOperation', async (id, input, options) => {
    assert.equal(input.projectId, projectId);
    assert.ok(['artifact.get', 'asset.read', 'selection.get', 'scene.create', 'scene.save', 'scene.exportMVS'].includes(id));
    try {
      if (id === 'asset.read' && host.block) {
        host.block.started.resolve();
        await host.block.release.promise;
      }
      const output = core.operations.call(id, input, options);
      if (id === 'scene.save' || id === 'scene.create') refs.push(output.ref);
      return { output };
    } catch (error) { return { error: error.code, missing: error.missing }; }
  });
  await page.addInitScript(() => {
    window.addEventListener('scene-ready', event => { window.last = event.detail; });
  });
  await page.goto('http://127.0.0.1/');
  return page;
}

async function shot(page, name) {
  if (!evidence) return;
  await page.waitForTimeout(550);
  await page.screenshot({ path: join(evidence, name + '.png') });
}

async function verify() {
  const host = await prepare();
  const page = await pageFor(host);
  const bad = external.replace('1HHO.cif', 'https://example.org/data');
  assert.throws(() => core.scenes.create({ projectId, name: 'Remote', scene: {
    ...host.scene, mvs: JSON.parse(bad),
  } }, { idempotencyKey: 'bad' }), { code: 'INVALID_INPUT', missing: ['scene.mvs.root.children.0.params.url'] });
  await importMVS(page, bad);
  await status(page, 'EXTERNAL_URI_BLOCKED');
  await shot(page, 'blocked');
  for (const [field, data] of [
    ['unexpected', { ...JSON.parse(external), unexpected: true }],
    ['metadata.timestamp', { ...JSON.parse(external), metadata: { version: '1', timestamp: '2026-02-30T00:00:00Z' } }],
  ]) {
    assert.throws(() => core.scenes.create({ projectId, name: field, scene: {
      ...host.scene, mvs: data,
    } }, { idempotencyKey: field }), { code: 'INVALID_INPUT', missing: ['scene.mvs.' + field] });
    await importMVS(page, JSON.stringify(data));
    await status(page, field);
    assert.equal(await page.locator('#view canvas').count(), 0);
    assert.equal(await page.isDisabled('#save'), true);
    console.log('Rejected invalid MVS field in Core and Viewer', field);
  }
  await importMVS(page, external.replace('spacefill', 'surface'));
  await status(page, 'UNSUPPORTED_MVS');
  await shot(page, 'unsupported');
  const { sha256 } = core.artifacts.get({ projectId, ref: host.scene.structure }).assets[0];
  const path = join(workspace, 'assets', 'sha256', sha256.slice(0, 2), sha256);
  await rename(path, path + '.absent');
  try {
    await importMVS(page, external);
    await status(page, 'NOT_FOUND · assetId');
    await shot(page, 'missing');
  } finally {
    await rename(path + '.absent', path);
  }
  const block = { started: Promise.withResolvers(), release: Promise.withResolvers() };
  host.block = block;
  await importMVS(page, external);
  await block.started.promise;
  await page.click('#cancel');
  await status(page, '已卸载');
  host.block = undefined;
  await importMVS(page, bad);
  await status(page, 'EXTERNAL_URI_BLOCKED');
  block.release.resolve();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#view canvas').count(), 0);
  await status(page, 'EXTERNAL_URI_BLOCKED');
  await importMVS(page, external);
  await status(page, '已导入');
  assert.deepEqual(await page.evaluate(() => window.last.ids), host.ids);
  await page.locator('#save').press('Enter');
  await status(page, '已保存修订 1');
  await shot(page, 'first');
  const download = page.waitForEvent('download');
  await page.click('#export');
  const exported = await readFile(await (await download).path(), 'utf8');
  const original = core.scenes.exportMVS({ projectId, ref: refs[0] });
  assert.equal(exported, original.mvsj);
  assert.equal(createHash('sha256').update(exported).digest('hex'), original.asset.sha256);
  const [source, camera] = JSON.parse(exported).root.children;
  const [expected, originalCamera] = JSON.parse(external).root.children;
  // Historical Stage 1 external MVSJ used bare '2'; re-export upgrades to standard 'ASM-2'.
  expected.children[0].children[0].children[1].params.selector.instance_id = 'ASM-2';
  assert.deepEqual(source, expected);
  for (const key of ['position', 'target', 'up']) {
    camera.params[key].forEach((value, i) => assert.ok(Math.abs(value - originalCamera.params[key][i]) < 1e-5));
  }
  await page.locator('#view [tabindex]').press('ArrowRight');
  await page.selectOption('#style', 'cartoon');
  await page.locator('#color').fill('#6474dc');
  await page.fill('#label', '第二版 · B 链');
  await page.click('#panel');
  await page.uncheck('#visible');
  await page.click('#save');
  await status(page, '已保存修订 2');
  await page.click('#panel');
  await page.getByText('修订 1', { exact: true }).click();
  await status(page, '已恢复修订 1');
  await page.fill('#label', '保留中的改动');
  await page.click('#save');
  await status(page, 'REVISION_CONFLICT');
  assert.equal(await page.inputValue('#label'), '保留中的改动');
  await shot(page, 'conflict');
  await page.close();
  assert.equal(refs.length, 2);
  const second = core.scenes.exportMVS({ projectId, ref: refs[1] });
  assert.notDeepEqual(JSON.parse(second.mvsj).root.children[1].params.position, camera.params.position);
  assert.deepEqual(core.assets.read({ projectId, assetId: original.asset.assetId }).asset, original.asset);
  await core.close();
  core = await open();
  for (const ref of refs) {
    const cold = await pageFor(host, ref);
    await status(cold, '已恢复修订 ' + ref.revision);
    const document = core.artifacts.get({ projectId, ref });
    const saved = core.scenes.exportMVS({ projectId, ref });
    const restored = await cold.evaluate(() => window.last);
    assert.deepEqual(restored.ids, host.ids);
    assert.deepEqual(document.payload.selection, host.scene.selection);
    assert.equal(restored.renderer, document.payload.display.renderer);
    assert.equal(await cold.isVisible('.resources'), ref.revision === 1);
    assert.equal(await cold.isVisible('#view canvas'), ref.revision === 1);
    assert.equal(await cold.inputValue('#label'), ref.revision === 1 ? '血红蛋白 · β 链' : '第二版 · B 链');
    assert.equal(await cold.inputValue('#style'), ref.revision === 1 ? 'spacefill' : 'cartoon');
    assert.equal(await cold.inputValue('#color'), ref.revision === 1 ? '#27799a' : '#6474dc');
    for (const key of ['position', 'target', 'up']) {
      restored.camera[key].forEach((value, i) => assert.ok(Math.abs(value - restored.state.camera[key][i]) < 1e-5));
    }
    if (evidence) {
      await writeFile(join(evidence, ref.revision + '.mvsj'), saved.mvsj);
      await writeFile(join(evidence, ref.revision + '.json'), JSON.stringify({ document, restored }, null, 2));
    }
    await cold.check('#visible');
    await shot(cold, 'reopen-' + ref.revision);
    await cold.click('#cancel');
    assert.equal(await cold.locator('#view canvas').count(), 0);
    await importMVS(cold, saved.mvsj);
    await status(cold, '已导入');
    assert.deepEqual(await cold.evaluate(() => window.last.ids), host.ids);
    console.log('Cold restore and re-import', ref, saved.asset.sha256, restored.renderer, restored.ids.length);
    await cold.close();
  }
  assert.deepEqual(failures, []);
}
try { await verify(); }
finally {
  await browser.close();
  await core.close();
  await rm(workspace, { recursive: true, force: true });
}
