import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { digest, json, pack, read, repo, writeSbom } from '../common.mjs';

const [, , coreDir, output] = process.argv;
if (!coreDir || !output) throw Error('Provide an existing Core RC directory and a new output directory.');
const resolveArg = path => resolve(process.env.INIT_CWD ?? process.cwd(), path);
const source = resolveArg(coreDir);
const destination = resolveArg(output);
if (existsSync(destination)) throw Error('Choose a new output directory.');
const core = read(join(source, 'manifest.json'));
const version = read(join(repo, 'packages/sdk/package.json')).version;
assert.equal(core.version, version, 'Use the matching Core RC');
assert.deepEqual(core.protocol, { min: 1, max: 1 });
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
mkdirSync(dirname(destination), { recursive: true });
const stage = mkdtempSync(join(dirname(destination), '.clients-'));
const file = name => join(stage, name);
try {
  execFileSync(process.execPath, [process.env.npm_execpath, '--filter', '@open-ai4s/cli...', 'build'], { cwd: repo, stdio: 'inherit' });
  const paths = ['packages/sdk', 'apps/cli'];
  const units = pack(stage, paths);
  assert.ok(units.every(unit => unit.version === version));
  for (const name of ['contracts.tgz', 'core.tgz', 'server.tgz', 'catalog.json', '1HHO.cif', 'samples.json']) {
    copyFileSync(join(source, name), file(name));
    assert.equal(digest(file(name)), core.files[name], 'Core hash mismatch: ' + name);
  }
  copyFileSync(join(source, 'manifest.json'), file('core-manifest.json'));
  const sbom = writeSbom(stage, paths, { '@open-ai4s/core': ['@open-ai4s/identity'] });
  const [resolution] = read(file('samples.json')).entries['1HHO'].results;
  json(file('table.json'), [{ rowId: 'entry', values: { resolution: resolution.value, raw: '002.10' } }]);
  execFileSync('uv', ['build', '--wheel', '--out-dir', stage, join(repo, 'python/sdk')], { stdio: 'inherit' });
  // uv marks build directories as ignored. Keep the candidate portable across archive tools.
  rmSync(file('.gitignore'), { force: true });
  const wheel = readdirSync(stage).find(name => name.endsWith('.whl'));
  const pythonVersion = version.replace('-rc.', 'rc');
  assert.equal(wheel, 'open_ai4s-' + pythonVersion + '-py3-none-any.whl');
  const python = { name: 'open-ai4s', version: pythonVersion, license: 'UNLICENSED', file: wheel, sha256: digest(file(wheel)) };
  const ref = 'pkg:pypi/' + python.name + '@' + python.version;
  sbom.components.push({ type: 'library', 'bom-ref': ref, name: python.name, version: python.version,
    licenses: [{ license: { name: python.license } }], hashes: [{ alg: 'SHA-256', content: python.sha256 }] });
  sbom.dependencies.push({ ref, dependsOn: [] });
  json(file('sbom.json'), sbom);
  units.push(python);
  for (const name of ['README.md', 'client.mts', 'client.py', 'replay.mjs']) {
    copyFileSync(join(import.meta.dirname, name), file(name));
  }
  json(file('package.json'), { name: 'open-ai4s-client-candidate', private: true, version,
    packageManager: read(join(repo, 'package.json')).packageManager, scripts: { replay: 'node replay.mjs' } });
  const files = Object.fromEntries(readdirSync(stage).sort().map(name => [name, digest(file(name))]));
  json(file('manifest.json'), { revision, version, units, files, core: { revision: core.revision, version: core.version,
    sha256: files['core-manifest.json'], units: core.units }, protocol: core.protocol,
    node: '^24.18.0', python: '>=3.11', operations: core.operations });
  const compiler = join(repo, 'node_modules/typescript/bin/tsc');
  const log = execFileSync(process.execPath, ['replay.mjs', '--compiler', compiler], {
    cwd: stage, timeout: 180000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
  });
  process.stdout.write(log);
  writeFileSync(file('report.txt'), log);
  renameSync(stage, destination);
  console.log('Client candidate', destination, 'manifest SHA-256', digest(join(destination, 'manifest.json')));
} catch (error) {
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
  throw error;
}
