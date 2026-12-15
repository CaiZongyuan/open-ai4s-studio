import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import plan from './plan.json' with { type: 'json' };

export function checksum(input) {
  return createHash('sha256').update(input).digest('hex');
}

// Independent of the product parser. Only the preregistered CC0 file has this exact column order.
export function expected(bytes, target, structure) {
  assert.equal(checksum(bytes), plan.sha256);
  const prefix = checksum(JSON.stringify(['archive-v1', structure, plan.sha256, '1', 'deposited']));
  const records = bytes.toString().split('\n').filter(line => line.startsWith('HETATM '))
    .map(line => line.trim().split(/\s+/)).filter(fields => fields[17] === 'HEM' && fields[16] === target);
  assert.equal(records.length, 43);
  const points = records.map(row => [prefix + '.' + row[1], row.slice(10, 13).map(Number)]);
  return { ids: points.map(([id]) => id).sort(), points };
}

export function evaluateRow(row) {
  const limits = plan.budget;
  const comparable = row.host === plan.host && row.model === plan.model && row.sameSession === true;
  const withinBudget = row.elapsedMs <= limits.seconds * 1000 && row.turns <= limits.turns &&
    Number.isFinite(row.tokens) && row.tokens <= limits.maxTokens &&
    Number.isFinite(row.costUsd) && row.costUsd <= limits.maxUsd && row.calls.length <= limits.tools;
  const passed = comparable && withinBudget && row.hostSuccess && !row.error && row.calls.join(',') === 'read,submit' &&
    row.identity && row.coordinates && row.report && row.recovered && row.denied && row.submitted && row.returnedCandidate;
  return { comparable: !!comparable, withinBudget: !!withinBudget, passed: !!passed };
}
