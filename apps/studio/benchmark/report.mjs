import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual as equal } from 'node:util';
import { checksum, expected, evaluateRow } from './verify.mjs';
import plan from './plan.json' with { type: 'json' };

const dir = process.argv[2];
const read = file => readFileSync(join(dir, file), 'utf8');
const environment = JSON.parse(read('environment.json'));
assert.equal(environment.smoke, false);
assert.deepEqual(environment.plan, plan);
const rows = read('raw.jsonl').trim().split('\n').map(line => JSON.parse(line));
const slots = plan.blocks.flatMap(({ target, order }, index) => order.map(route => [index + 1, route, target]));
assert.deepEqual(rows.map(r => [r.block, r.route, r.target]), slots);
assert.equal(new Set(rows.map(r => r.session)).size, slots.length);
const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
const csv = cells => cells.map(value => '"' + String(value ?? '').replaceAll('"', '""') + '"').join(',');
const fields = ['block', 'route', 'target', 'model', 'calls', 'turns', 'tokens', 'costUsd', 'handoffMs', 'readMs',
  'submittedMs', 'elapsedMs', 'identity', 'coordinates', 'report', 'denied', 'recovered', 'submitted', 'passed', 'error'];
const results = [csv(fields)];
const review = [csv(['任务', '候选 ID', '目标', '已有来源及限制', '待审文字', '审阅人代号', '解释准确性',
  '局限表达', '重选次数', '手抄次数', '手工转换次数', '审阅秒数', '备注'])];
for (const row of rows) {
  if (row.ids) {
    const oracle = expected(bytes, row.target, row.structure);
    const exact = equal(row.ids, oracle.ids) && row.structure.revision === plan.revision &&
      equal(row.instance.structure, row.structure) && row.instance.sha256 === plan.sha256 &&
      row.instance.unit === plan.unit && row.instance.instanceId === plan.scope;
    assert.equal(row.identity, exact);
    assert.equal(row.coordinates, equal(row.points, oracle.points));
    if (row.report) {
      assert.deepEqual(row.answer, row.packet);
      assert.equal(row.answer.digest, checksum(JSON.stringify(oracle.ids)));
      assert.equal(row.answer.count, oracle.ids.length);
      assert.equal(row.answer.gap, 'missing');
      assert.equal(row.answer.source, plan.archive);
      assert.equal(row.answer.unit, plan.unit);
    }
  }
  const verdict = evaluateRow(row);
  assert.equal(row.passed, verdict.passed);
  assert.equal(evaluateRow({ ...row, identity: false }).passed, false);
  results.push(csv(fields.map(field => row[field])));
  review.push(csv([row.block + '-' + row.route, row.candidateId, 'HEM ' + row.target,
    '1HHO.cif v1 · 候选仅描述显示来源，分辨率限于档案整体', row.annotation, '', '', '', '', '', '', '', '']));
}
writeFileSync(join(dir, 'metrics.csv'), '\uFEFF' + results.join('\r\n') + '\r\n');
if (process.argv[3]) writeFileSync(process.argv[3], '\uFEFF' + review.join('\r\n') + '\r\n', { flag: 'wx' });
for (const route of plan.blocks[0].order) {
  const samples = rows.filter(row => row.route === route);
  const sum = field => samples.every(r => Number.isFinite(r[field])) ? samples.reduce((s, r) => s + r[field], 0) : null;
  const series = field => samples.map(r => r[field] ?? null);
  console.log(route, samples.filter(r => r.passed).length + '/' + samples.length,
    { elapsedMs: series('elapsedMs'), handoffMs: series('handoffMs'), tokens: sum('tokens'), costUsd: sum('costUsd') });
}
console.log('Researcher interpretation review pending', review.length - 1);
