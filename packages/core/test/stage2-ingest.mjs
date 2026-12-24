import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createCore } from '@open-ai4s/core';
import { connect } from '../../sdk/dist/index.js';
import { mountService } from '../../../apps/server/dist/index.js';
import { coreBundled, writeSbom } from '../../../tools/release/common.mjs';
import stage2Manifest from '../../../examples/fixtures/stage2/manifest.json' with { type: 'json' };

const execFileAsync = promisify(execFile);
const repoRoot = resolve(import.meta.dirname, '../../..');
const stage1Dir = join(repoRoot, 'examples/fixtures/data');
const stage2Dir = join(repoRoot, 'examples/fixtures/stage2/data');
const stage2NegDir = join(repoRoot, 'examples/fixtures/stage2/negatives');
const cliEntry = join(repoRoot, 'apps/cli/dist/main.js');
const pythonSdkSrc = join(repoRoot, 'python/sdk/src');
const evidenceDir = process.env.AI4S_STAGE2_EVIDENCE;

const key = idempotencyKey => ({ idempotencyKey });
const sha256 = data => createHash('sha256').update(data).digest('hex');
const owner = () => ({ actorId: 'researcher', actorType: 'human', can: () => true });

function makeScratch(t, prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

function recordEvidence(name, payload) {
  if (!evidenceDir) return;
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(join(evidenceDir, name), JSON.stringify(payload, null, 2) + '\n');
}

async function runCli(args, workspace, discoveryDir, expectedExit = 0) {
  const fullArgs = [cliEntry, ...args, '--workspace', workspace, '--discovery-dir', discoveryDir, '--json'];
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, fullArgs, { timeout: 20000, maxBuffer: 4 * 1024 * 1024 });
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
  const env = { ...process.env, PYTHONPATH: pythonSdkSrc, PYTHONUTF8: '1', ...envExtra };
  const { stdout } = await execFileAsync('uv', ['run', '--offline', '--no-project', '--python', '3.13', 'python', '-c', script], {
    env, timeout: 30000, maxBuffer: 4 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

test('AC1: Stage 2 real structures import consistently across Library, Service, TS SDK, Python SDK and CLI and survive restart', async t => {
  const root = makeScratch(t, 'ai4s-s2-surfaces-');
  const workspace = join(root, 'workspace');
  const discoveryDir = join(root, 'discovery');
  let core = await createCore({ workspace, currentIdentity: owner });
  const results = {};

  try {
    const { projectId } = core.projects.create({ name: 'Stage 2 Cross-Surface' }, key('proj'));

    // 1. Core Library: 2ZC9.cif, 2ZC9.reordered.cif, 7VH8.cif (deposited + assembly 1 op 1 & op 2)
    async function libImport(filePath, opts = {}, idem) {
      const bytes = readFileSync(filePath);
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      const res = await core.operations.invoke('structure.import', {
        projectId, uploadId, name: opts.name, format: opts.format ?? 'mmCIF',
        ...(opts.modelId ? { modelId: opts.modelId } : {}),
        ...(opts.assemblyId ? { assemblyId: opts.assemblyId } : {}),
        ...(opts.operatorId ? { operatorId: opts.operatorId } : {}),
        ...(opts.license ? { license: opts.license } : {}),
        ...(opts.redistribution ? { redistribution: opts.redistribution } : {}),
        ...(opts.source ? { source: opts.source } : {}),
      }, key(idem));
      const ref = res.receipt.resultRefs[0];
      const doc = core.artifacts.get({ projectId, ref });
      const idx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: doc.assets[1].assetId }).base64, 'base64'));
      return { ref, doc, idx, bytes };
    }

    const zc9 = await libImport(join(stage2Dir, '2ZC9.cif'), { name: '2ZC9.cif', source: 'wwPDB' }, 'lib-2zc9');
    const zc9Re = await libImport(join(stage2Dir, '2ZC9.reordered.cif'), { name: '2ZC9.reordered.cif', source: 'wwPDB' }, 'lib-2zc9-re');
    assert.equal(zc9.doc.payload.parserVersion, 'structure-v2');
    assert.equal(zc9.doc.payload.atomCount, 2657);
    assert.equal(zc9.doc.payload.license, 'CC0-1.0');
    assert.equal(zc9.doc.payload.redistribution, 'allowed');
    assert.equal(zc9Re.doc.payload.atomCount, 2657);
    assert.notEqual(zc9.doc.payload.instance.frameId, zc9Re.doc.payload.instance.frameId);
    // Semantic atom parity across column-reordered mmCIF
    const semKey = a => JSON.stringify([a.atomRecordId, a.group, a.labelAsymId, a.labelSeqId, a.authAsymId, a.authSeqId, a.insertionCode ?? '', a.authCompId, a.authAtomId, a.altLoc ?? '', ...a.xyz]);
    assert.deepEqual(zc9.idx.atoms.map(semKey), zc9Re.idx.atoms.map(semKey));
    const lig22U = zc9.idx.atoms.filter(a => a.authCompId === '22U');
    assert.equal(lig22U.length, 27);

    const vh8Dep = await libImport(join(stage2Dir, '7VH8.cif'), { name: '7VH8.cif' }, 'lib-7vh8-dep');
    const vh8Op1 = await libImport(join(stage2Dir, '7VH8.cif'), { name: '7VH8.cif', assemblyId: '1', operatorId: '1' }, 'lib-7vh8-op1');
    const vh8Op2 = await libImport(join(stage2Dir, '7VH8.cif'), { name: '7VH8.cif', assemblyId: '1', operatorId: '2' }, 'lib-7vh8-op2');
    assert.equal(vh8Dep.doc.payload.atomCount, 2800);
    assert.equal(vh8Op1.doc.payload.instance.instanceId, 'assembly:1/operator:1');
    assert.equal(vh8Op2.doc.payload.instance.instanceId, 'assembly:1/operator:2');
    assert.notEqual(vh8Op1.doc.payload.instance.frameId, vh8Op2.doc.payload.instance.frameId);
    const lig4WI1 = vh8Op1.idx.atoms.filter(a => a.authCompId === '4WI').map(a => a.objectId).sort();
    const lig4WI2 = vh8Op2.idx.atoms.filter(a => a.authCompId === '4WI').map(a => a.objectId).sort();
    assert.equal(lig4WI1.length, 35);
    assert.equal(lig4WI2.length, 35);
    assert.notDeepEqual(lig4WI1, lig4WI2);

    // Save pinned selection & annotation via Library
    const zc9Anchor = {
      kind: 'molecular-object', parserVersion: 'structure-v2', instance: zc9.doc.payload.instance,
      granularity: 'residue', objectIds: lig22U.map(a => a.objectId).sort(),
    };
    const zc9Sel = core.selections.save({ projectId, name: '2ZC9 22U', anchor: zc9Anchor }, key('sel-2zc9')).ref;
    const zc9Note = core.annotations.create({ projectId, name: '22U Note', label: '22U', text: 'Thrombin inhibitor 22U', anchor: zc9Anchor }, key('note-2zc9')).ref;

    // 2. Core Service (HTTP): 1E0L.cif models 1 and 2
    const service = await mountService({ core, discoveryDir });
    try {
      const headers = {
        authorization: 'Bearer ' + service.token,
        'x-ai4s-protocol': '1',
        'x-ai4s-workspace': service.workspaceId,
      };
      const e0lCifBytes = readFileSync(join(stage2Dir, '1E0L.cif'));
      async function httpImportModel(modelId) {
        const upRes = await fetch(`${service.url}/v1/uploads?projectId=${projectId}`, { method: 'POST', headers, body: e0lCifBytes });
        assert.equal(upRes.status, 200);
        const { uploadId } = await upRes.json();
        const impRes = await fetch(`${service.url}/v1/operations/structure.import`, {
          method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify({
            input: { projectId, uploadId, name: '1E0L.cif', format: 'mmCIF', modelId },
            idempotencyKey: 'http-1e0l-m' + modelId,
          }),
        });
        assert.equal(impRes.status, 200);
        const body = await impRes.json();
        const ref = body.receipt.resultRefs[0];
        const doc = core.artifacts.get({ projectId, ref });
        const idx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: doc.assets[1].assetId }).base64, 'base64'));
        return { ref, doc, idx };
      }
      const e0lM1 = await httpImportModel('1');
      const e0lM2 = await httpImportModel('2');
      assert.equal(e0lM1.doc.payload.atomCount, 597);
      assert.equal(e0lM2.doc.payload.atomCount, 597);
      assert.equal(e0lM2.doc.payload.instance.modelId, '2');
      assert.deepEqual(e0lM2.doc.payload.availableModels, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
      assert.notDeepEqual(e0lM1.idx.atoms[0].xyz, e0lM2.idx.atoms[0].xyz);

      // 3. TS SDK: 1E0L.pdb model 2 (coordinate parity with 1E0L.cif model 2)
      const sdk = await connect(service);
      try {
        const e0lPdbBytes = readFileSync(join(stage2Dir, '1E0L.pdb'));
        const { uploadId } = await sdk.uploads.stage({ projectId, bytes: e0lPdbBytes });
        const imp = await sdk.operations.invoke('structure.import', {
          projectId, uploadId, name: '1E0L.pdb', format: 'PDB', modelId: '2',
        }, { idempotencyKey: 'sdk-1e0l-pdb-m2' });
        const pdbRef = imp.receipt.resultRefs[0];
        const pdbDoc = await sdk.artifacts.get({ projectId, ref: pdbRef });
        assert.equal(pdbDoc.payload.parserVersion, 'structure-v2');
        assert.equal(pdbDoc.payload.format, 'PDB');
        assert.equal(pdbDoc.payload.instance.modelId, '2');
        assert.equal(pdbDoc.payload.atomCount, 597);
        const pdbIdx = JSON.parse(Buffer.from(await sdk.assets.read({ projectId, assetId: pdbDoc.assets[1].assetId })));
        assert.equal(pdbIdx.atoms[0].labelAsymId, undefined);
        // Coordinate parity with 1E0L.cif model 2
        assert.deepEqual(pdbIdx.atoms.map(a => a.xyz), e0lM2.idx.atoms.map(a => a.xyz));
        results.tsSdk1E0LPdbM2 = { ref: pdbRef, atomCount: pdbDoc.payload.atomCount, modelId: pdbDoc.payload.instance.modelId };
      } finally {
        await sdk.close();
      }

      // 4. Python SDK: AF-P01116-F1-model_v6.cif (auto-detected CC-BY-4.0) + save selection
      const pyResult = await runPython(`
import json
from pathlib import Path
from open_ai4s import Client

with Client.discover(${JSON.stringify(workspace)}, ${JSON.stringify(discoveryDir)}) as client:
    raw = Path(${JSON.stringify(join(stage2Dir, 'AF-P01116-F1-model_v6.cif'))}).read_bytes()
    upload_id = client.upload(${JSON.stringify(projectId)}, raw)
    imp = client.invoke("structure.import", {
        "projectId": ${JSON.stringify(projectId)},
        "uploadId": upload_id,
        "name": "AF-P01116-F1-model_v6.cif",
        "format": "mmCIF",
        "source": "AlphaFold DB v6",
    }, idempotency_key="py-af-kras")
    ref = imp["receipt"]["resultRefs"][0]
    doc = client.artifact(${JSON.stringify(projectId)}, ref)
    idx = json.loads(client.asset(${JSON.stringify(projectId)}, doc["assets"][1]["assetId"]))
    res12 = sorted(a["objectId"] for a in idx["atoms"] if a["authSeqId"] == "12")
    anchor = {
        "kind": "molecular-object",
        "parserVersion": doc["payload"]["parserVersion"],
        "instance": doc["payload"]["instance"],
        "granularity": "residue",
        "objectIds": res12,
    }
    sel = client.call("selection.save", {"projectId": ${JSON.stringify(projectId)}, "name": "KRAS G12", "anchor": anchor}, idempotency_key="py-sel-g12")
    resolved = client.call("selection.resolve", {"projectId": ${JSON.stringify(projectId)}, "anchor": anchor})
    print(json.dumps({
        "ref": ref,
        "parserVersion": doc["payload"]["parserVersion"],
        "atomCount": doc["payload"]["atomCount"],
        "license": doc["payload"].get("license"),
        "redistribution": doc["payload"].get("redistribution"),
        "source": doc["payload"].get("source"),
        "selectionRef": sel["ref"],
        "g12Count": len(resolved["anchor"]["objectIds"]),
    }))
`);
      assert.equal(pyResult.parserVersion, 'structure-v2');
      assert.equal(pyResult.atomCount, 1517);
      assert.equal(pyResult.license, 'CC-BY-4.0');
      assert.equal(pyResult.redistribution, 'allowed');
      assert.equal(pyResult.source, 'AlphaFold DB v6');
      assert.equal(pyResult.g12Count, 4); // GLY 12 heavy atoms (N, CA, C, O)
      results.pythonSdkAfKras = pyResult;

      // 5. CLI: structure import with --assembly / --operator / --model / --license / --redistribution
      const cliVh8 = await runCli([
        'structure', 'import', join(stage2Dir, '7VH8.cif'),
        '--project', projectId, '--assembly', '1', '--operator', '2',
        '--idempotency-key', 'cli-7vh8-op2',
      ], workspace, discoveryDir);
      const cliVh8Doc = core.artifacts.get({ projectId, ref: cliVh8.receipt.resultRefs[0] });
      assert.equal(cliVh8Doc.payload.parserVersion, 'structure-v2');
      assert.equal(cliVh8Doc.payload.instance.instanceId, 'assembly:1/operator:2');

      const cliE0l = await runCli([
        'structure', 'import', join(stage2Dir, '1E0L.cif'),
        '--project', projectId, '--model', '5', '--idempotency-key', 'cli-1e0l-m5',
      ], workspace, discoveryDir);
      const cliE0lDoc = core.artifacts.get({ projectId, ref: cliE0l.receipt.resultRefs[0] });
      assert.equal(cliE0lDoc.payload.instance.modelId, '5');
      assert.equal(cliE0lDoc.payload.atomCount, 597);

      const cliRestricted = await runCli([
        'structure', 'import', join(stage2Dir, '2ZC9.cif'),
        '--project', projectId, '--name', 'proprietary-2zc9.cif',
        '--license', 'Proprietary-NDA', '--redistribution', 'restricted', '--source', 'internal-aidd',
        '--idempotency-key', 'cli-restricted',
      ], workspace, discoveryDir);
      const cliRestDoc = core.artifacts.get({ projectId, ref: cliRestricted.receipt.resultRefs[0] });
      assert.equal(cliRestDoc.payload.license, 'Proprietary-NDA');
      assert.equal(cliRestDoc.payload.redistribution, 'restricted');
      assert.equal(cliRestDoc.payload.source, 'internal-aidd');

      results.library = { zc9: zc9.ref, zc9Re: zc9Re.ref, vh8Op1: vh8Op1.ref, vh8Op2: vh8Op2.ref };
      results.httpService = { e0lM1: e0lM1.ref, e0lM2: e0lM2.ref };
      results.cli = { vh8Op2: cliVh8.receipt.resultRefs[0], e0lM5: cliE0l.receipt.resultRefs[0], restricted: cliRestricted.receipt.resultRefs[0] };
    } finally {
      await service.close();
    }

    // Restart and verify 100% pinned readback across surfaces
    await core.close();
    core = await createCore({ workspace, currentIdentity: owner });
    assert.deepEqual(core.selections.get({ projectId, ref: zc9Sel }), { anchor: zc9Anchor });
    assert.deepEqual(core.selections.resolve({ projectId, anchor: zc9Anchor }), { anchor: zc9Anchor });
    assert.equal(core.artifacts.get({ projectId, ref: zc9Note }).payload.text, 'Thrombin inhibitor 22U');
    const pySelRead = core.selections.get({ projectId, ref: results.pythonSdkAfKras.selectionRef });
    assert.equal(pySelRead.anchor.objectIds.length, 4);
    assert.deepEqual(core.selections.resolve({ projectId, anchor: pySelRead.anchor }), pySelRead);
    recordEvidence('ac1-cross-surface.json', results);
  } finally {
    await core.close();
  }
});

test('AC2: Frozen untouched Stage 1 (archive-v1) workspace opens with zero mutation and coexists with new structure-v2 imports', async t => {
  const root = makeScratch(t, 'ai4s-s2-coexist-');
  const workspace = join(root, 'workspace');
  let core = await createCore({ workspace, currentIdentity: owner });
  let projectId, hho1Ref, hho2Ref, akeRef, selRef, noteRef, measRef, sceneRef, hhoAnchor, akeAnchor;

  // 1. Seed a genuine Stage 1 (archive-v1) workspace with 1HHO (op 1 & op 2) + 1AKE + selection + annotation + measurement + Stage 1 MVS scene
  try {
    projectId = core.projects.create({ name: 'Stage 1 Frozen Archive' }, key('p')).projectId;
    const hhoBytes = readFileSync(join(stage1Dir, '1HHO.cif'));
    const akeBytes = readFileSync(join(stage1Dir, '1AKE.cif'));
    const stage = bytes => core.uploads.stage({ projectId, bytes });
    hho1Ref = (await core.operations.invoke('structure.import', {
      projectId, ...stage(hhoBytes), name: '1HHO.cif', format: 'mmCIF',
      assemblyId: '1', operatorId: '1', parserVersion: 'archive-v1',
    }, key('hho-op1'))).receipt.resultRefs[0];
    hho2Ref = (await core.operations.invoke('structure.import', {
      projectId, ...stage(hhoBytes), name: '1HHO.cif', format: 'mmCIF',
      assemblyId: '1', operatorId: '2', parserVersion: 'archive-v1',
    }, key('hho-op2'))).receipt.resultRefs[0];
    akeRef = (await core.operations.invoke('structure.import', {
      projectId, ...stage(akeBytes), name: '1AKE.cif', format: 'mmCIF', parserVersion: 'archive-v1',
    }, key('ake'))).receipt.resultRefs[0];

    const hho1Doc = core.artifacts.get({ projectId, ref: hho1Ref });
    const hho1Idx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: hho1Doc.assets[1].assetId }).base64, 'base64'));
    const feA = hho1Idx.atoms.find(a => a.atomRecordId === '2240');
    const feB = hho1Idx.atoms.find(a => a.atomRecordId === '2285');
    hhoAnchor = {
      kind: 'molecular-object', parserVersion: 'archive-v1', instance: hho1Doc.payload.instance,
      granularity: 'atom', objectIds: [feA.objectId],
    };
    const feBAnchor = { ...hhoAnchor, objectIds: [feB.objectId] };
    selRef = core.selections.save({ projectId, name: 'HEM A FE', anchor: hhoAnchor }, key('sel-hho')).ref;
    noteRef = core.annotations.create({ projectId, name: 'HHO Note', label: 'FE', text: 'Frozen archive-v1 iron', anchor: hhoAnchor }, key('note-hho')).ref;
    measRef = core.measurements.create({ projectId, name: 'Fe-Fe', from: selRef, to: feBAnchor }, key('meas-hho')).ref;

    const akeDoc = core.artifacts.get({ projectId, ref: akeRef });
    const akeIdx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: akeDoc.assets[1].assetId }).base64, 'base64'));
    akeAnchor = {
      kind: 'molecular-object', parserVersion: 'archive-v1', instance: akeDoc.payload.instance,
      granularity: 'residue', objectIds: akeIdx.atoms.filter(a => a.authCompId === 'AP5' && a.authAsymId === 'A').map(a => a.objectId).sort(),
    };
    core.selections.save({ projectId, name: '1AKE AP5 A', anchor: akeAnchor }, key('sel-ake'));

    // Historical Stage 1 MVSJ with legacy bare instance_id: '2'
    const legacyMvs = JSON.parse(readFileSync(join(repoRoot, 'apps/mol-spike/1HHO.mvsj'), 'utf8'));
    sceneRef = core.scenes.create({
      projectId, name: 'Stage 1 Scene',
      scene: { structure: hho2Ref, annotations: [], measurements: [], display: { color: 'blue' }, mvs: legacyMvs },
    }, key('scene-hho2')).ref;
  } finally {
    await core.close();
  }

  // Strip Stage 2 optional fields so SQLite matches exact untouched Stage 1 1.0.0-rc.1 layout
  {
    const db = new DatabaseSync(join(workspace, 'core.sqlite'));
    try {
      for (const ref of [hho1Ref, hho2Ref, akeRef]) {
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
    } finally { db.close(); }
  }

  function snapshotDb() {
    const db = new DatabaseSync(join(workspace, 'core.sqlite'), { readOnly: true });
    try {
      const rows = db.prepare('SELECT project_id, id, revision, content FROM revision ORDER BY project_id, id, revision').all();
      return new Map(rows.map(r => [`${r.project_id}:${r.id}@${r.revision}`, sha256(String(r.content))]));
    } finally { db.close(); }
  }

  const frozenSqliteHash = sha256(readFileSync(join(workspace, 'core.sqlite')));
  const frozenRows = snapshotDb();

  // Phase A: Read-only open — verify ZERO mutation and 100% readback of 1HHO + 1AKE + legacy MVS scene
  const reader = () => ({
    actorId: 'reader',
    can: p => ['operation:read', 'workspace:read', 'project:read', 'artifact:read', 'asset:read'].includes(p),
  });
  core = await createCore({ workspace, currentIdentity: reader });
  try {
    assert.equal(core.structures.inspect({ projectId, ref: hho1Ref }).parserVersion, 'archive-v1');
    assert.equal(core.structures.inspect({ projectId, ref: akeRef }).parserVersion, 'archive-v1');
    assert.deepEqual(core.selections.resolve({ projectId, anchor: hhoAnchor }), { anchor: hhoAnchor });
    assert.deepEqual(core.selections.resolve({ projectId, anchor: akeAnchor }), { anchor: akeAnchor });
    assert.equal(core.artifacts.get({ projectId, ref: noteRef }).payload.text, 'Frozen archive-v1 iron');
    assert.ok(Math.abs(core.artifacts.get({ projectId, ref: measRef }).payload.value - 34.72525544902442) < 1e-5);
    const exportedLegacy = core.scenes.exportMVS({ projectId, ref: sceneRef });
    assert.equal(JSON.parse(exportedLegacy.mvsj).root.children[0].params.url, '1HHO.cif');
  } finally {
    await core.close();
  }
  assert.equal(sha256(readFileSync(join(workspace, 'core.sqlite'))), frozenSqliteHash, 'Read-only open must not mutate SQLite');

  // Phase B: Coexistence — import new structure-v2 structures (2ZC9 + fresh 1HHO) into the SAME project
  core = await createCore({ workspace, currentIdentity: owner });
  try {
    const zc9Bytes = readFileSync(join(stage2Dir, '2ZC9.cif'));
    const hhoBytes = readFileSync(join(stage1Dir, '1HHO.cif'));
    const zc9Ref = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: zc9Bytes }), name: '2ZC9.cif', format: 'mmCIF',
    }, key('new-2zc9'))).receipt.resultRefs[0];
    const hhoV2Ref = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: hhoBytes }), name: '1HHO.cif', format: 'mmCIF',
      assemblyId: '1', operatorId: '1',
    }, key('new-1hho-v2'))).receipt.resultRefs[0];

    const zc9Doc = core.artifacts.get({ projectId, ref: zc9Ref });
    const hhoV2Doc = core.artifacts.get({ projectId, ref: hhoV2Ref });
    assert.equal(zc9Doc.payload.parserVersion, 'structure-v2');
    assert.equal(hhoV2Doc.payload.parserVersion, 'structure-v2');
    // Same file under structure-v2 MUST have distinct frameId & objectIds from archive-v1 (zero silent reinterpretation!)
    assert.notEqual(hhoV2Doc.payload.instance.frameId, hhoAnchor.instance.frameId);

    // Cross-version anchor MUST fail closed with UNRESOLVED_SELECTION
    assert.throws(() => core.selections.resolve({
      projectId,
      anchor: { ...hhoAnchor, instance: { ...hhoAnchor.instance, structure: hhoV2Ref } },
    }), { code: 'UNRESOLVED_SELECTION' });
    assert.throws(() => core.selections.resolve({
      projectId,
      anchor: { ...hhoAnchor, parserVersion: 'structure-v2' },
    }), { code: 'UNRESOLVED_SELECTION', missing: ['anchor.parserVersion'] });

    // Old archive-v1 selections & measurements remain 100% valid
    assert.deepEqual(core.selections.resolve({ projectId, anchor: hhoAnchor }), { anchor: hhoAnchor });
    assert.deepEqual(core.selections.resolve({ projectId, anchor: akeAnchor }), { anchor: akeAnchor });
  } finally {
    await core.close();
  }

  // Every frozen Stage 1 revision row in SQLite is STILL byte-for-byte identical
  const afterRows = snapshotDb();
  for (const [k, hash] of frozenRows) {
    assert.equal(afterRows.get(k), hash, 'Frozen Stage 1 row mutated: ' + k);
  }
  recordEvidence('ac2-frozen-stage1-coexistence.json', {
    frozenSqliteHash,
    frozenRevisionCount: frozenRows.size,
    postCoexistenceRevisionCount: afterRows.size,
    allFrozenRowsIdentical: true,
  });
});

test('AC4: project.export & project.import honor declared licenses (CC-BY-4.0, CC0-1.0) and fail closed on restricted assets in share mode', async t => {
  const root = makeScratch(t, 'ai4s-s2-license-');
  const sourceWs = join(root, 'source');
  const shareTargetWs = join(root, 'target-share');
  const fullTargetWs = join(root, 'target-full');
  const core = await createCore({ workspace: sourceWs, currentIdentity: owner });

  try {
    const { projectId } = core.projects.create({ name: 'License Policy' }, key('p'));
    const afBytes = readFileSync(join(stage2Dir, 'AF-P01116-F1-model_v6.cif'));
    const zc9Bytes = readFileSync(join(stage2Dir, '2ZC9.cif'));

    // 1. AlphaFold CC-BY-4.0 (auto-detected)
    const afRef = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: afBytes }),
      name: 'AF-P01116-F1-model_v6.cif', format: 'mmCIF',
      source: 'AlphaFold DB v6', attribution: 'EMBL-EBI / Google DeepMind, CC-BY-4.0',
    }, key('af'))).receipt.resultRefs[0];
    const afDoc = core.artifacts.get({ projectId, ref: afRef });
    assert.equal(afDoc.payload.license, 'CC-BY-4.0');
    assert.equal(afDoc.payload.redistribution, 'allowed');
    const afIdx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: afDoc.assets[1].assetId }).base64, 'base64'));
    const afAnchor = {
      kind: 'molecular-object', parserVersion: 'structure-v2', instance: afDoc.payload.instance,
      granularity: 'atom', objectIds: [afIdx.atoms[0].objectId],
    };
    const afSel = core.selections.save({ projectId, name: 'AF N-term', anchor: afAnchor }, key('af-sel')).ref;
    const afScene = core.scenes.create({
      projectId, name: 'KRAS AF Scene',
      scene: { structure: afRef, selection: afSel, annotations: [], measurements: [], display: { color: 'plddt' } },
    }, key('af-scene')).ref;

    // 2. Contradictory policy (license: 'restricted' + redistribution: 'allowed') MUST be rejected at import
    await assert.rejects(
      core.operations.invoke('structure.import', {
        projectId, ...core.uploads.stage({ projectId, bytes: zc9Bytes }),
        name: 'contradictory.cif', format: 'mmCIF',
        license: 'restricted', redistribution: 'allowed',
      }, key('contradictory-lower')),
      { code: 'INVALID_INPUT', missing: ['redistribution'] },
    );
    await assert.rejects(
      core.operations.invoke('structure.import', {
        projectId, ...core.uploads.stage({ projectId, bytes: zc9Bytes }),
        name: 'contradictory-case.cif', format: 'mmCIF',
        license: 'Restricted', redistribution: 'allowed',
      }, key('contradictory-upper')),
      { code: 'INVALID_INPUT', missing: ['redistribution'] },
    );
    // Implicit restricted redistribution when license === 'restricted' (without explicit redistribution)
    const implicitRestrictedRef = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: zc9Bytes }),
      name: 'implicit-restricted.cif', format: 'mmCIF',
      license: 'restricted',
    }, key('implicit-restricted'))).receipt.resultRefs[0];
    assert.equal(core.artifacts.get({ projectId, ref: implicitRestrictedRef }).payload.redistribution, 'restricted');
    await assert.rejects(
      core.projects.export({ projectId, mode: 'share', refs: [implicitRestrictedRef] }),
      { code: 'PERMISSION_DENIED', missing: [`${implicitRestrictedRef.id}/${implicitRestrictedRef.revision}`] },
    );

    // 3. Proprietary restricted structure + derived scene
    const restrictedRef = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: zc9Bytes }),
      name: 'proprietary.cif', format: 'mmCIF',
      license: 'Proprietary-Internal', redistribution: 'restricted', source: 'private-campaign',
    }, key('restricted'))).receipt.resultRefs[0];
    const restrictedScene = core.scenes.create({
      projectId, name: 'Private Scene',
      scene: { structure: restrictedRef, annotations: [], measurements: [], display: {} },
    }, key('restricted-scene')).ref;

    // Share export referencing restricted structure (directly or transitively via scene) MUST fail closed with PERMISSION_DENIED
    const blockingKey = `${restrictedRef.id}/${restrictedRef.revision}`;
    await assert.rejects(
      core.projects.export({ projectId, mode: 'share', refs: [restrictedScene] }),
      { code: 'PERMISSION_DENIED', missing: [blockingKey] },
    );
    await assert.rejects(
      core.projects.export({ projectId, mode: 'share', refs: [afScene, restrictedRef] }),
      { code: 'PERMISSION_DENIED', missing: [blockingKey] },
    );
    assert.deepEqual(readdirSync(join(sourceWs, 'staging')), []);

    // Share export of CC-BY-4.0 closure MUST succeed
    const shared = await core.projects.export({ projectId, mode: 'share', refs: [afScene] });
    const sharedAfEntry = shared.manifest.artifacts.find(a => a.ref.id === afRef.id);
    assert.equal(sharedAfEntry.license, 'CC-BY-4.0');
    assert.equal(sharedAfEntry.redistribution, 'allowed');
    assert.equal(sharedAfEntry.source, 'AlphaFold DB v6');
    assert.equal(sharedAfEntry.attribution, 'EMBL-EBI / Google DeepMind, CC-BY-4.0');
    assert.ok(shared.manifest.assets.some(a => a.sha256 === afDoc.assets[0].sha256 && a.license === 'CC-BY-4.0' && a.redistribution === 'allowed'));

    // Full export (local migration) MUST succeed AND preserve restricted artifact & metadata
    const full = await core.projects.export({ projectId, mode: 'full' });
    const fullRestrictedEntry = full.manifest.artifacts.find(a => a.ref.id === restrictedRef.id);
    assert.equal(fullRestrictedEntry.license, 'Proprietary-Internal');
    assert.equal(fullRestrictedEntry.redistribution, 'restricted');

    // Offline import of CC-BY-4.0 share package into fresh workspace
    cpSync(join(sourceWs, 'exports', shared.packageId), join(shareTargetWs, 'imports', shared.packageId), { recursive: true });
    const targetShare = await createCore({ workspace: shareTargetWs, currentIdentity: owner });
    try {
      const imported = await targetShare.projects.import({ packageId: shared.packageId });
      const recovered = targetShare.artifacts.get({ projectId: imported.projectId, ref: afRef });
      assert.equal(recovered.payload.license, 'CC-BY-4.0');
      assert.equal(recovered.payload.redistribution, 'allowed');
      assert.equal(recovered.payload.parserVersion, 'structure-v2');
      assert.deepEqual(targetShare.selections.resolve({ projectId: imported.projectId, anchor: afAnchor }), { anchor: afAnchor });

      // Tampering manifest.assets[].license on disk (CC-BY-4.0 -> CC0-1.0) MUST be rejected with PERMISSION_DENIED
      const tamperedAssetManifest = structuredClone(shared.manifest);
      const afRawAsset = tamperedAssetManifest.assets.find(a => a.sha256 === afDoc.assets[0].sha256);
      assert.equal(afRawAsset.license, 'CC-BY-4.0');
      afRawAsset.license = 'CC0-1.0';
      const tamperedAssetBytes = Buffer.from(JSON.stringify(tamperedAssetManifest));
      const tamperedAssetId = sha256(tamperedAssetBytes);
      const tamperedAssetDir = join(shareTargetWs, 'imports', tamperedAssetId);
      cpSync(join(sourceWs, 'exports', shared.packageId), tamperedAssetDir, { recursive: true });
      writeFileSync(join(tamperedAssetDir, 'manifest.json'), tamperedAssetBytes);
      await assert.rejects(
        targetShare.projects.import({ packageId: tamperedAssetId }),
        { code: 'PERMISSION_DENIED', missing: [afRawAsset.path] },
      );

      // Legacy Stage 1 manifest omitting manifest.assets[].license / redistribution remains backward compatible
      const legacyCompatManifest = structuredClone(shared.manifest);
      for (const a of legacyCompatManifest.assets) {
        delete a.license;
        delete a.redistribution;
      }
      const legacyCompatBytes = Buffer.from(JSON.stringify(legacyCompatManifest));
      const legacyCompatId = sha256(legacyCompatBytes);
      const legacyCompatDir = join(shareTargetWs, 'imports', legacyCompatId);
      cpSync(join(sourceWs, 'exports', shared.packageId), legacyCompatDir, { recursive: true });
      writeFileSync(join(legacyCompatDir, 'manifest.json'), legacyCompatBytes);
      const legacyImported = await targetShare.projects.import({ packageId: legacyCompatId });
      assert.equal(targetShare.artifacts.get({ projectId: legacyImported.projectId, ref: afRef }).payload.license, 'CC-BY-4.0');
    } finally {
      await targetShare.close();
    }

    // Offline import of full migration package preserves BOTH CC-BY-4.0 and restricted structures
    cpSync(join(sourceWs, 'exports', full.packageId), join(fullTargetWs, 'imports', full.packageId), { recursive: true });
    const targetFull = await createCore({ workspace: fullTargetWs, currentIdentity: owner });
    try {
      const imported = await targetFull.projects.import({ packageId: full.packageId });
      const recoveredAf = targetFull.artifacts.get({ projectId: imported.projectId, ref: afRef });
      const recoveredRest = targetFull.artifacts.get({ projectId: imported.projectId, ref: restrictedRef });
      assert.equal(recoveredAf.payload.license, 'CC-BY-4.0');
      assert.equal(recoveredRest.payload.license, 'Proprietary-Internal');
      assert.equal(recoveredRest.payload.redistribution, 'restricted');
      // Re-attempting share export of restricted structure in migrated workspace STILL blocks!
      await assert.rejects(
        targetFull.projects.export({ projectId: imported.projectId, mode: 'share', refs: [restrictedScene] }),
        { code: 'PERMISSION_DENIED', missing: [blockingKey] },
      );

      // Tampering a share manifest to smuggle restricted artifact MUST be rejected by project.import
      const tamperedManifest = structuredClone(full.manifest);
      tamperedManifest.mode = 'share';
      tamperedManifest.includeComments = false;
      tamperedManifest.includeHistory = true;
      const tamperedBytes = Buffer.from(JSON.stringify(tamperedManifest));
      const tamperedId = sha256(tamperedBytes);
      const tamperedDir = join(fullTargetWs, 'imports', tamperedId);
      cpSync(join(sourceWs, 'exports', full.packageId), tamperedDir, { recursive: true });
      writeFileSync(join(tamperedDir, 'manifest.json'), tamperedBytes);
      await assert.rejects(targetFull.projects.import({ packageId: tamperedId }), { code: 'PERMISSION_DENIED' });

      // Tampering manifest.assets[].redistribution (restricted -> allowed) on full export MUST also be rejected
      const tamperedRedistManifest = structuredClone(full.manifest);
      const restAsset = tamperedRedistManifest.assets.find(a => a.redistribution === 'restricted');
      assert.ok(restAsset, 'Expected restricted asset in full export manifest');
      restAsset.redistribution = 'allowed';
      const tamperedRedistBytes = Buffer.from(JSON.stringify(tamperedRedistManifest));
      const tamperedRedistId = sha256(tamperedRedistBytes);
      const tamperedRedistDir = join(fullTargetWs, 'imports', tamperedRedistId);
      cpSync(join(sourceWs, 'exports', full.packageId), tamperedRedistDir, { recursive: true });
      writeFileSync(join(tamperedRedistDir, 'manifest.json'), tamperedRedistBytes);
      await assert.rejects(
        targetFull.projects.import({ packageId: tamperedRedistId }),
        { code: 'PERMISSION_DENIED', missing: [restAsset.path] },
      );
    } finally {
      await targetFull.close();
    }

    recordEvidence('ac4-license-redistribution.json', {
      ccBySharePackageId: shared.packageId,
      fullMigrationPackageId: full.packageId,
      restrictedShareBlockedRef: blockingKey,
      ccByRoundtripVerified: true,
      restrictedFullMigrationPreserved: true,
    });
  } finally {
    await core.close();
  }
});

test('AC5: All Stage 2 negative files, unsupported assembly/model/feature requests, and cross-version anchors fail closed across all surfaces', async t => {
  const root = makeScratch(t, 'ai4s-s2-negatives-');
  const workspace = join(root, 'workspace');
  const discoveryDir = join(root, 'discovery');
  const core = await createCore({ workspace, currentIdentity: owner });
  const negativeReport = [];

  try {
    const { projectId } = core.projects.create({ name: 'Negatives' }, key('p'));
    const beforeEvents = core.events.read({ projectId, after: 0 }).cursor;

    // 1. All 5 manifest negative files via Core Library
    for (const neg of stage2Manifest.negatives) {
      const bytes = readFileSync(join(stage2NegDir, neg.name));
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      await assert.rejects(
        core.structures.import({ projectId, uploadId, name: neg.name, format: neg.format }, key('neg-' + neg.name)),
        { code: neg.expectedError },
      );
      negativeReport.push({ surface: 'library', case: neg.name, expectedError: neg.expectedError, passed: true });
    }

    // 2. All 7 manifest negativeRequests via Core Library
    const expectedCoreCode = {
      UNSUPPORTED_ASSEMBLY: 'UNSUPPORTED_ASSEMBLY',
      UNSUPPORTED_MODEL: 'INVALID_INPUT',
      UNSUPPORTED_FEATURE: 'UNSUPPORTED_FORMAT',
      UNSUPPORTED_SOURCE: 'UNSUPPORTED_FORMAT',
    };
    for (const req of stage2Manifest.negativeRequests) {
      const bytes = readFileSync(join(stage2Dir, req.file));
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      const code = expectedCoreCode[req.expectedError];
      await assert.rejects(
        core.structures.import({ projectId, uploadId, name: req.file, format: req.format, ...req.request }, key('neg-req-' + req.id)),
        { code },
      );
      negativeReport.push({ surface: 'library', case: req.id, expectedError: code, passed: true });
    }

    // Verify ZERO partial artifacts or events were committed!
    assert.deepEqual(core.artifacts.list({ projectId }).refs, []);
    assert.equal(core.events.read({ projectId, after: 0 }).cursor, beforeEvents);

    // 3. Verify negative files & requests across HTTP Service, TS SDK, Python SDK, and CLI
    const service = await mountService({ core, discoveryDir });
    try {
      const sdk = await connect(service);
      try {
        const hybridBytes = readFileSync(join(stage2NegDir, 'pdb-hybrid36-serial.pdb'));
        const { uploadId: u1 } = await sdk.uploads.stage({ projectId, bytes: hybridBytes });
        await assert.rejects(
          sdk.structures.import({ projectId, uploadId: u1, name: 'pdb-hybrid36-serial.pdb', format: 'PDB' }, { idempotencyKey: 'sdk-neg-1' }),
          { code: 'UNSUPPORTED_FORMAT' },
        );
        const e0lBytes = readFileSync(join(stage2Dir, '1E0L.cif'));
        const { uploadId: u2 } = await sdk.uploads.stage({ projectId, bytes: e0lBytes });
        await assert.rejects(
          sdk.structures.import({ projectId, uploadId: u2, name: '1E0L.cif', format: 'mmCIF', modelId: '99' }, { idempotencyKey: 'sdk-neg-2' }),
          { code: 'INVALID_INPUT', missing: ['modelId'] },
        );
        negativeReport.push({ surface: 'ts-sdk', case: 'pdb-hybrid36-serial', expectedError: 'UNSUPPORTED_FORMAT', passed: true });
        negativeReport.push({ surface: 'ts-sdk', case: 'unknown-model-cif', expectedError: 'INVALID_INPUT', passed: true });
      } finally {
        await sdk.close();
      }

      // Python SDK negative checks
      const pyNeg = await runPython(`
import json
from pathlib import Path
from open_ai4s import Client, ServiceError

checks = []
with Client.discover(${JSON.stringify(workspace)}, ${JSON.stringify(discoveryDir)}) as client:
    for path, fmt, extra, expected in [
        (${JSON.stringify(join(stage2NegDir, 'cif-missing-coords.cif'))}, "mmCIF", {}, "INVALID_INPUT"),
        (${JSON.stringify(join(stage2NegDir, 'pdb-out-of-range-columns.pdb'))}, "PDB", {}, "UNSUPPORTED_FORMAT"),
        (${JSON.stringify(join(stage2Dir, '7VH8.cif'))}, "mmCIF", {"assemblyId": "1", "operatorId": "99"}, "UNSUPPORTED_ASSEMBLY"),
    ]:
        up = client.upload(${JSON.stringify(projectId)}, Path(path).read_bytes())
        try:
            client.call("structure.import", {"projectId": ${JSON.stringify(projectId)}, "uploadId": up, "name": Path(path).name, "format": fmt, **extra}, idempotency_key="py-neg-" + Path(path).name)
            raise AssertionError("Expected rejection")
        except ServiceError as err:
            assert err.code == expected, f"Expected {expected}, got {err.code}"
            checks.append({"surface": "python-sdk", "case": Path(path).name, "expectedError": err.code, "passed": True})
print(json.dumps(checks))
`);
      negativeReport.push(...pyNeg);

      // CLI negative checks (exit 1 for UNSUPPORTED_FORMAT/UNSUPPORTED_ASSEMBLY, exit 2 for INVALID_INPUT)
      const cliHybrid = await runCli([
        'structure', 'import', join(stage2NegDir, 'pdb-hybrid36-serial.pdb'), '--project', projectId,
      ], workspace, discoveryDir, 1);
      assert.equal(cliHybrid.error.code, 'UNSUPPORTED_FORMAT');
      const cliTrunc = await runCli([
        'structure', 'import', join(stage2NegDir, 'cif-truncated-syntax.cif'), '--project', projectId,
      ], workspace, discoveryDir, 2);
      assert.equal(cliTrunc.error.code, 'INVALID_INPUT');
      const cliBadAsm = await runCli([
        'structure', 'import', join(stage2Dir, '7VH8.cif'), '--project', projectId, '--assembly', '1', '--operator', '99',
      ], workspace, discoveryDir, 1);
      assert.equal(cliBadAsm.error.code, 'UNSUPPORTED_ASSEMBLY');
      negativeReport.push(
        { surface: 'cli', case: 'pdb-hybrid36-serial', expectedError: 'UNSUPPORTED_FORMAT', exitCode: 1, passed: true },
        { surface: 'cli', case: 'cif-truncated-syntax', expectedError: 'INVALID_INPUT', exitCode: 2, passed: true },
        { surface: 'cli', case: 'undefined-operator-cif', expectedError: 'UNSUPPORTED_ASSEMBLY', exitCode: 1, passed: true },
      );
    } finally {
      await service.close();
    }

    assert.deepEqual(core.artifacts.list({ projectId }).refs, []);
    assert.equal(core.events.read({ projectId, after: 0 }).cursor, beforeEvents);

    // 4. MVS sceneSources negative validation (wrong/omitted model_index, bare structure-v2 instance_id, omitted assembly instance_id)
    const e0lM2Bytes = readFileSync(join(stage2Dir, '1E0L.cif'));
    const e0lM2Ref = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: e0lM2Bytes }),
      name: '1E0L.cif', format: 'mmCIF', modelId: '2',
    }, key('mvs-neg-1e0l'))).receipt.resultRefs[0];
    const vh8Op2Bytes = readFileSync(join(stage2Dir, '7VH8.cif'));
    const vh8Op2Ref = (await core.operations.invoke('structure.import', {
      projectId, ...core.uploads.stage({ projectId, bytes: vh8Op2Bytes }),
      name: '7VH8.cif', format: 'mmCIF', assemblyId: '1', operatorId: '2',
    }, key('mvs-neg-7vh8'))).receipt.resultRefs[0];

    const makeMvsDoc = (url, format, structureParams, selector) => ({
      metadata: { version: '1', timestamp: '2026-04-01T00:00:00Z' },
      root: {
        kind: 'root',
        children: [
          {
            kind: 'download',
            params: { url },
            children: [{
              kind: 'parse',
              params: { format },
              children: [{
                kind: 'structure',
                params: structureParams,
                children: [
                  {
                    kind: 'component',
                    params: { selector: 'all' },
                    children: [{
                      kind: 'representation',
                      params: { type: 'cartoon' },
                      children: [{ kind: 'color', params: { color: '#00b8ae' } }],
                    }],
                  },
                  {
                    kind: 'component',
                    params: { selector },
                    children: [{ kind: 'label', params: { text: 'Test' } }],
                  },
                ],
              }],
            }],
          },
          { kind: 'camera', params: { position: [0, 0, 80], target: [0, 0, 0], up: [0, 1, 0] } },
        ],
      },
    });

    // (a) Omitted model_index on modelId: '2' MUST fail closed (would silently load Model 1 in Mol*)
    assert.throws(() => core.scenes.create({
      projectId, name: 'Missing model_index',
      scene: { structure: e0lM2Ref, annotations: [], measurements: [], display: {}, mvs: makeMvsDoc('1E0L.cif', 'mmcif', { type: 'model' }, 'all') },
    }, key('mvs-missing-model-idx')), { code: 'INVALID_INPUT', missing: ['scene.structure', 'scene.mvs'] });
    // Explicit matching model_index: 1 succeeds
    const validM2Scene = core.scenes.create({
      projectId, name: 'Valid model_index 1',
      scene: { structure: e0lM2Ref, annotations: [], measurements: [], display: {}, mvs: makeMvsDoc('1E0L.cif', 'mmcif', { type: 'model', model_index: 1 }, 'all') },
    }, key('mvs-valid-model-idx'));
    assert.ok(validM2Scene.ref.id);

    // (b) Legacy bare instance_id: '2' on structure-v2 assembly MUST fail closed (hits 0 atoms in Mol* loadMVS)
    assert.throws(() => core.scenes.create({
      projectId, name: 'Bare instance_id on v2',
      scene: { structure: vh8Op2Ref, annotations: [], measurements: [], display: {}, mvs: makeMvsDoc('7VH8.cif', 'mmcif', { type: 'assembly', assembly_id: '1' }, { instance_id: '2', label_asym_id: 'A' }) },
    }, key('mvs-bare-instance-id')), { code: 'INVALID_INPUT', missing: ['scene.mvs'] });

    // (c) Omitted instance_id on operator-pinned assembly (selector: 'all' or { label_asym_id: 'A' }) MUST fail closed
    assert.throws(() => core.scenes.create({
      projectId, name: 'Assembly selector all',
      scene: { structure: vh8Op2Ref, annotations: [], measurements: [], display: {}, mvs: makeMvsDoc('7VH8.cif', 'mmcif', { type: 'assembly', assembly_id: '1' }, 'all') },
    }, key('mvs-asm-selector-all')), { code: 'INVALID_INPUT', missing: ['scene.structure', 'scene.mvs'] });
    assert.throws(() => core.scenes.create({
      projectId, name: 'Assembly selector without instance_id',
      scene: { structure: vh8Op2Ref, annotations: [], measurements: [], display: {}, mvs: makeMvsDoc('7VH8.cif', 'mmcif', { type: 'assembly', assembly_id: '1' }, { label_asym_id: 'A' }) },
    }, key('mvs-asm-missing-instance-id')), { code: 'INVALID_INPUT', missing: ['scene.structure', 'scene.mvs'] });
    // Explicit standard ASM-2 succeeds
    const validAsmScene = core.scenes.create({
      projectId, name: 'Valid ASM-2',
      scene: { structure: vh8Op2Ref, annotations: [], measurements: [], display: {}, mvs: makeMvsDoc('7VH8.cif', 'mmcif', { type: 'assembly', assembly_id: '1' }, { instance_id: 'ASM-2', label_asym_id: 'A' }) },
    }, key('mvs-valid-asm'));
    assert.ok(validAsmScene.ref.id);
    negativeReport.push(
      { surface: 'library', case: 'mvs-omitted-model-index', expectedError: 'INVALID_INPUT', passed: true },
      { surface: 'library', case: 'mvs-bare-instance-id-v2', expectedError: 'INVALID_INPUT', passed: true },
      { surface: 'library', case: 'mvs-omitted-assembly-instance-id', expectedError: 'INVALID_INPUT', passed: true },
    );

    recordEvidence('ac5-negatives.json', negativeReport);
  } finally {
    await core.close();
  }
});

test('Release SBOM writeSbom stays green across core, clients, agent and viewer targets', t => {
  const root = makeScratch(t, 'ai4s-s2-sbom-');
  const targets = [
    { name: 'core', paths: ['packages/contracts', 'packages/core', 'apps/server'], bundled: coreBundled },
    { name: 'clients', paths: ['packages/contracts', 'packages/core', 'apps/server', 'packages/sdk', 'apps/cli'], bundled: coreBundled },
    { name: 'agent', paths: ['packages/contracts', 'packages/core', 'apps/server', 'packages/sdk', 'apps/cli'], bundled: coreBundled },
    { name: 'viewer', paths: ['packages/molecular-viewer'], bundled: {} },
  ];
  const summary = [];
  for (const target of targets) {
    const out = join(root, target.name);
    mkdirSync(out, { recursive: true });
    const sbom = writeSbom(out, target.paths, target.bundled);
    assert.equal(sbom.bomFormat, 'CycloneDX');
    assert.ok(sbom.components.length > 0);
    summary.push({ target: target.name, components: sbom.components.length });
  }
  recordEvidence('sbom-check.json', summary);
});
