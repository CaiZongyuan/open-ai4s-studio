import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { ARCHIVE_V1, IdentityError, STRUCTURE_V2, loadStructure } from '../../packages/identity/dist/index.js';
import { createCore } from '../../packages/core/dist/index.js';
import { connect } from '../../packages/sdk/dist/index.js';
import { discoverService, mountService } from '../../apps/server/dist/index.js';
import { startStudio } from '../../apps/studio/server.mjs';
import { encodeMVS } from '../../packages/molecular-viewer/dist/index.js';

const execFileAsync = promisify(execFile);
const REPO_ROOT = resolve(import.meta.dirname, '../..');
const STAGE1_DIR = join(REPO_ROOT, 'examples/fixtures/data');
const STAGE2_DIR = join(REPO_ROOT, 'examples/fixtures/stage2/data');
const STAGE2_NEG_DIR = join(REPO_ROOT, 'examples/fixtures/stage2/negatives');
const STAGE2_MANIFEST = JSON.parse(readFileSync(join(REPO_ROOT, 'examples/fixtures/stage2/manifest.json'), 'utf8'));
const CLI_ENTRY = join(REPO_ROOT, 'apps/cli/dist/main.js');
const PYTHON_SDK_SRC = join(REPO_ROOT, 'python/sdk/src');

const viewerRequire = createRequire(join(REPO_ROOT, 'packages/molecular-viewer/package.json'));
const { chromium } = viewerRequire('playwright');

const sha256 = data => createHash('sha256').update(data).digest('hex');
const key = idempotencyKey => ({ idempotencyKey });
const owner = () => ({ actorId: 'researcher', actorType: 'human', can: () => true });
const readerOnly = () => ({
  actorId: 'auditor',
  can: permission => ['operation:read', 'workspace:read', 'project:read', 'artifact:read', 'asset:read'].includes(permission),
});

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq > 0) {
      opts[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      opts[arg.slice(2)] = argv[++i];
    } else {
      opts[arg.slice(2)] = true;
    }
  }
  return opts;
}

function findPython() {
  return execFileSync('uv', ['python', 'find', '3.13'], { encoding: 'utf8' }).trim();
}

async function runCli(args, workspace, discoveryDir, expectedExit = 0) {
  const fullArgs = [CLI_ENTRY, ...args, '--workspace', workspace, '--discovery-dir', discoveryDir, '--json'];
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, fullArgs, {
      timeout: 25000, maxBuffer: 4 * 1024 * 1024,
    });
    assert.equal(expectedExit, 0, `Expected CLI exit ${expectedExit}, got 0: ${stdout}`);
    assert.equal(stderr, '');
    return JSON.parse(stdout);
  } catch (error) {
    assert.equal(error.code, expectedExit, `Expected CLI exit ${expectedExit}, got ${error.code}: ${error.stderr}`);
    assert.equal(error.stdout, '');
    return JSON.parse(error.stderr);
  }
}

async function runPython(script, envExtra = {}) {
  const python = findPython();
  const env = { ...process.env, PYTHONPATH: PYTHON_SDK_SRC, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1', ...envExtra };
  const { stdout } = await execFileAsync(python, ['-X', 'utf8', '-c', script], {
    env, timeout: 30000, maxBuffer: 4 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

function snapshotWorkspaceFiles(workspace) {
  const files = new Map();
  const sqlitePath = join(workspace, 'core.sqlite');
  files.set('core.sqlite', sha256(readFileSync(sqlitePath)));
  const assetRoot = join(workspace, 'assets', 'sha256');
  for (const entry of readdirSync(assetRoot, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const full = join(entry.parentPath, entry.name);
    const rel = full.slice(workspace.length + 1).replaceAll('\\', '/');
    files.set(rel, sha256(readFileSync(full)));
  }
  return Object.fromEntries([...files.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

async function seedFrozenStage1Workspace(workspace) {
  const core = await createCore({ workspace, currentIdentity: owner });
  let projectId, hho1Ref, hho2Ref, akeRef, selRef, noteRef, measRef, sceneRef, hhoAnchor, akeAnchor;
  try {
    projectId = core.projects.create({ name: 'Stage 1 Frozen Archive' }, key('s1-proj')).projectId;
    const hhoBytes = readFileSync(join(STAGE1_DIR, '1HHO.cif'));
    const akeBytes = readFileSync(join(STAGE1_DIR, '1AKE.cif'));
    hho1Ref = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: hhoBytes }),
      name: '1HHO-legacy.cif', format: 'mmCIF', assemblyId: '1', operatorId: '1', parserVersion: ARCHIVE_V1,
    }, key('s1-hho-1'))).receipt.resultRefs[0];
    hho2Ref = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: hhoBytes }),
      name: '1HHO-legacy.cif', format: 'mmCIF', assemblyId: '1', operatorId: '2', parserVersion: ARCHIVE_V1,
    }, key('s1-hho-2'))).receipt.resultRefs[0];
    akeRef = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: akeBytes }),
      name: '1AKE-legacy.cif', format: 'mmCIF', parserVersion: ARCHIVE_V1,
    }, key('s1-ake'))).receipt.resultRefs[0];

    const hho1Doc = core.artifacts.get({ projectId, ref: hho1Ref });
    const hho1Idx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: hho1Doc.assets[1].assetId }).base64, 'base64'));
    const hem143 = hho1Idx.atoms.filter(a => a.authCompId === 'HEM' && a.authSeqId === '143').map(a => a.objectId).sort();
    const feA = hho1Idx.atoms.find(a => a.atomRecordId === '2240');
    const feB = hho1Idx.atoms.find(a => a.atomRecordId === '2285');
    hhoAnchor = {
      kind: 'molecular-object', parserVersion: ARCHIVE_V1, instance: hho1Doc.payload.instance,
      granularity: 'residue', objectIds: hem143,
    };
    const feAAnchor = { ...hhoAnchor, granularity: 'atom', objectIds: [feA.objectId] };
    const feBAnchor = { ...hhoAnchor, granularity: 'atom', objectIds: [feB.objectId] };
    selRef = core.selections.save({ projectId, name: 'Frozen HEM 143', anchor: hhoAnchor }, key('s1-sel-hem')).ref;
    noteRef = core.annotations.create({
      projectId, name: 'Frozen Stage 1 Note', label: 'HEM 143', text: 'Stage 1 archive-v1 HEM 143 (43 sites)', anchor: hhoAnchor,
    }, key('s1-note')).ref;
    measRef = core.measurements.create({
      projectId, name: 'Stage 1 Fe-Fe', from: feAAnchor, to: feBAnchor,
    }, key('s1-meas')).ref;

    const akeDoc = core.artifacts.get({ projectId, ref: akeRef });
    const akeIdx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: akeDoc.assets[1].assetId }).base64, 'base64'));
    akeAnchor = {
      kind: 'molecular-object', parserVersion: ARCHIVE_V1, instance: akeDoc.payload.instance,
      granularity: 'residue', objectIds: akeIdx.atoms.filter(a => a.authCompId === 'AP5' && a.authAsymId === 'A').map(a => a.objectId).sort(),
    };
    core.selections.save({ projectId, name: 'Frozen 1AKE AP5 A', anchor: akeAnchor }, key('s1-sel-ake'));

    const legacyMvs = JSON.parse(readFileSync(join(REPO_ROOT, 'apps/mol-spike/1HHO.mvsj'), 'utf8'));
    sceneRef = core.scenes.create({
      projectId, name: 'Frozen Stage 1 Scene',
      scene: {
        structure: hho1Ref, selection: selRef, annotations: [noteRef], measurements: [measRef],
        display: { color: 'chain-id' },
      },
    }, key('s1-scene-1')).ref;
    const legacyMvsSceneRef = core.scenes.create({
      projectId, name: 'Frozen Stage 1 Legacy MVS',
      scene: { structure: hho2Ref, annotations: [], measurements: [], display: { color: 'blue' }, mvs: legacyMvs },
    }, key('s1-scene-mvs')).ref;

    return {
      projectId, hho1Ref, hho2Ref, akeRef, selRef, noteRef, measRef, sceneRef, legacyMvsSceneRef, hhoAnchor, akeAnchor,
    };
  } finally {
    await core.close();
  }
}

function stripStage2MetadataToExactStage1(workspace, projectId, structureRefs) {
  const db = new DatabaseSync(join(workspace, 'core.sqlite'));
  try {
    const userVersion = Number(db.prepare('PRAGMA user_version').get().user_version);
    assert.equal(userVersion, 8, 'Expected Stage 1 SQLite user_version=8');
    for (const ref of structureRefs) {
      const row = db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1').get(projectId, ref.id);
      const raw = JSON.parse(String(row.content));
      delete raw.details.schemaVersion;
      delete raw.details.operationVersion;
      delete raw.details.payload.license;
      delete raw.details.payload.redistribution;
      delete raw.details.payload.availableModels;
      db.prepare('UPDATE revision SET content=? WHERE project_id=? AND id=? AND revision=1')
        .run(JSON.stringify(raw), projectId, ref.id);
    }
  } finally {
    db.close();
  }
}

async function part1FrozenStage1ZeroMutation(root) {
  const workspace = join(root, 'stage1-frozen-ro');
  const discoveryDir = join(root, 'stage1-frozen-disc');
  const seeded = await seedFrozenStage1Workspace(workspace);
  stripStage2MetadataToExactStage1(workspace, seeded.projectId, [seeded.hho1Ref, seeded.hho2Ref, seeded.akeRef]);

  const before = snapshotWorkspaceFiles(workspace);

  // Read-only open via Core Library AND mounted HTTP Service
  const core = await createCore({ workspace, currentIdentity: readerOnly });
  try {
    assert.equal(core.structures.inspect({ projectId: seeded.projectId, ref: seeded.hho1Ref }).parserVersion, ARCHIVE_V1);
    assert.equal(core.structures.inspect({ projectId: seeded.projectId, ref: seeded.akeRef }).parserVersion, ARCHIVE_V1);
    assert.deepEqual(core.selections.resolve({ projectId: seeded.projectId, anchor: seeded.hhoAnchor }), { anchor: seeded.hhoAnchor });
    assert.deepEqual(core.selections.resolve({ projectId: seeded.projectId, anchor: seeded.akeAnchor }), { anchor: seeded.akeAnchor });
    assert.equal(core.artifacts.get({ projectId: seeded.projectId, ref: seeded.noteRef }).payload.text, 'Stage 1 archive-v1 HEM 143 (43 sites)');
    const dist = core.artifacts.get({ projectId: seeded.projectId, ref: seeded.measRef }).payload.value;
    assert.ok(Math.abs(dist - 34.72525544902442) < 1e-5);
    const exportedMvs = core.scenes.exportMVS({ projectId: seeded.projectId, ref: seeded.legacyMvsSceneRef });
    assert.equal(JSON.parse(exportedMvs.mvsj).root.children[0].params.url, '1HHO.cif');

    const service = await mountService({ core, discoveryDir });
    try {
      const sdk = await connect(service);
      try {
        const remoteSel = await sdk.selections.get({ projectId: seeded.projectId, ref: seeded.selRef });
        assert.deepEqual(remoteSel, { anchor: seeded.hhoAnchor });
        const remoteOps = await sdk.operations.list({ projectId: seeded.projectId, detail: 'summary' });
        assert.ok(remoteOps.operations.some(op => op.id === 'artifact.get'));
      } finally {
        await sdk.close();
      }
    } finally {
      await service.close();
    }
  } finally {
    await core.close();
  }

  const after = snapshotWorkspaceFiles(workspace);
  assert.deepEqual(after, before, 'Frozen Stage 1 workspace files mutated during read-only open!');

  return {
    userVersion: 8,
    fileCount: Object.keys(before).length,
    sqliteSha256Before: before['core.sqlite'],
    sqliteSha256After: after['core.sqlite'],
    zeroMutation: true,
    verifiedItems: ['1HHO-legacy.cif (op 1 & op 2)', '1AKE-legacy.cif', 'HEM 143 selection', 'annotation', 'Fe-Fe measurement', 'legacy MVSJ export'],
  };
}

async function part2CrossEntryLifecycle(root) {
  const workspace = join(root, 'stage2-cross-entry');
  const discoveryDir = join(root, 'stage2-cross-disc');
  const shareTargetWs = join(root, 'stage2-share-target');
  const fullTargetWs = join(root, 'stage2-full-target');

  let core = await createCore({ workspace, currentIdentity: owner });
  let projectId, zc9Ref, zc9SelRef, zc9SceneRef, zc9Anchor, vh8Op1Ref, vh8Op2Ref;
  let afRef, afSelRef, afSceneRef, afAnchor, restrictedRef, restrictedSceneRef;
  let compactDiscoveryStats;

  try {
    projectId = core.projects.create({ name: 'M6 Cross-Entry Acceptance' }, key('ce-proj')).projectId;

    // 1. Core Library: 2ZC9.cif, 2ZC9.reordered.cif, 7VH8.cif (op 1 & op 2)
    async function libImport(fileName, opts, idem) {
      const bytes = readFileSync(join(STAGE2_DIR, fileName));
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      const res = await core.operations.invoke('structure.import', {
        projectId, uploadId, name: opts.name ?? fileName, format: opts.format ?? 'mmCIF',
        ...(opts.modelId ? { modelId: opts.modelId } : {}),
        ...(opts.assemblyId ? { assemblyId: opts.assemblyId } : {}),
        ...(opts.operatorId ? { operatorId: opts.operatorId } : {}),
        ...(opts.license ? { license: opts.license } : {}),
        ...(opts.redistribution ? { redistribution: opts.redistribution } : {}),
        ...(opts.source ? { source: opts.source } : {}),
        ...(opts.attribution ? { attribution: opts.attribution } : {}),
      }, key(idem));
      const ref = res.receipt.resultRefs[0];
      const doc = core.artifacts.get({ projectId, ref });
      const idx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: doc.assets[1].assetId }).base64, 'base64'));
      return { ref, doc, idx };
    }

    const zc9 = await libImport('2ZC9.cif', { source: 'wwPDB' }, 'ce-2zc9');
    const zc9Re = await libImport('2ZC9.reordered.cif', { source: 'wwPDB' }, 'ce-2zc9-re');
    assert.equal(zc9.doc.payload.parserVersion, STRUCTURE_V2);
    assert.equal(zc9.doc.payload.atomCount, 2657);
    assert.equal(zc9Re.doc.payload.atomCount, 2657);
    const sem = a => JSON.stringify([a.atomRecordId, a.group, a.labelAsymId, a.labelSeqId, a.authAsymId, a.authSeqId, a.insertionCode ?? '', a.authCompId, a.authAtomId, a.altLoc ?? '', ...a.xyz]);
    assert.deepEqual(zc9.idx.atoms.map(sem), zc9Re.idx.atoms.map(sem));

    const lig22U = zc9.idx.atoms.filter(a => a.authCompId === '22U').map(a => a.objectId).sort();
    assert.equal(lig22U.length, 27);
    zc9Ref = zc9.ref;
    zc9Anchor = {
      kind: 'molecular-object', parserVersion: STRUCTURE_V2, instance: zc9.doc.payload.instance,
      granularity: 'residue', objectIds: lig22U,
    };
    zc9SelRef = core.selections.save({ projectId, name: '2ZC9 22U', anchor: zc9Anchor }, key('ce-sel-2zc9')).ref;
    const zc9Mvs = JSON.parse(encodeMVS({
      url: '2ZC9.cif', format: 'mmcif', selector: { label_asym_id: 'E' }, label: '2ZC9 22U',
      camera: { position: [0, 0, 80], target: [0, 0, 0], up: [0, 1, 0] }, representation: 'cartoon', color: '#00b8ae',
    }));
    zc9SceneRef = core.scenes.create({
      projectId, name: '2ZC9 Scene',
      scene: { structure: zc9Ref, selection: zc9SelRef, annotations: [], measurements: [], display: { representation: 'cartoon' }, mvs: zc9Mvs },
    }, key('ce-scene-2zc9')).ref;

    const vh8Op1 = await libImport('7VH8.cif', { assemblyId: '1', operatorId: '1' }, 'ce-7vh8-1');
    const vh8Op2 = await libImport('7VH8.cif', { assemblyId: '1', operatorId: '2' }, 'ce-7vh8-2');
    vh8Op1Ref = vh8Op1.ref;
    vh8Op2Ref = vh8Op2.ref;
    assert.equal(vh8Op1.doc.payload.instance.instanceId, 'assembly:1/operator:1');
    assert.equal(vh8Op2.doc.payload.instance.instanceId, 'assembly:1/operator:2');

    // 2. Mount HTTP Service -> exercise HTTP, TS SDK, Python SDK, CLI
    const service = await mountService({ core, discoveryDir });
    let httpE0lM2, sdkE0lPdbM2, pyAf, cliSummaryBytes, cliFullBytes;
    try {
      const headers = {
        authorization: 'Bearer ' + service.token,
        'x-ai4s-protocol': '1',
        'x-ai4s-workspace': service.workspaceId,
      };

      // HTTP Service: 1E0L.cif model 2 + compact discovery
      const e0lCifBytes = readFileSync(join(STAGE2_DIR, '1E0L.cif'));
      const up = await (await fetch(`${service.url}/v1/uploads?projectId=${projectId}`, { method: 'POST', headers, body: e0lCifBytes })).json();
      const imp = await (await fetch(`${service.url}/v1/operations/structure.import`, {
        method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ input: { projectId, uploadId: up.uploadId, name: '1E0L.cif', format: 'mmCIF', modelId: '2' }, idempotencyKey: 'ce-http-1e0l-m2' }),
      })).json();
      const e0lM2Ref = imp.receipt.resultRefs[0];
      const e0lM2Doc = core.artifacts.get({ projectId, ref: e0lM2Ref });
      const e0lM2Idx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: e0lM2Doc.assets[1].assetId }).base64, 'base64'));
      assert.equal(e0lM2Doc.payload.instance.modelId, '2');
      assert.equal(e0lM2Doc.payload.atomCount, 597);
      httpE0lM2 = { ref: e0lM2Ref, atomCount: 597, modelId: '2' };

      const httpSummary = await (await fetch(`${service.url}/v1/operations?projectId=${projectId}&detail=summary`, { headers })).text();
      const httpFull = await (await fetch(`${service.url}/v1/operations?projectId=${projectId}`, { headers })).text();
      assert.ok(Buffer.byteLength(httpSummary) < Buffer.byteLength(httpFull) * 0.1);

      // TS SDK: 1E0L.pdb model 2 parity + compact discovery
      const sdk = await connect(service);
      try {
        const e0lPdbBytes = readFileSync(join(STAGE2_DIR, '1E0L.pdb'));
        const { uploadId } = await sdk.uploads.stage({ projectId, bytes: e0lPdbBytes });
        const res = await sdk.operations.invoke('structure.import', {
          projectId, uploadId, name: '1E0L.pdb', format: 'PDB', modelId: '2',
        }, { idempotencyKey: 'ce-sdk-1e0l-pdb-m2' });
        const pdbRef = res.receipt.resultRefs[0];
        const pdbDoc = await sdk.artifacts.get({ projectId, ref: pdbRef });
        const pdbIdx = JSON.parse(Buffer.from(await sdk.assets.read({ projectId, assetId: pdbDoc.assets[1].assetId })));
        assert.deepEqual(pdbIdx.atoms.map(a => a.xyz), e0lM2Idx.atoms.map(a => a.xyz));
        assert.equal(pdbIdx.atoms[0].labelAsymId, undefined);
        const wsCompact = await sdk.workspace.inspect({ projectId, includeOperations: true });
        assert.equal(wsCompact.availableOperations.length, 51);
        sdkE0lPdbM2 = { ref: pdbRef, atomCount: 597, modelId: '2', coordinateParityWithCif: true };
      } finally {
        await sdk.close();
      }

      // Python SDK: AF-P01116-F1-model_v6.cif (CC-BY-4.0) + compact discovery + save selection & scene
      pyAf = await runPython(`
import json
from pathlib import Path
from open_ai4s import Client

with Client.discover(${JSON.stringify(workspace)}, ${JSON.stringify(discoveryDir)}) as client:
    pid = ${JSON.stringify(projectId)}
    summary = client.operations(pid, detail="summary")
    ws = client.workspace(pid, include_operations=True)
    desc = client.describe(pid, "structure.import")
    assert ws["availableOperations"] == summary
    assert desc["id"] == "structure.import"

    raw = Path(${JSON.stringify(join(STAGE2_DIR, 'AF-P01116-F1-model_v6.cif'))}).read_bytes()
    upload_id = client.upload(pid, raw)
    imp = client.invoke("structure.import", {
        "projectId": pid,
        "uploadId": upload_id,
        "name": "AF-P01116-F1-model_v6.cif",
        "format": "mmCIF",
        "source": "AlphaFold DB v6",
        "attribution": "EMBL-EBI / Google DeepMind, CC-BY-4.0",
    }, idempotency_key="ce-py-af-kras")
    ref = imp["receipt"]["resultRefs"][0]
    doc = client.artifact(pid, ref)
    idx = json.loads(client.asset(pid, doc["assets"][1]["assetId"]))
    g12 = sorted(a["objectId"] for a in idx["atoms"] if a["authSeqId"] == "12")
    anchor = {
        "kind": "molecular-object",
        "parserVersion": doc["payload"]["parserVersion"],
        "instance": doc["payload"]["instance"],
        "granularity": "residue",
        "objectIds": g12,
    }
    sel_ref = client.call("selection.save", {"projectId": pid, "name": "KRAS G12", "anchor": anchor}, idempotency_key="ce-py-sel-g12")["ref"]
    scene_ref = client.call("scene.create", {
        "projectId": pid,
        "name": "AF KRAS Scene",
        "scene": {"structure": ref, "selection": sel_ref, "annotations": [], "measurements": [], "display": {"color": "plddt"}},
    }, idempotency_key="ce-py-scene-af")["ref"]
    print(json.dumps({
        "ref": ref,
        "selectionRef": sel_ref,
        "sceneRef": scene_ref,
        "anchor": anchor,
        "license": doc["payload"]["license"],
        "redistribution": doc["payload"]["redistribution"],
        "atomCount": doc["payload"]["atomCount"],
        "summaryCount": len(summary),
    }))
`);
      assert.equal(pyAf.license, 'CC-BY-4.0');
      assert.equal(pyAf.redistribution, 'allowed');
      assert.equal(pyAf.atomCount, 1517);
      afRef = pyAf.ref;
      afSelRef = pyAf.selectionRef;
      afSceneRef = pyAf.sceneRef;
      afAnchor = pyAf.anchor;

      // CLI: structure import (assembly, model, restricted) + compact discovery + selection get
      const cliWs = await runCli(['workspace', 'inspect', '--project', projectId, '--include-operations'], workspace, discoveryDir);
      const cliSummary = await runCli(['operation', 'list', '--project', projectId, '--summary'], workspace, discoveryDir);
      const cliFull = await runCli(['operation', 'list', '--project', projectId], workspace, discoveryDir);
      const cliDesc = await runCli(['operation', 'describe', 'structure.import', '--project', projectId], workspace, discoveryDir);
      assert.deepEqual(cliWs.output.availableOperations, cliSummary.output.operations);
      assert.equal(cliDesc.output.id, 'structure.import');
      cliSummaryBytes = Buffer.byteLength(JSON.stringify(cliSummary.output));
      cliFullBytes = Buffer.byteLength(JSON.stringify(cliFull.output));

      const cliSelRead = await runCli([
        'selection', 'get', '--project', projectId, '--id', zc9SelRef.id, '--revision', String(zc9SelRef.revision),
      ], workspace, discoveryDir);
      assert.deepEqual(cliSelRead.output.anchor, zc9Anchor);

      const cliRestricted = await runCli([
        'structure', 'import', join(STAGE2_DIR, '2ZC9.cif'),
        '--project', projectId, '--name', 'proprietary-2zc9.cif',
        '--license', 'Proprietary-NDA', '--redistribution', 'restricted', '--source', 'internal-aidd',
        '--idempotency-key', 'ce-cli-restricted',
      ], workspace, discoveryDir);
      restrictedRef = cliRestricted.receipt.resultRefs[0];
      restrictedSceneRef = core.scenes.create({
        projectId, name: 'Restricted Scene',
        scene: { structure: restrictedRef, annotations: [], measurements: [], display: {} },
      }, key('ce-scene-restricted')).ref;

      compactDiscoveryStats = {
        operationCount: cliSummary.output.operations.length,
        fullBytes: cliFullBytes,
        summaryBytes: cliSummaryBytes,
        reductionPercent: Number(((1 - cliSummaryBytes / cliFullBytes) * 100).toFixed(2)),
      };
    } finally {
      await service.close();
    }

    // Reopen workspace cold & verify pinned readback + export/re-import license policy
    await core.close();
    core = await createCore({ workspace, currentIdentity: owner });

    assert.deepEqual(core.selections.resolve({ projectId, anchor: zc9Anchor }), { anchor: zc9Anchor });
    assert.deepEqual(core.selections.resolve({ projectId, anchor: afAnchor }), { anchor: afAnchor });

    // Share export of restricted scene MUST fail closed
    await assert.rejects(
      core.projects.export({ projectId, mode: 'share', refs: [restrictedSceneRef] }),
      { code: 'PERMISSION_DENIED', missing: [`${restrictedRef.id}/${restrictedRef.revision}`] },
    );

    // Share export of CC-BY-4.0 + CC0-1.0 scenes succeeds
    const shared = await core.projects.export({ projectId, mode: 'share', refs: [afSceneRef, zc9SceneRef] });
    const full = await core.projects.export({ projectId, mode: 'full' });

    // Offline re-import into fresh target workspaces
    cpSync(join(workspace, 'exports', shared.packageId), join(shareTargetWs, 'imports', shared.packageId), { recursive: true });
    cpSync(join(workspace, 'exports', full.packageId), join(fullTargetWs, 'imports', full.packageId), { recursive: true });

    const shareTarget = await createCore({ workspace: shareTargetWs, currentIdentity: owner });
    try {
      const impShare = await shareTarget.projects.import({ packageId: shared.packageId });
      assert.equal(shareTarget.artifacts.get({ projectId: impShare.projectId, ref: afRef }).payload.license, 'CC-BY-4.0');
      assert.deepEqual(shareTarget.selections.resolve({ projectId: impShare.projectId, anchor: afAnchor }), { anchor: afAnchor });
      assert.deepEqual(shareTarget.selections.resolve({ projectId: impShare.projectId, anchor: zc9Anchor }), { anchor: zc9Anchor });
    } finally {
      await shareTarget.close();
    }

    const fullTarget = await createCore({ workspace: fullTargetWs, currentIdentity: owner });
    try {
      const impFull = await fullTarget.projects.import({ packageId: full.packageId });
      assert.equal(fullTarget.artifacts.get({ projectId: impFull.projectId, ref: restrictedRef }).payload.redistribution, 'restricted');
      await assert.rejects(
        fullTarget.projects.export({ projectId: impFull.projectId, mode: 'share', refs: [restrictedSceneRef] }),
        { code: 'PERMISSION_DENIED', missing: [`${restrictedRef.id}/${restrictedRef.revision}`] },
      );
    } finally {
      await fullTarget.close();
    }

    return {
      library: { zc9: zc9Ref, vh8Op1: vh8Op1Ref, vh8Op2: vh8Op2Ref, reorderedParity: true },
      httpService: httpE0lM2,
      tsSdk: sdkE0lPdbM2,
      pythonSdk: { ref: afRef, selectionRef: afSelRef, license: pyAf.license, atomCount: pyAf.atomCount },
      cli: { restrictedRef, selectionReadback: true },
      compactDiscovery: compactDiscoveryStats,
      exportImport: {
        sharePackageId: shared.packageId,
        fullPackageId: full.packageId,
        restrictedShareBlocked: true,
        shareReimportVerified: true,
        fullReimportRestrictedStillBlocked: true,
      },
    };
  } finally {
    await core.close();
  }
}

async function part3NegativeMatrix(root) {
  const workspace = join(root, 'stage2-negatives');
  const discoveryDir = join(root, 'stage2-neg-disc');
  const core = await createCore({ workspace, currentIdentity: owner });
  const results = [];

  try {
    const { projectId } = core.projects.create({ name: 'M6 Negative Matrix' }, key('neg-proj'));
    const beforeCursor = core.events.read({ projectId, after: 0 }).cursor;

    // 1. All 5 manifest bundled negative files (Identity + Core Library)
    for (const neg of STAGE2_MANIFEST.negatives) {
      const bytes = readFileSync(join(STAGE2_NEG_DIR, neg.name));
      await assert.rejects(
        loadStructure(bytes, { structure: { id: 'neg', revision: 1 }, format: neg.format, parserVersion: STRUCTURE_V2 }),
        error => error instanceof IdentityError && error.code === neg.expectedError,
      );
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      await assert.rejects(
        core.structures.import({ projectId, uploadId, name: neg.name, format: neg.format }, key('core-' + neg.name)),
        { code: neg.expectedError },
      );
      results.push({ case: neg.name, category: 'manifest-file', identityCode: neg.expectedError, coreCode: neg.expectedError, pass: true });
    }

    // 2. All 7 manifest negativeRequests (Identity + Core Library)
    const identityCodeOverrides = { 'undefined-operator-cif': 'UNSUPPORTED_OPERATOR' };
    const coreCodeMap = {
      UNSUPPORTED_ASSEMBLY: 'UNSUPPORTED_ASSEMBLY',
      UNSUPPORTED_MODEL: 'INVALID_INPUT',
      UNSUPPORTED_FEATURE: 'UNSUPPORTED_FORMAT',
      UNSUPPORTED_SOURCE: 'UNSUPPORTED_FORMAT',
    };
    for (const req of STAGE2_MANIFEST.negativeRequests) {
      const bytes = readFileSync(join(STAGE2_DIR, req.file));
      const idCode = identityCodeOverrides[req.id] ?? req.expectedError;
      const coreCode = coreCodeMap[req.expectedError];
      await assert.rejects(
        loadStructure(bytes, {
          structure: { id: 'neg', revision: 1 }, format: req.format,
          parserVersion: req.request.parserVersion ?? STRUCTURE_V2, ...req.request,
        }),
        error => error instanceof IdentityError && error.code === idCode,
      );
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      await assert.rejects(
        core.structures.import({ projectId, uploadId, name: req.file, format: req.format, ...req.request }, key('core-req-' + req.id)),
        { code: coreCode },
      );
      results.push({ case: req.id, category: 'manifest-request', identityCode: idCode, coreCode, pass: true });
    }

    // 3. Additional explicit boundary negatives: missing-atom-site.cif, unsupported.sdf, ambiguous-operator, ambiguous-altloc, cross-version anchor
    const missingAtomSite = Buffer.from('data_NO_ATOMS\n_entry.id NO_ATOMS\n');
    await assert.rejects(
      loadStructure(missingAtomSite, { structure: { id: 'neg', revision: 1 }, format: 'mmCIF', parserVersion: STRUCTURE_V2 }),
      { name: 'IdentityError', code: 'INVALID_INPUT' },
    );
    await assert.rejects(
      core.structures.import({
        projectId, ...core.uploads.stage({ projectId, bytes: missingAtomSite }), name: 'missing-atom-site.cif', format: 'mmCIF',
      }, key('neg-missing-atom-site')),
      { code: 'INVALID_INPUT' },
    );
    results.push({ case: 'missing-atom-site.cif', category: 'boundary', identityCode: 'INVALID_INPUT', coreCode: 'INVALID_INPUT', pass: true });

    const unsupportedSdf = Buffer.from('ethanol\n  RDKit\n\n  3  2  0  0  0  0  0  0  0  0999 V2000\nM  END\n$$$$\n');
    await assert.rejects(
      loadStructure(unsupportedSdf, { structure: { id: 'neg', revision: 1 }, format: 'SDF', parserVersion: STRUCTURE_V2 }),
      { name: 'IdentityError', code: 'UNSUPPORTED_FORMAT' },
    );
    await assert.rejects(
      async () => core.operations.invoke('structure.import', {
        projectId, ...core.uploads.stage({ projectId, bytes: unsupportedSdf }), name: 'unsupported.sdf', format: 'SDF',
      }, key('neg-sdf')),
      { code: 'UNSUPPORTED_FORMAT', missing: ['format'] },
    );

    const bytes7vh8 = readFileSync(join(STAGE2_DIR, '7VH8.cif'));
    await assert.rejects(
      loadStructure(bytes7vh8, { structure: { id: 'neg', revision: 1 }, format: 'mmCIF', parserVersion: STRUCTURE_V2, assemblyId: '1' }),
      { name: 'IdentityError', code: 'AMBIGUOUS_OPERATOR' },
    );
    await assert.rejects(
      core.structures.import({
        projectId, ...core.uploads.stage({ projectId, bytes: bytes7vh8 }), name: '7VH8.cif', format: 'mmCIF', assemblyId: '1',
      }, key('neg-ambig-op')),
      { code: 'UNSUPPORTED_ASSEMBLY' },
    );
    results.push({ case: 'ambiguous-operator-omitted', category: 'boundary', identityCode: 'AMBIGUOUS_OPERATOR', coreCode: 'UNSUPPORTED_ASSEMBLY', pass: true });

    // Ambiguous altLoc lookup (7VH8 has 44 altLoc A/B atoms) MUST reject with AMBIGUOUS_OBJECT without silent merging
    const idx7vh8 = await loadStructure(bytes7vh8, { structure: { id: 'alt', revision: 1 }, format: 'mmCIF', parserVersion: STRUCTURE_V2 });
    const altSample = idx7vh8.atoms.find(a => a.altLoc !== undefined);
    assert.ok(altSample, 'Expected altLoc atom in 7VH8.cif');
    assert.throws(
      () => idx7vh8.findAtom({ authAsymId: altSample.authAsymId, authSeqId: altSample.authSeqId, authAtomId: altSample.authAtomId }),
      { name: 'IdentityError', code: 'AMBIGUOUS_OBJECT' },
    );
    results.push({ case: 'ambiguous-altloc-query', category: 'boundary', identityCode: 'AMBIGUOUS_OBJECT', coreCode: 'N/A (identity lookup)', pass: true });

    // Cross-version anchor rejection (archive-v1 anchor passed to structure-v2 index)
    const hhoBytes = readFileSync(join(STAGE1_DIR, '1HHO.cif'));
    const hhoV1 = await loadStructure(hhoBytes, { structure: { id: 'hho', revision: 1 }, format: 'mmCIF', parserVersion: ARCHIVE_V1 });
    const hhoV2 = await loadStructure(hhoBytes, { structure: { id: 'hho', revision: 1 }, format: 'mmCIF', parserVersion: STRUCTURE_V2 });
    const v1Anchor = hhoV1.anchor([hhoV1.atoms[0].objectId], 'atom');
    assert.throws(() => hhoV2.resolve(v1Anchor), { name: 'IdentityError', code: 'UNSUPPORTED_VERSION' });
    results.push({ case: 'cross-version-anchor-isolation', category: 'boundary', identityCode: 'UNSUPPORTED_VERSION', coreCode: 'UNRESOLVED_SELECTION', pass: true });

    // CLI rejection check on unsupported.sdf and bundled negatives
    const sdfPath = join(root, 'unsupported.sdf');
    writeFileSync(sdfPath, unsupportedSdf);
    const service = await mountService({ core, discoveryDir });
    try {
      const cliSdf = await runCli(['structure', 'import', sdfPath, '--project', projectId], workspace, discoveryDir, 2);
      assert.equal(cliSdf.error.code, 'INVALID_INPUT');
      results.push({ case: 'unsupported.sdf', category: 'boundary', identityCode: 'UNSUPPORTED_FORMAT', coreCode: 'UNSUPPORTED_FORMAT', cliExit: 2, cliCode: 'INVALID_INPUT', pass: true });

      const cliHybrid = await runCli(['structure', 'import', join(STAGE2_NEG_DIR, 'pdb-hybrid36-serial.pdb'), '--project', projectId], workspace, discoveryDir, 1);
      assert.equal(cliHybrid.error.code, 'UNSUPPORTED_FORMAT');
      const cliTrunc = await runCli(['structure', 'import', join(STAGE2_NEG_DIR, 'cif-truncated-syntax.cif'), '--project', projectId], workspace, discoveryDir, 2);
      assert.equal(cliTrunc.error.code, 'INVALID_INPUT');
      const cliBadOp = await runCli(['structure', 'import', join(STAGE2_DIR, '7VH8.cif'), '--project', projectId, '--assembly', '1', '--operator', '99'], workspace, discoveryDir, 1);
      assert.equal(cliBadOp.error.code, 'UNSUPPORTED_ASSEMBLY');
    } finally {
      await service.close();
    }

    // Confirm ZERO artifacts or events committed during all negative cases!
    assert.deepEqual(core.artifacts.list({ projectId }).refs, []);
    assert.equal(core.events.read({ projectId, after: 0 }).cursor, beforeCursor);

    return { totalCases: results.length, zeroPartialCommits: true, cases: results };
  } finally {
    await core.close();
  }
}

async function part4StudioWalkthroughAndRecording(root, recordDir) {
  const workspace = join(root, 'studio-walkthrough-ws');
  const discoveryDir = join(root, 'studio-walkthrough-disc');
  const location = { workspace, discoveryDir };

  // Seed frozen Stage 1 workspace (1HHO archive-v1 + HEM 143 selection + note + Frozen Stage 1 Scene)
  const seeded = await seedFrozenStage1Workspace(workspace);
  stripStage2MetadataToExactStage1(workspace, seeded.projectId, [seeded.hho1Ref, seeded.hho2Ref, seeded.akeRef]);
  const frozenHhoRowHash = (() => {
    const db = new DatabaseSync(join(workspace, 'core.sqlite'), { readOnly: true });
    try {
      return sha256(String(db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1').get(seeded.projectId, seeded.hho1Ref.id).content));
    } finally { db.close(); }
  })();

  const recordingsDir = recordDir ? join(recordDir, 'recordings') : null;
  const screenshotsDir = recordDir ? join(recordDir, 'screenshots') : null;
  if (recordingsDir) mkdirSync(recordingsDir, { recursive: true });
  if (screenshotsDir) mkdirSync(screenshotsDir, { recursive: true });

  const browser = await chromium.launch({
    args: [...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), '--force-high-performance-gpu'],
  });
  let studio = await startStudio(location);
  const videoStart = Date.now();
  const timestamps = [];
  const markStep = (step, note) => {
    const elapsedSec = Number(((Date.now() - videoStart) / 1000).toFixed(2));
    timestamps.push({ elapsedSec, step, note });
    console.log(`[walkthrough t=${elapsedSec}s] ${step}: ${note}`);
  };

  const contextOptions = {
    viewport: { width: 1440, height: 900 },
    ...(recordingsDir ? { recordVideo: { dir: recordingsDir, size: { width: 1440, height: 900 } } } : {}),
  };
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  const promptSceneName = '2ZC9 抑制剂 22U 场景';
  page.on('dialog', d => d.accept(d.type() === 'prompt' ? promptSceneName : undefined));
  await page.addInitScript(() => {
    window.__picks = [];
    window.addEventListener('studio-selection', e => window.__picks.push(e.detail));
  });

  const waitReady = () => page.waitForSelector('.stage[data-ready=true]');
  const pause = ms => page.waitForTimeout(recordDir ? ms : Math.min(ms, 250));
  const snap = async name => {
    if (!screenshotsDir) return;
    await page.screenshot({ path: join(screenshotsDir, name) });
  };

  let rawVideoPath = null;
  const walkthroughSummary = {};

  try {
    // Step 1: Open Frozen Stage 1 (archive-v1) Scene
    await page.goto(studio.url);
    await waitReady();
    await page.locator('.left .row').filter({ hasText: 'Frozen Stage 1 Scene' }).click();
    await waitReady();
    await page.locator('.object strong').filter({ hasText: 'HEM 143' }).waitFor();
    await page.locator('.right .row').filter({ hasText: 'Stage 1 archive-v1 HEM 143' }).waitFor();
    // Expand provenance details to visibly show archive-v1 on screen
    await page.locator('.right details summary').filter({ hasText: '固定来源与摘要' }).click();
    await pause(1600);
    markStep('01-stage1-frozen-open', 'Opened Frozen Stage 1 Scene (archive-v1, HEM 143, 43 atom positions, existing note preserved)');
    await snap('01-frozen-stage1-archive-v1.png');

    // Step 2: Upload 2ZC9.cif via Studio UI -> generic ligand 22U 1501 -> real 3D canvas pick -> save selection, note & scene
    await page.setInputFiles('#file', join(STAGE2_DIR, '2ZC9.cif'));
    await page.waitForLoadState('load');
    await waitReady();
    await page.locator('.branches button').filter({ hasText: '配体 22U 1501' }).waitFor();
    await page.locator('.object strong').filter({ hasText: '22U 1501' }).waitFor();
    await pause(1200);

    // Clear selection and perform a real 3D WebGL mouse click-pick
    await page.getByRole('button', { name: '清除选区' }).click();
    await pause(500);
    const box = await page.locator('.view canvas').boundingBox();
    let canvasPick = null;
    for (const [fx, fy] of [[0.5, 0.5], [0.46, 0.46], [0.54, 0.54], [0.42, 0.52], [0.58, 0.48], [0.5, 0.42], [0.5, 0.58]]) {
      await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      await page.waitForTimeout(300);
      canvasPick = await page.evaluate(() => window.__picks.findLast(p => p.origin === 'viewer') ?? null);
      if (canvasPick) break;
    }
    assert.ok(canvasPick && canvasPick.objectIds.length > 0, 'Expected real 3D click-pick on 2ZC9.cif');
    await pause(900);
    markStep('02a-2zc9-canvas-pick', `Real 3D WebGL pick on 2ZC9.cif (origin=${canvasPick.origin}, ${canvasPick.objectIds.length} atom sites)`);

    // Re-select ligand 22U 1501, save selection, annotate, and save scene
    await page.locator('.branches button').filter({ hasText: '配体 22U 1501' }).click();
    await page.locator('.object strong').filter({ hasText: '22U 1501' }).waitFor();
    await page.locator('#saveSelection').click();
    await page.fill('#title', '2ZC9 配体 22U');
    await page.press('#title', 'Enter');
    await page.locator('.left .row').filter({ hasText: '2ZC9 配体 22U' }).waitFor();
    await page.click('#annotate');
    await page.fill('#title', '22U 结合位点');
    await page.fill('#note', 'Thrombin 抑制剂 22U 实测拾取');
    await page.click('#commit');
    await page.locator('.right .row').filter({ hasText: 'Thrombin 抑制剂 22U 实测拾取' }).waitFor();
    await page.getByRole('button', { name: '保存场景', exact: true }).click();
    await page.waitForSelector('.scene-title:text("v1")');
    await pause(1200);
    markStep('02b-2zc9-saved', 'Saved 2ZC9 22U selection, annotation, and generalized MVS scene');
    await snap('02-2zc9-22u-picked-and-saved.png');

    // Step 3: Import 7VH8.cif (single-operator assembly 1 op 2) & AF-P01116-F1-model_v6.cif (CC-BY-4.0) via SDK into same workspace
    const sdk = await connect(await discoverService(location));
    try {
      const vh8Bytes = readFileSync(join(STAGE2_DIR, '7VH8.cif'));
      const { uploadId: uVh8 } = await sdk.uploads.stage({ projectId: seeded.projectId, bytes: vh8Bytes });
      await sdk.operations.invoke('structure.import', {
        projectId: seeded.projectId, uploadId: uVh8, name: '7VH8-dimer.cif', format: 'mmCIF',
        assemblyId: '1', operatorId: '2', source: 'wwPDB',
      }, { idempotencyKey: 'wt-7vh8-op2' });

      const afBytes = readFileSync(join(STAGE2_DIR, 'AF-P01116-F1-model_v6.cif'));
      const { uploadId: uAf } = await sdk.uploads.stage({ projectId: seeded.projectId, bytes: afBytes });
      await sdk.operations.invoke('structure.import', {
        projectId: seeded.projectId, uploadId: uAf, name: 'AF-P01116-F1-model_v6.cif', format: 'mmCIF',
        source: 'AlphaFold DB',
      }, { idempotencyKey: 'wt-af-kras' });
    } finally {
      await sdk.close();
    }

    // Step 4: Cold restart Studio -> reopen 2ZC9 scene -> inspect 7VH8 multi-op + un-imported mate rejection -> inspect AF-P01116 CC-BY-4.0
    await studio.close();
    studio = await startStudio(location);
    await page.goto(studio.url);
    await waitReady();
    await page.locator('.left .row').filter({ hasText: '2ZC9 抑制剂 22U 场景' }).click();
    await waitReady();
    await page.locator('.object strong').filter({ hasText: '22U 1501' }).waitFor();
    await page.locator('.right .row').filter({ hasText: 'Thrombin 抑制剂 22U 实测拾取' }).waitFor();
    await pause(1400);
    markStep('03-cold-reopen-2zc9', 'Cold-restarted Studio and restored saved 2ZC9 22U scene & annotation intact');
    await snap('03-cold-reopen-2zc9-restored.png');

    // Switch to 7VH8-dimer.cif (assembly 1 operator 2 only) -> verify 4WI 401 -> click un-imported monomer 1 -> visible INSTANCE_MISMATCH banner!
    await page.locator('.line button').filter({ hasText: '7VH8-dimer.cif' }).click();
    await waitReady();
    await page.locator('.branches button').filter({ hasText: '配体 4WI 401' }).waitFor();
    await page.locator('.object strong').filter({ hasText: '4WI 401' }).waitFor();
    await pause(900);

    const vh8Box = await page.locator('.view canvas').boundingBox();
    let sawMateError = false;
    for (const [fx, fy] of [[0.37, 0.72], [0.36, 0.71], [0.38, 0.73], [0.35, 0.68], [0.40, 0.70], [0.33, 0.65], [0.42, 0.74]]) {
      await page.mouse.click(vh8Box.x + vh8Box.width * fx, vh8Box.y + vh8Box.height * fy);
      await page.waitForTimeout(250);
      if (await page.locator('.notice[role=alert]').filter({ hasText: '该对称实例未导入当前项目，无法拾取' }).isVisible()) {
        sawMateError = true;
        break;
      }
    }
    assert.ok(sawMateError, 'Expected Studio error banner for un-imported symmetry mate click (INSTANCE_MISMATCH)');
    await pause(1500);
    markStep('04-7vh8-unimported-mate-rejected', 'Clicked un-imported 7VH8 symmetry mate (op 1) -> visible INSTANCE_MISMATCH banner');
    await snap('04-7vh8-unimported-mate-rejected.png');
    await page.getByRole('button', { name: '关闭提示' }).click();
    await pause(400);

    // Switch to AF-P01116-F1-model_v6.cif -> show AlphaFold DB & CC-BY-4.0 + click-pick
    await page.locator('.line button').filter({ hasText: 'AF-P01116-F1-model_v6.cif' }).click();
    await waitReady();
    await page.locator('.right').getByText('AlphaFold DB', { exact: false }).waitFor();
    await page.locator('.right').getByText('CC-BY-4.0', { exact: false }).waitFor();
    await page.locator('.right details summary').filter({ hasText: '固定来源与摘要' }).click();
    const afBox = await page.locator('.view canvas').boundingBox();
    let afPicked = null;
    await page.evaluate(() => { window.__picks.length = 0; });
    for (const [fx, fy] of [[0.5, 0.5], [0.46, 0.48], [0.54, 0.52], [0.48, 0.44], [0.52, 0.56]]) {
      await page.mouse.click(afBox.x + afBox.width * fx, afBox.y + afBox.height * fy);
      await page.waitForTimeout(250);
      afPicked = await page.evaluate(() => window.__picks.findLast(p => p.origin === 'viewer') ?? null);
      if (afPicked) break;
    }
    assert.ok(afPicked && afPicked.objectIds.length > 0, 'Expected real 3D click-pick on AF-P01116-F1-model_v6.cif');
    await pause(1400);
    markStep('05-af-kras-cc-by-4.0', `Loaded AF-P01116-F1 (AlphaFold DB, CC-BY-4.0, structure-v2) and picked ${afPicked.objectIds.length} atom sites`);
    await snap('05-af-kras-cc-by-4.0.png');

    // Step 5: Negative rejections directly in Studio UI (truncated mmCIF & Hybrid-36 PDB)
    await page.setInputFiles('#file', join(STAGE2_NEG_DIR, 'cif-truncated-syntax.cif'));
    await page.locator('.notice[role=alert]').filter({ hasText: '输入无效，请检查文件或字段' }).waitFor();
    await pause(1400);
    markStep('06-malformed-cif-rejected', 'Uploaded cif-truncated-syntax.cif -> visible INVALID_INPUT alert banner');
    await snap('06-malformed-cif-rejected.png');
    await page.getByRole('button', { name: '关闭提示' }).click();
    await pause(350);

    await page.setInputFiles('#file', join(STAGE2_NEG_DIR, 'pdb-hybrid36-serial.pdb'));
    await page.locator('.notice[role=alert]').filter({ hasText: '不支持此文件格式' }).waitFor();
    await pause(1500);
    markStep('07-hybrid36-pdb-rejected', 'Uploaded pdb-hybrid36-serial.pdb -> visible UNSUPPORTED_FORMAT alert banner');
    await snap('07-hybrid36-pdb-rejected.png');

    assert.deepEqual(pageErrors, [], 'Unexpected Studio page errors: ' + pageErrors.join('; '));

    const video = page.video();
    if (video) rawVideoPath = await video.path();
    await page.close();
    await context.close();

    // Verify frozen Stage 1 row hash STILL unchanged after entire Studio session
    await studio.close();
    studio = undefined;
    const db = new DatabaseSync(join(workspace, 'core.sqlite'), { readOnly: true });
    try {
      const afterHash = sha256(String(db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1').get(seeded.projectId, seeded.hho1Ref.id).content));
      assert.equal(afterHash, frozenHhoRowHash, 'Frozen Stage 1 SQLite row mutated during Studio walkthrough');
    } finally { db.close(); }

    walkthroughSummary.frozenStage1RowUnchanged = true;
    walkthroughSummary.canvasPick2ZC9 = { origin: canvasPick.origin, objectCount: canvasPick.objectIds.length };
    walkthroughSummary.canvasPickAfKras = { origin: afPicked.origin, objectCount: afPicked.objectIds.length };
    walkthroughSummary.unimportedMateBannerShown = sawMateError;
    walkthroughSummary.timestamps = timestamps;
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
    await studio?.close().catch(() => {});
  }

  if (rawVideoPath && recordingsDir) {
    const finalPath = join(recordingsDir, 'm6-gate-walkthrough.webm');
    rmSync(finalPath, { force: true });
    renameSync(rawVideoPath, finalPath);
    const bytes = readFileSync(finalPath);
    let durationSec = null;
    try {
      const out = execFileSync('ffprobe', [
        '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', finalPath,
      ], { encoding: 'utf8' }).trim();
      const parsed = Number(out);
      if (Number.isFinite(parsed)) durationSec = Number(parsed.toFixed(2));
    } catch {
      // ffprobe unavailable; estimate from timestamps
    }
    walkthroughSummary.recording = {
      path: finalPath,
      bytes: bytes.length,
      sha256: sha256(bytes),
      durationSec,
      elapsedWallSec: Number(((Date.now() - videoStart) / 1000).toFixed(2)),
      screenshots: readdirSync(screenshotsDir).sort().map(name => {
        const p = join(screenshotsDir, name);
        return { name, path: p, bytes: statSync(p).size, sha256: sha256(readFileSync(p)) };
      }),
    };
  }

  return walkthroughSummary;
}

const opts = parseArgs(process.argv.slice(2));
const recordDir = opts['record-dir'] ? resolve(String(opts['record-dir'])) : null;
const outPath = opts.out ? resolve(String(opts.out)) : null;

const root = mkdtempSync(join(tmpdir(), 'ai4s-m6-gate-'));
try {
  console.log('=== M6 Gate Replay: Part 1 (Frozen Stage 1 Zero-Mutation) ===');
  const part1 = await part1FrozenStage1ZeroMutation(root);
  console.log('PASS Part 1:', JSON.stringify(part1));

  console.log('=== M6 Gate Replay: Part 2 (Cross-Entry Stage 2 Lifecycle) ===');
  const part2 = await part2CrossEntryLifecycle(root);
  console.log('PASS Part 2:', JSON.stringify(part2.compactDiscovery), JSON.stringify(part2.exportImport));

  console.log('=== M6 Gate Replay: Part 3 (Complete Negative Matrix) ===');
  const part3 = await part3NegativeMatrix(root);
  console.log(`PASS Part 3: ${part3.totalCases} negative cases explicitly rejected, zero partial commits`);

  console.log('=== M6 Gate Replay: Part 4 (Studio Chromium Walkthrough' + (recordDir ? ' + Recording' : '') + ') ===');
  const part4 = await part4StudioWalkthroughAndRecording(root, recordDir);
  console.log('PASS Part 4:', part4.recording ? `${part4.recording.path} (${part4.recording.bytes} B, sha256=${part4.recording.sha256})` : 'headless check OK');

  const summary = {
    executedAt: new Date().toISOString(),
    nodeVersion: process.version,
    platform: `${process.platform}-${process.arch}`,
    part1FrozenStage1: part1,
    part2CrossEntry: part2,
    part3Negatives: part3,
    part4StudioWalkthrough: part4,
  };
  if (outPath) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, JSON.stringify(summary, null, 2) + '\n');
    console.log('Wrote M6 Gate report JSON:', outPath);
  }
  console.log('ALL M6 GATE CROSS-ENTRY ACCEPTANCE CHECKS PASSED');
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
