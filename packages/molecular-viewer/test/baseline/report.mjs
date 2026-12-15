import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function read(path) {
  return readFileSync(path, 'utf8').trim().split('\n').map(row => JSON.parse(row));
}
function percentile(values, p = 95) {
  return values.toSorted((a, b) => a - b)[Math.ceil(values.length * p / 100) - 1];
}
const path = name => resolve(import.meta.dirname, name);
const [original, ...before] = read(path('../../../../apps/mol-spike/benchmark/baseline.jsonl'));
const [environment, ...after] = read(process.argv[2] ?? path('rerun.jsonl'));
assert.deepEqual(original, environment);
for (const tier of ['basic', 'regular', 'stress']) {
  for (const rows of [before, after]) {
    const samples = rows.filter(row => row.tier === tier);
    assert.equal(samples.length, 40);
    assert.ok(samples.every(row => !row.failure && row.disposed && !row.lost && !row.errors.length));
    const values = key => samples.filter(row => row.cache === key).map(row => row.interactiveMs);
    assert.equal(values('cold').length, 20);
    const moves = samples.filter(row => row.frames);
    assert.equal(moves.length, 3);
    const frames = moves.flatMap(row => row.frames);
    const values95 = [values('cold'), values('warm'), frames, moves.map(row => row.feedbackMs)]
      .map(series => percentile(series).toFixed(1));
    console.log(tier, rows === before ? 'M0' : 'M2', 'p95 ms [cold, warm, frame, click]', values95.join('  '),
      'above 33 ms', frames.filter(ms => ms > 33).length, '/', frames.length);
  }
}
const [host, pressure, ...records] = read(process.argv[3] ?? path('switches.jsonl'));
assert.equal(host.chrome, environment.chrome);
assert.equal(pressure.before.count, 235480);
assert.equal(pressure.after.count, pressure.before.count);
assert.equal(pressure.after.source, pressure.before.target.source);
const cleanup = records.pop();
assert.equal(cleanup.released, true);
assert.equal(cleanup.recovered, 20);
assert.equal(records.length, 20);
for (const [i, row] of records.entries()) {
  assert.equal(row.round, i + 1);
  assert.equal(row.status, row.round % 2 ? 'cancelled' : 'succeeded');
  assert.deepEqual([row.a.count, row.b.count, row.progress], [2396, 3816, 65536]);
}
assert.equal(new Set(records.map(row => row.ref.id)).size, 20);
const heap = records.map(row => row.heap / 2 ** 20);
const first = percentile(heap.slice(0, 5), 50);
const last = percentile(heap.slice(-5), 50);
console.log('JS heap MiB after GC');
for (const row of records) {
  const size = row.heap / 2 ** 20;
  console.log(String(row.round).padStart(2), size.toFixed(2), '▮'.repeat(Math.max(0, Math.round((size - 35) * 4))), row.status);
}
console.log('First/last 5 medians', first.toFixed(2), last.toFixed(2), 'growth', (100 * (last / first - 1)).toFixed(2) + '%');
console.log('p95 ms, 1HHO, 1AKE, annotation save', ['a', 'b', 'saveMs'].map(key =>
  percentile(records.map(row => key === 'saveMs' ? row.saveMs : row[key].readyMs)).toFixed(2)));
console.log('WebGL released · 20/20 notes recovered on the same object · stress restored', pressure.after.count);
