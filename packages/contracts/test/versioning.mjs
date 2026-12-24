import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import {
  artifactSchemas, createArtifactSchemaRegistry, defaultOperationVersion, defineOperation,
  getOperation, listOperationVersions, operationDescription, operationSummary, operations,
  summarizeOperation, versionedEnvelope,
} from '../dist/index.js';
import { buildCatalog } from '../scripts/catalog.mjs';
import { checkRegistry } from '../scripts/registry.mjs';
import { examples } from '../scripts/examples.mjs';

test('multi-version operation definitions coexist, resolve defaults and pass catalog validation', () => {
  const v1 = defineOperation({
    id: 'demo.analyze',
    version: '1.0.0',
    description: 'Run v1 analysis',
    effect: 'read',
    permissions: 'artifact:read',
    kinds: ['structure'],
    input: z.strictObject({ projectId: z.string().min(1), label: z.string().min(1) }),
    output: z.strictObject({ version: z.literal('1.0.0'), label: z.string() }),
  });
  const v2 = defineOperation({
    id: 'demo.analyze',
    version: '2.0.0',
    description: 'Run v2 analysis with mode',
    effect: 'derive',
    permissions: ['artifact:read', 'artifact:write'],
    kinds: ['structure'],
    input: z.strictObject({ projectId: z.string().min(1), label: z.string().min(1), mode: z.enum(['fast', 'strict']) }),
    output: z.strictObject({ version: z.literal('2.0.0'), label: z.string(), mode: z.enum(['fast', 'strict']) }),
  });
  const v2Only = defineOperation({
    id: 'demo.v2only',
    version: '2.0.0',
    description: 'Operation introduced at v2',
    effect: 'read',
    permissions: 'artifact:read',
    input: z.strictObject({ projectId: z.string().min(1) }),
    output: z.strictObject({ ok: z.boolean() }),
  });

  const combined = [...operations, v1, v2, v2Only];
  assert.deepEqual(listOperationVersions('demo.analyze', combined), ['1.0.0', '2.0.0']);
  assert.equal(defaultOperationVersion('demo.analyze', combined), '1.0.0');
  assert.equal(defaultOperationVersion('demo.v2only', combined), '2.0.0');
  assert.equal(defaultOperationVersion('missing.op', combined), undefined);
  assert.equal(getOperation('demo.analyze', undefined, combined).version, '1.0.0');
  assert.equal(getOperation('demo.analyze', '1.0.0', combined).version, '1.0.0');
  assert.equal(getOperation('demo.analyze', '2.0.0', combined).version, '2.0.0');
  assert.equal(getOperation('demo.v2only', undefined, combined).version, '2.0.0');
  assert.throws(() => getOperation('demo.analyze', '3.0.0', combined), /demo\.analyze@3\.0\.0/);
  assert.throws(() => getOperation('demo.v2only', '1.0.0', combined), /demo\.v2only@1\.0\.0/);

  const catalog = buildCatalog({
    operationList: combined,
    exampleMap: {
      ...examples,
      'demo.analyze@1.0.0': { projectId: 'demo', label: 'A' },
      'demo.analyze@2.0.0': { projectId: 'demo', label: 'A', mode: 'strict' },
      'demo.v2only': { projectId: 'demo' },
    },
  });
  assert.equal(catalog.operations.length, operations.length + 3);
  assert.equal(catalog.samples.length, combined.length);
  const structureKind = catalog.kinds.find(entry => entry.kind === 'structure');
  assert.equal(structureKind.operationIds.filter(id => id === 'demo.analyze').length, 1);

  assert.throws(() => checkRegistry(catalog.kinds, [...catalog.operations, catalog.operations.at(-2)]), /Duplicate operation demo\.analyze@2\.0\.0/);
  assert.throws(() => checkRegistry(catalog.kinds, [...catalog.operations, { ...catalog.operations[0], version: '   ' }]), /Invalid operation version/);
  assert.throws(() => checkRegistry([...catalog.kinds, catalog.kinds[0]], catalog.operations), /Duplicate kind/);
  assert.throws(
    () => checkRegistry(catalog.kinds, [...catalog.operations, { ...catalog.operations[0], id: 'dangling.op', kinds: ['unknown-kind'] }]),
    /Unregistered kind/,
  );
});

test('artifact schema registry evolves per (kind, schemaVersion) without mutating v1 inputs', () => {
  assert.equal(artifactSchemas.defaultVersion('annotation'), 1);
  assert.deepEqual(artifactSchemas.supportedVersions('annotation'), [1]);
  assert.equal(artifactSchemas.supports('annotation', 1), true);
  assert.equal(artifactSchemas.supports('annotation', 2), false);

  const v1Doc = {
    schemaVersion: 1,
    id: 'note-1',
    revision: 1,
    kind: 'annotation',
    name: 'Site note',
    sources: [{ id: 'struct-1', revision: 1 }],
    assets: [],
    provenance: {
      actorId: 'owner',
      createdAt: '2026-12-15T00:00:00Z',
      operationId: 'annotation.create',
      operationVersion: '1.0.0',
      inputs: [{ id: 'struct-1', revision: 1 }],
      parametersHash: 'a'.repeat(64),
    },
    payload: {
      anchor: {
        kind: 'molecular-object',
        parserVersion: 'archive-v1',
        granularity: 'atom',
        instance: {
          structure: { id: 'struct-1', revision: 1 },
          modelId: '1',
          assemblyId: '1',
          operatorId: '1',
          instanceId: 'assembly:1/operator:1',
          unit: 'angstrom',
          sha256: 'b'.repeat(64),
          frameId: 'source:' + 'c'.repeat(64),
        },
        objectIds: ['c'.repeat(64) + '.1'],
      },
      label: 'A',
      text: 'Legacy text',
    },
  };

  assert.equal(artifactSchemas.safeParse({ kind: 'annotation' }).reason, 'invalid-envelope');
  assert.equal(artifactSchemas.safeParse({ kind: 'annotation', schemaVersion: '1' }).reason, 'invalid-envelope');
  assert.equal(artifactSchemas.safeParse({ kind: 'annotation', schemaVersion: 0 }).reason, 'invalid-envelope');
  assert.equal(artifactSchemas.safeParse({ schemaVersion: 1 }).reason, 'invalid-envelope');
  assert.equal(artifactSchemas.safeParse({ kind: '', schemaVersion: 1 }).reason, 'invalid-envelope');
  assert.equal(artifactSchemas.safeParse({ kind: 'unknown-kind', schemaVersion: 1 }).reason, 'unknown-kind');
  assert.equal(artifactSchemas.safeParse({ ...v1Doc, schemaVersion: 2 }).reason, 'unsupported-version');
  assert.throws(() => artifactSchemas.parse({ ...v1Doc, schemaVersion: 2 }), /schemaVersion/);

  const v1Schema = artifactSchemas.schemaFor('annotation', 1);
  const v2Payload = v1Schema.shape.payload.extend({ tag: z.string().min(1) });
  const v2Schema = versionedEnvelope(2).extend({ kind: z.literal('annotation'), payload: v2Payload });
  const evolved = artifactSchemas.extend([{
    kind: 'annotation',
    defaultSchemaVersion: 2,
    supportedSchemaVersions: [1, 2],
    migration: 'upcast-v1-to-v2-on-read',
    versions: { 1: v1Schema, 2: v2Schema },
    readAdapters: {
      1: doc => ({
        ...doc,
        schemaVersion: 2,
        payload: { ...doc.payload, tag: 'from-v1' },
      }),
    },
  }]);

  assert.equal(evolved.defaultVersion('annotation'), 2);
  assert.deepEqual(evolved.supportedVersions('annotation'), [1, 2]);
  const frozenSnapshot = JSON.stringify(v1Doc);
  assert.equal(evolved.parse(v1Doc).schemaVersion, 1);
  const adapted = evolved.read(v1Doc);
  assert.equal(adapted.schemaVersion, 2);
  assert.equal(adapted.payload.tag, 'from-v1');
  assert.equal(JSON.stringify(v1Doc), frozenSnapshot);

  const v2Doc = { ...v1Doc, schemaVersion: 2, payload: { ...v1Doc.payload, tag: 'native-v2' } };
  assert.equal(evolved.read(v2Doc).payload.tag, 'native-v2');
  assert.equal(evolved.safeParse({ ...v2Doc, schemaVersion: 3 }).reason, 'unsupported-version');

  const evolvedCatalog = buildCatalog({ schemaRegistry: evolved });
  const annotationEntry = evolvedCatalog.kinds.find(entry => entry.kind === 'annotation');
  assert.equal(annotationEntry.schemaVersion, 2);
  assert.deepEqual(annotationEntry.supportedSchemaVersions, [1, 2]);
  assert.deepEqual(Object.keys(annotationEntry.schemas).sort(), ['1', '2']);

  assert.throws(() => createArtifactSchemaRegistry([{
    kind: 'broken', defaultSchemaVersion: 2, supportedSchemaVersions: [1], migration: 'none',
    versions: { 1: v1Schema },
  }]), /Default schemaVersion/);
  assert.throws(() => createArtifactSchemaRegistry([{
    kind: 'broken', defaultSchemaVersion: 1, supportedSchemaVersions: [1], migration: 'none',
    versions: { 1: v1Schema }, readAdapters: { 2: doc => doc },
  }]), /Undeclared schemaVersion 2 in readAdapters/);
});

test('compact discovery summary schema excludes JSON Schemas and validates cleanly', () => {
  const op = getOperation('selection.save', '1.0.0');
  const full = operationDescription.parse({
    id: op.id,
    version: op.version,
    description: op.description,
    effect: op.effect,
    mode: op.mode,
    permissions: op.permissions,
    errorCodes: op.errorCodes,
    kinds: op.kinds,
    inputSchema: op.input.toJSONSchema(),
    outputSchema: op.output.toJSONSchema(),
  });
  const compact = summarizeOperation(full);
  assert.deepEqual(Object.keys(compact).sort(), ['description', 'effect', 'id', 'mode', 'permissions', 'version']);
  assert.deepEqual(operationSummary.parse(compact), compact);
  assert.equal(operationSummary.safeParse(full).success, false);

  const listOp = getOperation('operation.list', '1.0.0');
  assert.deepEqual(listOp.input.parse({ detail: 'summary' }), { detail: 'summary' });
  assert.equal(listOp.input.safeParse({ detail: 'invalid' }).success, false);
  assert.deepEqual(listOp.output.parse({ operations: [compact] }), { operations: [compact] });
  assert.deepEqual(listOp.output.parse({ operations: [full] }), { operations: [full] });

  const inspectOp = getOperation('workspace.inspect', '1.0.0');
  assert.deepEqual(inspectOp.input.parse({}), {});
  assert.deepEqual(inspectOp.input.parse({ projectId: 'p', includeOperations: true }), { projectId: 'p', includeOperations: true });
  assert.deepEqual(inspectOp.output.parse({ workspaceId: 'w', availableOperations: [compact] }), {
    workspaceId: 'w', availableOperations: [compact],
  });
});
