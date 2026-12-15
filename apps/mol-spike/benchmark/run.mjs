import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { readFileSync, appendFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { cpus, freemem, totalmem, release } from 'node:os';
import assert from 'node:assert/strict';
import workloads from './workloads.json' with { type: 'json' };

const [, , directory, output, rounds = '20'] = process.argv;
if (!directory) throw Error('Pass a directory containing 1BMF.cif and 1AON.cif');
const { outputFiles } = await build({
  entryPoints: [join(import.meta.dirname, 'page.ts')], bundle: true, format: 'esm', minify: true, write: false,
});
const routes = new Map([
  ['/', ['text/html', readFileSync(new URL('index.html', import.meta.url))]],
  ['/page.js', ['text/javascript', outputFiles[0].contents]],
]);
for (const [id, { sha256 }] of Object.entries(workloads.inputs)) {
  const data = readFileSync(join(directory, id + '.cif'));
  assert.equal(createHash('sha256').update(data).digest('hex'), sha256);
  routes.set('/' + id + '.cif', ['text/plain', data]);
}
const server = createServer((request, response) => {
  const route = routes.get(request.url.split('?')[0]);
  if (!route) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': route[0], 'Cache-Control': 'max-age=3600' }).end(route[1]);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
console.log(base);

async function interact(page, row) {
  await page.waitForTimeout(350);
  row.clicked = await page.evaluate(() => window.bench.prepareClick());
  const [x, y] = row.clicked.point;
  await page.mouse.click(x, y);
  await page.waitForFunction(() => window.feedback, undefined, { timeout: 4000 });
  row.feedbackMs = await page.evaluate(() => window.feedback);
  await page.waitForTimeout(400);
  await page.evaluate(() => window.bench.start());
  await page.mouse.down();
  await page.mouse.move(x + 160, y + 80, { steps: 30 });
  await page.mouse.up();
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(300);
  const frames = await page.evaluate(() => window.bench.stop());
  row.frames = frames.slice(1).map((time, i) => time - frames[i]);
  assert.ok(row.frames.length > 1, 'No drawn motion');
  Object.assign(row, await page.evaluate(() => window.bench.surface()));
}

async function measure() {
  const args = ['--use-angle=d3d11', '--force-high-performance-gpu', '--enable-precise-memory-info'];
  const browser = await chromium.launch({ channel: 'chrome', args });
  try {
    const environment = { chrome: browser.version(), args, node: process.version, os: release(), cpu: cpus()[0].model, ram: totalmem() };
    writeFileSync(output, JSON.stringify(environment) + '\n', { flag: 'wx' });
    for (const tier of Object.keys(workloads.tiers)) {
      for (let round = 1; round <= Number(rounds); round++) {
        const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
        const errors = [];
        let coldTarget;
        page.on('pageerror', error => errors.push(error.message));
        for (const cache of ['cold', 'warm']) {
          const row = { tier, round, cache, errors, machinePeak: totalmem() - freemem() };
          const sampling = setInterval(() => { row.machinePeak = Math.max(row.machinePeak, totalmem() - freemem()); }, 100);
          try {
            errors.length = 0;
            await page.goto(base + '/?' + tier);
            await page.waitForFunction(() => window.bench || window.failure);
            Object.assign(row, await page.evaluate(() => {
              if (window.failure) throw Error(window.failure);
              return window.bench.result;
            }));
            assert.equal(row.transfers.length, new Set(workloads.tiers[tier]).size);
            assert.ok(row.transfers.every(size => cache === 'warm' ? size === 0 : size > 0), 'Cache mismatch');
            if (cache === 'cold') coldTarget = row.target;
            else {
              row.resolved = await page.evaluate(({ slot, record }) => window.bench.resolve(slot, record), coldTarget);
              assert.equal(row.resolved, coldTarget.source);
            }
            if (cache === 'warm' && round <= 3) await interact(page, row);
            row.disposed = await page.evaluate(() => window.bench.dispose());
            assert.equal(row.disposed, true);
            assert.equal(errors.length, 0);
          } catch (error) {
            row.failure = error.message;
            process.exitCode = 1;
          } finally {
            clearInterval(sampling);
            appendFileSync(output, JSON.stringify(row) + '\n');
            console.log(tier, round, cache, row.count, row.interactiveMs, row.feedbackMs, row.failure ?? 'OK');
          }
        }
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
if (output) await measure().finally(() => server.close());
