import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyScene(browser, url, scene, evidence) {
  const view = JSON.parse(scene.mvsj).root.children[1].params;
  const runs = [];
  for (const edit of [false, true]) {
    const viewport = { width: 1440, height: 860 };
    const page = await browser.newPage({ viewport, offline: true,
      recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => assert.ok(request.url().startsWith('file:')));
    await page.goto(url.href + (edit ? '?edit' : ''));
    await page.waitForFunction(() => demo.events.at(-1)?.type === 'ready');
    const start = performance.now();
    await page.locator('#restore').press('Enter');
    await page.waitForFunction(() => demo.state());
    const elapsed = performance.now() - start;
    const state = await page.evaluate(() => demo.state());
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    assert.deepEqual(state.selection.objectIds, scene.selection.objectIds);
    assert.equal(state.selection.instance.instanceId, scene.selection.instanceId);
    assert.equal(state.selection.instance.sha256, scene.source.sha256);
    assert.equal(state.camera.representation, 'spacefill');
    for (const key of ['position', 'target', 'up']) {
      assert.ok(view[key].every((value, i) => Math.abs(value - state.camera[key][i]) < 1e-5), key);
    }
    assert.equal(await page.isVisible('#save'), edit);
    if (evidence) await page.screenshot({ path: join(evidence, edit ? 'edit.png' : 'cold.png') });
    if (edit) {
      const pending = page.waitForEvent('download');
      await page.click('#save');
      const saved = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
      assert.deepEqual(saved.selection, state.selection);
      const expectedSource = structuredClone(JSON.parse(scene.mvsj).root.children[0]);
      // Stage 1 fixture used bare '2'; Stage 2 encodeMVS upgrades to standard MVS 'ASM-2'.
      expectedSource.children[0].children[0].children[1].params.selector.instance_id = 'ASM-2';
      assert.deepEqual(JSON.parse(saved.mvsj).root.children[0], expectedSource);
    }
    await page.evaluate(() => document.querySelector('canvas').getContext('webgl2')
      .getExtension('WEBGL_lose_context').loseContext());
    await page.waitForFunction(() => demo.events.at(-1).code === 'WEBGL_CONTEXT_LOST');
    if (evidence) await page.screenshot({ path: join(evidence, 'lost.png') });
    await page.click('#action');
    await page.waitForFunction(() => demo.state());
    assert.deepEqual(await page.evaluate(() => demo.state().selection), state.selection);
    await page.evaluate(() => demo.load({ name: 'missing', source: { ...demo.scene.source, sha256: '0'.repeat(64) } }));
    assert.equal(await page.evaluate(() => demo.events.at(-1).code), 'ASSET_MISSING');
    await page.click('#mount');
    assert.equal(await page.locator('canvas').count(), 0);
    assert.deepEqual(errors, []);
    runs.push({ edit, elapsed, state, browser: browser.version(), viewport, events: await page.evaluate(() => demo.events) });
    console.log(edit ? 'Edit export' : 'Read only', state.selection.objectIds.length, state.camera.representation,
      'scene restore ms', elapsed.toFixed(1), 'context loss, retry, missing asset, unload passed');
    await page.close();
  }
  if (evidence) await writeFile(join(evidence, 'restore.json'), JSON.stringify(runs));
}
