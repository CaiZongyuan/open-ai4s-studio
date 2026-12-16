import { createCore } from '../../core/dist/index.js';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const editing = process.argv[2] === '--edit';
const evidence = process.argv[editing ? 3 : 2];
if (evidence) await mkdir(evidence, { recursive: true });
const workspace = await mkdtemp(join(tmpdir(), 'pick-'));
let allowed = true;
const core = await createCore({ workspace, currentIdentity: () => ({ actorId: 'reader', can: () => allowed }) });
const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
const { projectId } = core.projects.create({ name: '1HHO' }, { idempotencyKey: 'project' });
const refs = [];

async function prepare() {
  for (const operatorId of ['1','2']) {
    const { uploadId } = core.uploads.stage({ projectId, bytes });
    const imported = await core.operations.invoke('structure.import', {
      projectId, uploadId, format: 'mmCIF', name: '1HHO', assemblyId: '1', operatorId,
    }, { idempotencyKey: operatorId });
    refs.push(imported.receipt.resultRefs[0]);
  }
  const { assets, payload } = core.artifacts.get({ projectId, ref: refs[0] });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const [from, to] = ['2240', '2285'].map(record => ({
    kind: 'molecular-object', instance: payload.instance, parserVersion: payload.parserVersion,
    granularity: 'atom', objectIds: [atoms.find(a => a.atomRecordId === record).objectId],
  }));
  return core.measurements.create({ projectId, name: 'Fe–Fe', from, to }, { idempotencyKey: 'distance' }).ref;
}

async function test(browser) {
  const distance = await prepare();
  const metric = () => core.artifacts.get({ projectId, ref: distance }).payload;
  const original = metric();
  assert.ok(Math.abs(original.value - 34.72525544902442) < 1e-5);
  const revisions = () => core.events.read({ projectId, after: 0 }).cursor;
  const cursor = revisions();
  const viewport = { width: 1440, height: 860 };
  const page = await browser.newPage({ viewport, permissions: ['clipboard-read', 'clipboard-write'],
    recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
  const errors = [];
  page.on('pageerror', error => { errors.push(error.message); console.log(error.message); });
  await page.exposeFunction('project', () => ({ ...core.workspace.inspect(), projectId, refs, distance }));
  await page.exposeFunction('readOperation', (id, input) => {
    assert.ok(['artifact.list', 'artifact.get', 'asset.read', 'selection.resolve'].includes(id));
    assert.equal(input.projectId, projectId);
    try { return { output: core.operations.call(id, input) }; }
    catch (error) { return { error: error.code }; }
  });
  let editor;
  if (editing) {
    const { setupEdits } = await import('./edit.mjs');
    editor = await setupEdits(page, core, projectId, evidence);
  }
  await page.addInitScript(() => window.addEventListener('resolved', e => { window.anchor = e.detail; }));
  const dir = '../../apps/studio/inspector/';
  const routes = new Map([['/', [dir + 'index.html', 'text/html']], ['/page.js', [dir + 'page.js', 'text/javascript']],
    ['/editor.js', [dir + 'editor.js', 'text/javascript']],
    ['/inspector.css', [dir + 'inspector.css', 'text/css']], ['/viewer.js', ['dist/index.js', 'text/javascript']]]);
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (!routes.has(path)) return route.abort();
    const [file, contentType] = routes.get(path);
    const text = await readFile(file, 'utf8');
    await route.fulfill({ contentType: contentType + ';charset=utf-8', body: text.replace('@open-ai4s/molecular-viewer', './viewer.js') });
  });
  const shot = async name => {
    if (evidence) {
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(evidence, name + '.png') });
    }
  };
  await page.goto('http://127.0.0.1/');
  await page.waitForSelector('body[data-ready=true]');
  await shot('ready');
  if (editor) {
    await editor(shot);
    assert.deepEqual(errors, []);
    await page.close();
    return;
  }
  const status = text => page.locator('output').filter({ hasText: text }).waitFor({ timeout: 6000 });
  const selected = async () => {
    await status('Core 已核对');
    const anchor = await page.evaluate(() => window.anchor);
    assert.deepEqual(core.selections.resolve({ projectId, anchor }).anchor, anchor);
    return anchor;
  };
  await page.click('#both');
  await status('两个实例');
  await shot('ambiguous');
  const copies = [];
  for (const operator of ['1','2']) {
    await page.getByRole('button', { name: '实例 ' + operator }).click();
    await status('operator:' + operator);
    const anchor = await selected();
    assert.equal(anchor.instance.operatorId, operator);
    copies.push(anchor);
    await shot('copy-' + operator);
  }
  assert.notDeepEqual(copies[0].objectIds, copies[1].objectIds);
  console.log('HEM 143', copies.map(a => [a.instance.operatorId, a.objectIds.length]));
  await page.click('#copy');
  await status('已复制');
  const pin = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  assert.deepEqual(core.operations.call('selection.resolve', { projectId, anchor: pin.anchor }).anchor, copies[1]);
  await page.click('#visible');
  await status('目标已隐藏');
  await shot('hidden');
  await page.click('#visible');
  assert.deepEqual(await selected(), copies[1]);
  for (const [selector, value] of [['#representation', 'spacefill'], ['#color', 'element-symbol']]) {
    await page.selectOption(selector, value);
    await page.waitForFunction(() => !document.querySelector('#representation').disabled);
    assert.deepEqual(await selected(), copies[1]);
  }
  const picks = [];
  for (const level of ['atom', 'residue', 'chain']) {
    await page.selectOption('#level', level);
    await page.click('#clear');
    await page.locator('#view canvas').click({ position: { x: 450, y: 350 } });
    const picked = await selected();
    assert.equal(picked.granularity, level);
    console.log('Picked', level, picked.objectIds.length);
    picks.push(picked);
  }
  assert.equal(picks[0].objectIds.length, 1);
  await page.click('#focus');
  await page.locator('#view [tabindex="0"]').first().focus();
  await page.keyboard.press('ArrowLeft');
  await page.mouse.move(600, 420);
  await page.mouse.down();
  await page.mouse.move(740, 530, { steps: 12 });
  await page.mouse.up();
  await shot('rotated');
  assert.deepEqual(metric(), original);
  assert.equal(revisions(), cursor);
  console.log('Distance invariant', original.value, original.unit, 'cursor', cursor);
  const paste = async value => {
    await page.fill('textarea', JSON.stringify(value));
    await page.click('#paste');
  };
  await paste({ ...pin, projectId: 'other' });
  await status('其他项目');
  const stale = structuredClone(pin);
  stale.anchor.instance.structure.revision++;
  await paste(stale);
  await status('来源版本');
  await shot('stale');
  allowed = false;
  await paste(pin);
  await status('无读取权限');
  await shot('denied');
  allowed = true;
  await page.click('#retry');
  assert.deepEqual(await selected(), copies[1]);
  await shot('restored');
  await page.setViewportSize({ width: 1280, height: 720 });
  await shot('compact');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const panel of ['resources', 'inspector']) {
    const toggle = page.locator('[data-panel=' + panel + ']');
    await toggle.click();
    assert.equal(await page.locator('.' + panel).isVisible(), false);
    await toggle.click();
    assert.equal(await page.locator('.' + panel).isVisible(), true);
  }
  assert.deepEqual(await selected(), copies[1]);
  await shot('mobile');
  await page.click('#toggle');
  assert.equal(await page.locator('canvas').count(), 0);
  assert.deepEqual(errors, []);
  if (evidence) await writeFile(join(evidence, 'checks.json'), JSON.stringify({ copies, picks, original, after: metric(), cursor }));
  await page.close();
}

try {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try { await test(browser); } finally { await browser.close(); }
} finally {
  await core.close();
  await rm(workspace, { recursive: true, force: true });
}
