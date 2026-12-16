import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { suite, sha, digest } from './verify.mjs';

if (!process.argv[2]) throw Error('Expected a new output directory');
const output = resolve(process.argv[2]);
mkdirSync(output);
const file = path => join(import.meta.dirname, path);
const save = (name, data) => writeFileSync(join(output, name), JSON.stringify(data, null, 2) + '\n');
const manifest = sha('manifest.json');
const report = { manifest, revision: suite.revision, version: suite.version, node: process.version, platform: process.platform,
  role: 'automated-replay', independentCore: 'pending', technical: 'pending', walkthrough: 'pending', release: 'pending', routes: {} };
function run(id, cwd, args) {
  const path = join(output, id + '.log');
  console.log('Replaying #' + id, suite.routes[id]);
  try {
    const result = execFileSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 540000, maxBuffer: 8000000 });
    writeFileSync(path, result);
    report.routes[id] = 'passed';
    if (id === 61) report.independentCore = 'passed';
  } catch (error) {
    report.routes[id] = 'failed';
    writeFileSync(path, [error.stdout, error.stderr].join('\n'));
    throw error;
  } finally { save('report.json', report); }
}
function transfer() {
  const cwd = mkdtempSync(join(tmpdir(), 'suite-'));
  const local = path => join(cwd, path);
  try {
    mkdirSync(local('app'));
    execFileSync('tar', ['-xzf', file('64/studio.tgz')], { cwd: local('app') });
    for (const name of ['contracts.tgz', 'sdk.tgz']) copyFileSync(file('62/' + name), local(name));
    copyFileSync(file('transfer.mjs'), local('transfer.mjs'));
    const dependencies = { playwright: '1.66.0', '@open-ai4s/sdk': 'file:./sdk.tgz' };
    writeFileSync(local('package.json'), JSON.stringify({ private: true, dependencies }));
    writeFileSync(local('pnpm-workspace.yaml'), 'hoist: false\noverrides:\n  "@open-ai4s/contracts": file:./contracts.tgz\n');
    execFileSync(process.execPath, [process.env.npm_execpath, 'install', '--offline', '--ignore-scripts', '--no-frozen-lockfile'], { cwd });
    run(66, cwd, ['transfer.mjs', import.meta.dirname, output]);
  } finally { rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }); }
}
for (const id of [61, 62, 63, 64, 65]) {
  const args = [id === 63 ? 'verify.mjs' : 'replay.mjs'];
  if (id === 64) args.push(join(output, 'studio'));
  run(id, file(String(id)), args);
}
transfer();
report.technical = 'passed';
report.files = {};
for (const entry of readdirSync(output, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || entry.name === 'report.json') continue;
  const path = join(entry.parentPath, entry.name);
  report.files[relative(output, path).replaceAll('\\', '/')] = digest(path);
}
save('report.json', report);
const tasks = { ...suite.routes };
for (const [issue, reference] of Object.entries(suite.references)) tasks[issue] = reference.task;
save('signoff.json', { manifest, tasks: Object.entries(tasks).map(([issue, task]) => ({ issue, task,
  revision: suite.candidates[issue]?.revision ?? suite.references[issue]?.revision ?? suite.revision,
  reviewer: '', role: '', date: '', evidence: '', status: 'pending', findings: '' })) });
console.log('Report SHA-256', digest(join(output, 'report.json')), output);
