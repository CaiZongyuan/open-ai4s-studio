import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { digest, json, pack, read, repo, writeSbom } from '../common.mjs';

if (!process.argv[2]) throw Error('Provide a new candidate directory.');
const destination = resolve(process.env.INIT_CWD ?? process.cwd(), process.argv[2]);
if (existsSync(destination)) throw Error('Destination must be new.');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const skill = 'integrations/skills/scientific-artifacts';
const version = read(join(repo, skill, 'package.json')).version;
const paths = [skill, 'packages/contracts', 'packages/core', 'apps/server', 'packages/sdk', 'apps/cli'];
mkdirSync(dirname(destination), { recursive: true });
const stage = mkdtempSync(join(dirname(destination), '.agent-'));
const file = name => join(stage, name);
try {
  execFileSync(process.execPath, [process.env.npm_execpath, '--filter', '@open-ai4s/cli...', 'build'], {
    cwd: repo, stdio: 'inherit',
  });
  const units = pack(stage, paths);
  assert.ok(units.every(unit => unit.version === version && unit.license === 'UNLICENSED'));
  writeSbom(stage, paths, { '@open-ai4s/core': ['@open-ai4s/identity'] });
  json(file('package.json'), { name: 'open-ai4s-agent-candidate', version, license: 'UNLICENSED', private: true,
    packageManager: read(join(repo, 'package.json')).packageManager, scripts: { replay: 'node replay.mjs' } });
  const source = read(join(repo, 'examples/fixtures/manifest.json'));
  const entry = source.files.find(item => item.name === '1HHO.cif');
  copyFileSync(join(repo, 'examples/fixtures/data', entry.name), file(entry.name));
  assert.equal(digest(file(entry.name)), entry.sha256);
  json(file('source.json'), { license: source.license, policy: source.policy, entry: source.entries['1HHO'], file: entry });
  for (const name of ['SKILL.md', 'README.md', 'compatibility.json']) copyFileSync(join(repo, skill, name), file(name));
  for (const name of ['replay.mjs', 'check.mjs']) copyFileSync(join(import.meta.dirname, name), file(name));
  const matrix = read(file('compatibility.json'));
  const catalog = read(join(repo, 'packages/contracts/dist/catalog.json'));
  const operations = [...matrix.required, 'viewer.snapshot'].map(id => {
    const definition = catalog.operations.find(item => item.id === id);
    assert.equal(definition.version, matrix.operationVersion);
    return definition;
  });
  json(file('operations.json'), operations);
  const files = Object.fromEntries(readdirSync(stage).sort().map(name => [name, digest(file(name))]));
  json(file('manifest.json'), { revision, version, units, protocol: { min: 1, max: 1 }, files,
    node: '^24.18.0', license: 'UNLICENSED', operations: operations.map(({ id, version }) => ({ id, version })) });
  const target = file('SKILL.md');
  renameSync(target, target + '.absent');
  const failure = spawnSync(process.execPath, ['replay.mjs'], { cwd: stage, timeout: 10000, encoding: 'utf8' });
  assert.ifError(failure.error);
  assert.notEqual(failure.status, 0);
  assert.match(failure.stderr, /MISSING_FILE SKILL.md/);
  renameSync(target + '.absent', target);
  const log = 'Refused MISSING_FILE SKILL.md before install\n' + execFileSync(process.execPath, ['replay.mjs'], {
    cwd: stage, encoding: 'utf8', timeout: 180000, maxBuffer: 4 * 1024 * 1024,
  });
  process.stdout.write(log);
  writeFileSync(file('report.txt'), log);
  renameSync(stage, destination);
  console.log('Verified Skill', version, 'manifest SHA-256', digest(join(destination, 'manifest.json')));
} catch (error) {
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
  throw error;
}
