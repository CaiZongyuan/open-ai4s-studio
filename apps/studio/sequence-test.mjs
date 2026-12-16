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
const root = await mkdtemp(join(tmpdir(), 'ai4s-track-'));
const location = { workspace: join(root, 'workspace'), discoveryDir: join(root, 'service') };
const studio = await startStudio(location);
const client = await connect(await discoverService(location));
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1440, height: 900 };
const page = await browser.newPage({ viewport, recordVideo: output ? { dir: output, size: viewport } : undefined });
page.setDefaultTimeout(10000);
page.on('dialog', dialog => dialog.accept());
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const key = idempotencyKey => ({ idempotencyKey });

async function prepare() {
  const { projectId } = await client.projects.create({ name: '1HHO 归档' }, key('archive'));
  const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
  const staged = await client.uploads.stage({ projectId, bytes });
  const { receipt } = await client.operations.invoke('structure.import', {
    ...staged, projectId, name: '1HHO.cif', format: 'mmCIF',
  }, key('structure'));
  const [structure] = receipt.resultRefs;
  const { assets } = await client.artifacts.get({ projectId, ref: structure });
  const index = await client.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(new TextDecoder().decode(index));
  // Fixture: preserve the archive's display labels and declare each source record explicitly.
  const markers = atoms.filter(atom => atom.group === 'ATOM' && atom.labelAtomId === 'CA');
  const rows = markers.map(atom => ({ rowId: atom.atomRecordId, number: atom.authSeqId,
    chain: atom.authAsymId, label: atom.authCompId }));
  const pairs = markers.map(atom => ({ rowId: atom.atomRecordId, objectId: atom.objectId }));
  rows.splice(2, 0, { rowId: 'gap', chain: 'A', number: '2a', label: '—' },
    { rowId: 'ambiguous', chain: 'A', number: '2b', label: '?' });
  pairs.push({ rowId: 'gap', objectId: 'missing' },
    { rowId: 'ambiguous', objectId: atoms[0].objectId }, { rowId: 'ambiguous', objectId: atoms[2].objectId });
  const file = JSON.stringify({ kind: 'sequence', accession: '1HHO', version: '2.3', source: 'wwPDB', numbering: '作者编号', rows });
  const imported = await client.operations.call('sequence.import', {
    projectId, name: '归档显示轨道', file, sha256: createHash('sha256').update(file).digest('hex'),
    structure, method: '显式记录号 · 含两处演练缺口', pairs,
  }, key('sequence'));
  const mapping = await client.operations.call('mapping.inspect', { projectId, ref: imported.mapping });
  assert.deepEqual(mapping.coverage, { total: 289, matched: 287 });
  return { projectId, structure, pairs, rows };
}

async function shot(name) {
  if (!output) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(output, name + '.png') });
}

async function run() {
  const { projectId, structure, pairs, rows } = await prepare();
  const row = id => page.locator('[data-row="' + id + '"]');
  await page.addInitScript(() => {
    window.events = [];
    let start;
    for (const name of ['pointerdown', 'keydown']) addEventListener(name, () => { start = performance.now(); }, true);
    addEventListener('studio-selection', e => window.events.push({ ...e.detail, elapsed: performance.now() - start }));
  });
  await page.goto(studio.url);
  await page.waitForSelector('.mapped-track');
  await page.waitForFunction(() => window.events.length > 0);
  const count = () => page.evaluate(() => window.events.length);
  async function choose(id, keyboard) {
    const before = await count();
    if (keyboard) await row(id).press('Enter');
    else await row(id).click();
    await page.waitForFunction(n => window.events.length > n, before);
    const detail = await page.evaluate(() => window.events.at(-1));
    assert.equal(detail.origin, 'sequence');
    assert.deepEqual(detail.artifactRef, structure);
    assert.equal(detail.projectId, projectId);
    assert.equal(detail.viewId, 'primary');
    assert.deepEqual(detail.objectIds, [pairs.find(pair => pair.rowId === id).objectId]);
    assert.equal(await row(id).getAttribute('aria-pressed'), 'true');
    assert.equal(await row(id).evaluate(button => button === document.activeElement), true);
    assert.equal(await count(), before + 1);
  }
  await choose(rows[0].rowId, false);
  const initial = await count();
  await row('gap').press('Enter');
  await page.getByText(/缺少坐标对象/).waitFor();
  await shot('gap');
  await row('ambiguous').press('Enter');
  await page.getByText(/存在多个对应/).waitFor();
  assert.equal(await count(), initial);
  assert.equal(await row('ambiguous').getAttribute('aria-pressed'), 'false');
  await row('ambiguous').press('End');
  const last = rows.at(-1).rowId;
  assert.equal(await row(last).evaluate(el => el === document.activeElement), true);
  await choose(last, true);
  assert.ok(await page.locator('.track-source').evaluate(el => el.getBoundingClientRect().left >= 245));
  await shot('keyboard');
  const previous = await count();
  await page.locator('.branches button').first().press('Enter');
  await page.waitForFunction(n => window.events.length > n, previous);
  assert.equal(await page.locator('.mapped-track .selected').count(), 141);
  assert.equal(await page.locator('.strip').evaluate(el => el.scrollLeft), 0);
  await shot('reverse');
  await page.getByRole('button', { name: '复位', exact: true }).click();
  await page.waitForTimeout(700);
  const bounds = await page.locator('.view canvas').boundingBox();
  for (const [x, y] of [[0.43, 0.45], [0.53, 0.56], [0.56, 0.42], [0.47, 0.52]]) {
    await page.mouse.click(bounds.x + x * bounds.width, bounds.y + y * bounds.height);
    await page.waitForTimeout(450);
    if (await page.evaluate(() => window.events.at(-1).origin === 'viewer')) break;
  }
  const picked = await page.evaluate(() => window.events.at(-1));
  assert.equal(picked.origin, 'viewer');
  const corresponding = pairs.find(pair => picked.objectIds.includes(pair.objectId));
  assert.equal(await row(corresponding.rowId).getAttribute('aria-pressed'), 'true');
  await shot('canvas');
  for (const { rowId } of rows.slice(9, 29)) await choose(rowId, true);
  const events = await page.evaluate(() => window.events);
  assert.equal(new Set(events.map(item => item.eventId)).size, events.length);
  const ms = events.filter(event => event.origin === 'sequence').map(event => event.elapsed).sort((a,b) => a-b);
  console.log('Sequence event count, median, p95, max ms', ms.length, ms[Math.ceil(ms.length / 2) - 1], ms[Math.ceil(ms.length * .95) - 1], ms.at(-1));
  if (output) await writeFile(join(output, 'events.json'), JSON.stringify(events));
  await page.reload();
  await page.waitForSelector('.mapped-track');
  await choose(last, true);
  const held = Promise.withResolvers();
  const unblock = Promise.withResolvers();
  let pending = true;
  await page.route('**/call', async route => {
    if (pending && route.request().postDataJSON().id === 'selection.resolve') {
      pending = false;
      held.resolve();
      await unblock.promise;
    }
    await route.continue();
  });
  await row(rows[0].rowId).press('Enter');
  await held.promise;
  await choose(rows[1].rowId, true);
  const latest = await count();
  unblock.resolve();
  await page.unrouteAll({ behavior: 'wait' });
  await page.waitForTimeout(250);
  assert.equal(await count(), latest);
  assert.equal(await row(rows[1].rowId).getAttribute('aria-pressed'), 'true');
  const other = await client.projects.create({ name: 'Blank' }, key('empty'));
  await page.evaluate(id => localStorage.setItem('project', id), projectId);
  await page.reload();
  await page.waitForSelector('.mapped-track');
  await page.selectOption('[aria-label=项目]', other.projectId);
  await page.getByRole('heading', {name:'项目中还没有结构'}).waitFor();
  assert.equal(await page.locator('.mapped-track, .stage canvas').count(), 0);
  assert.equal(await count(), 0);
  assert.deepEqual(errors, []);
  console.log('Reload, project switch and disposal passed');
}
try { await run(); }
finally {
  await page.close();
  await browser.close();
  await client.close();
  await studio.close();
  await rm(root, { recursive: true, force: true });
}
