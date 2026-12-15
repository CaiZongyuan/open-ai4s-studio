import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function openViews(page, { projectId, structure, scene, bytes, anchor, other }, log) {
  const viewer = new URL('../../../packages/molecular-viewer/', import.meta.url);
  const html = await readFile(new URL('test/bridge.html', viewer));
  const js = await readFile(new URL('dist/index.js', viewer));
  const address = 'http://127.0.0.1/';
  await page.route(address + 'views', route => route.fulfill({ contentType: 'text/html;charset=utf-8', body: html }));
  await page.route(address + 'viewer.js', route => route.fulfill({ contentType: 'text/javascript', body: js }));
  return async function display() {
    await page.goto(address + 'views');
    const { instanceId, sha256 } = anchor.instance;
    const picks = [other, anchor].map(({ objectIds, granularity }) => ({ objectIds, granularity, instanceId }));
    await page.evaluate(data => window.openViews(data), {
      source: { ...structure, format: 'mmCIF', sha256 }, projectId, scene, picks, bytes: bytes.toString('base64'),
    });
    const state = () => page.evaluate(() => [window.human.viewState(), window.agent.viewState()]);
    const [before] = await state();
    await page.locator('#agent [tabindex]').press('ArrowRight');
    await page.waitForTimeout(600);
    const [user, agent] = await state();
    assert.deepEqual(before, user);
    assert.notDeepEqual(user.camera, agent.camera);
    assert.deepEqual(agent.selection.objectIds, anchor.objectIds);
    assert.deepEqual(user.selection.objectIds, other.objectIds);
    log('独立相机 · B 保持原位', 'Agent → A · ' + anchor.objectIds.length);
    return () => page.evaluate(() => window.agent.capture());
  };
}
