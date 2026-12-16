import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startStudio } from './server.mjs';
import { discoverService } from '@open-ai4s/server';
import { connect } from '@open-ai4s/sdk';

const output = process.argv[2];
if (output) await mkdir(output, { recursive: true });
const root = await mkdtemp(join(tmpdir(), 'comparison-'));
const location = { workspace: join(root, 'data'), discoveryDir: join(root, 'discovery') };
const studio = await startStudio(location);
const sdk = await connect(await discoverService(location));
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1440, height: 900 };
const page = await browser.newPage({ viewport, recordVideo: output ? { dir: output, size: viewport } : undefined });
page.setDefaultTimeout(10000);
page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? '比较视角' : undefined));
const errors = [];
page.on('pageerror', error => { errors.push(error.message); console.log(error.message); });
const key = idempotencyKey => ({ idempotencyKey });
const hash = data => createHash('sha256').update(data).digest('hex');
const button = name => page.getByRole('button', { name, exact: true });
const { projectId } = await sdk.projects.create({ name: '1HHO 归档对照' }, key('project'));
async function load(name, format, records) {
  const bytes = await readFile('../../examples/fixtures/data/' + name);
  const upload = await sdk.uploads.stage({ projectId, bytes });
  const { receipt } = await sdk.operations.invoke('structure.import', { projectId, ...upload, format, name }, key(name));
  const [ref] = receipt.resultRefs;
  const { assets, payload } = await sdk.artifacts.get({ projectId, ref });
  const index = await sdk.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(new TextDecoder().decode(index));
  return { ref, hash: hash(bytes), frame: payload.instance.frameId,
    ids: records.map(record => atoms.find(atom => atom.atomRecordId === record).objectId) };
}
async function shot(name) {
  await page.waitForTimeout(450);
  if (output) await page.screenshot({ path: join(output, name + '.png') });
}
async function test() {
  const from = await load('1HHO.cif', 'mmCIF', ['2', '1071']);
  const to = await load('1HHO.pdb', 'PDB', ['2', '1072']);
  const pairs = from.ids.map((rowId, i) => ({ rowId, objectId: to.ids[i] }));
  const file = JSON.stringify({ kind: 'sequence', accession: '1HHO', source: 'wwPDB', version: '2.3', numbering: '作者编号',
    rows: ['A', 'B'].map(chain => ({ chain, rowId: chain, label: 'VAL', number: '1' })) });
  await sdk.operations.call('sequence.import', { projectId, structure: from.ref, name: '显示轨道', file, sha256: hash(file),
    method: '档案标记', pairs: ['A', 'B'].map((rowId, i) => ({ rowId, objectId: from.ids[i] })) }, key('track'));
  const input = { projectId, name: '归档对照', from: from.ref, to: to.ref, source: 'wwPDB', method: '固定档案对应',
    version: '1', objectIds: from.ids, pairs, transform: { direction: 'from-to', unit: 'angstrom',
      fromFrame: from.frame, toFrame: to.frame, matrix: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1] } };
  const comparison = await sdk.operations.call('comparison.create', input, key('fixed'));
  const gap = await sdk.operations.call('comparison.create', { ...input, name: '缺口样例', pairs: [] }, key('gap'));
  const before = await sdk.events.read({ projectId, after: 0 });
  await page.goto(studio.url);
  await page.waitForSelector('.stage[data-ready=true]');
  await page.evaluate(({ projectId, id }) => localStorage.setItem(projectId, id), { projectId, id: from.ref.id });
  await page.reload();
  const menu = page.locator('[aria-label=跨资源对照]');
  await menu.selectOption(comparison.ref.id);
  const layout = mode => page.waitForSelector('[data-mode="' + mode + '"]');
  await layout('side-by-side');
  await shot('separate');
  await page.locator('[data-row=B]').click();
  await page.waitForSelector('[data-pair="1"]');
  await button('上一个对应').press('Enter');
  await page.waitForSelector('[data-row=A][aria-pressed=true]');
  await button('复位').click();
  await button('声明叠合').press('Enter');
  await layout('overlay');
  await shot('overlay');
  await button('保存场景').click();
  await page.waitForSelector('.scene-title:text("v1")');
  const [ref] = (await sdk.artifacts.list({ projectId, kind: 'scene' })).refs;
  const scene = await sdk.artifacts.get({ projectId, ref });
  assert.deepEqual(scene.payload.comparison, comparison.ref);
  assert.deepEqual(scene.payload.display.comparison.from, from.ref);
  assert.deepEqual(scene.payload.display.comparison.to, to.ref);
  assert.equal(scene.payload.display.comparison.layout, 'overlay');
  assert.deepEqual(scene.sources.slice(0, 3), [from.ref, comparison.ref, to.ref]);
  await page.reload();
  await layout('overlay');
  await page.waitForSelector('[data-pair="0"]');
  await shot('reopened');
  await button('停用映射').click();
  await layout('side-by-side');
  await page.getByText(/映射已停用/).waitFor();
  assert.equal(await button('声明叠合').isDisabled(), true);
  await button('保存场景').click();
  await page.waitForSelector('.scene-title:text("v2")');
  await page.reload();
  await layout('side-by-side');
  await page.getByText(/映射已停用/).waitFor();
  const restored = await sdk.artifacts.get({ projectId, ref: { ...ref, revision: 2 } });
  assert.equal(restored.payload.display.comparison.enabled, false);
  assert.equal(restored.payload.display.comparison.layout, 'side-by-side');
  assert.deepEqual((await sdk.artifacts.get({ projectId, ref })).payload, scene.payload);
  await shot('disabled');
  await menu.selectOption(gap.ref.id);
  await page.getByText(/对应缺失/).waitFor();
  assert.equal(await button('声明叠合').isDisabled(), true);
  await shot('gap');
  await button('三维结构').click();
  assert.equal(await page.locator('.stage canvas').count(), 1);
  for (const source of [from, to]) {
    const { assets } = await sdk.artifacts.get({ projectId, ref: source.ref });
    assert.equal(hash(await sdk.assets.read({ projectId, assetId: assets[0].assetId })), source.hash);
  }
  const after = await sdk.events.read({ projectId, after: before.cursor });
  assert.deepEqual(after.events.map(event => event.operationId), ['scene.create', 'scene.save']);
  assert.deepEqual(errors, []);
  console.log('Overlay, reload, mapping disabled and missing links, source digests', from.hash, to.hash);
  if (output) await writeFile(join(output, 'scene.json'), JSON.stringify(scene, null, 2));
}
try { await test(); }
catch (error) { console.error((await page.locator('body').innerText()).slice(0, 600)); throw error; }
finally { await page.close(); await browser.close(); await sdk.close(); await studio.close(); await rm(root, { recursive: true, force: true }); }
