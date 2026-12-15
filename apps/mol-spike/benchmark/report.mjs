import { readFileSync } from 'node:fs';
import workloads from './workloads.json' with { type: 'json' };

const [environment, ...rows] = readFileSync(process.argv[2], 'utf8').trim().split('\n').map(line => JSON.parse(line));
console.log(environment);
function percentile(values, p) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return Number(sorted[Math.ceil(values.length * p / 100) - 1].toFixed(2));
}
function summary(values) {
  return { n: values.length, p50: percentile(values, 50), p95: percentile(values, 95), max: percentile(values, 100) };
}
for (const tier of Object.keys(workloads.tiers)) {
  const all = rows.filter(row => row.tier === tier);
  const successful = all.filter(row => !row.failure);
  const failures = all.filter(row => row.failure);
  console.log(tier, successful[0]?.renderer, successful[0]?.count, 'atoms');
  for (const cache of ['cold', 'warm']) {
    const subset = successful.filter(row => row.cache === cache);
    console.log(cache, Object.fromEntries(['parseMs', 'frameMs', 'interactiveMs'].map(key => [key, summary(subset.map(row => row[key]))])));
  }
  const trajectories = successful.filter(row => row.frames);
  const intervals = trajectories.flatMap(row => row.frames);
  console.log({
    feedbackMs: summary(trajectories.map(row => row.feedbackMs)),
    surfaceMs: summary(trajectories.map(row => row.surfaceMs)),
    frameIntervalMs: summary(intervals),
    fps: intervals.length ? Math.round(1000 * intervals.length / intervals.reduce((a, b) => a + b)) : null,
    above33ms: intervals.filter(value => value > 33).length,
    heapMiB: summary(successful.map(row => row.heap / 2 ** 20)),
    webglMiB: summary(successful.map(row => Object.values(row.webgl).reduce((a, b) => a + b) / 2 ** 20)),
    machineGiB: summary(all.map(row => row.machinePeak / 2 ** 30)),
    failures: failures.map(({ round, cache, failure }) => ({ round, cache, failure })),
  });
}
