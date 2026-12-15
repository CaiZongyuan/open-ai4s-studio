import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCore } from '@open-ai4s/core';
import { chromium } from './offline.mjs';
import { startStudio } from './server.mjs';

const output = process.argv[2];
mkdirSync(output);
const root = process.env.AI4S_EXPORT_EVIDENCE;
const browser = await chromium.launch();
try {
  for (const name of ['complete', 'discussion']) {
    const source = join(root, name);
    const workspace = join(root, 'copy-' + name);
    const bytes = readFileSync(join(source, 'manifest.json'));
    const packageId = createHash('sha256').update(bytes).digest('hex');
    const manifest = JSON.parse(bytes);
    cpSync(source, join(workspace, 'imports', packageId), { recursive: true });
    const recipient = { actorId: 'recipient', actorType: 'human', can: () => true };
    const core = await createCore({ workspace, currentIdentity: () => recipient });
    try {
      const { projectId, origin } = await core.projects.import({ packageId });
      assert.equal(origin.projectId, manifest.project.projectId);
      assert.notEqual(projectId, origin.projectId);
      const { history } = core.projects.inspect({ projectId, includeHistory: true });
      assert.deepEqual(history, JSON.parse(readFileSync(join(source, manifest.history.path))));
      const ref = manifest.artifacts.find(item => item.kind === 'scene').ref;
      const scene = core.artifacts.get({ projectId, ref });
      assert.equal(core.artifacts.get({ projectId, ref: scene.payload.annotations[0] }).payload.text, 'Original');
      writeFileSync(join(output, name + '.json'), JSON.stringify({ packageId, projectId, origin, ref, comments: history.comments.length }));
    } finally { await core.close(); }
    const studio = await startStudio({ workspace, discoveryDir: join(workspace, 'discovery') });
    const viewport = { width: 1440, height: 900 };
    const page = await browser.newPage({ viewport, recordVideo: { dir: output, size: viewport } });
    try {
      await page.goto(studio.url);
      await page.waitForSelector('.stage[data-ready=true]');
      await page.locator('.left .row').filter({ hasText: 'Scene' }).click();
      await page.waitForSelector('.scene-title:text("v1")');
      await page.waitForSelector('.stage[data-ready=true]');
      await page.click('#comments-tab');
      const comments = page.locator('.delivery').filter({ hasText: 'Leave a review' });
      await comments.nth(1).waitFor();
      assert.equal(await comments.count(), 2);
      await page.screenshot({ path: join(output, name + '.png') });
      console.log(name, packageId, 'reopened scene v1 and imported discussion');
    } finally {
      await page.close();
      await studio.close();
    }
  }
} finally { await browser.close(); }
