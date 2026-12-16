import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setImmediate } from 'node:timers/promises';
import { chromium } from 'playwright';
import { connect } from '@open-ai4s/sdk';
import { mountService } from '@open-ai4s/server';
import { createCore } from '../../packages/core/dist/index.js';
import { prepare } from './case-inputs.mjs';
import { startStudio } from './server.mjs';

const [, , directory, output] = process.argv;
if (!directory || !output) throw Error('Provide #7 files and a new output directory.');
await mkdir(output);
const root = await mkdtemp(join(tmpdir(), 'pressure-'));
const location = { workspace: join(root, 'data'), discoveryDir: join(root, 'services') };
const open = () => createCore({ workspace: location.workspace, currentIdentity: () => ({ actorId: 'local', can: () => true }) });
const core = await open();
const service = await mountService({ core, discoveryDir: location.discoveryDir });
const studio = await startStudio(location);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--force-high-performance-gpu'] });
const proc = fork('../mol-spike/benchmark/run.mjs', [directory], { silent: true, timeout: 90000 });
const exit = once(proc, 'exit');
const errors = [];
async function record(width, height) {
  const viewport = { width, height };
  const page = await browser.newPage({ viewport, recordVideo: { dir: output, size: viewport } });
  page.on('pageerror', error => errors.push(error.message));
  page.on('crash', () => errors.push('renderer crash'));
  page.setDefaultTimeout(20000);
  return page;
}
async function run() {
  const [url] = await Promise.race([once(createInterface({ input: proc.stdout }), 'line'), exit]);
  const sdk = await connect(service);
  const { projectId, source, pairs } = await prepare(sdk, 'C');
  const pressure = await record(1920, 1080);
  await pressure.goto(url + '/?stress');
  await pressure.waitForFunction(() => window.bench);
  const load = await pressure.evaluate(() => window.bench.result);
  assert.equal(load.count, 235480);
  const surface = await pressure.evaluate(() => window.bench.surface());
  const page = await record(1440, 900);
  await page.goto(studio.url);
  await page.waitForSelector('.stage[data-ready=true]');
  const after = (await sdk.events.read({ projectId, after: 0 })).cursor;
  await sdk.close();
  let cancellation;
  const bytes = await readFile('../../examples/fixtures/data/1AKE.cif');
  await pressure.exposeFunction('cancelImport', async () => {
    const upload = core.uploads.stage({ projectId, bytes });
    const task = await core.structures.import({ projectId, ...upload, format: 'mmCIF', name: '1AKE.cif' },
      { idempotencyKey: 'interrupt', background: true });
    const ref = { projectId, ...task };
    await setImmediate();
    const running = core.jobs.get(ref);
    assert.equal(running.status, 'running');
    assert.ok(running.processedBytes > 0 && running.processedBytes < running.totalBytes);
    const stopped = core.jobs.cancel(ref);
    assert.equal(stopped.status, 'cancelled');
    cancellation = { running, stopped };
    return cancellation;
  });
  await pressure.evaluate(() => {
    const panel = document.querySelector('aside');
    const button = document.createElement('button');
    button.style.cssText = 'margin-top:16px;padding:10px;font:inherit';
    button.textContent = '测试宿主 · 首块校验后取消后台导入';
    button.onclick = async () => {
      button.disabled = true;
      const { running, stopped } = await window.cancelImport();
      button.textContent = running.processedBytes + ' / ' + running.totalBytes + ' 字节 · ' + stopped.errorCode;
    };
    panel.append(button);
  });
  await pressure.bringToFront();
  await pressure.waitForTimeout(1200);
  await pressure.getByRole('button').click();
  await pressure.getByText(/CANCELLED/).waitFor();
  await pressure.waitForTimeout(1600);
  await pressure.screenshot({ path: join(output, 'cancel.png') });
  const resumed = await connect(service);
  const events = await resumed.events.read({ projectId, after });
  assert.deepEqual(events.events.map(event => event.status), ['queued', 'running', 'cancelled']);
  assert.deepEqual((await resumed.artifacts.list({ projectId, kind: 'structure' })).refs, [source]);
  await page.bringToFront();
  await page.getByRole('button', { name: '证据', exact: true }).click();
  await page.locator('[data-result-row=row-B]').click();
  await page.waitForSelector('[data-result-row=row-B][aria-pressed=true]');
  await page.waitForTimeout(1000);
  await page.click('#annotate');
  await page.fill('#title', '取消后复查');
  await page.fill('#note', '原始行 B');
  await page.click('#commit');
  await page.locator('#feedback').filter({ hasText: '已保存' }).waitFor();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(output, 'saved.png') });
  const [ref] = (await resumed.artifacts.list({ projectId, kind: 'annotation' })).refs;
  const note = await resumed.artifacts.get({ projectId, ref });
  assert.deepEqual(note.payload.anchor.objectIds, [pairs[1].objectId]);
  assert.deepEqual(note.payload.anchor.instance.structure, source);
  const final = await resumed.events.read({ projectId, after: events.cursor });
  assert.deepEqual(final.events.map(row => row.operationId), ['annotation.create']);
  const alive = await pressure.evaluate(() => ({ count: window.bench.result.count,
    lost: document.querySelector('canvas').getContext('webgl2').isContextLost() }));
  assert.deepEqual(alive, { count: 235480, lost: false });
  await resumed.close();
  await page.close();
  await pressure.close();
  await core.close();
  const restored = await open();
  try {
    assert.deepEqual(restored.artifacts.get({ projectId, ref }), note);
    assert.deepEqual(restored.jobs.get({ projectId, jobId: cancellation.stopped.jobId }), cancellation.stopped);
    assert.deepEqual(errors, []);
    console.log('Stress live', alive, 'cancelled', cancellation.stopped.jobId, 'recovered note', ref, final.events);
    await writeFile(join(output, 'proof.json'), JSON.stringify({ load, surface, cancellation, events, final, alive, note }, null, 2));
  } finally { await restored.close(); }
}
try { await run(); }
catch (error) {
  await writeFile(join(output, 'failure.json'), JSON.stringify({ message: error.message, errors }));
  throw error;
} finally {
  await browser.close();
  await studio.close();
  await core.close();
  proc.kill();
  await exit;
  await rm(root, { recursive: true, force: true });
}
