import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { startService } from '@open-ai4s/server';
import { connect } from '@open-ai4s/sdk';
import { checkAgent } from './agent.mjs';
import { receive, summary, hash } from './receiver.mjs';

async function offline(dir, anchor, bytes) {
  const entry = fileURLToPath(new URL('./offline.js', import.meta.url));
  await build({ entryPoints: [entry], outfile: join(dir, 'viewer.js'), bundle: true, minify: true });
  const packet = { anchor, base64: Buffer.from(bytes).toString('base64') };
  const html = '<!doctype html><meta charset="utf-8"><style>body{font:20px sans-serif;color:#21334c;margin:0}header,output{padding:18px 30px;display:block}main{height:76vh}</style>' +
    '<header>独立 Viewer · 离线复核 · 1HHO</header><main></main><output>正在核对…</output>' +
    '<script>window.packet=' + JSON.stringify(packet).replaceAll('<', '\\u003c') + '</script><script src="viewer.js"></script>';
  const path = join(dir, 'offline.html');
  await writeFile(path, html);
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const viewport = { width: 1440, height: 900 };
    const page = await browser.newPage({ viewport, offline: true, recordVideo: { dir, size: viewport } });
    await page.goto(pathToFileURL(path).href);
    await page.waitForFunction(() => window.selected);
    const result = await page.evaluate(() => ({ ids: window.selected, online: navigator.onLine }));
    assert.equal(result.online, false);
    assert.deepEqual(result.ids, anchor.objectIds);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(dir, 'offline.png') });
    await page.close();
  } finally { await browser.close(); }
}

export async function verify(location, dir, snapshot, record) {
  const { pin, selection, annotation, measurement, scene, alternate } = snapshot;
  const { projectId } = pin;
  const cli = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
  const service = await startService({ ...location,
    currentIdentity: () => ({ actorId: 'reviewer', can: (permission, project) =>
      permission.endsWith(':read') && (!project || project === projectId) }),
  });
  const sdk = await connect(service);
  try {
    await record('restarted-read-only');
    const anchor = await receive(cli, location, pin);
    assert.deepEqual(anchor, selection.payload.anchor);
    assert.equal(anchor.objectIds.length, 43);
    assert.ok(anchor.objectIds.every(id => !alternate.anchor.objectIds.includes(id)));
    assert.equal(anchor.instance.operatorId, '1');
    for (const item of [selection, annotation, measurement, scene]) {
      const ref = { id: item.id, revision: item.revision };
      assert.deepEqual(await sdk.artifacts.get({ projectId, ref }), item);
    }
    const source = await sdk.artifacts.get({ projectId, ref: anchor.instance.structure });
    assert.deepEqual(source.payload.instance, anchor.instance);
    const bytes = await sdk.assets.read({ projectId, assetId: source.assets[0].assetId });
    assert.equal(hash(bytes), anchor.instance.sha256);
    const index = await sdk.assets.read({ projectId, assetId: source.assets[1].assetId });
    const { atoms } = JSON.parse(Buffer.from(index));
    const heme = number => atoms.filter(atom => atom.authCompId === 'HEM' && atom.authSeqId === number).map(a => a.objectId).sort();
    assert.deepEqual(anchor.objectIds, heme('143'));
    assert.deepEqual(alternate.anchor.objectIds, heme('147'));
    await record('cli-verified', { ...summary(anchor), measurement: measurement.payload.value, unit: measurement.payload.unit });
    for (const [change, reason] of [[{ workspaceId: 'unrelated' }, 'WORKSPACE_MISMATCH'],
      [{ projectId: 'other' }, 'PERMISSION_DENIED'], [{ ref: { ...pin.ref, revision: 99 } }, 'NOT_FOUND']]) {
      await assert.rejects(receive(cli, location, { ...pin, ...change }), { message: reason });
      await record('rejected', { reason });
    }
    await offline(dir, anchor, bytes);
    await record('offline-verified', summary(anchor));
    await checkAgent(dir, cli, location, pin, summary(anchor), record);
  } finally {
    await sdk.close();
    await service.close();
  }
}
