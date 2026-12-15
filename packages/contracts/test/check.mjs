import assert from 'node:assert/strict';
import catalog from '@open-ai4s/contracts/catalog.json' with { type: 'json' };
import { old, operations, getOperation } from './consumer.mts';

assert.equal(operations.length, 25);
assert.equal(catalog.operations.length, operations.length);
assert.equal(catalog.samples.length, operations.length);
assert.deepEqual(getOperation('selection.save', '1.0.0').permissions, ['artifact:read', 'artifact:write']);
for (const { id, version, input } of catalog.samples) {
  assert.deepEqual(getOperation(id, version).input.parse(input), input);
}
for (const entry of catalog.operations) {
  const { input, output, ...definition } = getOperation(entry.id, entry.version);
  const { inputSchema, outputSchema, ...metadata } = entry;
  assert.deepEqual(metadata, definition);
  assert.deepEqual(input.toJSONSchema(), inputSchema);
  assert.deepEqual(output.toJSONSchema(), outputSchema);
  assert.equal(input.safeParse({ unsupported: true }).success, false);
  assert.equal(output.safeParse(null).success, false);
  assert.equal(entry.version, '1.0.0');
  assert.ok(entry.permissions.length && entry.errorCodes.includes('INVALID_INPUT'));
  console.log(entry.id, entry.effect, entry.mode, entry.permissions.join(','), entry.errorCodes.join(','));
}
const get = getOperation('artifact.get', '1.0.0');
assert.deepEqual(get.output.parse(JSON.parse(JSON.stringify(old))), old);
assert.throws(() => get.output.parse({ ...old, kind: 'unknown' }), /kind/);
assert.throws(() => get.output.parse({ ...old, schemaVersion: 2 }), /schemaVersion/);
assert.throws(() => get.input.parse({ projectId: 'p', ref: { id: 'x', revision: 0 } }), /revision/);
assert.throws(() => getOperation('artifact.get', '2.0.0'), /artifact.get@2.0.0/);
assert.throws(() => getOperation('missing', '1.0.0'), /missing@1.0.0/);
const describe = getOperation('operation.describe', '1.0.0');
for (const item of catalog.operations) describe.output.parse(item);
getOperation('operation.list', '1.0.0').output.parse({ operations: catalog.operations });
console.log('Passed', operations.length, 'definitions and frozen revision, rejected unknown operations, kinds, fields and versions');
