import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { digest, json, pack, read, repo } from '../common.mjs';

if (!process.argv[2]) throw Error('Provide a fresh destination directory');
const destination = resolve(process.env.INIT_CWD ?? process.cwd(), process.argv[2]);
if (existsSync(destination)) throw Error('Destination must be new');
mkdirSync(dirname(destination), { recursive: true });
const stage = mkdtempSync(join(dirname(destination), '.viewer-'));
const viewer = 'packages/molecular-viewer';
const cwd = join(repo, viewer);
const file = name => join(stage, name);
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
try {
  execFileSync(process.execPath, [process.env.npm_execpath, '--filter', '@open-ai4s/molecular-viewer...', 'build'],
    { cwd: repo, stdio: 'inherit' });
  const units = pack(stage, [viewer]);
  const [unit] = units;
  for (const name of ['sbom.json', 'THIRD_PARTY_NOTICES.txt']) copyFileSync(join(cwd, 'dist', name), file(name));
  copyFileSync(join(repo, 'examples/fixtures/manifest.json'), file('samples.json'));
  copyFileSync(join(import.meta.dirname, 'README.md'), file('README.md'));
  copyFileSync(join(import.meta.dirname, 'verify.mjs'), file('verify.mjs'));
  const example = file('example');
  const report = execFileSync(process.execPath, ['test/installed.mjs', example], {
    cwd, timeout: 180000, encoding: 'utf8', env: { ...process.env, AI4S_VIEWER_ARCHIVE: file(unit.file) },
  });
  process.stdout.write(report);
  writeFileSync(file('report.txt'), report);
  assert.equal(digest(file(unit.file)), unit.sha256);
  const files = {};
  for (const name of readdirSync(stage, { recursive: true }).sort()) {
    if (name !== 'example') files[name.replaceAll('\\', '/')] = digest(file(name));
  }
  json(file('manifest.json'), { revision, version: unit.version, units, files,
    format: 'ESM', renderer: 'Mol* 5.14.0', parser: 'archive-v1', scene: 'MVS 1 subset', coreProtocol: null });
  execFileSync(process.execPath, ['verify.mjs'], { cwd: stage, stdio: 'inherit' });
  renameSync(stage, destination);
  console.log('Verified Viewer candidate', destination, 'manifest SHA-256', digest(join(destination, 'manifest.json')));
} catch (error) {
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
  throw error;
}
