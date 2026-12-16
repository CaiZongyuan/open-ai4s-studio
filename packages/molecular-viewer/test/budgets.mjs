import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createInterface } from 'node:readline';
import { setImmediate, setTimeout } from 'node:timers/promises';
import { chromium } from 'playwright';
import { createCore } from '../../core/dist/index.js';

const [, , directory, output] = process.argv;
if (!directory || !output) throw Error('Provide #7 input directory and new output JSONL');
writeFileSync(output, '', { flag: 'wx' });
function log(row) {
  appendFileSync(output, JSON.stringify(row) + '\n');
  console.log(row);
}
const workspace = mkdtempSync(join(tmpdir(), 'viewer-budgets-'));
const open = () => createCore({ workspace, currentIdentity: () => ({ actorId: 'owner', can: () => true }) });
let core = await open();
const { projectId } = core.projects.create({ name: 'Offline' }, { idempotencyKey: 'demo' });
const args = ['--use-angle=d3d11', '--force-high-performance-gpu', '--enable-precise-memory-info'];
const browser = await chromium.launch({ channel: 'chrome', args });
const viewport = { width: 1920, height: 1080 };
const errors = [];
const samples = ['1HHO', '1AKE'].map(name => readFileSync('../../examples/fixtures/data/' + name + '.cif'));
async function importFile(index, key, background) {
  const upload = core.uploads.stage({ projectId, bytes: samples[index] });
  return core.operations.invoke('structure.import', { projectId, name: key, format: 'mmCIF', ...upload }, {
    background, idempotencyKey: key,
  });
}

async function switches() {
  const cache = [];
  for (const [i, data] of samples.entries()) {
    const imported = await importFile(i, 'source-' + i, false);
    const [ref] = imported.receipt.resultRefs;
    const { payload, assets } = core.artifacts.get({ projectId, ref });
    const index = core.assets.read({ projectId, assetId: assets[1].assetId });
    const { atoms, instance } = JSON.parse(Buffer.from(index.base64, 'base64'));
    const anchor = { kind: 'molecular-object', parserVersion: payload.parserVersion, instance,
      objectIds: [atoms[0].objectId], granularity: 'atom' };
    cache.push({ anchor, source: { ...ref, format: 'mmCIF', sha256: assets[0].sha256 }, bytes: data.toString('base64') });
  }
  const page = await browser.newPage({ viewport, offline: true });
  page.on('pageerror', error => errors.push(error.message));
  const devtools = await page.context().newCDPSession(page);
  const viewer = readFileSync('dist/index.js');
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url === 'http://127.0.0.1/viewer.js') return route.fulfill({ body: viewer, contentType: 'text/javascript' });
    if (url === 'http://127.0.0.1/') return route.fulfill({ body: '<main style="position:absolute;inset:0"></main>', contentType: 'text/html' });
    return route.abort();
  });
  await page.goto('http://127.0.0.1/');
  await page.evaluate(async samples => {
    const { createViewer } = await import('./viewer.js');
    for (const item of samples) item.data = Uint8Array.fromBase64(item.bytes);
    let event;
    const viewer = createViewer(document.querySelector('main'), {
      read: async source => samples.find(item => item.source.id === source.id).data,
      emit: value => { event = value; },
    });
    window.viewer = viewer;
    window.switchTo = async i => {
      const before = document.querySelector('canvas')?.getContext('webgl2');
      const { source, anchor } = samples[i];
      const start = performance.now();
      await viewer.load(source);
      if (event.type !== 'ready' || event.source.id !== source.id) throw Error('Unexpected source');
      const readyMs = performance.now() - start;
      const ids = viewer.select({ ...anchor, instanceId: anchor.instance.instanceId });
      if (ids.length !== 1 || ids[0] !== anchor.objectIds[0]) throw Error('Wrong selection');
      if (before && !before.isContextLost()) throw Error('Previous context retained');
      return { count: event.atomCount, readyMs };
    };
  }, cache);
  const saved = [];
  for (let round = 1; round <= 20; round++) {
    const b = await page.evaluate(() => window.switchTo(1));
    const a = await page.evaluate(() => window.switchTo(0));
    assert.equal(a.count, 2396);
    assert.equal(b.count, 3816);
    const task = await importFile(1, 'background-' + round, true);
    const job = { projectId, jobId: task.output.jobId };
    await setImmediate();
    const progress = core.jobs.get(job);
    assert.equal(progress.status, 'running');
    const start = performance.now();
    const note = core.annotations.create({ projectId, anchor: cache[0].anchor, name: 'A', label: 'Site', text: 'Round ' + round },
      { idempotencyKey: 'note-' + round });
    const saveMs = performance.now() - start;
    saved.push(note.ref);
    if (round % 2) core.jobs.cancel(job);
    await setTimeout(200);
    const status = core.jobs.get(job).status;
    assert.equal(status, round % 2 ? 'cancelled' : 'succeeded');
    await devtools.send('HeapProfiler.collectGarbage');
    const { usedSize } = await devtools.send('Runtime.getHeapUsage');
    log({ round, a, b, progress: progress.processedBytes, status, saveMs, heap: usedSize, ref: note.ref });
  }
  const released = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2');
    window.viewer.dispose();
    return gl.isContextLost() && !document.querySelector('canvas');
  });
  assert(released);
  await page.close();
  await core.close();
  core = await open();
  assert.equal(core.artifacts.list({ projectId, kind: 'structure' }).refs.length, 12);
  for (const [i, ref] of saved.entries()) {
    const note = core.artifacts.get({ projectId, ref });
    assert.equal(note.payload.text, 'Round ' + (i + 1));
    assert.deepEqual(note.payload.anchor, cache[0].anchor);
  }
  log({ released, recovered: saved.length, object: cache[0].anchor.objectIds[0] });
}

async function pressure() {
  const proc = fork('../../apps/mol-spike/benchmark/run.mjs', [directory], { silent: true, timeout: 60000 });
  const exited = once(proc, 'exit');
  try {
    const [url] = await Promise.race([once(createInterface({ input: proc.stdout }), 'line'), exited]);
    const page = await browser.newPage({ viewport });
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url + '/?stress');
    await page.waitForFunction(() => window.bench);
    const before = await page.evaluate(async () => {
      const { result } = window.bench;
      const surface = await window.bench.surface();
      const canvas = document.querySelector('canvas');
      const gl = canvas.getContext('webgl2');
      canvas.addEventListener('webglcontextlost', () => { window.loss = true; });
      gl.getExtension('WEBGL_lose_context').loseContext();
      return { surface, count: result.count, target: result.target };
    });
    await page.waitForFunction(() => window.loss);
    await page.reload();
    await page.waitForFunction(() => window.bench);
    const after = await page.evaluate(({ slot, record }) => {
      document.querySelector('output').textContent += '\nWebGL 已重建 · 降级到空间填充 · 暂停表面';
      return { count: window.bench.result.count, source: window.bench.resolve(slot, record), restored: true };
    }, before.target);
    assert.equal(before.count, 235480);
    assert.equal(after.count, before.count);
    assert.equal(after.source, before.target.source);
    await page.screenshot({ path: output + '.png' });
    log({ before, after });
    await page.close();
  } finally { proc.kill(); await exited; }
}

try {
  log({ chrome: browser.version(), viewport, args });
  await pressure();
  await switches();
  assert.deepEqual(errors, []);
} catch (error) {
  log({ failure: error.message, errors });
  throw error;
} finally {
  await browser.close();
  await core.close();
  rmSync(workspace, { recursive: true, force: true });
}
