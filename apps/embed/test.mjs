import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { install } from './install.mjs';

const evidence = process.argv[2];
const root = await mkdtemp(join(tmpdir(), 'ai4s-embed-'));
const workspace = join(root, 'workspace');
const discoveryDir = join(root, 'discovery');
const installed = path => join(root, 'service/node_modules/@open-ai4s', path);
let writable = true;

async function exercise(browser, service, sdk) {
  const { url, workspaceId, token, expiresAt } = service;
  const connection = { url, workspaceId, token, expiresAt };
  const projects = [];
  const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
  for (const name of ['A', 'B']) {
    const { projectId } = await sdk.projects.create({ name }, { idempotencyKey: name });
    const { uploadId } = await sdk.uploads.stage({ projectId, bytes });
    const result = await sdk.operations.invoke('structure.import', {
      projectId, name: '1HHO', uploadId, format: 'mmCIF',
    }, { idempotencyKey: 'import' });
    projects.push({ projectId, ref: result.receipt.resultRefs[0] });
  }
  const [a, b] = projects;
  const viewport = { width: 1440, height: 900 };
  const errors = [];
  async function host(kind) {
    const page = await browser.newPage({ viewport, recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
    page.on('pageerror', error => { errors.push(error.message); console.log(error.message); });
    for (const file of ['index.html', 'bundle.js']) {
      await page.route(url + '/' + file, route => route.fulfill({ path: join(root, kind, file) }));
    }
    return page;
  }
  const dom = await host('dom');
  const react = await host('react');
  await dom.exposeFunction('authorizedResource', async i => {
    const { projectId, ref } = projects[i];
    const { assets, payload } = await sdk.artifacts.get({ projectId, ref });
    const { instance, parserVersion, format } = payload;
    const data = await sdk.assets.read({ projectId, assetId: assets[1].assetId });
    const { atoms } = JSON.parse(Buffer.from(data));
    const heme = atoms.filter(a => a.authAsymId === 'A' && a.authSeqId === '143').map(a => a.objectId);
    return { projectId, source: { ...ref, format, parserVersion, modelId: instance.modelId, sha256: instance.sha256 }, instance, parserVersion, heme,
      base64: Buffer.from(await sdk.assets.read({ projectId, assetId: assets[0].assetId })).toString('base64') };
  });
  let hold;
  await dom.exposeFunction('resolveSelection', async (i, anchor) => {
    const result = await sdk.selections.resolve({ projectId: projects[i].projectId, anchor });
    if (hold) { hold.started.resolve(); await hold.done.promise; }
    return result.anchor;
  });
  await dom.exposeFunction('readHistory', async i => {
    const { projectId } = projects[i];
    const { refs } = await sdk.artifacts.list({ projectId, kind: 'annotation' });
    return Promise.all(refs.map(ref => sdk.artifacts.get({ projectId, ref })));
  });
  await react.exposeFunction('authorizedProject', i => ({ connection, ...projects[i] }));
  const ready = (page, project) => page.locator('main[data-project="' + project.projectId + '"]').waitFor({ timeout: 20000 });
  const shot = async (page, name) => {
    if (evidence) {
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(evidence, name + '.png') });
    }
  };
  await dom.goto(url + '/index.html');
  await ready(dom, a);
  assert.equal(await dom.locator('form').count(), 0);
  await dom.click('#heme');
  await dom.locator('#selection').filter({ hasText: '43' }).waitFor();
  const object = await dom.textContent('code');
  await shot(dom, 'read-only');
  await react.goto(url + '/index.html');
  await ready(react, a);
  await react.locator('#heme').press('Enter');
  await react.locator('code').filter({ hasText: object }).waitFor();
  const text = '血红素 · 同一固定版本';
  await react.fill('input', text);
  await react.press('input', 'Enter');
  await react.locator('output[data-receipt]').waitFor();
  const { id, receipt } = await react.locator('output').evaluate(el => ({ ...el.dataset }));
  await shot(react, 'saved');
  const fixed = { projectId: a.projectId, ref: { id, revision: 1 } };
  const input = join(root, 'query.json');
  await writeFile(input, JSON.stringify(fixed));
  const { stdout } = await promisify(execFile)(process.execPath, [installed('cli/dist/main.js'),
    'operation', 'call', 'artifact.get', '--workspace', workspace, '--discovery-dir', discoveryDir, '--input', input, '--json']);
  const cli = JSON.parse(stdout).output;
  assert.deepEqual(cli, await sdk.artifacts.get(fixed));
  assert.equal(cli.payload.text, text);
  assert.ok(cli.payload.anchor.objectIds.includes(object));
  const events = await sdk.events.read({ projectId: a.projectId, after: 0 });
  assert.equal(events.events.at(-1).receiptId, receipt);
  console.log('React receipt', receipt, 'CLI', fixed.ref, cli.payload.anchor.objectIds.length, 'positions');
  await dom.click('#refresh');
  await dom.locator('#notes button').filter({ hasText: text }).click();
  assert.equal(await dom.textContent('code'), object);
  writable = false;
  await react.fill('input', '未提交的修改');
  await react.press('input', 'Enter');
  await react.locator('output').filter({ hasText: '撤回' }).waitFor();
  assert.equal(await react.inputValue('input'), '未提交的修改');
  await react.click('#refresh');
  assert.deepEqual(await sdk.artifacts.get(fixed), cli);
  assert.deepEqual(await sdk.events.read({ projectId: a.projectId, after: 0 }), events);
  await shot(react, 'revoked');
  writable = true;
  await react.press('input', 'Enter');
  await react.locator('output[data-receipt]').waitFor();
  assert.notEqual(await react.locator('output').getAttribute('data-receipt'), receipt);
  await react.locator('#notes button').filter({ hasText: '未提交的修改' }).waitFor();
  assert.equal((await sdk.artifacts.list({ projectId: a.projectId, kind: 'annotation' })).refs.length, 2);
  await shot(react, 'retry');
  hold = { started: Promise.withResolvers(), done: Promise.withResolvers() };
  await dom.click('#heme');
  await hold.started.promise;
  await dom.selectOption('select', { index: 1 });
  await ready(dom, b);
  hold.done.resolve();
  await dom.waitForTimeout(200);
  assert.equal(await dom.textContent('code'), '');
  assert.equal(await dom.locator('#notes button').count(), 0);
  await shot(dom, 'switched');
  await dom.click('#unmount');
  assert.equal(await dom.locator('canvas').count(), 0);
  assert.equal(await react.locator('canvas').count(), 1);
  await react.click('#unmount');
  assert.equal(await react.locator('canvas').count(), 0);
  assert.deepEqual(errors, []);
  if (evidence) await writeFile(join(evidence, 'checks.json'), JSON.stringify({ fixed, receipt, cli, events }));
  console.log('Revocation retained history, delayed result isolated, both hosts unmounted');
  await dom.close();
  await react.close();
  if (evidence) {
    await dom.video().saveAs(join(evidence, 'dom.webm'));
    await react.video().saveAs(join(evidence, 'react.webm'));
  }
}

try {
  if (evidence) await mkdir(evidence, { recursive: true });
  await install(root, evidence);
  const { startService } = await import(pathToFileURL(installed('server/dist/index.js')));
  const { connect } = await import(pathToFileURL(installed('sdk/dist/index.js')));
  const service = await startService({ workspace, discoveryDir,
    currentIdentity: () => ({ actorId: 'researcher', can: permission => writable || permission !== 'artifact:write' }) });
  try {
    const sdk = await connect(service);
    const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
    try { await exercise(browser, service, sdk); }
    finally { await browser.close(); await sdk.close(); }
  } finally { await service.close(); }
} finally { await rm(root, { force: true, recursive: true, maxRetries: 3 }); }
