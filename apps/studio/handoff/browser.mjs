import assert from 'node:assert/strict';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { connect } from '@open-ai4s/sdk';
import { discoverService } from '@open-ai4s/server';
import { startStudio } from '../server.mjs';

export async function prepare(location, dir, record) {
  const studio = await startStudio(location);
  const sdk = await connect(await discoverService(location));
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const viewport = { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport, permissions: ['clipboard-read', 'clipboard-write'],
    recordVideo: { dir, size: viewport } });
  page.setDefaultTimeout(12000);
  page.on('dialog', dialog => dialog.accept(dialog.type() === 'prompt' ? '1HHO A' : undefined));
  const button = name => page.getByRole('button', { name, exact: true });
  const capture = async name => {
    await page.waitForTimeout(850);
    await page.screenshot({ path: join(dir, name + '.png') });
    await record(name);
  };
  try {
    await page.goto(studio.url);
    await button('载入 1HHO 示例').click();
    await page.waitForSelector('.stage[data-ready=true]');
    await page.waitForSelector('.object strong:text("HEM 143")');
    await record('selected-A', { browser: browser.version(), viewport });
    const [project] = (await sdk.projects.list()).projects;
    const { projectId } = project;
    await page.click('#saveSelection');
    await page.fill('#title', '选区 A');
    await page.click('#commit');
    await page.waitForSelector('.left .row');
    await page.click('#annotate');
    await page.fill('#title', 'HEM 143');
    await page.fill('#note', '核对操作符 1 的血红素');
    await page.click('#commit');
    await page.waitForSelector('.right .row');
    await capture('saved-A');
    await page.selectOption('select[aria-label=表示]', 'spacefill');
    await page.waitForTimeout(1200);
    await page.click('#measure');
    await page.fill('#title', '两点距离');
    const canvas = page.locator('.stage canvas');
    const box = await canvas.boundingBox();
    for (let x = 0.32; x < 0.74; x += 0.018) {
      await canvas.click({ position: { x: Math.round(x * box.width), y: Math.round(0.5 * box.height) } });
      await page.waitForTimeout(150);
      if (await page.isEnabled('#commit')) break;
    }
    await page.click('#commit');
    await page.locator('#feedback').filter({ hasText: '已保存测量' }).waitFor();
    await capture('measurement');
    await page.locator('.left .row').filter({ hasText: '选区 A' }).click();
    await page.waitForSelector('.object strong:text("HEM 143")');
    await button('保存场景').click();
    await page.waitForSelector('.scene-title:text("v1")');
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog');
    const search = dialog.getByRole('textbox');
    await search.fill('选区 A');
    await search.press('Enter');
    await button('复制产物引用').click();
    await dialog.getByText('已复制', { exact: false }).waitFor();
    const pin = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    assert.equal(pin.projectId, projectId);
    assert.equal(pin.workspaceId, sdk.workspaceId);
    await writeFile(join(dir, 'pin.json'), JSON.stringify(pin, null, 2));
    await capture('pinned-A');
    await page.keyboard.press('Escape');
    await page.locator('.branches button').filter({ hasText: 'HEM 147' }).click();
    await page.waitForSelector('.object strong:text("HEM 147")');
    await button('复制固定引用').click();
    await button('复制固定引用').locator('svg.lucide-check').waitFor();
    const alternate = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    await capture('selected-B');
    const fixed = async kind => {
      const { refs } = await sdk.artifacts.list({ projectId, kind });
      assert.equal(refs.length, 1);
      return sdk.artifacts.get({ projectId, ref: refs[0] });
    };
    const selection = await fixed('selection');
    assert.equal(selection.id, pin.ref.id);
    const annotation = await fixed('annotation');
    const measurement = await fixed('measurement');
    const scene = await fixed('scene');
    assert.deepEqual(scene.payload.selection, pin.ref);
    assert.equal(scene.payload.measurements.length, 1);
    assert.equal(scene.payload.annotations.length, 1);
    assert.deepEqual(annotation.payload.anchor, selection.payload.anchor);
    assert.equal(measurement.payload.unit, 'angstrom');
    const snapshot = { pin, selection, annotation, measurement, scene, alternate };
    await writeFile(join(dir, 'snapshot.json'), JSON.stringify(snapshot));
    return snapshot;
  } catch (error) {
    await capture('browser-failed');
    console.log((await page.locator('body').innerText()).slice(-410));
    throw error;
  } finally {
    await page.close();
    await browser.close();
    await sdk.close();
    await studio.close();
    assert.equal(await discoverService(location), undefined);
    await record('browser-and-service-closed');
  }
}
