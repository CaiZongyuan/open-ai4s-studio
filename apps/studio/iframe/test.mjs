import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createCore } from '../../../packages/core/dist/index.js';
import { mountService } from '@open-ai4s/server';
import { startStudio } from '../server.mjs';

const evidence = process.argv[2];
if (evidence) await mkdir(evidence, { recursive: true });
const root = await mkdtemp(join(tmpdir(), 'editor-frame-'));
const workspace = join(root, 'data');
const discoveryDir = join(root, 'services');
const core = await createCore({ workspace, currentIdentity: () => ({ actorId: 'owner', actorType: 'human', can: () => true }) });
const workspaceId = core.workspace.inspect().workspaceId;
const service = await mountService({ core, discoveryDir });
const host = createServer(async (req, res) => {
  const js = req.url === '/host.js';
  const file = new URL(js ? 'host.js' : 'host.html', import.meta.url);
  res.writeHead(200, { 'content-type': js ? 'text/javascript' : 'text/html' }).end(await readFile(file));
});
host.listen(0, '127.0.0.1');
await once(host, 'listening');
const origin = 'http://127.0.0.1:' + host.address().port;
const studio = await startStudio({ workspace, discoveryDir, embedOrigin: origin,
  targets: [{ targetHostId: 'Study', targetSessionId: 'Review' }] });
const viewport = { width: 1440, height: 948 };
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport, recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
page.setDefaultTimeout(12000);
page.on('dialog', dialog => dialog.accept());
const errors = [];
page.on('pageerror', error => { console.error(error.message); errors.push(error.message); });
const frame = page.frameLocator('iframe');
const key = idempotencyKey => ({ idempotencyKey });
const shot = async name => {
  if (!evidence) return;
  await page.waitForTimeout(450);
  await page.screenshot({ path: join(evidence, name + '.png') });
};

async function fixture(name) {
  const { projectId } = core.projects.create({ name }, key(name));
  const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
  const staged = core.uploads.stage({ projectId, bytes });
  const { receipt } = await core.operations.invoke('structure.import', {
    projectId, ...staged, format: 'mmCIF', name: '1HHO.cif',
  }, key('input'));
  const [structure] = receipt.resultRefs;
  const { payload, assets } = core.artifacts.get({ projectId, ref: structure });
  const index = core.assets.read({ projectId, assetId: assets[1].assetId });
  const { atoms } = JSON.parse(Buffer.from(index.base64, 'base64'));
  const anchor = { instance: payload.instance, parserVersion: payload.parserVersion,
    objectIds: [atoms[0].objectId], kind: 'molecular-object', granularity: 'atom' };
  const selection = core.selections.save({ projectId, name: 'A', anchor }, key('a')).ref;
  const scene = core.scenes.create({ projectId, name: name + ' 场景', scene: {
    structure, annotations: [], measurements: [], display: {},
  } }, key('scene')).ref;
  return { projectId, scene, selection, structure, anchor };
}

async function enter(item, access, lifetime = 90000) {
  const { projectId, scene, structure } = item;
  const grant = await studio.frames.issue({ projectId, scene, workspaceId, access, expiresAt: Date.now() + lifetime });
  await page.evaluate(({ grant, url }) => window.switchTo(url, grant), { grant, url: studio.url });
  await page.waitForFunction(id => window.events.some(event => event.sessionId === id && event.type === 'ready'), grant.sessionId);
  const ready = await page.evaluate(() => window.events.at(-1));
  assert.equal(ready.type, 'ready');
  assert.deepEqual(ready.detail, { scene, structure });
  assert.equal(await frame.locator('.stage[data-ready=true] canvas').count(), 1);
  assert.equal(await frame.locator('[aria-label=项目] option').count(), 1);
  assert.equal(await frame.locator('body').evaluate(() => location.href), studio.url + '/');
  assert.match(await frame.locator('#access').innerText(), access === 'read' ? /只读/ : /可编辑/);
  console.log('Ready', access, projectId, scene, structure);
  return grant;
}

async function verify() {
  const first = await fixture('归档甲');
  const second = await fixture('归档乙');
  const untrusted = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<iframe src="' + studio.url + '"></iframe>');
  });
  untrusted.listen(0, '127.0.0.1');
  await once(untrusted, 'listening');
  try {
    const outside = await browser.newPage();
    await outside.goto('http://127.0.0.1:' + untrusted.address().port);
    assert.equal(await outside.frameLocator('iframe').locator('#root').count(), 0);
    await outside.close();
    console.log('Unlisted host origin rejected');
  } finally { await untrusted[Symbol.asyncDispose](); }
  await page.goto(origin);
  await page.waitForFunction(() => window.switchTo);
  const grant = await enter(first, 'edit');
  await page.evaluate(ref => window.editor.locate(ref), first.selection);
  await page.waitForFunction(() => window.events.at(-1)?.type === 'selection.changed');
  assert.deepEqual(await page.evaluate(() => window.events.at(-1).detail.anchor), first.anchor);
  await frame.getByRole('button', { name: '复位' }).click();
  await page.waitForTimeout(450);
  await shot('locate');
  await frame.locator('#annotate').click();
  await frame.locator('#title').fill('宿主标注');
  await frame.locator('#note').fill('固定引用复核');
  await frame.locator('#commit').click();
  await page.waitForFunction(() => events.some(e => e.type === 'revision.committed'));
  await frame.locator('#ask-agent').click();
  await frame.locator('#question').fill('请核对选区 A');
  await frame.locator('#send-agent').click();
  await page.waitForFunction(() => events.some(e => e.type === 'comment.created'));
  await shot('comment');
  await frame.getByRole('button', { name: '保存场景', exact: true }).click();
  await page.waitForFunction(() => events.some(e => e.detail.receipt?.operationId === 'scene.save'));
  const events = await page.evaluate(() => window.events);
  const receipts = core.store.listReceipts(first.projectId);
  for (const { detail } of events.filter(event => event.detail.receipt)) {
    const actual = receipts.find(item => item.receiptId === detail.receipt.receiptId);
    assert.deepEqual(detail.receipt, actual);
    if (detail.refs) assert.deepEqual(detail.refs, actual.resultRefs);
    if (detail.comment) assert.deepEqual(detail.comment.anchor, first.anchor);
    console.log('Host event', actual.operationId, actual.receiptId, actual.eventSequence);
  }
  assert.equal(events.filter(event => event.type === 'revision.committed').length, 2);
  await shot('saved');
  const { projectId, sessionId } = grant;
  const valid = { projectId, workspaceId, sessionId, type: 'selection.locate', ref: first.selection };
  const send = message => page.evaluate(({ message, url }) => document.querySelector('iframe').contentWindow.postMessage(message, url),
    { message, url: studio.url });
  for (const change of [{ type: 'run' }, { ref: {} }, { projectId: second.projectId }, { workspaceId: 'other' }, { extra: true }]) {
    await send({ ...valid, ...change });
  }
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => events.length), events.length);
  await page.setViewportSize({ width: 390, height: 844 });
  await shot('narrow');
  await page.setViewportSize(viewport);
  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route('**/call', async route => {
    if (route.request().postDataJSON().id === 'selection.get') {
      held.resolve();
      await release.promise;
    }
    await route.continue();
  });
  await page.evaluate(ref => window.editor.locate(ref), first.selection);
  await held.promise;
  const readGrant = await enter(second, 'read');
  release.resolve();
  await page.unrouteAll({ behavior: 'wait' });
  assert.equal(await frame.getByRole('button', { name: '保存场景' }).count(), 0);
  await send(valid);
  await page.waitForTimeout(250);
  const fresh = await page.evaluate(() => window.events.at(-1));
  assert.equal(fresh.type, 'ready');
  assert.equal(fresh.sessionId, readGrant.sessionId);
  assert.equal(await page.evaluate(() => window.events.length), events.length + 1);
  console.log('Switched project, stale requests and late events isolated');
  await shot('switched');
  studio.frames.revoke();
  await frame.getByText('编辑会话已结束').waitFor();
  console.log('Revocation removed editor');
  const before = await page.evaluate(() => window.events.length);
  const sessions = [];
  const track = request => { if (request.url() === studio.url + '/session') sessions.push(request.url()); };
  page.on('request', track);
  await page.route(studio.url + '/', async route => {
    await new Promise(resolve => setTimeout(resolve, 600));
    await route.continue();
  }, { times: 1 });
  const delayed = await studio.frames.issue({ workspaceId, projectId, expiresAt: Date.now() + 400 });
  await page.evaluate(({ grant, url }) => window.switchTo(url, grant), { grant: delayed, url: studio.url });
  await page.getByRole('status').filter({ hasText: '编辑会话已结束' }).waitFor();
  page.off('request', track);
  assert.equal(await page.locator('iframe').count(), 0);
  assert.equal(await page.evaluate(() => window.events.length), before);
  assert.deepEqual(sessions, []);
  console.log('Grant expired before load, no session opened');
  await shot('expired-before-load');
  await enter(first, 'read', 6000);
  await frame.getByText('编辑会话已结束').waitFor();
  console.log('Expired grant removed editor');
  await enter(first, 'read');
  await page.evaluate(() => window.editor.dispose());
  assert.equal(await page.locator('iframe').count(), 0);
  assert.deepEqual(errors, []);
  if (evidence) await writeFile(join(evidence, 'events.json'), JSON.stringify(await page.evaluate(() => window.events), null, 2));
}
try { await verify(); }
catch (error) {
  console.error(await frame.locator('body').innerText({ timeout: 1000 }).catch(() => 'no frame'));
  throw error;
} finally {
  await page.close(); await browser.close(); await studio.close(); await core.close(); await host[Symbol.asyncDispose]();
  await rm(root, { recursive: true, force: true });
}
