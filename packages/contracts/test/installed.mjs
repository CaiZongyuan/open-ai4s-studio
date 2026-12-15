import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { checkRegistry } from '../scripts/registry.mjs';
import catalog from '../dist/catalog.json' with { type: 'json' };

const { kinds, operations } = catalog;
const plan = readFileSync('../../docs/open-ai4s-studio-plan.md', 'utf8');
const rows = plan.split('### 8.2 ')[1].split('\n').filter(line => /^\| M[12] \|/.test(line));
const expected = rows.flatMap(line => line.split('|')[3].match(/[a-z]+\.[a-zA-Z]+/g));
const ids = operations.map(item => item.id);
for (const id of [...expected, 'observation.bundle', 'viewer.snapshot']) assert.ok(ids.includes(id), id);
assert.throws(() => checkRegistry([...kinds, kinds[0]], operations), /Duplicate kind/);
assert.throws(() => checkRegistry(kinds, [...operations, operations[0]]), /Duplicate operation/);
const broken = { ...kinds[0], operationIds: ['unknown'] };
assert.throws(() => checkRegistry([broken], operations), /Unregistered operation unknown/);
console.log('Rejected duplicate kind, duplicate operation version and dangling operation');

function digest(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const cwd = mkdtempSync(join(tmpdir(), 'ai4s-contracts-'));
const pnpm = process.env.npm_execpath;
const archive = join(cwd, 'contracts.tgz');
try {
  execFileSync(process.execPath, [pnpm, 'pack', '--out', archive], { stdio: 'inherit' });
  console.log('Archive SHA-256', digest(archive));
  const manifest = { private: true, dependencies: { '@open-ai4s/contracts': 'file:contracts.tgz' } };
  writeFileSync(join(cwd, 'package.json'), JSON.stringify(manifest));
  writeFileSync(join(cwd, 'pnpm-workspace.yaml'), 'hoist: false\npackageImportMethod: copy\n');
  execFileSync(process.execPath, [pnpm, 'install', '--prod', '--ignore-scripts', '--no-frozen-lockfile'], { cwd, stdio: 'inherit' });
  const installed = digest(join(cwd, 'node_modules/@open-ai4s/contracts/dist/catalog.json'));
  assert.equal(installed, digest('dist/catalog.json'));
  console.log('Matching catalog SHA-256', installed);
  for (const name of ['consumer.mts', 'check.mjs']) copyFileSync('test/' + name, join(cwd, name));
  const tsc = resolve('../../node_modules/typescript/bin/tsc');
  execFileSync(process.execPath, [tsc, '--strict', '--noEmit', '--module', 'NodeNext', 'consumer.mts'], { cwd, stdio: 'inherit' });
  execFileSync(process.execPath, ['--no-global-search-paths', 'check.mjs'], { cwd, stdio: 'inherit' });
} finally {
  rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
}
