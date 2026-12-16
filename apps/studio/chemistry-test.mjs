import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { startStudio } from './server.mjs';
import { discoverService } from '@open-ai4s/server';
import { connect } from '@open-ai4s/sdk';

const output = process.argv[2];
if (output) await mkdir(output, { recursive: true });
const root = await mkdtemp(join(tmpdir(), 'studio-chemistry-'));
const location = { workspace: join(root, 'data'), discoveryDir: join(root, 'discovery') };
const studio = await startStudio(location);
const sdk = await connect(await discoverService(location));
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1440, height: 900 };
const page = await browser.newPage({ viewport, recordVideo: output ? { dir: output, size: viewport } : undefined });
page.setDefaultTimeout(10000);
page.on('dialog', dialog => dialog.accept());
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const key = idempotencyKey => ({ idempotencyKey });

async function prepare() {
  const { projectId } = await sdk.projects.create({ name: '显示记录' }, key('project'));
  const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
  const upload = await sdk.uploads.stage({ projectId, bytes });
  const { receipt } = await sdk.operations.invoke('structure.import', {
    projectId, name: '1HHO.cif', ...upload, format: 'mmCIF',
  }, key('import'));
  const [structure] = receipt.resultRefs;
  const doc = await sdk.artifacts.get({ projectId, ref: structure });
  const index = await sdk.assets.read({ projectId, assetId: doc.assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index));
  const records = new Map(atoms.map(atom => [atom.atomRecordId, atom.objectId]));
  // Fixed archive record IDs and explicit 2D display coordinates for this UI exercise.
  const rows = [['center', '2240', 'FE', 2, 2], ['north', '2236', 'NA', 2, 0], ['west', '2237', 'NB', 0, 2],
    ['east', '2238', 'NC', 4, 2], ['south', '2239', 'ND', 2, 4]].map(([rowId, number, label, x, y]) =>
    ({ rowId, number, label, position: [x, y] }));
  const edges = ['north', 'west', 'east', 'south'].map(to => ({ from: 'center', to, label: 'sing' }));
  const pairs = rows.map(row => ({ rowId: row.rowId, objectId: records.get(row.number) }));
  const items = {};
  async function add(name, data, links) {
    const file = JSON.stringify({ accession: '1HHO · HEM 143', kind: 'chemical', version: '2.3',
      source: 'wwPDB 1HHO.cif · 五行显示示例', numbering: 'atom_site.id', rows: data, edges });
    const sha256 = createHash('sha256').update(file).digest('hex');
    const result = await sdk.operations.call('chemical.import', { projectId, name, file, sha256,
      structure, method: 'Explicit record IDs', pairs: links }, key(name));
    items[name] = { ...result, sha256 };
    const original = await sdk.assets.read({ projectId, assetId: sha256 });
    assert.equal(Buffer.from(original).toString(), file);
  }
  await add('原顺序', rows, pairs);
  await add('重排', [...rows].reverse(), pairs);
  await add('未对应', rows, []);
  await add('歧义', rows, [...pairs, { rowId: 'center', objectId: records.get('2285') }]);
  return { projectId, structure, items, pairs };
}

async function shot(name) {
  if (output) {
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(output, name + '.png') });
  }
}

async function coldRead(projectId, item) {
  const doc = await sdk.artifacts.get({ projectId, ref: item.ref });
  const bytes = await sdk.assets.read({ projectId, assetId: item.sha256 });
  const offline = await browser.newPage({ viewport, offline: true });
  const dir = output ?? root;
  const path = join(dir, 'display.html');
  await build({ entryPoints: ['chemistry-offline.jsx'], bundle: true, minify: true, outfile: join(dir, 'display.js') });
  const data = JSON.stringify({ doc, base64: Buffer.from(bytes).toString('base64') });
  await writeFile(path, '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="display.css">' +
    '<main style="width:460px;margin:60px auto;font:18px sans-serif"></main>' +
    '<script>window.display=' + data + '</script><script src="display.js"></script>');
  try {
    await offline.goto(pathToFileURL(path).href);
    assert.equal(await offline.evaluate(() => navigator.onLine), false);
    await offline.locator('.chemistry>button').click();
    await offline.waitForSelector('[data-chem=center]');
    assert.equal(await offline.locator('.chem-drawing line').count(), 4);
    if (output) await offline.screenshot({ path: join(output, 'cold.png') });
  } finally { await offline.close(); }
}

async function verify() {
  const { projectId, structure, items, pairs } = await prepare();
  await coldRead(projectId, items['原顺序']);
  let blocked;
  const resolved = [];
  await page.route('**/call', async route => {
    const { id, input } = route.request().postDataJSON();
    if (id === 'asset.read' && blocked && input.assetId === blocked) return route.abort();
    if (id === 'selection.resolve') resolved.push(input.anchor);
    await route.continue();
  });
  await page.goto(studio.url);
  await page.waitForSelector('.stage[data-ready=true]');
  const toggle = page.locator('.chemistry>button');
  const node = id => page.locator('[data-chem="' + id + '"]');
  const choose = async name => {
    await page.selectOption('[aria-label=二维记录]', items[name].ref.id);
    await node('center').waitFor();
  };
  await toggle.click();
  await choose('原顺序');
  const target = pairs[0].objectId;
  await node('center').click();
  await page.locator('.right .group code').filter({ hasText: target }).first().waitFor({ state: 'attached' });
  assert.deepEqual(resolved.at(-1).objectIds, [target]);
  assert.deepEqual(resolved.at(-1).instance.structure, structure);
  await shot('selected');
  await page.waitForTimeout(500);
  await page.selectOption('#level', 'atom');
  await page.getByRole('button', { name: '清除选区' }).click();
  const canvas = await page.locator('.view canvas').boundingBox();
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await page.waitForFunction(() => document.querySelector('[data-chem=center]').getAttribute('aria-pressed') === 'true');
  assert.deepEqual(resolved.at(-1).objectIds, [target]);
  await shot('canvas');
  await choose('重排');
  assert.equal(await node('center').getAttribute('aria-pressed'), 'true');
  await node('north').press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-chem=north]').getAttribute('aria-pressed') === 'true');
  assert.deepEqual(resolved.at(-1).objectIds, [pairs[1].objectId]);
  await shot('reordered');
  await page.click('.branches button:text("血红素 HEM 143")');
  await page.waitForFunction(() => document.querySelectorAll('[data-chem][aria-pressed=true]').length === 5);
  assert.equal(resolved.at(-1).objectIds.length, 43);
  await shot('reverse');
  const count = resolved.length;
  await choose('未对应');
  await node('center').press('Enter');
  await page.locator('.chem-hint').filter({ hasText: '未提供对应' }).waitFor();
  await shot('missing');
  await choose('歧义');
  await node('center').press('Enter');
  await page.locator('.chem-hint').filter({ hasText: '对应有歧义' }).waitFor();
  assert.equal(resolved.length, count);
  await shot('ambiguous');
  await toggle.click();
  assert.equal(await page.locator('.chem-drawing').count(), 0);
  blocked = items['歧义'].sha256;
  await toggle.click();
  await page.locator('.chemistry [role=alert]').waitFor();
  await page.locator('.branches button').first().press('Enter');
  await page.waitForSelector('.object strong:text("链 A")');
  await shot('unavailable');
  blocked = undefined;
  await page.getByText('重试读取').click();
  await node('center').waitFor();
  await choose('原顺序');
  await page.context().setOffline(true);
  await node('center').focus();
  assert.equal(await page.locator('.chem-drawing line').count(), 4);
  await shot('offline');
  await page.context().setOffline(false);
  await toggle.click();
  await toggle.click();
  await node('center').waitFor();
  await node('center').press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-chem=center]').getAttribute('aria-pressed') === 'true');
  assert.equal(resolved.length, count + 2);
  assert.deepEqual(errors, []);
  console.log('Unique, reordered, reverse, missing, ambiguous, unavailable, offline and remount passed', resolved.length);
  if (output) await writeFile(join(output, 'checks.json'), JSON.stringify({ projectId, structure, items, pairs, resolved }));
}
try { await verify(); }
finally {
  await page.close();
  await browser.close();
  await sdk.close();
  await studio.close();
  await rm(root, { recursive: true, force: true });
}
