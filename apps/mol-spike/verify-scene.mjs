import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { loadStructure } from '@open-ai4s/identity';

const evidence = process.argv[2];
if (evidence) await mkdir(evidence, { recursive: true });
const source = await readFile('1HHO.mvsj', 'utf8');
const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
const index = await loadStructure(bytes, {
  structure: { id: '1HHO', revision: 1 }, format: 'mmCIF', assemblyId: '1', operatorId: '2',
});
const expected = index.anchor(index.atoms.filter(a => a.labelAsymId === 'B').map(a => a.objectId).sort(), 'chain');
const requests = [];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

async function coldPage() {
  const viewport = { width: 1920, height: 1080 };
  const page = await browser.newPage({ viewport, offline: true, serviceWorkers: 'block',
    recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
  page.on('request', request => {
    const url = new URL(request.url());
    requests.push(url.protocol === 'file:' ? url.pathname.split('/').at(-1) : url.href);
  });
  page.on('pageerror', error => console.error(error));
  await page.addInitScript(() => {
    window.addEventListener('scene-ready', event => { window.scene = event.detail; });
  });
  await page.goto(pathToFileURL(resolve('dist/scene.html')).href);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  return page;
}

async function load(page, text, asset, expectedStatus) {
  await page.setInputFiles('#scene', { name: 'scene.mvsj', mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.setInputFiles('#asset', asset);
  await page.click('#open');
  await page.waitForFunction(() => !document.querySelector('#open').disabled);
  const status = await page.textContent('output');
  console.log(status);
  assert.ok(status.startsWith(expectedStatus));
  if (evidence) await page.waitForTimeout(1200);
}

async function snapshot(page) {
  const state = await page.evaluate(() => {
    const { loaded, selected } = window.scene;
    const { position, target, up } = loaded.plugin.canvas3d.camera.state;
    const { type, colorTheme } = loaded.representation.cell.params.values;
    return { selected, position, target, up, label: document.querySelector('strong').textContent,
      representation: type.name, color: colorTheme.params.value };
  });
  assert.deepEqual(state.selected, expected);
  assert.equal(state.label, '血红蛋白 · β 链');
  assert.equal(state.representation, 'spacefill');
  assert.equal(state.color, 0x27799a);
  return state;
}

try {
  const page = await coldPage();
  await load(page, source, 'dist/1HHO.cif', '场景已恢复');
  const original = await snapshot(page);
  assert.deepEqual(original.target, [25, 25, 0]);
  assert.deepEqual(original.up, [0, 1, 0]);
  assert.ok(original.position[2] < 0);
  await page.mouse.move(760, 540);
  await page.mouse.down();
  await page.mouse.move(900, 560, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(1000);
  const saved = await snapshot(page);
  assert.notDeepEqual(saved.position, original.position);
  const pending = page.waitForEvent('download');
  await page.click('#save');
  const file = await pending;
  const exported = await readFile(await file.path(), 'utf8');
  if (evidence) await file.saveAs(resolve(evidence, 'saved.mvsj'));
  if (evidence) await page.waitForTimeout(1200);
  await page.close();
  const reopened = await coldPage();
  await load(reopened, exported, 'dist/1HHO.cif', '场景已恢复');
  const restored = await snapshot(reopened);
  if (evidence) await reopened.screenshot({ path: resolve(evidence, 'restored.png') });
  for (const key of ['position', 'target', 'up']) {
    saved[key].forEach((value, i) => assert.ok(Math.abs(value - restored[key][i]) < 1e-5, key));
  }
  console.log('Cold recovery matched', saved.position, restored.position);
  await load(reopened, source, [], 'ASSET_MISSING');
  assert.equal(await reopened.locator('canvas').count(), 0);
  await load(reopened, source, { name: '1HHO.cif', mimeType: 'text/plain', buffer: bytes.subarray(0, 100) }, 'UNSUPPORTED_SOURCE');
  await load(reopened, source.replace('1HHO.cif', 'https://example.invalid/1HHO.cif'), 'dist/1HHO.cif', 'EXTERNAL_URI_BLOCKED');
  await load(reopened, source.replace('spacefill', 'cartoon'), 'dist/1HHO.cif', 'UNSUPPORTED_MVS');
  await reopened.close();
  assert.deepEqual(requests, ['scene.html', 'scene.js', 'scene.html', 'scene.js']);
  console.log('Offline requests', requests);
  if (evidence) await writeFile(resolve(evidence, 'checks.json'), JSON.stringify({ original, saved, restored, requests }));
} finally {
  await browser.close();
}
