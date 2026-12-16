import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createCore } from '../../packages/core/dist/index.js';
import { seedRevision } from '../../packages/core/test/seed-revision.mjs';
import { mountService } from '@open-ai4s/server';
import { startStudio } from './server.mjs';

const evidence = process.argv[2];
if (evidence) await mkdir(evidence, { recursive: true });
const root = await mkdtemp(join(tmpdir(), 'studio-review-'));
const workspace = join(root, 'workspace');
const discoveryDir = join(root, 'discovery');
const alice = { actorId: 'Alice', actorType: 'human', can: () => true };
const bob = { ...alice, actorId: 'Bob' };
const agent = { actorId: 'Assistant', actorType: 'agent', hostId: 'ReviewHost', sessionId: 'Run1',
  can: permission => !['artifact:write','candidate:review'].includes(permission) };
const target = { targetHostId: agent.hostId, targetSessionId: agent.sessionId };
const actors = new AsyncLocalStorage();
let user = alice;
const open = () => createCore({ workspace, currentIdentity: () => actors.getStore() ?? user });
let core = await open();
const key = idempotencyKey => ({ idempotencyKey });
const { projectId } = core.projects.create({ name: '审阅示例' }, key('demo'));
const browser = await chromium.launch({ channel: 'chrome' });
const viewport = { width: 1440, height: 900 };
const page = await browser.newPage({ viewport, recordVideo: evidence ? { dir: evidence, size: viewport } : undefined });
const errors = [];
page.setDefaultTimeout(10000);
page.on('pageerror', error => errors.push(error.message));
page.on('dialog', dialog => dialog.accept());
const inbox = new Map();
let studio;
let service;
const dispatch = () => actors.run(agent, () => core.deliveries.connect({ projectId, ...target,
  lookupIdentity: id => id === agent.actorId ? agent : alice, state: () => 'online',
  hasReceived: id => inbox.has(id), receive: value => inbox.set(value.delivery.deliveryId, value),
}));
async function enter(readOnly = false) {
  service = await mountService({ core, discoveryDir });
  studio = await startStudio({ workspace, discoveryDir, readOnly, targets: [target] });
  await page.goto(studio.url);
  await page.waitForSelector('.stage[data-ready=true]');
}
async function leave() {
  await page.goto('about:blank');
  await studio.close();
  studio = undefined;
  await service.close();
}
const shot = async name => {
  if (evidence) {
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(evidence, name + '.png') });
  }
};
async function send(message, scope) {
  await page.click('#inspect-tab');
  await page.locator('#ask-agent').press('Enter');
  await page.selectOption('#intent', 'edit');
  if (scope) await page.selectOption('#edit-scope', scope.id);
  await page.fill('#question', message);
  await page.click('#send-agent');
  await page.locator('.delivery').filter({ hasText: message }).waitFor();
  return core.comments.list({ projectId }).deliveries.at(-1);
}
function propose(delivery, change, id) {
  assert.deepEqual(inbox.get(delivery.deliveryId).delivery.selectionSnapshot, delivery.selectionSnapshot);
  return actors.run(agent, () => {
    const ref = { projectId, deliveryId: delivery.deliveryId };
    core.deliveries.acknowledge(ref, key(id));
    core.comments.reply({ ...ref, message: '已核对原始选区' }, key(id));
    const { draft } = core.drafts.create({ ...ref, change }, key(id));
    return core.drafts.submit({ projectId, draftId: draft.draftId, expectedRevision: draft.revision,
      digest: draft.digest }, key(id)).candidate;
  });
}
const row = candidate => page.locator('[data-candidate="' + candidate.candidateId + '"]');
const create = { action: 'create', kind: 'annotation', name: '新标注', label: '配体', text: '核对原始位置' };
const review = async candidate => {
  await page.click('#review-tab');
  await row(candidate).waitFor();
};
async function run() {
  const bytes = await readFile('../../examples/fixtures/data/1HHO.cif');
  const upload = core.uploads.stage({ projectId, bytes });
  const result = await core.operations.invoke('structure.import', { ...upload, projectId, name: '1HHO', format: 'mmCIF' }, key('import'));
  const ref = result.receipt.resultRefs[0];
  await core.close();
  for (const revision of [2,3]) await seedRevision(workspace, projectId, ref, revision);
  core = await open();
  await enter();
  await send('取消这次请求');
  await page.getByText('取消投递').click();
  await page.locator('.delivery').filter({ hasText: '已取消' }).waitFor();
  const request = await send('检查原选区 A');
  await shot('pending');
  await page.locator('.branches button').filter({ hasText: 'HEM 147' }).click();
  dispatch();
  const accepted = propose(request, create, 'create');
  assert.equal(accepted.baseline.revision, 3);
  assert.equal(accepted.anchor.objectIds.length, 43);
  await page.click('#review-refresh');
  await page.locator('.delivery').filter({ hasText: '原会话已确认' }).waitFor();
  await shot('acknowledged');
  await leave();
  await core.close();
  await seedRevision(workspace, projectId, ref, 4);
  core = await open();
  dispatch();
  await enter();
  await review(accepted);
  await row(accepted).getByText('当前 v4').waitFor();
  await shot('v3-v4');
  await row(accepted).locator('.locate').click();
  await page.locator('.caption').filter({ hasText: 'v3' }).waitFor();
  await page.waitForSelector('.stage[data-ready=true]');
  await row(accepted).locator('.accept').click();
  await row(accepted).getByText('已采纳', { exact: false }).waitFor();
  await shot('accepted');
  const acceptedDoc = core.deliveries.get({ projectId, deliveryId: request.deliveryId }).candidates[0];
  const note = acceptedDoc.decision.resultRef;
  assert.deepEqual(core.artifacts.get({ projectId, ref: note }).payload.anchor, accepted.anchor);
  await row(accepted).getByText('归档审阅记录').click();
  await page.locator('.review-receipt').filter({ hasText: 'record.archive' }).waitFor();
  const next = await send('核对文字修改', note);
  const update = propose(next, { action: 'update', kind: 'annotation', target: note, text: '拟修改的文字' }, 'update');
  await review(update);
  core.annotations.update({ projectId, id: note.id, expectedRevision: note.revision, text: '其他编辑者已更新' }, key('edit'));
  await row(update).locator('.accept').click();
  await page.locator('.review-warning').filter({ hasText: '版本冲突' }).waitFor();
  await row(update).getByText('当前 v2', { exact: false }).waitFor();
  await shot('conflict');
  await row(update).locator('.reason').fill('当前内容已修改');
  await row(update).locator('.reject').click();
  await row(update).locator('.decision').filter({ hasText: '已拒绝' }).waitFor();
  await shot('rejected');
  const race = propose(await send('并发审阅'), create, 'race');
  await review(race);
  await page.context().setOffline(true);
  await page.click('#review-refresh');
  await page.locator('.review-warning').filter({ hasText: '连接中断' }).waitFor();
  await shot('offline');
  await page.context().setOffline(false);
  actors.run(bob, () => core.candidates.reject({ projectId, candidateId: race.candidateId, digest: race.digest, reason: '暂不采纳' }, key('bob')));
  await row(race).locator('.accept').click();
  await row(race).locator('.decision').filter({ hasText: 'Bob' }).waitFor();
  await shot('race');
  const pending = propose(await send('只读检查'), create, 'pending');
  await leave();
  for (const identity of [alice, agent]) {
    user = identity;
    await enter(identity === alice);
    await review(pending);
    assert.equal(await page.locator('.accept,.reject').count(), 0);
    await shot(identity === alice ? 'read-only' : 'agent');
    await leave();
  }
  user = alice;
  const events = core.events.read({ projectId, after: 0 }).events;
  assert.equal(events.filter(e => e.operationId === 'candidate.accept').length, 1);
  assert.equal(events.filter(e => e.operationId === 'candidate.reject').length, 2);
  assert.deepEqual(errors, []);
  console.log('A v3 after v4, cancel, acknowledge, acceptance, archive, stale, rejection, race, offline and role checks passed');
  if (evidence) await writeFile(join(evidence, 'checks.json'), JSON.stringify({ events, acceptedDoc, update, race, pending }));
}
try { await run(); }
catch (error) {
  await shot('failure');
  console.log((await page.locator('.right').innerText({ timeout: 500 }).catch(() => '')).slice(0, 450));
  throw error;
} finally {
  await page.close(); await browser.close();
  await studio?.close(); await core.close();
  await rm(root, { recursive: true, force: true });
}
