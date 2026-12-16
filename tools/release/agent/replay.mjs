import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const file = name => join(import.meta.dirname, name);
const read = name => JSON.parse(readFileSync(file(name), 'utf8'));
const sha256 = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const { units, version, revision, protocol, files } = read('manifest.json');
assert.equal(version, read('package.json').version);
assert.deepEqual(protocol, { min: 1, max: 1 });
assert.deepEqual(units.map(unit => unit.name), ['scientific-artifacts', 'contracts', 'core', 'server', 'sdk', 'cli']
  .map(name => '@open-ai4s/' + name));
for (const [name, hash] of Object.entries(files)) {
  if (!existsSync(file(name))) throw Error('MISSING_FILE ' + name);
  if (sha256(file(name)) !== hash) throw Error('HASH_MISMATCH ' + name);
}
console.log('Skill', version, revision, process.version, process.platform, process.arch);
const root = mkdtempSync(join(tmpdir(), 'agent-replay-'));
try {
  const overrides = ['hoist: false', 'autoInstallPeers: false', 'packageImportMethod: copy', 'overrides:'];
  const dependencies = {};
  for (const unit of units) {
    assert.equal(unit.sha256, files[unit.file]);
    assert.equal(unit.version, version);
    copyFileSync(file(unit.file), join(root, unit.file));
    overrides.push('  "' + unit.name + '@' + version + '": file:./' + unit.file);
    dependencies[unit.name] = 'file:./' + unit.file;
    console.log(unit.name, unit.version, unit.sha256);
  }
  writeFileSync(join(root, 'pnpm-workspace.yaml'), overrides.join('\n'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ private: true, dependencies }));
  execFileSync(process.execPath, [process.env.npm_execpath, 'install', '--prod', '--ignore-scripts', '--no-frozen-lockfile'], { cwd: root });
  for (const name of ['SKILL.md', 'compatibility.json', 'README.md']) {
    assert.equal(sha256(join(root, 'node_modules/@open-ai4s/scientific-artifacts', name)), files[name]);
  }
  for (const name of ['check.mjs', 'operations.json', '1HHO.cif', 'source.json']) copyFileSync(file(name), join(root, name));
  console.log('Isolated lock SHA-256', sha256(join(root, 'pnpm-lock.yaml')));
  execFileSync(process.execPath, ['--no-global-search-paths', 'check.mjs'], { cwd: root, stdio: 'inherit', timeout: 150000,
    env: { PATH: '', SystemRoot: process.env.SystemRoot } });
} finally { rmSync(root, { recursive: true, force: true, maxRetries: 3 }); }
