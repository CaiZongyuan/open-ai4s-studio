import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, release, tmpdir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { chromium } from 'playwright';
import plan from './plan.json' with { type: 'json' };
import { evaluate, version } from './host.mjs';
import { bytes, key, permissions, prepare } from './fixture.mjs';
import { openRoute } from './routes.mjs';
import { checksum, expected, evaluateRow } from './verify.mjs';

if (!process.argv[2]) throw Error('Provide a new output directory');
const dir = resolve(process.argv[2]);
const smoke = process.argv.includes('--smoke');
mkdirSync(dir);
const browser = await chromium.launch({ channel: 'chrome' });
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const host = version();
const write = (file, data) => writeFileSync(join(dir, file), JSON.stringify(data, null, 2));
write('environment.json', { revision, host, permissions, smoke, plan, chrome: browser.version(),
  cpu: cpus()[0].model, logicalProcessors: cpus().length, memory: totalmem(), platform: process.platform,
  release: release(), node: process.version, startedAt: new Date() });

async function trial(block, target, route) {
  const row = { block, target, route, host, session: randomUUID(), calls: [], responses: 0,
    researcher: null, reviewMs: null, manualActions: null, billedUsd: null, startedAt: new Date() };
  const root = mkdtempSync(join(tmpdir(), 'display-benchmark-'));
  const cwd = join(root, 'agent');
  mkdirSync(cwd);
  const id = block + '-' + route;
  let fixture, tool, started, packet;
  try {
    fixture = await prepare(root, row);
    const { core, projectId, structure, context, views } = fixture;
    const oracle = expected(bytes, target, structure);
    row.structure = structure;
    row.projectId = projectId;
    tool = await openRoute(browser, fixture, row, dir);
    const elapsed = () => Math.round(performance.now() - started);
    async function handle(action, args) {
      if (action === 'read' && row.calls.length === 1) {
        const begin = elapsed();
        const picked = await tool.read(args.target);
        row.handoffMs = elapsed();
        row.readMs = row.handoffMs - begin;
        row.ids = picked.objectIds;
        row.points = picked.points;
        row.instance = picked.instance;
        row.identity = args.target === target && equal(row.ids, oracle.ids) && equal(picked.instance.structure, structure) &&
          picked.instance.sha256 === plan.sha256 && picked.instance.unit === plan.unit && picked.instance.instanceId === plan.scope;
        row.coordinates = equal(picked.points, oracle.points);
        packet = { target: args.target, source: plan.archive, revision: picked.instance.structure.revision,
          instance: picked.instance.instanceId, unit: picked.instance.unit, count: row.ids.length,
          digest: checksum(JSON.stringify(row.ids)), gap: fixture.gap,
          evidence: 'wwPDB 1HHO v2.3 resolution 2.1 angstrom', limitation: 'entry-wide value only' };
        row.packet = packet;
        return packet;
      }
      if (action !== 'submit' || !packet || !row.identity || !row.coordinates) throw Error('INVALID_HANDOFF');
      const { annotation, ...answer } = args;
      row.answer = answer;
      if (!annotation || annotation.length > 300) throw Error('INVALID_NOTE');
      row.annotation = annotation;
      row.report = equal(answer, packet) && annotation.includes(String(packet.count)) && annotation.includes(String(packet.revision));
      const change = { kind: 'annotation', action: 'create', text: annotation, name: 'Display', label: 'Scope' };
      const { draft } = core.drafts.create({ ...context, change }, key('draft'));
      const { output, receipt } = core.operations.invoke('draft.submit', { projectId, draftId: draft.draftId,
        expectedRevision: draft.revision, digest: draft.digest }, key('submit'));
      row.candidateId = output.candidate.candidateId;
      row.receiptId = receipt.receiptId;
      row.submitted = output.candidate.status === 'submitted' && equal(output.candidate.anchor.objectIds, oracle.ids);
      row.submittedMs = elapsed();
      return { candidateId: row.candidateId };
    }
    started = performance.now();
    if (smoke) {
      row.calls.push('read');
      const sample = await handle('read', { target });
      if (!row.identity || !row.coordinates || sample.gap !== 'missing') throw Error('INSTRUMENT_FAILURE');
    } else await evaluate(cwd, row, handle);
    row.elapsedMs = elapsed();
    try { core.annotations.create({ projectId, name: 'Denied', label: 'test', text: 'test', anchor: views[target].anchor }, key('denied')); }
    catch (error) { row.denied = error.code === 'PERMISSION_DENIED'; }
    const video = await tool.close();
    tool = undefined;
    renameSync(video, join(dir, id + '.webm'));
    const recovered = await fixture.recover();
    row.recovered = equal(recovered.ids, oracle.ids) && equal(recovered.scene.selection, views[target].selection) &&
      equal(recovered.scene.structure, structure) && recovered.scene.display.representation === 'cartoon' &&
      recovered.source === plan.sha256 && recovered.candidate === row.candidateId;
  } catch (error) {
    row.error = error.code ?? String(error.message).split('\n')[0].slice(0, 100);
    if (started && !row.elapsedMs) row.elapsedMs = Math.round(performance.now() - started);
  } finally {
    if (tool) await tool.close();
    await fixture?.stop();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
  Object.assign(row, evaluateRow(row));
  appendFileSync(join(dir, 'raw.jsonl'), JSON.stringify(row) + '\n');
  console.log(id, smoke ? 'instrument check' : 'recorded', row.error ?? 'OK', row.handoffMs, row.elapsedMs,
    row.identity, row.coordinates, row.denied, row.recovered, row.passed);
  if (smoke && row.error) process.exitCode = 1;
}
try {
  for (const [i, block] of plan.blocks.entries()) {
    for (const route of block.order) await trial(i + 1, block.target, route);
    if (smoke) break;
  }
} finally { await browser.close(); }
