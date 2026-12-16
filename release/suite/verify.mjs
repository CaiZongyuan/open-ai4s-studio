import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const bytes = name => readFileSync(join(import.meta.dirname, name));
const read = name => JSON.parse(bytes(name));
export const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
export const sha = name => digest(join(import.meta.dirname, name));
export const suite = read('manifest.json');
assert.equal(suite.version, '1.0.0-rc.1');
assert.deepEqual(Object.keys(suite.candidates), ['61', '62', '63', '64', '65']);
for (const [path, expected] of Object.entries(suite.files)) assert.equal(sha(path), expected, path);
const releases = {};
for (const [id, candidate] of Object.entries(suite.candidates)) {
  const path = id + '/manifest.json';
  const manifest = read(path);
  assert.equal(candidate.sha256, sha(path), path);
  assert.equal(candidate.revision, manifest.revision);
  assert.deepEqual(candidate.units, manifest.units);
  for (const [file, expected] of Object.entries(manifest.files)) assert.equal(suite.files[id + '/' + file], expected, file);
  const bom = read(id + '/sbom.json');
  assert.equal(bom.bomFormat, 'CycloneDX');
  assert(bytes(id + '/THIRD_PARTY_NOTICES.txt').length);
  for (const unit of manifest.units) {
    assert.equal(manifest.files[unit.file], unit.sha256);
    const component = bom.components.find(item => item.name === unit.name && item.version === unit.version);
    assert.equal(component.licenses[0].license.name, unit.license);
  }
  releases[id] = manifest;
  console.log('#' + id, candidate.revision, candidate.sha256, candidate.report);
}

function compatible(input) {
  const { 61: core, 62: clients, 63: viewer, 64: studio, 65: skill } = input;
  for (const [id, release] of Object.entries(input)) {
    assert.equal(release.version, suite.version, '#' + id + ' version');
    if (id !== '63') assert.deepEqual(release.protocol, { min: 1, max: 1 }, '#' + id + ' protocol');
    for (const unit of release.units) {
      assert.equal(unit.version, unit.name === 'open-ai4s' ? '1.0.0rc1' : suite.version, '#' + id + ' version');
      assert.equal(unit.license, 'UNLICENSED', '#' + id + ' license');
    }
  }
  assert.equal(viewer.coreProtocol, null);
  assert.equal(viewer.parser, core.archiveParser, '#63 parser');
  assert.equal(core.operations.length, 51);
  assert.deepEqual(clients.operations, core.operations, '#62 operations');
  assert.equal(clients.core.sha256, suite.candidates[61].sha256, '#62 Core');
  assert.deepEqual(clients.core.units, core.units);
  for (const [key, id] of Object.entries({ core: 61, clients: 62, viewer: 63 })) {
    const { revision, sha256 } = suite.candidates[id];
    assert.deepEqual(studio.sources[key], { revision, sha256 }, '#64 ' + key);
  }
  assert.deepEqual(studio.bundled, [...core.units, clients.units[0], ...viewer.units], '#64 dependencies');
  assert.deepEqual(skill.units.slice(1), [...core.units, ...clients.units.slice(0, 2)], '#65 dependencies');
  for (const { id, version } of skill.operations) {
    assert(core.operations.some(op => op.id === id && op.version === version), '#65 operation ' + id);
  }
}
compatible(releases);
function reject(pattern, mutate) {
  const copy = structuredClone(releases);
  mutate(copy);
  assert.throws(() => compatible(copy), pattern);
  console.log('Rejected', pattern.source);
}
reject(/#61 version/, copy => { copy[61].version = '2.0.0'; });
reject(/#62 protocol/, copy => { copy[62].protocol.min = 2; });
reject(/#63 parser/, copy => { copy[63].parser = 'unknown'; });
reject(/#64 dependencies/, copy => { copy[64].bundled[0].sha256 = 'changed'; });
reject(/#65 license/, copy => { delete copy[65].units[0].license; });
reject(/#65 operation/, copy => { copy[65].operations[0].version = '2.0.0'; });
const { hosts } = read('65/compatibility.json');
assert.deepEqual(hosts.map(h => h.host), ['Claude Code', 'Codex runtime']);
for (const host of hosts) {
  assert.equal(host.participants, 0);
  assert.deepEqual(host.tasks.map(task => task.decision), ['accepted', 'rejected']);
  for (const task of host.tasks) {
    assert.equal(task.source, sha('61/1HHO.cif'));
    assert.equal(task.count, 43);
    assert.equal(task.reviewer, 'review-automation');
    assert.equal(new Set(task.receipts).size, 5);
  }
  console.log(host.host, host.revision, 'historical receipts, automated review');
}
assert.equal(bytes('metrics.csv').toString().trim().split('\n').length, 10);
assert.deepEqual(read('prior-videos.json').map(item => item.stage), ['M0', 'M1', 'M2', 'M3', 'M4']);
console.log('Suite audit', sha('manifest.json'), 'UNLICENSED. Researcher walkthrough and release pending.');
if (import.meta.main && process.argv[2]) {
  const dir = process.argv[2];
  const path = join(dir, 'report.json');
  const report = JSON.parse(readFileSync(path));
  assert.equal(report.manifest, sha('manifest.json'));
  assert.equal(report.independentCore, 'passed');
  assert.equal(report.technical, 'passed');
  for (const id of Object.keys(suite.routes)) {
    assert.equal(report.routes[id], 'passed');
    assert(report.files[id + '.log']);
  }
  for (const [name, expected] of Object.entries(report.files)) assert.equal(digest(join(dir, name)), expected, name);
  const transfer = JSON.parse(readFileSync(join(dir, 'transfer.json')));
  assert.notEqual(transfer.projectId, transfer.origin.projectId);
  assert.notEqual(transfer.workspaceId, transfer.origin.workspaceId);
  assert.equal(transfer.ref.revision, 1);
  console.log('Independent Core and joint automated replay passed. Report SHA-256', digest(path));
}
