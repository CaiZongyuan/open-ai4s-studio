import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startStudio } from './server.mjs';
import { discoverService } from '@open-ai4s/server';
import { connect } from '@open-ai4s/sdk';
import { prepare } from './case-inputs.mjs';

const root = await mkdtemp(join(tmpdir(), 'studio-cases-'));
const output = process.argv[2];
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1440, height: 900 };

async function journey(route) {
  const location = { workspace: join(root, route), discoveryDir: join(root, 'services') };
  const errors = [];
  let page, client, studio;
  const button = name => page.getByRole('button', { name, exact: true });
  const shot = async name => {
    if (!output) return;
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(output, route + '-' + name + '.png') });
  };
  async function boot(reopening) {
    studio = await startStudio(location);
    client = await connect(await discoverService(location));
    const dir = output && join(output, route + (reopening ? '-reopen' : '-initial'));
    page = await browser.newPage({ viewport, recordVideo: dir ? { dir, size: viewport } : undefined });
    page.setDefaultTimeout(12000);
    page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? '案例 ' + route : undefined));
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.selections = [];
      let start;
      for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { start = performance.now(); }, true);
      addEventListener('studio-selection', event => selections.push({ ...event.detail, ms: performance.now() - start }));
    });
  }
  async function close() {
    await page?.close(); await client?.close(); await studio?.close();
    page = client = studio = undefined;
  }
  const ready = () => page.waitForSelector('.stage[data-ready=true]');
  try {
    await boot(false);
    const input = await prepare(client, route);
    const { projectId, source, pairs } = input;
    await page.goto(studio.url);
    await ready();
    if (route === 'B' && !await page.locator('[aria-label=跨资源对照]').count()) {
      await page.locator('.line button').filter({ hasText: '1HHO.cif' }).click();
      await page.waitForSelector('[aria-label=跨资源对照]');
      await ready();
    }
    const timings = [];
    async function pick(selector, pair, origin) {
      const n = await page.evaluate(() => selections.length);
      if (timings.length % 2 === 0) await page.locator(selector).click();
      else await page.locator(selector).press('Enter');
      await page.waitForFunction(n => selections.length > n, n);
      const selected = await page.evaluate(() => selections.at(-1));
      assert.equal(selected.origin, origin);
      assert.deepEqual(selected.artifactRef, source);
      assert.deepEqual(selected.objectIds, [pair.objectId]);
      timings.push(selected.ms);
    }
    if (route === 'A') {
      await page.locator('.chemistry>button').click();
      await page.locator('[data-chem=ND]').press('Enter');
      await page.getByText(/未提供对应/).waitFor();
      await shot('gap');
      await pick('[data-chem=FE]', pairs[0], 'chemical');
    } else if (route === 'B') {
      await page.selectOption('[aria-label=跨资源对照]', input.comparison.id);
      await page.waitForSelector('[data-mode=side-by-side]');
      await page.locator('[data-row=gap]').press('Enter');
      await shot('gap');
      for (let i = 0; i < 20; i++) {
        const pair = pairs[i % 2];
        await pick('[data-row=' + pair.rowId + ']', pair, 'sequence');
        await page.waitForSelector('[data-pair="' + i % 2 + '"]');
      }
      await button('复位').click();
      await button('声明叠合').click();
      await page.waitForSelector('[data-mode=overlay]');
    } else {
      await button('证据').click();
      await page.locator('[data-result-row=entry]').click();
      await page.locator('.citation').filter({ hasText: '仅并列查看' }).waitFor();
      assert.match(await page.locator('.evidence').innerText(), /002.10.*未知/);
      await shot('gap');
      await page.selectOption('[aria-label=证据来源]', 'database');
      await page.getByText('原行被过滤，显示原行').waitFor();
      for (let i = 0; i < 20; i++) {
        const pair = pairs[i % 2];
        await pick('[data-result-row=row-' + pair.rowId + ']', pair, 'evidence');
      }
      await button('行 ID ↑').click();
      assert.equal(await page.locator('[data-result-row=row-B]').getAttribute('aria-pressed'), 'true');
    }
    await shot('linked');
    await page.click('#annotate');
    await page.fill('#title', '核对 ' + route);
    await page.fill('#note', '复查已有显示记录');
    await page.click('#commit');
    await page.locator('#feedback').filter({ hasText: '已保存' }).waitFor();
    await page.waitForSelector('.right .row');
    await button('保存场景').click();
    await page.waitForSelector('.scene-title:text("v1")');
    const [ref] = (await client.artifacts.list({ projectId, kind: 'scene' })).refs;
    const scene = await client.artifacts.get({ projectId, ref });
    assert.deepEqual(scene.payload.structure, source);
    const [annotation] = scene.payload.annotations;
    const note = await client.artifacts.get({ projectId, ref: annotation });
    assert.deepEqual(note.payload.anchor, scene.payload.display.anchor);
    await shot('saved');
    await close();
    await boot(true);
    await page.goto(studio.url);
    await ready();
    await page.locator('.left .row').filter({ hasText: '案例 ' + route }).click();
    await page.waitForSelector('.scene-title:text("v1")');
    await ready();
    const recovered = await client.artifacts.get({ projectId, ref });
    assert.deepEqual(recovered, scene);
    assert.deepEqual(await client.artifacts.get({ projectId, ref: annotation }), note);
    if (route === 'A') await page.waitForSelector('[data-chem=FE][aria-pressed=true]');
    if (route === 'B') await page.waitForSelector('[data-mode=overlay]');
    if (route === 'C') {
      await page.waitForSelector('[data-result-row=row-B][aria-pressed=true]');
      assert.equal(await page.inputValue('[aria-label=证据来源]'), 'database');
      await button('行 ID ↓').waitFor();
    }
    await shot('reopened');
    assert.deepEqual(errors, []);
    const p95 = timings.toSorted((a,b) => a-b)[Math.ceil(timings.length*0.95)-1];
    console.log(route, ref, 'linked, saved and cold restored', timings.length, 'samples, p95 ms', p95);
    if (output) await writeFile(join(output, route + '.json'), JSON.stringify({ input, scene, note, recovered, timings, p95 }));
  } catch (error) {
    await shot('failed');
    throw error;
  } finally { await close(); }
}
try {
  for (const route of ['A','B','C']) await journey(route);
} finally {
  await browser.close();
  await rm(root, { recursive: true, force: true });
}
