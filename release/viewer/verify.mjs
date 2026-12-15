import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const bytes = name => readFileSync(join(import.meta.dirname, name));
const read = name => JSON.parse(bytes(name));
const { files, units, version } = read('manifest.json');
for (const [name, hash] of Object.entries(files)) {
  assert.equal(createHash('sha256').update(bytes(name)).digest('hex'), hash, 'Digest mismatch ' + name);
}
const [unit] = units;
assert.equal(unit.version, version);
assert.equal(files[unit.file], unit.sha256);
const sbom = read('sbom.json');
const viewer = unit.name + '@' + version;
const deps = sbom.dependencies.find(row => row.ref === viewer);
const notices = bytes('THIRD_PARTY_NOTICES.txt').toString();
for (const component of sbom.components) {
  const id = component['bom-ref'];
  if (id !== viewer) assert.ok(deps.dependsOn.includes(id));
  if (!id.startsWith('@open-ai4s/')) assert.ok(notices.includes(id));
}
const [reader, editor] = read('example/restore.json');
assert.equal(reader.edit, false);
assert.equal(editor.edit, true);
assert.deepEqual(reader.state.selection, editor.state.selection);
assert.equal(reader.state.selection.objectIds.length, 1123);
for (const { events } of [reader, editor]) {
  for (const code of ['WEBGL_CONTEXT_LOST', 'ASSET_MISSING']) assert.ok(events.some(event => event.code === code));
}
const log = read('example/events.json');
assert.ok(log.released >= 5 && log.workerCount === 0 && log.activeUrls === 0);
console.log('Viewer', version, 'verified', unit.sha256, 'components', sbom.components.length);
