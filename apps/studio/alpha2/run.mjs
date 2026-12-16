import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createCore } from '../../../packages/core/dist/index.js';
import { mountService } from '@open-ai4s/server';
import { startStudio } from '../server.mjs';
import { openSession } from './claude.mjs';
import { openCodex } from './codex.mjs';
import { monitor } from './monitor.mjs';
import { openViews } from './bridge.mjs';

if (!process.argv[2]) throw Error('Provide a new evidence directory.');
const dir = resolve(process.argv[2]);
await mkdir(dir);
const manual = process.argv.includes('--manual');
const root = await mkdtemp(join(tmpdir(), 'ai4s-alpha2-'));
const cwd = join(root, 'receiver');
await mkdir(cwd);
const workspace = join(root, 'workspace');
const discoveryDir = join(root, 'discovery');
const cli = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const sessionId = randomUUID();
const codex = process.argv.includes('--codex-receiver');
const receiverModel = process.argv.find(arg => arg.startsWith('--receiver-model='))?.split('=')[1];
if (codex && !receiverModel) throw Error('Identify the active Codex runtime using --receiver-model=MODEL');
const hostId = codex ? 'Codex runtime' : 'Claude Code';
const human = { actorId: manual ? 'local-reviewer' : 'review-automation', actorType: 'human', can: () => true };
const permissions = ['operation:read', 'project:read', 'artifact:read', 'comment:read', 'comment:reply',
  'delivery:receive', 'delivery:read', 'delivery:acknowledge', 'draft:write', 'draft:submit', 'viewer:snapshot'];
let projectId;
let granted = true;
const agent = { actorId: codex ? 'codex-runtime' : 'claude-code', actorType: 'agent', hostId, sessionId,
  can: (permission, id) => granted && id === projectId && permissions.includes(permission) };
const target = { targetHostId: hostId, targetSessionId: sessionId };
let identity = human;
const open = () => createCore({ workspace, currentIdentity: () => identity });
let core = await open();
const browser = await chromium.launch({ channel: 'chrome', headless: !manual });
const record = async (width, height) => browser.newPage({ viewport: { width, height }, recordVideo: { dir, size: { width, height } } });
const page = await record(1440, 900);
const terminal = await record(480, 900);
const screen = await monitor(terminal, dir, cwd, manual, hostId);
const { log } = screen;
page.setDefaultTimeout(15000);
page.on('dialog', dialog => dialog.accept());
const key = idempotencyKey => ({ idempotencyKey });
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const inbox = new Map();
const decisions = [];
let studio, server, session;
const pause = () => page.waitForTimeout(850);
async function showStudio() {
  identity = human;
  server = await mountService({ core, discoveryDir });
  studio = await startStudio({ workspace, discoveryDir, targets: [target] });
  await page.goto(studio.url);
  await page.waitForSelector('.stage[data-ready=true]');
  await page.waitForSelector('.object strong:text("HEM 143")');
  await pause();
}

async function send(message) {
  await page.click('#inspect-tab');
  await page.locator('#ask-agent').press('Enter');
  await page.selectOption('#intent', 'edit');
  await page.fill('#question', message);
  await pause();
  await page.click('#send-agent');
  await page.locator('#send-agent').waitFor({ state: 'hidden' });
  await page.locator('.delivery').filter({ hasText: message }).waitFor();
  const item = core.comments.list({ projectId }).deliveries.at(-1);
  assert.equal(item.status, 'pending');
  log('离线 · 已冻结 A', item.deliveryId);
  await pause();
  return item;
}

async function handoff(item, scene, views, iteration) {
  const { deliveryId, selectionSnapshot: { anchor } } = item;
  const expected = hash(anchor.objectIds);
  await page.click('#inspect-tab');
  await page.locator('.branches button').filter({ hasText: 'HEM 147' }).click();
  await page.waitForSelector('.object strong:text("HEM 147")');
  await pause();
  log('改选 B · HEM 147', '关闭原 Studio 页面');
  await page.goto('about:blank');
  await studio.close(); studio = undefined;
  await server.close(); server = undefined;
  await core.close();
  identity = agent;
  core = await open();
  const capture = await views();
  const viewerId = 'agent-view';
  const detach = core.viewer.attach({ actorId: agent.actorId, viewerId, projectId, scene, capture });
  const endpoint = { projectId, ...target, state: () => 'online', lookupIdentity: id => id === agent.actorId ? agent : human,
    hasReceived: id => inbox.has(id), receive(envelope) {
      const id = envelope.delivery.deliveryId;
      assert.ok(!inbox.has(id));
      inbox.set(id, envelope);
      if (iteration === 1) throw Error('Injected lost notification confirmation after durable handoff');
    } };
  core.deliveries.connect(endpoint);
  const disconnect = core.deliveries.connect(endpoint);
  assert.equal(inbox.size, iteration);
  assert.deepEqual(inbox.get(deliveryId).delivery.selectionSnapshot, item.selectionSnapshot);
  log('原会话收件 · ' + inbox.size, iteration === 1 ? '故障注入 · 确认丢失后按 ID 对账' : deliveryId);
  const ref = { projectId, deliveryId };
  granted = false;
  assert.throws(() => core.deliveries.get(ref), { code: 'PERMISSION_DENIED' });
  granted = true;
  log('撤权检查', 'PERMISSION_DENIED · 已重新授权');
  server = await mountService({ core, discoveryDir });
  await writeFile(join(cwd, 'request.json'), JSON.stringify({ cli, workspace, discoveryDir, ...ref, sessionId, hostId, expected, scene, viewerId }));
  const turn = await session.ask('New CC0 1HHO display handoff ' + iteration + '. Follow the scientific-artifacts skill. Use observe now, then propose once. Return the exact candidate ID.');
  screen.poll();
  assert.deepEqual(turn.tools, codex ? ['observe', 'propose'] : ['mcp__studio__observe', 'mcp__studio__propose']);
  assert.throws(() => core.candidates.accept({ projectId, candidateId: 'test', digest: '0'.repeat(64) }, key('deny')),
    { code: 'PERMISSION_DENIED' });
  detach(); disconnect();
  await assert.rejects(async () => core.viewer.snapshot({ projectId, viewerId }), { code: 'VIEWER_UNAVAILABLE' });
  await server.close(); server = undefined;
  identity = human;
  const { delivery, candidates } = core.deliveries.get(ref);
  assert.equal(delivery.status, 'acknowledged');
  assert.equal(candidates.length, 1);
  const [proposal] = candidates;
  assert.equal(proposal.authorId, agent.actorId);
  assert.deepEqual(proposal.anchor, anchor);
  assert.ok(turn.result.includes(proposal.candidateId));
  const replies = core.comments.list({ projectId }).comments.filter(c => c.deliveryId === deliveryId);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].authorId, agent.actorId);
  log('会话确认 · 已提交候选', proposal.candidateId);
  await showStudio();
  await page.click('#comments-tab');
  await page.locator('[data-delivery="' + deliveryId + '"]').filter({ hasText: replies[0].message }).waitFor();
  await pause();
  return proposal;
}

async function review(candidate, action) {
  await page.click('#review-tab');
  const row = page.locator('[data-candidate="' + candidate.candidateId + '"]');
  await row.waitFor();
  await row.locator('.locate').click();
  await pause();
  if (manual) {
    console.log('Waiting for an in-place reviewer decision in Studio.');
    await page.bringToFront();
  } else {
    if (action === 'reject') await row.locator('.reason').fill('保留已有标注，避免重复。');
    await row.locator('.' + action).click();
  }
  await row.locator('.decision').waitFor({ timeout: manual ? 600000 : 15000 });
  const entry = core.deliveries.get({ projectId, deliveryId: candidate.deliveryId }).candidates[0];
  if (!manual) assert.equal(entry.decision.status, action === 'accept' ? 'accepted' : 'rejected');
  assert.equal(entry.decision.reviewerId, human.actorId);
  if (entry.decision.resultRef) assert.deepEqual(core.artifacts.get({ projectId, ref: entry.decision.resultRef }).payload.anchor, candidate.anchor);
  decisions.push(entry);
  log('Studio · ' + entry.decision.status, entry.decision.reviewerId);
  await pause();
  await row.getByText('归档审阅记录').click();
  await page.locator('.review-receipt').filter({ hasText: 'record.archive' }).waitFor();
  await pause();
}

async function run() {
  log('Alpha 2', { revision, mode: manual ? 'manual' : 'automation', participants: manual ? undefined : 0 });
  session = codex ? await openCodex(cwd, sessionId, log, dir, receiverModel) : await openSession(cwd, sessionId, log);
  const ready = await session.ask('Session setup only. No delivery yet. Use no tools and reply READY.');
  assert.equal(ready.tools.length, 0);
  ({ projectId } = core.projects.create({ name: '1HHO · CC0 审阅' }, key('project')));
  const bytes = await readFile(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434');
  const upload = core.uploads.stage({ projectId, bytes });
  const result = await core.operations.invoke('structure.import', { projectId, name: '1HHO', format: 'mmCIF', ...upload }, key('structure'));
  const [structure] = result.receipt.resultRefs;
  const doc = core.artifacts.get({ projectId, ref: structure });
  const { atoms } = JSON.parse(Buffer.from(core.store.readAsset(projectId, doc.assets[1].assetId)));
  const anchor = number => ({ kind: 'molecular-object', instance: doc.payload.instance, parserVersion: doc.payload.parserVersion,
    granularity: 'residue', objectIds: atoms.filter(a => a.authCompId === 'HEM' && a.authSeqId === number).map(a => a.objectId).sort() });
  const a = anchor('143');
  const b = anchor('147');
  assert.equal(a.objectIds.length, 43);
  assert.ok(!a.objectIds.some(id => b.objectIds.includes(id)));
  const scene = core.scenes.create({ projectId, name: '独立观察', scene: { structure, annotations: [], measurements: [], display: {} } }, key('scene')).ref;
  const views = await openViews(page, { projectId, structure, scene, bytes, anchor: a, other: b }, log);
  await showStudio();
  await send('取消演示 · 不投递');
  await page.getByText('取消投递').click();
  await page.locator('.delivery').filter({ hasText: '已取消' }).waitFor();
  for (const [index, action] of ['accept', 'reject'].entries()) {
    const message = index ? '请再次核对原始显示选区，提出另一份标注。' : '请核对当前显示选区的来源版本并提议标注。';
    const item = await send(message);
    assert.deepEqual(item.selectionSnapshot.anchor, a);
    const candidate = await handoff(item, scene, views, index + 1);
    await review(candidate, action);
  }
  assert.equal(core.artifacts.list({ projectId, kind: 'selection' }).refs.length, 0);
  const records = core.artifacts.list({ projectId, kind: 'research-record' }).refs.map(ref => core.artifacts.get({ projectId, ref }));
  assert.equal(records.length, 2);
  const events = core.events.read({ projectId, after: 0 }).events;
  const receipts = core.store.listReceipts(projectId);
  const history = core.comments.list({ projectId });
  assert.equal(inbox.size, 2);
  assert.equal(history.deliveries.filter(d => d.status === 'cancelled').length, 1);
  for (const id of ['delivery.delivered', 'delivery.acknowledge', 'comment.reply', 'draft.submit', 'record.archive']) {
    assert.equal(events.filter(event => event.operationId === id).length, 2, id);
  }
  await writeFile(join(dir, 'proof.json'), JSON.stringify({ revision, sessionId, hostId, permissions, projectId,
    decisions, history, events, receipts, archives: records.map(doc => doc.payload.review),
    mode: manual ? 'manual' : 'automation', participants: manual ? undefined : 0 }, null, 2));
  log('记录回读 · 2 次', '已保存选区 0 · 收件 ' + inbox.size);
  await page.waitForTimeout(1600);
}

try { await run(); }
finally {
  await session?.close();
  await screen.close();
  try {
    const mainPath = await page.video().path();
    const monitorPath = await terminal.video().path();
    await page.close();
    await terminal.close();
    await browser.close();
    await rename(mainPath, join(dir, 'studio.webm'));
    await rename(monitorPath, join(dir, codex ? 'codex.webm' : 'claude.webm'));
  } finally {
    await studio?.close();
    await server?.close();
    await core.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
}
