import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { z } from '../../contracts/node_modules/zod/index.js';
import { createCore } from '@open-ai4s/core';
import {
  artifactSchemas, defineOperation, getOperation, operations as definitions, versionedEnvelope,
} from '@open-ai4s/contracts';
import catalog from '@open-ai4s/contracts/catalog.json' with { type: 'json' };
import { mountService } from '../../../apps/server/dist/index.js';
import { startStudio } from '../../../apps/studio/server.mjs';
import { connect } from '../../../packages/sdk/dist/index.js';
import { openStore } from '../dist/store.js';
import { createRegistry } from '../dist/registry.js';
import { ingestion } from '../dist/ingest.js';
import { currentIdentity } from './sample.mjs';

const run = promisify(execFile);
const sha256 = data => createHash('sha256').update(data).digest('hex');
const bytesOf = name => readFileSync(new URL('../../../examples/fixtures/data/' + name, import.meta.url));
const cliEntry = resolve('apps/cli/dist/main.js');
const pythonSrc = resolve('python/sdk/src');
const catalogPath = resolve('packages/contracts/dist/catalog.json');

function makeScratch(prefix) {
  const base = process.env.AI4S_TEST_SCRATCH ?? tmpdir();
  mkdirSync(base, { recursive: true });
  return mkdtempSync(join(base, prefix));
}

function findPython() {
  return execFileSync('uv', ['python', 'find', '3.13'], { encoding: 'utf8' }).trim();
}

async function runCli(args, { workspace, discoveryDir, stdin, expectedExit = 0 }) {
  const fullArgs = [cliEntry, ...args, '--workspace', workspace, '--discovery-dir', discoveryDir, '--json'];
  return new Promise((resolvePromise, reject) => {
    const child = execFile(process.execPath, fullArgs, {
      timeout: 20000, maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      try {
        assert.equal(error?.code ?? 0, expectedExit, stderr || args.join(' '));
        assert.equal(expectedExit ? stdout : stderr, '');
        resolvePromise(JSON.parse(expectedExit ? stderr : stdout));
      } catch (cause) { reject(cause); }
    });
    child.stdin.end(stdin ?? '');
  });
}

async function runPython(script, env) {
  const python = findPython();
  const { stdout } = await run(python, ['-X', 'utf8', '-c', script], {
    env: { ...process.env, PYTHONPATH: pythonSrc, ...env },
    timeout: 20000,
    maxBuffer: 4 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

function wrapRegistryAsCore(storage, registry, getIdentity) {
  let unmount;
  const { operations } = registry;
  return {
    serviceHost: {
      context: () => ({ workspace: storage.workspace, workspaceId: storage.workspaceId, actorId: getIdentity().actorId }),
      attach(stop) {
        unmount = stop;
        return () => { if (unmount === stop) unmount = undefined; };
      },
    },
    store: storage.store,
    uploads: { stage: registry.stage },
    operations: {
      ...operations,
      list: (input = {}) => operations.call('operation.list', input),
      describe: input => operations.call('operation.describe', input),
    },
    artifacts: { get: input => operations.call('artifact.get', input) },
    jobs: { get: input => operations.call('job.get', input) },
    projects: { inspect: input => operations.call('project.inspect', input) },
    events: { read: input => operations.call('events.subscribe', input) },
    async close() {
      try { if (unmount) await unmount(); }
      finally {
        registry.clear();
        storage.close();
      }
    },
  };
}

test('multi-version operations coexist and route accurately across Library, HTTP, TS SDK, Python SDK and CLI', async () => {
  const root = makeScratch('ai4s-multiver-');
  const workspace = join(root, 'workspace');
  const discoveryDir = join(root, 'discovery');
  mkdirSync(workspace, { recursive: true });

  const v1 = defineOperation({
    id: 'test.versioned',
    version: '1.0.0',
    description: 'Version 1 echo read',
    effect: 'read',
    permissions: 'artifact:read',
    input: z.strictObject({ projectId: z.string().min(1), tag: z.string().min(1) }),
    output: z.strictObject({ version: z.literal('1.0.0'), echoed: z.string() }),
  });
  const v2 = defineOperation({
    id: 'test.versioned',
    version: '2.0.0',
    description: 'Version 2 echo write',
    effect: 'derive',
    permissions: ['artifact:read', 'artifact:write'],
    input: z.strictObject({ projectId: z.string().min(1), tag: z.string().min(1), mode: z.enum(['fast', 'strict']) }),
    output: z.strictObject({ version: z.literal('2.0.0'), echoed: z.string(), mode: z.enum(['fast', 'strict']) }),
  });
  const v2Only = defineOperation({
    id: 'test.v2only',
    version: '2.0.0',
    description: 'Operation introduced at 2.0.0',
    effect: 'read',
    permissions: 'artifact:read',
    input: z.strictObject({ projectId: z.string().min(1) }),
    output: z.strictObject({ version: z.literal('2.0.0'), ok: z.boolean() }),
  });

  const beforeCount = definitions.length;
  definitions.push(v1, v2, v2Only);
  let core;
  try {
    let identity = { ...currentIdentity(), actorType: 'human' };
    const storage = openStore(workspace, () => identity);
    const registry = createRegistry(storage, () => identity);
    registry.bind('test.versioned', '1.0.0', ({ tag }) => ({ output: { version: '1.0.0', echoed: tag } }));
    registry.bind('test.versioned', '2.0.0', ({ tag, mode }) => ({ output: { version: '2.0.0', echoed: tag.toUpperCase(), mode } }));
    registry.bind('test.v2only', '2.0.0', () => ({ output: { version: '2.0.0', ok: true } }));

    assert.throws(() => registry.bind('test.versioned', '1.0.0', () => ({ output: {} })), /Duplicate operation test\.versioned@1\.0\.0/);
    assert.throws(() => registry.bind('test.versioned', '2.0.0', () => ({ output: {} })), /Duplicate operation test\.versioned@2\.0\.0/);

    core = wrapRegistryAsCore(storage, registry, () => identity);

  const { projectId } = registry.operations.call('project.create', { name: 'MultiVer' }, { idempotencyKey: 'proj' });

  // Library dispatch: default version resolves to 1.0.0 for test.versioned and 2.0.0 for test.v2only
  const libDefault = registry.operations.invoke('test.versioned', { projectId, tag: 'alpha' });
  assert.deepEqual(libDefault.output, { version: '1.0.0', echoed: 'alpha' });
  assert.equal(libDefault.receipt.operationVersion, '1.0.0');

  const libV1 = registry.operations.invoke('test.versioned', { projectId, tag: 'beta' }, { version: '1.0.0' });
  assert.deepEqual(libV1.output, { version: '1.0.0', echoed: 'beta' });
  assert.equal(libV1.receipt.operationVersion, '1.0.0');

  const libV2 = registry.operations.invoke('test.versioned', { projectId, tag: 'beta', mode: 'strict' }, { version: '2.0.0' });
  assert.deepEqual(libV2.output, { version: '2.0.0', echoed: 'BETA', mode: 'strict' });
  assert.equal(libV2.receipt.operationVersion, '2.0.0');

  const libV2Only = registry.operations.invoke('test.v2only', { projectId });
  assert.deepEqual(libV2Only.output, { version: '2.0.0', ok: true });
  assert.equal(libV2Only.receipt.operationVersion, '2.0.0');

  assert.throws(() => registry.operations.invoke('test.versioned', { projectId, tag: 'x' }, { version: '3.0.0' }), { code: 'NOT_FOUND' });
  assert.throws(() => registry.operations.invoke('test.v2only', { projectId }, { version: '1.0.0' }), { code: 'NOT_FOUND' });
  assert.throws(() => registry.operations.invoke('test.versioned', { projectId, tag: 'x' }, { version: '2.0.0' }), { code: 'INVALID_INPUT' });

  // Explicit operation.describe coverage for dual-version operation: omitted, 1.0.0, 2.0.0, and undeclared 9.9.9
  const descDefault = registry.operations.call('operation.describe', { projectId, id: 'test.versioned' });
  const descV1 = registry.operations.call('operation.describe', { projectId, id: 'test.versioned', version: '1.0.0' });
  const descV2 = registry.operations.call('operation.describe', { projectId, id: 'test.versioned', version: '2.0.0' });
  assert.equal(descDefault.version, '1.0.0');
  assert.deepEqual(descV1, descDefault);
  assert.equal(descV1.inputSchema.properties.mode, undefined);
  assert.equal(descV2.version, '2.0.0');
  assert.ok(descV2.inputSchema.properties.mode);
  assert.throws(() => registry.operations.call('operation.describe', { projectId, id: 'test.versioned', version: '9.9.9' }), {
    code: 'NOT_FOUND',
  });

  // Per-version permission enforcement
  const adminIdentity = identity;
  identity = {
    actorId: 'reader',
    can: (permission, scope) => scope === projectId && ['operation:read', 'project:read', 'artifact:read'].includes(permission),
  };
  const readerSummary = registry.operations.call('operation.list', { projectId, detail: 'summary' }).operations;
  const readerFull = registry.operations.call('operation.list', { projectId, detail: 'full' }).operations;
  const keyOf = entry => entry.id + '@' + entry.version;
  assert.deepEqual(readerSummary.map(keyOf), readerFull.map(keyOf));
  assert.ok(readerSummary.some(entry => keyOf(entry) === 'test.versioned@1.0.0'));
  assert.ok(!readerSummary.some(entry => keyOf(entry) === 'test.versioned@2.0.0'));
  assert.equal(registry.operations.call('test.versioned', { projectId, tag: 'ok' }, { version: '1.0.0' }).version, '1.0.0');
  assert.throws(() => registry.operations.call('test.versioned', { projectId, tag: 'no', mode: 'fast' }, { version: '2.0.0' }), { code: 'PERMISSION_DENIED' });
  assert.throws(() => registry.operations.call('operation.describe', { projectId, id: 'test.versioned', version: '2.0.0' }), { code: 'NOT_FOUND' });
  identity = adminIdentity;

  // Mount HTTP service and verify HTTP, TS SDK, CLI, and Python SDK routing
  const service = await mountService({ core, discoveryDir });
  const headers = {
    authorization: 'Bearer ' + service.token,
    'x-ai4s-workspace': service.workspaceId,
    'x-ai4s-protocol': '1',
    'content-type': 'application/json',
  };

  // HTTP direct
  const httpV2 = await fetch(service.url + '/v1/operations/test.versioned', {
    method: 'POST', headers, body: JSON.stringify({ version: '2.0.0', input: { projectId, tag: 'http', mode: 'fast' } }),
  });
  assert.equal(httpV2.status, 200);
  const httpV2Body = await httpV2.json();
  assert.deepEqual(httpV2Body.output, { version: '2.0.0', echoed: 'HTTP', mode: 'fast' });
  assert.equal(httpV2Body.receipt.operationVersion, '2.0.0');

  const httpMissing = await fetch(service.url + '/v1/operations/test.versioned', {
    method: 'POST', headers, body: JSON.stringify({ version: '9.9.9', input: { projectId, tag: 'x' } }),
  });
  assert.equal(httpMissing.status, 404);
  assert.equal((await httpMissing.json()).error.code, 'NOT_FOUND');

  const httpBadVersionType = await fetch(service.url + '/v1/operations/test.versioned', {
    method: 'POST', headers, body: JSON.stringify({ version: 2, input: { projectId, tag: 'x' } }),
  });
  assert.equal(httpBadVersionType.status, 400);
  assert.equal((await httpBadVersionType.json()).error.code, 'INVALID_INPUT');

  const httpDescribeV2 = await fetch(service.url + '/v1/operations/test.versioned?projectId=' + projectId + '&version=2.0.0', { headers });
  assert.equal(httpDescribeV2.status, 200);
  assert.equal((await httpDescribeV2.json()).version, '2.0.0');

  // TS SDK
  const sdk = await connect(service);
  try {
    const sdkDefault = await sdk.operations.invokeDynamic('test.versioned', { projectId, tag: 'sdk' });
    assert.equal(sdkDefault.receipt.operationVersion, '1.0.0');
    const sdkV2 = await sdk.operations.invokeDynamic('test.versioned', { projectId, tag: 'sdk', mode: 'strict' }, { version: '2.0.0' });
    assert.deepEqual(sdkV2.output, { version: '2.0.0', echoed: 'SDK', mode: 'strict' });
    assert.equal(sdkV2.receipt.operationVersion, '2.0.0');
    const sdkV2Only = await sdk.operations.invokeDynamic('test.v2only', { projectId });
    assert.equal(sdkV2Only.receipt.operationVersion, '2.0.0');
    await assert.rejects(sdk.operations.invokeDynamic('test.versioned', { projectId, tag: 'x' }, { version: '3.0.0' }), {
      status: 404, code: 'NOT_FOUND',
    });
    const described = await sdk.operations.describe({ projectId, id: 'test.versioned', version: '2.0.0' });
    assert.equal(described.version, '2.0.0');
    const summaryList = await sdk.operations.list({ projectId, detail: 'summary' });
    assert.ok(summaryList.operations.some(op => op.id === 'test.versioned' && op.version === '2.0.0'));
  } finally {
    await sdk.close();
  }

  // CLI
  const cliV2 = await runCli(['operation', 'call', 'test.versioned', '--input', '-', '--version', '2.0.0'], {
    workspace, discoveryDir, stdin: JSON.stringify({ projectId, tag: 'cli', mode: 'fast' }),
  });
  assert.deepEqual(cliV2.output, { version: '2.0.0', echoed: 'CLI', mode: 'fast' });
  assert.equal(cliV2.receipt.operationVersion, '2.0.0');

  const cliDefault = await runCli(['operation', 'call', 'test.versioned', '--input', '-'], {
    workspace, discoveryDir, stdin: JSON.stringify({ projectId, tag: 'cli' }),
  });
  assert.equal(cliDefault.receipt.operationVersion, '1.0.0');

  const cliUnknown = await runCli(['operation', 'call', 'test.versioned', '--input', '-', '--version', '3.0.0'], {
    workspace, discoveryDir, stdin: JSON.stringify({ projectId, tag: 'cli' }), expectedExit: 1,
  });
  assert.equal(cliUnknown.error.code, 'NOT_FOUND');

  const cliDescribeV2 = await runCli(['operation', 'describe', 'test.versioned', '--project', projectId, '--version', '2.0.0'], {
    workspace, discoveryDir,
  });
  assert.equal(cliDescribeV2.output.version, '2.0.0');
  assert.ok(cliDescribeV2.output.inputSchema.properties.mode);

  // Python SDK
  const pyResult = await runPython(`
import json, os
from open_ai4s import Client, ServiceError

with Client.discover(os.environ["WS"], os.environ["DISC"]) as client:
    pid = os.environ["PID"]
    r1 = client.invoke("test.versioned", {"projectId": pid, "tag": "py"})
    r2 = client.invoke("test.versioned", {"projectId": pid, "tag": "py", "mode": "strict"}, version="2.0.0")
    r_v2only = client.invoke("test.v2only", {"projectId": pid})
    desc2 = client.describe(pid, "test.versioned", "2.0.0")
    summary = client.operations(pid, detail="summary")
    try:
        client.invoke("test.versioned", {"projectId": pid, "tag": "x"}, version="3.0.0")
        raise AssertionError("Expected NOT_FOUND")
    except ServiceError as err:
        missing = {"status": err.status, "code": err.code}
    print(json.dumps({
        "v1": r1["receipt"]["operationVersion"],
        "v2": r2["output"],
        "v2Receipt": r2["receipt"]["operationVersion"],
        "v2Only": r_v2only["receipt"]["operationVersion"],
        "desc2": desc2["version"],
        "summaryHasV2": any(op["id"] == "test.versioned" and op["version"] == "2.0.0" for op in summary),
        "missing": missing,
    }))
`, { WS: workspace, DISC: discoveryDir, PID: projectId });
  assert.equal(pyResult.v1, '1.0.0');
  assert.deepEqual(pyResult.v2, { version: '2.0.0', echoed: 'PY', mode: 'strict' });
  assert.equal(pyResult.v2Receipt, '2.0.0');
  assert.equal(pyResult.v2Only, '2.0.0');
  assert.equal(pyResult.desc2, '2.0.0');
  assert.equal(pyResult.summaryHasV2, true);
  assert.deepEqual(pyResult.missing, { status: 404, code: 'NOT_FOUND' });
  } finally {
    definitions.length = beforeCount;
    await core?.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('frozen Stage 1 (user_version=8, archive-v1) workspace opens read-only without mutation and coexists with new writes & v2 schemas', async () => {
  const root = makeScratch('ai4s-stage1-compat-');
  const workspace = join(root, 'stage1-workspace');
  const key = idempotencyKey => ({ idempotencyKey });
  try {

  // 1. Seed a workspace with 1HHO structure + selection + annotation + scene, then freeze it in exact Stage 1 1.0.0-rc.1 layout
  let core = await createCore({ workspace, currentIdentity });
  let projectId, structureRef, selectionRef, annotationRef, sceneRef, anchor;
  try {
    projectId = core.projects.create({ name: 'Stage 1 Frozen' }, key('project')).projectId;
    const upload = core.uploads.stage({ projectId, bytes: bytesOf('1HHO.cif') });
    const imported = await core.operations.invoke('structure.import', {
      projectId, ...upload, name: '1HHO', format: 'mmCIF', parserVersion: 'archive-v1',
    }, key('1hho'));
    structureRef = imported.receipt.resultRefs[0];
    const structDoc = core.artifacts.get({ projectId, ref: structureRef });
    const index = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: structDoc.assets[1].assetId }).base64, 'base64'));
    anchor = {
      kind: 'molecular-object',
      parserVersion: 'archive-v1',
      instance: structDoc.payload.instance,
      granularity: 'atom',
      objectIds: [index.atoms[0].objectId],
    };
    selectionRef = core.selections.save({ projectId, name: 'Heme FE', anchor }, key('sel')).ref;
    annotationRef = core.annotations.create({ projectId, name: 'Note', label: 'A', text: 'Stage 1 note', anchor }, key('note')).ref;
    sceneRef = core.scenes.create({
      projectId, name: 'Scene',
      scene: { structure: structureRef, selection: selectionRef, annotations: [annotationRef], measurements: [], display: { color: 'blue' } },
    }, key('scene')).ref;
  } finally {
    await core.close();
  }

  // Strip details.schemaVersion and details.operationVersion from the structure row so it matches untouched Stage 1 1.0.0-rc.1 bytes exactly
  {
    const db = new DatabaseSync(join(workspace, 'core.sqlite'));
    try {
      assert.equal(Number(db.prepare('PRAGMA user_version').get().user_version), 8);
      const row = db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1').get(projectId, structureRef.id);
      const legacy = JSON.parse(String(row.content));
      delete legacy.details.schemaVersion;
      delete legacy.details.operationVersion;
      assert.equal('kind' in legacy, false);
      db.prepare('UPDATE revision SET content=? WHERE project_id=? AND id=? AND revision=1')
        .run(JSON.stringify(legacy), projectId, structureRef.id);
    } finally { db.close(); }
  }

  function snapshotRows() {
    const db = new DatabaseSync(join(workspace, 'core.sqlite'), { readOnly: true });
    try {
      const userVersion = Number(db.prepare('PRAGMA user_version').get().user_version);
      const rows = db.prepare('SELECT project_id, id, revision, content FROM revision ORDER BY project_id, id, revision').all();
      return {
        userVersion,
        revisions: new Map(rows.map(r => [`${r.project_id}:${r.id}@${r.revision}`, { content: String(r.content), sha256: sha256(String(r.content)) }])),
      };
    } finally { db.close(); }
  }

  function snapshotAssets() {
    const folder = join(workspace, 'assets', 'sha256');
    const files = readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => join(entry.parentPath, entry.name))
      .sort();
    return new Map(files.map(file => [file, sha256(readFileSync(file))]));
  }

  const frozenSqliteHash = sha256(readFileSync(join(workspace, 'core.sqlite')));
  const frozenRows = snapshotRows();
  const frozenAssets = snapshotAssets();
  assert.equal(frozenRows.userVersion, 8);
  assert.equal(frozenRows.revisions.size, 4);

  // 2. Phase A: Read-only identity open -> verify full readback and ZERO mutation of SQLite or assets
  const readerIdentity = () => ({
    actorId: 'stage1-reader',
    can: permission => ['operation:read', 'workspace:read', 'project:read', 'artifact:read', 'asset:read'].includes(permission),
  });
  core = await createCore({ workspace, currentIdentity: readerIdentity });
  try {
    assert.ok(core.workspace.inspect().workspaceId);
    assert.equal(core.projects.list().projects.length, 1);
    assert.equal(core.artifacts.list({ projectId }).refs.length, 4);
    const structDoc = core.artifacts.get({ projectId, ref: structureRef });
    assert.equal(structDoc.schemaVersion, 1);
    assert.equal(structDoc.kind, 'structure');
    assert.equal(structDoc.provenance.operationVersion, '1.0.0');
    assert.equal(structDoc.payload.parserVersion, 'archive-v1');
    assert.equal(structDoc.payload.atomCount, 2396);
    assert.deepEqual(core.structures.inspect({ projectId, ref: structureRef }), structDoc.payload);
    assert.deepEqual(core.selections.get({ projectId, ref: selectionRef }), { anchor });
    assert.deepEqual(core.selections.resolve({ projectId, anchor }), { anchor });
    assert.equal(core.artifacts.get({ projectId, ref: annotationRef }).payload.text, 'Stage 1 note');
    assert.equal(core.artifacts.get({ projectId, ref: sceneRef }).payload.display.color, 'blue');
    assert.deepEqual(Buffer.from(core.assets.read({ projectId, assetId: structDoc.assets[0].assetId }).base64, 'base64'), bytesOf('1HHO.cif'));
    assert.throws(() => core.annotations.update({ projectId, id: annotationRef.id, expectedRevision: 1, text: 'Denied' }, key('denied')), {
      code: 'PERMISSION_DENIED',
    });
  } finally {
    await core.close();
  }

  assert.equal(sha256(readFileSync(join(workspace, 'core.sqlite'))), frozenSqliteHash, 'Read-only open must not mutate core.sqlite');
  assert.deepEqual(snapshotRows(), frozenRows);
  assert.deepEqual(snapshotAssets(), frozenAssets);

  // 3. Phase B: Read-write open -> new writes coexist cleanly without mutating any historical Stage 1 revision bytes
  core = await createCore({ workspace, currentIdentity });
  let updatedAnnotationRef, newStructureRef;
  try {
    updatedAnnotationRef = core.annotations.update({
      projectId, id: annotationRef.id, expectedRevision: 1, text: 'Stage 2 revision',
    }, key('note-v2')).ref;
    assert.equal(updatedAnnotationRef.revision, 2);
    assert.deepEqual(core.history.diff({ projectId, from: annotationRef, to: updatedAnnotationRef }).changedPaths, ['/payload/text']);

    const upload1Ake = core.uploads.stage({ projectId, bytes: bytesOf('1AKE.cif') });
    const imported1Ake = await core.operations.invoke('structure.import', {
      projectId, ...upload1Ake, name: '1AKE', format: 'mmCIF',
    }, key('1ake'));
    newStructureRef = imported1Ake.receipt.resultRefs[0];
    const newStructDoc = core.artifacts.get({ projectId, ref: newStructureRef });
    assert.equal(newStructDoc.schemaVersion, 1);
    assert.equal(newStructDoc.provenance.operationVersion, '1.0.0');
  } finally {
    await core.close();
  }

  const afterWriteRows = snapshotRows();
  assert.equal(afterWriteRows.userVersion, 8);
  for (const [rowKey, original] of frozenRows.revisions) {
    assert.deepEqual(afterWriteRows.revisions.get(rowKey), original, 'Historical Stage 1 row mutated: ' + rowKey);
  }
  // Confirm new structure row persisted unified version metadata
  const newStructRaw = JSON.parse(afterWriteRows.revisions.get(`${projectId}:${newStructureRef.id}@1`).content);
  assert.equal(newStructRaw.details.schemaVersion, 1);
  assert.equal(newStructRaw.details.operationVersion, '1.0.0');

  // 4. Phase C: (kind, schemaVersion: 2) evolution & read-time upcasting in SQLite without mutating stored v1 bytes
  const v1AnnotationSchema = artifactSchemas.schemaFor('annotation', 1);
  const v2AnnotationSchema = versionedEnvelope(2).extend({
    kind: z.literal('annotation'),
    payload: v1AnnotationSchema.shape.payload.extend({ tag: z.string().min(1) }),
  });
  const evolvedRegistry = artifactSchemas.extend([{
    kind: 'annotation',
    defaultSchemaVersion: 2,
    supportedSchemaVersions: [1, 2],
    migration: 'upcast-v1-to-v2-on-read',
    versions: { 1: v1AnnotationSchema, 2: v2AnnotationSchema },
    readAdapters: {
      1: doc => ({ ...doc, schemaVersion: 2, payload: { ...doc.payload, tag: 'upcasted-v1' } }),
    },
  }]);

  const v2Storage = openStore(workspace, currentIdentity, { schemaRegistry: evolvedRegistry });
  let v2NoteRef;
  try {
    // Reading untouched Stage 1 v1 annotation upcasts in memory
    const adaptedV1 = v2Storage.readArtifactDocument(projectId, annotationRef);
    assert.equal(adaptedV1.schemaVersion, 2);
    assert.equal(adaptedV1.payload.tag, 'upcasted-v1');
    assert.equal(adaptedV1.payload.text, 'Stage 1 note');

    // Write a native schemaVersion: 2 annotation directly via appendRevision
    v2NoteRef = { id: 'note-schema-v2', revision: 1 };
    v2Storage.appendRevision(projectId, {
      ...v2NoteRef,
      schemaVersion: 2,
      kind: 'annotation',
      name: 'Native v2 note',
      sources: [structureRef],
      assets: [],
      provenance: {
        actorId: 'local',
        createdAt: new Date().toISOString(),
        operationId: 'annotation.create',
        operationVersion: '2.0.0',
        inputs: [structureRef],
        parametersHash: 'a'.repeat(64),
      },
      payload: { anchor, label: 'V2', text: 'Schema v2 text', tag: 'native-v2' },
    });
    const readV2 = v2Storage.readArtifactDocument(projectId, v2NoteRef);
    assert.equal(readV2.schemaVersion, 2);
    assert.equal(readV2.payload.tag, 'native-v2');

    // Unified full-envelope structure row coexists with legacy StoredRevision and supports readArtifactDocument/readIndex/readAssetRecord/listArtifacts
    const legacyStruct = v2Storage.readArtifactDocument(projectId, structureRef);
    const unifiedStructRef = { id: 'structure-unified-envelope', revision: 1 };
    v2Storage.appendRevision(projectId, {
      ...legacyStruct,
      ...unifiedStructRef,
      name: '1HHO Unified',
      payload: {
        ...legacyStruct.payload,
        instance: { ...legacyStruct.payload.instance, structure: unifiedStructRef },
      },
    });
    assert.equal(v2Storage.readArtifactDocument(projectId, unifiedStructRef).kind, 'structure');
    assert.equal(v2Storage.readIndex(projectId, unifiedStructRef).atoms.length, 2396);
    assert.ok(v2Storage.store.listArtifacts(projectId, true, 'structure').some(ref => ref.id === unifiedStructRef.id));
  } finally {
    v2Storage.close();
  }

  // Raw Stage 1 annotation row MUST still be untouched schemaVersion: 1
  const postV2Rows = snapshotRows();
  assert.deepEqual(
    postV2Rows.revisions.get(`${projectId}:${annotationRef.id}@1`),
    frozenRows.revisions.get(`${projectId}:${annotationRef.id}@1`),
  );

  // Reopening with default v1-only registry still reads Stage 1 v1 revisions cleanly and rejects v2 with UNSUPPORTED_FORMAT
  core = await createCore({ workspace, currentIdentity });
  try {
    assert.equal(core.artifacts.get({ projectId, ref: annotationRef }).schemaVersion, 1);
    assert.equal(core.artifacts.get({ projectId, ref: updatedAnnotationRef }).payload.text, 'Stage 2 revision');
    assert.throws(() => core.artifacts.get({ projectId, ref: v2NoteRef }), {
      code: 'UNSUPPORTED_FORMAT', missing: ['schemaVersion'],
    });
  } finally {
    await core.close();
  }
  } finally {
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('lightweight discovery preserves exact permission parity and reduces payload bytes across all surfaces', async () => {
  const root = makeScratch('ai4s-discovery-');
  const workspace = join(root, 'workspace');
  const discoveryDir = join(root, 'discovery');
  const key = idempotencyKey => ({ idempotencyKey });

  let identity = { ...currentIdentity(), actorType: 'human' };
  const core = await createCore({ workspace, currentIdentity: () => identity });
  try {

  const { projectId } = core.projects.create({ name: 'Discovery' }, key('proj'));
  const hiddenProjectId = core.projects.create({ name: 'Hidden' }, key('hidden')).projectId;

  const roles = {
    admin: { actorId: 'admin', actorType: 'human', can: () => true },
    writer: {
      actorId: 'writer', actorType: 'agent',
      can: (permission, scope) => (scope === undefined || scope === projectId) && [
        'workspace:read', 'operation:read', 'project:read', 'artifact:read', 'artifact:write', 'asset:read', 'events:read',
      ].includes(permission),
    },
    reader: {
      actorId: 'reader',
      can: (permission, scope) => (scope === undefined ? permission === 'workspace:read' : scope === projectId && [
        'operation:read', 'project:read', 'artifact:read', 'events:read',
      ].includes(permission)),
    },
    scopedProjectOnly: {
      actorId: 'scoped',
      can: (permission, scope) => scope === projectId && ['operation:read', 'project:read', 'events:read'].includes(permission),
    },
  };

  const pairOf = op => `${op.id}@${op.version}`;
  const summaryKeys = ['description', 'effect', 'id', 'mode', 'permissions', 'version'];
  const roleMetrics = {};

  for (const [roleName, roleIdentity] of Object.entries(roles)) {
    identity = roleIdentity;
    const full = core.operations.list({ projectId, detail: 'full' });
    const defaultList = core.operations.list({ projectId });
    const summary = core.operations.list({ projectId, detail: 'summary' });
    assert.deepEqual(defaultList, full);
    assert.deepEqual(summary.operations.map(pairOf), full.operations.map(pairOf));
    for (const item of summary.operations) {
      assert.deepEqual(Object.keys(item).sort(), summaryKeys);
      assert.equal('inputSchema' in item, false);
      assert.equal('outputSchema' in item, false);
    }
    if (roleIdentity.can('workspace:read', undefined)) {
      const inspected = core.workspace.inspect({ projectId, includeOperations: true });
      assert.deepEqual(inspected.availableOperations, summary.operations);
      assert.deepEqual(core.workspace.inspect(), { workspaceId: inspected.workspaceId });
    }
    // Hidden project must be denied for scoped roles
    if (roleName !== 'admin') {
      assert.throws(() => core.operations.list({ projectId: hiddenProjectId, detail: 'summary' }), { code: 'PERMISSION_DENIED' });
      assert.throws(() => core.operations.list({ projectId: hiddenProjectId, detail: 'full' }), { code: 'PERMISSION_DENIED' });
    }
    const fullBytes = Buffer.byteLength(JSON.stringify(full));
    const summaryBytes = Buffer.byteLength(JSON.stringify(summary));
    assert.ok(summaryBytes < fullBytes * 0.2, `Expected >80% reduction for ${roleName}, got ${summaryBytes}/${fullBytes}`);
    roleMetrics[roleName] = {
      operationCount: full.operations.length,
      fullBytes,
      summaryBytes,
      reductionPercent: Number(((1 - summaryBytes / fullBytes) * 100).toFixed(2)),
    };
  }

  // Workspace-only role (has workspace:read, NO operation:read)
  identity = { actorId: 'ws-only', can: permission => permission === 'workspace:read' };
  assert.ok(core.workspace.inspect().workspaceId);
  assert.throws(() => core.workspace.inspect({ includeOperations: true }), { code: 'PERMISSION_DENIED' });
  assert.throws(() => core.operations.list({ detail: 'summary' }), { code: 'PERMISSION_DENIED' });

  // Denied role
  identity = { actorId: 'denied', can: () => false };
  assert.throws(() => core.operations.list({ projectId, detail: 'summary' }), { code: 'PERMISSION_DENIED' });
  assert.throws(() => core.operations.list({ projectId, detail: 'full' }), { code: 'PERMISSION_DENIED' });
  assert.throws(() => core.workspace.inspect({ projectId, includeOperations: true }), { code: 'PERMISSION_DENIED' });

  // Cross-surface parity check (HTTP, TS SDK, CLI, Python SDK) on admin and reader roles
  identity = roles.admin;
  const service = await mountService({ core, discoveryDir });
  const headers = {
    authorization: 'Bearer ' + service.token,
    'x-ai4s-workspace': service.workspaceId,
    'x-ai4s-protocol': '1',
  };

  const libFull = core.operations.list({ projectId });
  const libSummary = core.operations.list({ projectId, detail: 'summary' });
  const libWorkspace = core.workspace.inspect({ projectId, includeOperations: true });

  // HTTP GET /v1/operations?detail=summary + GET /v1/operations/:id
  const httpSummary = await (await fetch(service.url + `/v1/operations?projectId=${projectId}&detail=summary`, { headers })).json();
  const httpFull = await (await fetch(service.url + `/v1/operations?projectId=${projectId}`, { headers })).json();
  const httpBadDetail = await fetch(service.url + `/v1/operations?projectId=${projectId}&detail=bogus`, { headers });
  assert.equal(httpBadDetail.status, 400);
  assert.equal((await httpBadDetail.json()).error.code, 'INVALID_INPUT');
  assert.deepEqual(httpSummary, libSummary);
  assert.deepEqual(httpFull, libFull);

  // TS SDK
  const sdk = await connect(service);
  try {
    assert.deepEqual(await sdk.operations.list({ projectId, detail: 'summary' }), libSummary);
    assert.deepEqual(await sdk.operations.list({ projectId }), libFull);
    assert.deepEqual(await sdk.workspace.inspect({ projectId, includeOperations: true }), libWorkspace);
    assert.deepEqual(await sdk.operations.describe({ projectId, id: 'selection.save' }),
      libFull.operations.find(op => op.id === 'selection.save'));
  } finally {
    await sdk.close();
  }

  // CLI
  const cliSummary = await runCli(['operation', 'list', '--project', projectId, '--summary'], { workspace, discoveryDir });
  const cliDetailSummary = await runCli(['operation', 'list', '--project', projectId, '--detail', 'summary'], { workspace, discoveryDir });
  const cliWorkspace = await runCli(['workspace', 'inspect', '--project', projectId, '--include-operations'], { workspace, discoveryDir });
  const cliDescribe = await runCli(['operation', 'describe', 'selection.save', '--project', projectId], { workspace, discoveryDir });
  assert.deepEqual(cliSummary.output, libSummary);
  assert.deepEqual(cliDetailSummary.output, libSummary);
  assert.deepEqual(cliWorkspace.output, libWorkspace);
  assert.deepEqual(cliDescribe.output, libFull.operations.find(op => op.id === 'selection.save'));

  // Python SDK
  const pyDiscovery = await runPython(`
import json, os
from open_ai4s import Client

with Client.discover(os.environ["WS"], os.environ["DISC"]) as client:
    pid = os.environ["PID"]
    full = client.operations(pid)
    summary = client.operations(pid, detail="summary")
    ws = client.workspace(pid, include_operations=True)
    described = client.describe(pid, "selection.save")
    print(json.dumps({"full": full, "summary": summary, "workspace": ws, "described": described}))
`, { WS: workspace, DISC: discoveryDir, PID: projectId });
  assert.deepEqual(pyDiscovery.summary, libSummary.operations);
  assert.deepEqual(pyDiscovery.full, libFull.operations);
  assert.deepEqual(pyDiscovery.workspace, libWorkspace);
  assert.deepEqual(pyDiscovery.described, libFull.operations.find(op => op.id === 'selection.save'));

  // Measure real discovery bytes: full catalog.json / full operation.list vs compact summary + single operation.describe
  const catalogFileBytes = readFileSync(catalogPath).byteLength;
  const fullListBytes = Buffer.byteLength(JSON.stringify(libFull));
  const summaryListBytes = Buffer.byteLength(JSON.stringify(libSummary));
  const workspaceWithOpsBytes = Buffer.byteLength(JSON.stringify(libWorkspace));
  const representativeOps = ['selection.save', 'artifact.get', 'structure.import', 'observation.bundle'];
  const describeSamples = {};
  for (const opId of representativeOps) {
    const desc = core.operations.describe({ projectId, id: opId });
    const descBytes = Buffer.byteLength(JSON.stringify(desc));
    const combinedBytes = summaryListBytes + descBytes;
    describeSamples[opId] = {
      describeBytes: descBytes,
      summaryPlusDescribeBytes: combinedBytes,
      reductionVsFullListPercent: Number(((1 - combinedBytes / fullListBytes) * 100).toFixed(2)),
      reductionVsCatalogFilePercent: Number(((1 - combinedBytes / catalogFileBytes) * 100).toFixed(2)),
    };
  }

  assert.ok(summaryListBytes < fullListBytes * 0.15, `Expected summary list <15% of full list (${summaryListBytes}/${fullListBytes})`);
  assert.ok(describeSamples['selection.save'].summaryPlusDescribeBytes < fullListBytes * 0.25);

  const report = {
    measuredAt: new Date().toISOString(),
    operationCount: catalog.operations.length,
    catalogJsonBytes: catalogFileBytes,
    adminFullListBytes: fullListBytes,
    adminSummaryListBytes: summaryListBytes,
    adminWorkspaceInspectWithOperationsBytes: workspaceWithOpsBytes,
    summaryVsFullListReductionPercent: Number(((1 - summaryListBytes / fullListBytes) * 100).toFixed(2)),
    summaryVsCatalogFileReductionPercent: Number(((1 - summaryListBytes / catalogFileBytes) * 100).toFixed(2)),
    describeSamples,
    roles: roleMetrics,
  };
  console.log('Discovery byte comparison:', JSON.stringify(report, null, 2));

  if (process.env.AI4S_DISCOVERY_REPORT) {
    mkdirSync(dirname(process.env.AI4S_DISCOVERY_REPORT), { recursive: true });
    writeFileSync(process.env.AI4S_DISCOVERY_REPORT, JSON.stringify(report, null, 2) + '\n');
  }
  } finally {
    await core.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('readIndex, viewer.snapshot and project.export/import enforce schemaRegistry across StoredRevision and unified structure rows', async () => {
  const root = makeScratch('ai4s-schema-consumers-');
  const sourceWorkspace = join(root, 'source');
  const evolvedTarget = join(root, 'evolved-target');
  const defaultTarget = join(root, 'default-target');
  for (const dir of [sourceWorkspace, evolvedTarget, defaultTarget]) mkdirSync(dir, { recursive: true });
  const key = idempotencyKey => ({ idempotencyKey });
  const identity = () => ({ actorId: 'owner', actorType: 'human', can: () => true });

  const v1Annotation = artifactSchemas.schemaFor('annotation', 1);
  const v2Annotation = versionedEnvelope(2).extend({
    kind: z.literal('annotation'),
    payload: v1Annotation.shape.payload.extend({ tag: z.string().min(1) }),
  });
  const v1Structure = artifactSchemas.schemaFor('structure', 1);
  const v2Structure = versionedEnvelope(2).extend({
    kind: z.literal('structure'),
    payload: v1Structure.shape.payload,
  });

  const evolvedAnnotationRegistry = artifactSchemas.extend([{
    kind: 'annotation',
    defaultSchemaVersion: 2,
    supportedSchemaVersions: [1, 2],
    migration: 'upcast-v1-to-v2-on-read',
    versions: { 1: v1Annotation, 2: v2Annotation },
    readAdapters: {
      1: doc => ({ ...doc, schemaVersion: 2, payload: { ...doc.payload, tag: 'from-v1' } }),
    },
  }]);

  const adaptedStructureRegistry = artifactSchemas.extend([{
    kind: 'structure',
    defaultSchemaVersion: 2,
    supportedSchemaVersions: [1, 2],
    migration: 'adapt-structure-v1-to-v2',
    versions: { 1: v1Structure, 2: v2Structure },
    readAdapters: {
      1: doc => ({ ...doc, schemaVersion: 2, payload: { ...doc.payload, parserVersion: 'archive-v1-adapted' } }),
    },
  }]);

  // Seed source workspace using evolved annotation registry
  let storage = openStore(sourceWorkspace, identity, { schemaRegistry: evolvedAnnotationRegistry });
  let registry = createRegistry(storage, identity);
  let projectId, legacyStructRef, unifiedStructRef, v2NoteRef, unifiedSceneRef, anchor, exported;
  try {
    projectId = registry.operations.call('project.create', { name: 'Evolved' }, key('proj')).projectId;
    const { uploadId } = registry.stage({ projectId, bytes: bytesOf('1HHO.cif') });
    const imported = await registry.operations.invoke('structure.import', {
      projectId, uploadId, name: '1HHO', format: 'mmCIF', parserVersion: 'archive-v1',
    }, key('1hho'));
    legacyStructRef = imported.receipt.resultRefs[0];
    const legacyDoc = registry.operations.call('artifact.get', { projectId, ref: legacyStructRef });
    const index = JSON.parse(Buffer.from(registry.operations.call('asset.read', {
      projectId, assetId: legacyDoc.assets[1].assetId,
    }).base64, 'base64'));
    anchor = {
      kind: 'molecular-object',
      parserVersion: 'archive-v1',
      instance: legacyDoc.payload.instance,
      granularity: 'atom',
      objectIds: [index.atoms[0].objectId],
    };

    // Write a schemaVersion: 2 annotation + scene referencing legacy structure, then export via project.export
    v2NoteRef = { id: 'note-v2-export', revision: 1 };
    storage.appendRevision(projectId, {
      ...v2NoteRef,
      schemaVersion: 2,
      kind: 'annotation',
      name: 'V2 note',
      sources: [legacyStructRef],
      assets: [],
      provenance: {
        actorId: 'owner',
        createdAt: new Date().toISOString(),
        operationId: 'annotation.create',
        operationVersion: '2.0.0',
        inputs: [legacyStructRef],
        parametersHash: 'a'.repeat(64),
      },
      payload: { anchor, label: 'V2', text: 'Evolved annotation', tag: 'm7-tag' },
    });
    exported = await registry.operations.call('project.export', { projectId, mode: 'share', refs: [v2NoteRef] });

    // Create a unified full-envelope structure row + scene and verify viewer.snapshot succeeds on it
    unifiedStructRef = { id: 'structure-unified-viewer', revision: 1 };
    const unifiedInstance = { ...legacyDoc.payload.instance, structure: unifiedStructRef };
    storage.appendRevision(projectId, {
      ...legacyDoc,
      ...unifiedStructRef,
      name: '1HHO Unified',
      payload: { ...legacyDoc.payload, instance: unifiedInstance },
    });
    unifiedSceneRef = registry.operations.call('scene.create', {
      projectId, name: 'Unified Scene',
      scene: { structure: unifiedStructRef, annotations: [], measurements: [], display: {} },
    }, key('unified-scene')).ref;

    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64').toString('base64');
    const detach = registry.attachViewer({
      actorId: 'owner',
      viewerId: 'viewer-unified',
      projectId,
      scene: unifiedSceneRef,
      capture: async () => ({
        projectId,
        viewerId: 'viewer-unified',
        renderer: 'test',
        rendererVersion: 'test-1',
        scene: unifiedSceneRef,
        structure: unifiedStructRef,
        frameId: unifiedInstance.frameId,
        camera: {},
        createdAt: new Date().toISOString(),
        mediaType: 'image/png',
        base64: png,
        width: 1,
        height: 1,
      }),
    });
    try {
      const snap = await registry.operations.call('viewer.snapshot', { projectId, viewerId: 'viewer-unified' });
      assert.equal(snap.width, 1);
      assert.deepEqual(snap.sources, [unifiedSceneRef, unifiedStructRef]);
    } finally {
      detach();
    }
  } finally {
    registry.clear();
    storage.close();
  }

  // Defect #2: project.import succeeds when target store uses the evolved registry and rejects with UNSUPPORTED_FORMAT on default v1-only registry
  const exportDir = join(sourceWorkspace, 'exports', exported.packageId);
  cpSync(exportDir, join(evolvedTarget, 'imports', exported.packageId), { recursive: true });
  cpSync(exportDir, join(defaultTarget, 'imports', exported.packageId), { recursive: true });

  const targetEvolvedStore = openStore(evolvedTarget, identity, { schemaRegistry: evolvedAnnotationRegistry });
  const targetEvolvedReg = createRegistry(targetEvolvedStore, identity);
  try {
    const importedCopy = await targetEvolvedReg.operations.call('project.import', { packageId: exported.packageId });
    const roundtripped = targetEvolvedStore.readArtifactDocument(importedCopy.projectId, v2NoteRef);
    assert.equal(roundtripped.schemaVersion, 2);
    assert.equal(roundtripped.payload.tag, 'm7-tag');
  } finally {
    targetEvolvedReg.clear();
    targetEvolvedStore.close();
  }

  const targetDefaultCore = await createCore({ workspace: defaultTarget, currentIdentity: identity });
  try {
    await assert.rejects(targetDefaultCore.projects.import({ packageId: exported.packageId }), { code: 'UNSUPPORTED_FORMAT' });
    assert.deepEqual(targetDefaultCore.projects.list().projects, []);
  } finally {
    await targetDefaultCore.close();
  }

  // Defect #1: structure readAdapters apply consistently via readIndex/selection.resolve for BOTH StoredRevision and unified full-envelope structure rows
  const adaptedStore = openStore(sourceWorkspace, identity, { schemaRegistry: adaptedStructureRegistry });
  const adaptedReg = createRegistry(adaptedStore, identity);
  try {
    for (const ref of [legacyStructRef, unifiedStructRef]) {
      const adaptedAnchor = {
        ...anchor,
        parserVersion: 'archive-v1-adapted',
        instance: { ...anchor.instance, structure: ref },
      };
      assert.deepEqual(adaptedReg.operations.call('selection.resolve', { projectId, anchor: adaptedAnchor }), { anchor: adaptedAnchor });
      assert.throws(() => adaptedReg.operations.call('selection.resolve', {
        projectId,
        anchor: { ...adaptedAnchor, parserVersion: 'archive-v1' },
      }), { code: 'UNRESOLVED_SELECTION', missing: ['anchor.parserVersion'] });
    }
  } finally {
    adaptedReg.clear();
    adaptedStore.close();
  }

  // Defect #1 + #6: unsupported details.schemaVersion: 2 on StoredRevision fails with UNSUPPORTED_FORMAT in selection.resolve, artifact.get, structure.inspect, and viewer.snapshot
  const db = new DatabaseSync(join(sourceWorkspace, 'core.sqlite'));
  try {
    const row = db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1').get(projectId, legacyStructRef.id);
    const stored = JSON.parse(String(row.content));
    stored.details.schemaVersion = 2;
    db.prepare('UPDATE revision SET content=? WHERE project_id=? AND id=? AND revision=1')
      .run(JSON.stringify(stored), projectId, legacyStructRef.id);
  } finally {
    db.close();
  }

  const defaultStore = openStore(sourceWorkspace, identity);
  const defaultReg = createRegistry(defaultStore, identity);
  try {
    assert.throws(() => defaultReg.operations.call('artifact.get', { projectId, ref: legacyStructRef }), {
      code: 'UNSUPPORTED_FORMAT', missing: ['schemaVersion'],
    });
    assert.throws(() => defaultReg.operations.call('structure.inspect', { projectId, ref: legacyStructRef }), {
      code: 'UNSUPPORTED_FORMAT', missing: ['schemaVersion'],
    });
    assert.throws(() => defaultReg.operations.call('selection.resolve', { projectId, anchor }), {
      code: 'UNSUPPORTED_FORMAT', missing: ['schemaVersion'],
    });
    const legacyScene = { id: 'scene-legacy-v2', revision: 1 };
    defaultStore.appendRevision(projectId, {
      ...legacyScene,
      schemaVersion: 1,
      kind: 'scene',
      name: 'Legacy Scene',
      sources: [legacyStructRef],
      assets: [],
      provenance: {
        actorId: 'owner',
        createdAt: new Date().toISOString(),
        operationId: 'scene.create',
        operationVersion: '1.0.0',
        inputs: [legacyStructRef],
        parametersHash: 'b'.repeat(64),
      },
      payload: { structure: legacyStructRef, annotations: [], measurements: [], display: {} },
    });
    const detach = defaultReg.attachViewer({
      actorId: 'owner', viewerId: 'v-bad', projectId, scene: legacyScene,
      capture: async () => { throw new Error('Should not capture'); },
    });
    try {
      await assert.rejects(async () => defaultReg.operations.call('viewer.snapshot', { projectId, viewerId: 'v-bad' }), {
        code: 'UNSUPPORTED_FORMAT', missing: ['schemaVersion'],
      });
    } finally {
      detach();
    }
  } finally {
    defaultReg.clear();
    defaultStore.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('background structure.import job idempotency is scoped by operationVersion', async () => {
  const root = makeScratch('ai4s-job-ver-');
  const workspace = join(root, 'workspace');
  mkdirSync(workspace, { recursive: true });
  const identity = () => ({ actorId: 'owner', actorType: 'human', can: () => true });

  const v1Def = getOperation('structure.import', '1.0.0');
  const v2Def = defineOperation({
    id: 'structure.import',
    version: '2.0.0',
    description: v1Def.description,
    effect: v1Def.effect,
    permissions: [...v1Def.permissions],
    mode: 'job',
    kinds: [...v1Def.kinds],
    errors: ['UNSUPPORTED_FORMAT', 'UNSUPPORTED_ASSEMBLY', 'LIMIT_EXCEEDED', 'CANCELLED'],
    input: v1Def.input,
    output: v1Def.output,
  });

  const beforeCount = definitions.length;
  definitions.push(v2Def);
  const storage = openStore(workspace, identity);
  const registry = createRegistry(storage, identity);
  const v2Ingest = ingestion(storage, identity);
  try {
    registry.bind('structure.import', '2.0.0', v2Ingest.importStructure);
    const { projectId } = registry.operations.call('project.create', { name: 'Jobs' }, { idempotencyKey: 'proj' });

    // Start and cancel a 1.0.0 background import job
    const up1 = registry.stage({ projectId, bytes: bytesOf('1HHO.cif') });
    const req1 = { projectId, name: '1HHO', format: 'mmCIF', uploadId: up1.uploadId };
    const queuedV1 = await registry.operations.invoke('structure.import', req1, {
      version: '1.0.0', idempotencyKey: 'shared-bg', background: true,
    });
    assert.equal(queuedV1.receipt.operationVersion, '1.0.0');
    registry.operations.call('job.cancel', { projectId, jobId: queuedV1.output.jobId }, { idempotencyKey: 'cancel-v1' });

    // Same-version replay returns the same 1.0.0 job handle
    const replayV1 = await registry.operations.invoke('structure.import', req1, {
      version: '1.0.0', idempotencyKey: 'shared-bg', background: true,
    });
    assert.equal(replayV1.output.jobId, queuedV1.output.jobId);
    assert.equal(replayV1.receipt.operationVersion, '1.0.0');

    // Cross-version call with the same idempotencyKey must fail INVALID_INPUT (both background and foreground)
    await assert.rejects(
      registry.operations.invoke('structure.import', req1, { version: '2.0.0', idempotencyKey: 'shared-bg', background: true }),
      { code: 'INVALID_INPUT' },
    );
    await assert.rejects(
      registry.operations.invoke('structure.import', req1, { version: '2.0.0', idempotencyKey: 'shared-bg' }),
      { code: 'INVALID_INPUT' },
    );

    // Enqueue a genuine 2.0.0 background job and verify same-version replay + completion + cross-version rejection
    const up2 = v2Ingest.stage({ projectId, bytes: bytesOf('1HHO.cif') });
    const req2 = { projectId, name: '1HHO-v2', format: 'mmCIF', uploadId: up2.uploadId };
    const queuedV2 = await registry.operations.invoke('structure.import', req2, {
      version: '2.0.0', idempotencyKey: 'bg-v2', background: true,
    });
    assert.equal(queuedV2.receipt.operationVersion, '2.0.0');
    const replayV2 = await registry.operations.invoke('structure.import', req2, {
      version: '2.0.0', idempotencyKey: 'bg-v2', background: true,
    });
    assert.equal(replayV2.output.jobId, queuedV2.output.jobId);
    assert.equal(replayV2.receipt.operationVersion, '2.0.0');

    await assert.rejects(
      registry.operations.invoke('structure.import', req2, { version: '1.0.0', idempotencyKey: 'bg-v2', background: true }),
      { code: 'INVALID_INPUT' },
    );

    const deadline = Date.now() + 10000;
    let job;
    while (Date.now() < deadline) {
      job = registry.operations.call('job.get', { projectId, jobId: queuedV2.output.jobId });
      if (job.status !== 'queued' && job.status !== 'running') break;
      await new Promise(resolvePromise => setTimeout(resolvePromise, 20));
    }
    assert.equal(job.status, 'succeeded');
    assert.equal(job.receipt.operationVersion, '2.0.0');
    const doc = registry.operations.call('artifact.get', { projectId, ref: job.receipt.resultRefs[0] });
    assert.equal(doc.provenance.operationVersion, '2.0.0');
  } finally {
    definitions.length = beforeCount;
    v2Ingest.clear();
    registry.clear();
    storage.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('Studio iframe grant proxy filters workspace.inspect availableOperations identically to operation.list', async () => {
  const root = makeScratch('ai4s-studio-grant-');
  const workspace = join(root, 'workspace');
  const discoveryDir = join(root, 'discovery');
  const core = await createCore({ workspace, currentIdentity: () => ({ actorId: 'owner', actorType: 'human', can: () => true }) });
  let studio;
  try {
    const workspaceId = core.workspace.inspect().workspaceId;
    const { projectId } = core.projects.create({ name: 'Embedded' }, { idempotencyKey: 'proj' });
    await mountService({ core, discoveryDir });
    studio = await startStudio({ workspace, discoveryDir, embedOrigin: 'http://127.0.0.1:41234' });

    async function callGrant(grant, id, input) {
      const response = await fetch(studio.url + '/call', {
        method: 'POST',
        headers: {
          origin: studio.url,
          'content-type': 'application/json',
          'x-editor-grant': grant.secret,
          'x-editor-session': grant.sessionId,
        },
        body: JSON.stringify({ id, input }),
      });
      assert.equal(response.status, 200);
      return response.json();
    }

    const readGrant = await studio.frames.issue({ workspaceId, projectId, access: 'read', expiresAt: Date.now() + 60000 });
    const readList = (await callGrant(readGrant, 'operation.list', { projectId, detail: 'summary' })).output.operations;
    const readInspect = (await callGrant(readGrant, 'workspace.inspect', { projectId, includeOperations: true })).output.availableOperations;
    assert.deepEqual(readInspect, readList);
    assert.ok(!readInspect.some(op => ['scene.save', 'annotation.create', 'project.create', 'candidate.accept'].includes(op.id)));

    const editGrant = await studio.frames.issue({ workspaceId, projectId, access: 'edit', expiresAt: Date.now() + 60000 });
    const editList = (await callGrant(editGrant, 'operation.list', { projectId, detail: 'summary' })).output.operations;
    const editInspect = (await callGrant(editGrant, 'workspace.inspect', { projectId, includeOperations: true })).output.availableOperations;
    assert.deepEqual(editInspect, editList);
    assert.ok(editInspect.some(op => op.id === 'scene.save'));
    assert.ok(!editInspect.some(op => op.id === 'project.create'));
  } finally {
    await studio?.close();
    await core.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
});
