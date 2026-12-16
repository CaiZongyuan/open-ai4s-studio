import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const file = item => join(import.meta.dirname, item);
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const { files, version, revision, protocol, units, bundled } = read(file('manifest.json'));
for (const [item, expected] of Object.entries(files)) {
  assert.equal(createHash('sha256').update(readFileSync(file(item))).digest('hex'), expected, item);
}
assert.deepEqual(protocol, { min: 1, max: 1 });
assert.equal(units[0].sha256, files['studio.tgz']);
const bom = read(file('sbom.json'));
const ids = new Set(bom.components.map(c => c['bom-ref']));
assert.equal(ids.size, bom.components.length);
for (const { ref, dependsOn } of bom.dependencies) {
  assert(ids.has(ref) && dependsOn.every(id => ids.has(id)), ref);
}
const output = process.argv[2] ? resolve(process.argv[2]) : mkdtempSync(join(tmpdir(), 'studio-evidence-'));
if (process.argv[2]) mkdirSync(output, { recursive: true });
const root = mkdtempSync(join(tmpdir(), 'studio-isolated-'));
const cwd = join(root, 'app');
const report = [revision, version, process.version, process.platform, files['studio.tgz']];
try {
  mkdirSync(cwd);
  execFileSync('tar', ['-xzf', file('studio.tgz')], { cwd });
  for (const unit of [...units, ...bundled]) {
    assert.equal(unit.version, version);
    const component = bom.components.find(c => c.name === unit.name && c.version === version);
    assert.equal(component.licenses[0].license.name, unit.license);
    if (unit.name === '@open-ai4s/molecular-viewer') continue;
    const location = unit === units[0] ? cwd : join(cwd, 'node_modules', unit.name);
    assert.equal(read(join(location, 'package.json')).version, version);
  }
  copyFileSync(file('package.json'), join(root, 'package.json'));
  execFileSync(process.execPath, [process.env.npm_execpath, 'install', '--offline', '--ignore-scripts', '--no-frozen-lockfile'], { cwd: root });
  const env = { ...process.env, AI4S_EXPORT_EVIDENCE: join(root, 'exports') };
  for (const script of ['export', 'restore', 'test', 'case-test', 'iframe/test']) {
    const args = [script + '.mjs', join(output, script.replace('/', '-'))];
    const result = execFileSync(process.execPath, args, { cwd, env, encoding: 'utf8', timeout: 240000, stdio: ['ignore', 'pipe', 'inherit'] });
    report.push(script, result);
    process.stdout.write(result);
  }
  writeFileSync(join(output, 'report.txt'), report.join('\n'));
  console.log('Verified Studio', revision, files['studio.tgz'], output);
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
