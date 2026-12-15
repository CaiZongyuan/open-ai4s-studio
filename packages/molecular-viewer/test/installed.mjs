import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import manifest from '../../../fixtures/manifest.json' with { type: 'json' };

const evidence = process.argv[2];
const root = await mkdtemp(join(tmpdir(), 'viewer-host-'));
const host = join(root, 'host');
const pnpm = process.env.npm_execpath;
async function install() {
  await mkdir(host);
  execFileSync(process.execPath, [pnpm, 'pack', '--out', join(root, 'viewer.tgz')], { stdio: 'inherit' });
  await writeFile(join(host, 'package.json'), JSON.stringify({ private: true,
    dependencies: { '@open-ai4s/molecular-viewer': 'file:../viewer.tgz' } }));
  execFileSync(process.execPath, [pnpm, 'install', '--offline', '--ignore-scripts', '--no-frozen-lockfile'], { cwd: host });
  const samples = [];
  for (const { name, sha256, format } of manifest.files) {
    const data = await readFile('../../fixtures/data/' + name);
    samples.push({ name, source: { id: name, revision: 1, sha256, format }, data: data.toString('base64') });
  }
  await writeFile(join(host, 'samples.js'), 'export const samples = ' + JSON.stringify(samples) +
    '.map(s => ({ ...s, bytes: Uint8Array.fromBase64(s.data) }))');
  for (const file of ['host.html', 'host.mjs']) await copyFile('test/' + file, join(host, file));
  await build({ absWorkingDir: host, entryPoints: ['host.mjs'], bundle: true, outfile: 'host.js', platform: 'browser' });
  if (evidence) {
    await mkdir(evidence, { recursive: true });
    for (const file of ['host.html', 'host.js']) await copyFile(join(host, file), join(evidence, file));
  }
}

async function test(browser) {
  const viewport = { width: 1440, height: 860 };
  const page = await browser.newPage({ viewport, offline: true,
    recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.log('page error', e.message); });
  page.on('request', request => assert.ok(request.url().startsWith('file:')));
  await page.addInitScript(() => {
    window.contexts = new Set();
    window.workerCount = 0;
    window.urls = new Set();
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    URL.createObjectURL = blob => {
      const url = create(blob);
      urls.add(url);
      return url;
    };
    URL.revokeObjectURL = url => { urls.delete(url); revoke(url); };
    window.Worker = class extends Worker {
      constructor(...args) { super(...args); window.workerCount++; }
      terminate() { super.terminate(); window.workerCount--; }
    };
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (window.block && type.includes('webgl')) return null;
      const context = get.call(this, type, ...args);
      if (context && type.includes('webgl')) window.contexts.add(context);
      return context;
    };
  });
  const current = () => page.evaluate(() => demo.events.at(-1));
  const wait = async () => {
    await page.waitForFunction(() => demo.events.at(-1).type !== 'loading');
    const event = await current();
    console.log(event.type, event.source.id, event.atomCount ?? event.code, event.record);
    return event;
  };
  const shot = async name => {
    if (evidence) await page.screenshot({ path: join(evidence, name + '.png') });
  };
  await page.goto(pathToFileURL(join(host, 'host.html')).href);
  const first = await wait();
  assert.equal(first.atomCount, 2396);
  await shot('initial');
  const canvas = page.locator('#view canvas');
  const frame = page.locator('#view [tabindex="0"]').first();
  await frame.focus();
  for (const key of ['ArrowLeft', 'Shift+ArrowUp', '-', 'Home']) {
    const before = await canvas.screenshot();
    await page.keyboard.press(key);
    await page.waitForTimeout(250);
    assert.ok(!before.equals(await canvas.screenshot()), key);
  }
  await page.click('#action');
  const delay = index => page.evaluate(i => {
    const read = demo.ports.read;
    demo.ports.read = (source, signal) => new Promise(resolve => {
      window.finish = () => resolve(read(source));
      window.pending = signal;
    });
    demo.load(demo.samples[i]);
    demo.ports.read = read;
  }, index);
  await delay(1);
  await page.click('button:text-is("1AKE.cif")');
  const next = await wait();
  assert.equal(next.atomCount, 3816);
  assert.ok(await page.evaluate(() => { finish(); return pending.aborted; }));
  await page.waitForTimeout(250);
  assert.deepEqual(await current(), next);
  await shot('switch');
  await delay(0);
  await page.click('#action');
  assert.ok(await page.evaluate(() => { finish(); return pending.aborted; }));
  assert.equal(await page.textContent('[role=status]'), '已取消');
  assert.equal(await canvas.count(), 0);
  await page.click('button:text-is("1HHO.pdb")');
  assert.equal((await wait()).atomCount, 2396);
  await page.evaluate(() => { window.block = true; });
  await page.click('button:text-is("1HHO.cif")');
  assert.equal((await wait()).code, 'WEBGL_UNAVAILABLE');
  await shot('rejected');
  await page.evaluate(() => { window.block = false; });
  await page.click('#action');
  assert.deepEqual(await wait(), first);
  await shot('recovery');
  await delay(2);
  await page.click('#mount');
  assert.ok(await page.evaluate(() => { finish(); return pending.aborted; }));
  await page.waitForFunction(() => [...contexts].every(gl => gl.isContextLost()));
  assert.equal(await canvas.count(), 0);
  await page.click('#mount');
  assert.equal((await wait()).atomCount, 3816);
  await page.click('#mount');
  await page.waitForFunction(() => [...contexts].every(gl => gl.isContextLost()));
  const log = await page.evaluate(() => ({
    events: demo.events, released: contexts.size, workerCount, activeUrls: urls.size,
  }));
  console.log('Released contexts', log.released);
  assert.equal(log.activeUrls, 0);
  assert.equal(log.workerCount, 0);
  assert.ok(log.released >= 5);
  assert.deepEqual(errors, []);
  if (evidence) await writeFile(join(evidence, 'events.json'), JSON.stringify(log, null, 2));
  await page.close();
}

try {
  await install();
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try { await test(browser); }
  finally { await browser.close(); }
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
