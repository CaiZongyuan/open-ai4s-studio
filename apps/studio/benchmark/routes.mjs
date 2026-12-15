import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { bytes } from './fixture.mjs';

const execute = promisify(execFile);

export async function openRoute(browser, fixture, row, dir) {
  const { url, projectId, structure, atoms, views, core } = fixture;
  const viewport = { width: 1280, height: 800 };
  const page = await browser.newPage({ viewport, permissions: ['clipboard-read','clipboard-write'],
    recordVideo: { dir, size: viewport } });
  page.setDefaultTimeout(10000);
  page.on('dialog', dialog => dialog.accept());
  if (row.route === 'gui') {
    page.on('response', response => { if (response.status() >= 400) row.guiStatus = response.status(); });
    await page.goto(url);
    await page.waitForSelector('.stage[data-ready=true]');
  } else {
    const viewer = readFileSync(new URL('../../../packages/molecular-viewer/dist/index.js', import.meta.url));
    await page.route('http://127.0.0.1/viewer.js', route => route.fulfill({ contentType: 'text/javascript', body: viewer }));
    await page.route('http://127.0.0.1/', route => route.fulfill({ contentType: 'text/html;charset=utf-8',
      body: '<style>body{margin:0;font:24px/1.55 Consolas,monospace;background:#182236;color:#eef4ff}header{padding:16px 32px}pre{font-size:19px;white-space:pre-wrap;overflow-wrap:anywhere;padding:28px}main{height:480px}</style><header></header><main></main><pre></pre>' }));
    await page.goto('http://127.0.0.1/');
    await page.locator('header').evaluate((el, label) => { el.textContent = label; }, 'Claude Code · ' + row.route);
    if (row.route === 'semantic') {
      await page.evaluate(async ({ ref, data, sha256 }) => {
        const { createViewer } = await import('./viewer.js');
        const viewer = createViewer(document.querySelector('main'), {
          read: async () => Uint8Array.fromBase64(data), emit() {},
        });
        await viewer.load({ ...ref, format: 'mmCIF', sha256 });
        window.viewer = viewer;
      }, { ref: structure, data: bytes.toString('base64'), sha256: views['143'].anchor.instance.sha256 });
    } else await page.locator('main').evaluate(el => el.remove());
  }
  const videoPath = await page.video().path();
  return {
    async read(target) {
      let anchor;
      const { scene, selection } = views[target];
      if (row.route === 'file') {
        row.steps = ['node file.mjs display.json ' + target];
        const { stdout } = await execute(process.execPath, [join(import.meta.dirname, 'file.mjs'), fixture.path, target]);
        const result = JSON.parse(stdout);
        assert.deepEqual(result.scene, scene);
        await page.locator('pre').evaluate((el, content) => { el.textContent = content; },
          row.steps[0] + '\n' + JSON.stringify(result, null, 2));
        return result;
      }
      if (row.route === 'gui') {
        row.steps = ['click saved scene', 'click copy fixed reference', 'read clipboard'];
        await page.locator('.left .row').filter({ hasText: 'View ' + target }).click();
        await page.locator('.scene-title').filter({ hasText: 'View ' + target }).waitFor();
        await page.waitForSelector('.stage[data-ready=true]');
        await page.locator('.object strong').filter({ hasText: 'HEM ' + target }).waitFor();
        await page.evaluate(() => navigator.clipboard.writeText(''));
        await page.getByRole('button', { name: '复制固定引用' }).click();
        await page.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith('{'));
        const pin = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
        assert.equal(pin.projectId, projectId);
        anchor = pin.anchor;
      } else {
        row.steps = ['observation.bundle', 'viewer.select', 'selection.resolve'];
        const result = await core.observations.bundle({ projectId, refs: [scene, selection, structure], visual: true });
        assert.equal(result.items.at(-1).code, 'VIEWER_UNAVAILABLE');
        row.structuredFallback = result.items.slice(0,3).every(item => item.status === 'ok');
        assert.deepEqual(result.items[0].artifact.payload.selection, selection);
        anchor = result.items[1].artifact.payload.anchor;
        const ids = await page.evaluate(anchor => window.viewer.select({ ...anchor, instanceId: anchor.instance.instanceId }, true), anchor);
        assert.deepEqual(ids, anchor.objectIds);
        assert.deepEqual(core.selections.resolve({ projectId, anchor }).anchor, anchor);
        await page.locator('pre').evaluate((el, content) => { el.textContent = content; },
          'observation.bundle ' + result.observationId + '\n' + anchor.instance.instanceId + ' · ' + ids.length + ' records');
      }
      // Scoring side only: compare the returned ID set with its original source coordinates.
      const set = new Set(anchor.objectIds);
      const points = atoms.filter(atom => set.has(atom.objectId)).map(atom => [atom.objectId, atom.xyz]);
      return { ...anchor, points, scene };
    },
    async close() {
      await page.close();
      return videoPath;
    },
  };
}
