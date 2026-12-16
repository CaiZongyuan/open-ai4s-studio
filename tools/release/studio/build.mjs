import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { digest, json, read, repo } from '../common.mjs';

if (process.argv.length !== 6) throw Error('Expected CORE CLIENTS VIEWER DESTINATION');
const [core, clients, viewer, destination] = process.argv.slice(2).map(path => resolve(process.env.INIT_CWD ?? process.cwd(), path));
if (existsSync(destination)) throw Error('Expected a fresh destination');
const studio = join(repo, 'apps/studio');
const { name, version, license, devDependencies } = read(join(studio, 'package.json'));
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const sources = {};
function verify(label, dir, inputs) {
  const path = join(dir, 'manifest.json');
  const manifest = read(path);
  assert.equal(manifest.version, version);
  sources[label] = { revision: manifest.revision, sha256: digest(path) };
  for (const file of inputs) assert.equal(digest(join(dir, file)), manifest.files[file], file);
  return manifest;
}
const notices = 'THIRD_PARTY_NOTICES.txt';
const coreManifest = verify('core', core, ['export.mjs', 'sbom.json', notices, 'contracts.tgz', 'core.tgz', 'server.tgz']);
const clientManifest = verify('clients', clients, ['sdk.tgz', 'sbom.json']);
assert.equal(clientManifest.core.sha256, sources.core.sha256);
const viewerManifest = verify('viewer', viewer, ['molecular-viewer.tgz', 'sbom.json', notices]);
const runtime = [...coreManifest.units, clientManifest.units.find(unit => unit.name === '@open-ai4s/sdk')];
mkdirSync(dirname(destination), { recursive: true });
const stage = mkdtempSync(join(dirname(destination), '.studio-'));
const scratch = mkdtempSync(join(tmpdir(), 'studio-build-'));
const file = path => join(stage, path);
const local = path => join(scratch, path);
const run = (exe, args, cwd, env = process.env) => execFileSync(exe, args, { cwd, stdio: 'inherit', env });

function bundle() {
  run('tar', ['-xzf', join(viewer, 'molecular-viewer.tgz')], scratch);
  const entry = local('package/dist/index.js');
  const viewerBom = read(join(viewer, 'sbom.json'));
  assert.equal(digest(entry), viewerBom.components.find(c => c.name === '@open-ai4s/molecular-viewer').hashes[0].content);
  run(process.execPath, ['build.mjs'], studio, { ...process.env, AI4S_VIEWER_ENTRY: entry });
  const dist = join(studio, 'dist');
  const bom = read(join(dist, 'sbom.json'));
  const sdk = read(join(clients, 'sbom.json'));
  const sdkId = '@open-ai4s/sdk@' + version;
  const server = read(join(core, 'sbom.json'));
  for (const [section, key] of [['components', 'bom-ref'], ['dependencies', 'ref']]) {
    const records = [...bom[section], ...viewerBom[section], ...server[section], ...sdk[section].filter(item => item[key] === sdkId)];
    const unique = new Map(records.map(item => [item[key], item]));
    bom[section] = [...unique.values()];
  }
  bom.dependencies.find(d => d.ref === name + '@' + version).dependsOn.push(sdkId, '@open-ai4s/server@' + version);
  json(file('sbom.json'), bom);
  writeFileSync(file(notices), [dist, viewer, core].map(dir => readFileSync(join(dir, notices), 'utf8')).join('\n\n'));
  mkdirSync(local('dist'));
  for (const asset of ['app.js', 'app.css', 'index.html', '1HHO.cif']) copyFileSync(join(dist, asset), local('dist/' + asset));
}

function archive() {
  const dependencies = {};
  for (const unit of runtime) {
    assert.equal(unit.version, version);
    copyFileSync(join(unit.name === '@open-ai4s/sdk' ? clients : core, unit.file), local(unit.file));
    assert.equal(digest(local(unit.file)), unit.sha256);
    dependencies[unit.name] = 'file:./' + unit.file;
  }
  json(local('package.json'), { private: true, dependencies });
  writeFileSync(local('pnpm-workspace.yaml'), 'nodeLinker: hoisted\npackageImportMethod: copy\noverrides: ' + JSON.stringify(dependencies));
  run(process.execPath, [process.env.npm_execpath, 'install', '--ignore-scripts', '--offline', '--no-frozen-lockfile'], scratch);
  copyFileSync(local('pnpm-lock.yaml'), file('runtime-lock.yaml'));
  json(local('package.json'), { name, version, license, type: 'module', private: true, engines: { node: '^24.18.0' } });
  for (const item of ['server.mjs', 'frame-sessions.mjs', 'case-inputs.mjs', 'case-test.mjs', 'history-test.mjs', 'test.mjs',
    'iframe/host.js', 'iframe/host.html', 'iframe/README.md', 'iframe/test.mjs']) {
    mkdirSync(dirname(local(item)), { recursive: true });
    const source = readFileSync(join(studio, item), 'utf8').replaceAll('../../examples/fixtures/', './fixtures/')
      .replace('../../../packages/core/dist/index.js', '@open-ai4s/core')
      .replace("from 'playwright'", item.startsWith('iframe/') ? "from '../offline.mjs'" : "from './offline.mjs'");
    writeFileSync(local(item), source);
  }
  mkdirSync(local('fixtures/data'), { recursive: true });
  for (const item of ['manifest.json', 'data/1HHO.cif', 'data/1HHO.pdb']) copyFileSync(join(repo, 'examples/fixtures', item), local('fixtures/' + item));
  writeFileSync(local('export.mjs'), readFileSync(join(core, 'export.mjs'), 'utf8')
    .replace('../server/host.mjs', '@open-ai4s/server').replace('./1HHO.cif', './dist/1HHO.cif'));
  for (const item of ['offline.mjs', 'restore.mjs', 'README.md']) copyFileSync(join(import.meta.dirname, item), local(item));
  for (const item of [notices, 'sbom.json']) copyFileSync(file(item), local(item));
  const modules = readdirSync(local('node_modules')).filter(item => !item.startsWith('.')).map(item => 'node_modules/' + item);
  run('tar', ['-czf', file('studio.tgz'), ...modules, 'package.json', 'dist', 'iframe', 'fixtures', notices, 'sbom.json', 'README.md',
    ...readdirSync(scratch).filter(item => item.endsWith('.mjs'))], scratch);
}

try {
  bundle();
  archive();
  for (const item of ['README.md', 'replay.mjs']) copyFileSync(join(import.meta.dirname, item), file(item));
  json(file('package.json'), { private: true, scripts: { replay: 'node replay.mjs' }, devDependencies: { playwright: devDependencies.playwright } });
  const units = [{ name, version, license, file: 'studio.tgz', sha256: digest(file('studio.tgz')) }];
  const files = Object.fromEntries(readdirSync(stage).map(item => [item, digest(file(item))]));
  json(file('manifest.json'), { revision, version, units, files, sources, bundled: [...runtime, ...viewerManifest.units], protocol: { min: 1, max: 1 }, node: '^24.18.0' });
  run(process.execPath, ['replay.mjs', file('evidence')], stage);
  renameSync(stage, destination);
  console.log('Studio candidate', destination, digest(join(destination, 'manifest.json')));
} catch (error) {
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
  throw error;
} finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
}
