import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright';
import { createCore } from '../../core/dist/index.js';
import { startStudio } from '../../../apps/studio/server.mjs';
import { discoverService } from '../../../apps/server/dist/index.js';
import { connect } from '../../sdk/dist/index.js';
import { encodeMVS } from '../dist/index.js';

const evidence = process.argv[2];
if (evidence) await mkdir(evidence, { recursive: true });

const repoRoot = resolve(import.meta.dirname, '../../..');
const stage1Dir = join(repoRoot, 'examples/fixtures/data');
const stage2Dir = join(repoRoot, 'examples/fixtures/stage2/data');
const viewerBundle = await readFile(new URL('../dist/index.js', import.meta.url), 'utf8');
const key = idempotencyKey => ({ idempotencyKey });
const sha256 = data => createHash('sha256').update(data).digest('hex');

const root = await mkdtemp(join(tmpdir(), 'ai4s-s2-viewer-'));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const report = { mvsOffline: [], viewerStage2: [], studioCoexistence: {} };

async function saveJson(name, value) {
  if (evidence) await writeFile(join(evidence, name), JSON.stringify(value, null, 2) + '\n');
}

async function runOfflineMvsVerification() {
  const workspace = join(root, 'mvs-ws');
  const core = await createCore({ workspace, currentIdentity: () => ({ actorId: 'owner', can: () => true }) });
  const externalRequests = [];
  const pageErrors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  page.on('pageerror', err => pageErrors.push(err.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1' && url.pathname === '/') {
      return route.fulfill({
        contentType: 'text/html;charset=utf-8',
        body: '<!doctype html><html><body style="margin:0"><div id="stage" style="width:900px;height:600px"></div></body></html>',
      });
    }
    if (url.origin === 'http://127.0.0.1' && url.pathname === '/viewer.js') {
      return route.fulfill({ contentType: 'text/javascript;charset=utf-8', body: viewerBundle });
    }
    externalRequests.push(url.href);
    return route.abort();
  });

  try {
    const { projectId } = core.projects.create({ name: 'MVS Verify' }, key('p'));
    const camera = { position: [0, 0, 80], target: [0, 0, 0], up: [0, 1, 0] };

    async function makeMvsCase(filePath, importOpts, mvsInput) {
      const bytes = await readFile(filePath);
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      const imp = await core.operations.invoke('structure.import', {
        projectId, uploadId, ...importOpts,
      }, key('imp-' + mvsInput.label));
      const structure = imp.receipt.resultRefs[0];
      const mvsj = encodeMVS({ camera, representation: 'cartoon', color: '#00b8ae', ...mvsInput });
      const { ref } = core.scenes.create({
        projectId, name: mvsInput.label,
        scene: { structure, annotations: [], measurements: [], display: {}, mvs: JSON.parse(mvsj) },
      }, key('scene-' + mvsInput.label));
      const exported = core.scenes.exportMVS({ projectId, ref });
      assert.equal(exported.warnings[0], `Keep ${mvsInput.url} alongside the MVSJ.`);
      return { exported, bytes, structure };
    }

    const vh8Case = await makeMvsCase(
      join(stage2Dir, '7VH8.cif'),
      { name: '7VH8.cif', format: 'mmCIF', assemblyId: '1', operatorId: '2' },
      { url: '7VH8.cif', format: 'mmcif', assemblyId: '1', operator: '2', selector: { label_asym_id: 'A' }, label: '7VH8 ASM-2 Chain A' },
    );
    const hhoCase = await makeMvsCase(
      join(stage1Dir, '1HHO.cif'),
      { name: '1HHO.cif', format: 'mmCIF', assemblyId: '1', operatorId: '2' },
      { url: '1HHO.cif', format: 'mmcif', assemblyId: '1', operator: '2', selector: { label_asym_id: 'B' }, label: '1HHO ASM-2 Chain B' },
    );
    const e0lPdbCase = await makeMvsCase(
      join(stage2Dir, '1E0L.pdb'),
      { name: '1E0L.pdb', format: 'PDB', modelId: '2' },
      { url: '1E0L.pdb', format: 'pdb', modelIndex: 1, selector: { auth_asym_id: 'A' }, label: '1E0L PDB Model 2' },
    );
    const afCase = await makeMvsCase(
      join(stage2Dir, 'AF-P01116-F1-model_v6.cif'),
      { name: 'AF-P01116-F1-model_v6.cif', format: 'mmCIF' },
      { url: 'AF-P01116-F1-model_v6.cif', format: 'mmcif', selector: 'all', label: 'AF KRAS' },
    );

    // Verify Core blocks external HTTPS URI in MVS
    const badHttpsMvs = JSON.parse(vh8Case.exported.mvsj.replace('"7VH8.cif"', '"https://example.invalid/7VH8.cif"'));
    assert.throws(() => core.scenes.create({
      projectId, name: 'External URI',
      scene: { structure: vh8Case.structure, annotations: [], measurements: [], display: {}, mvs: badHttpsMvs },
    }, key('bad-https')), { code: 'INVALID_INPUT', missing: ['scene.mvs.root.children.0.params.url'] });

    await page.goto('http://127.0.0.1/');
    const runCases = [
      { name: '7VH8-ASM-2', url: '7VH8.cif', mvsj: vh8Case.exported.mvsj, bytes: vh8Case.bytes, expectedTargetAtoms: 2382, expectedTargetOp: 'ASM-2', expectedRootAtoms: 5600 },
      { name: '1HHO-ASM-2', url: '1HHO.cif', mvsj: hhoCase.exported.mvsj, bytes: hhoCase.bytes, expectedTargetAtoms: 1123, expectedTargetOp: 'ASM-2', expectedRootAtoms: 4792 },
      { name: '1E0L-PDB-M2', url: '1E0L.pdb', mvsj: e0lPdbCase.exported.mvsj, bytes: e0lPdbCase.bytes, expectedTargetAtoms: 597, expectedTargetOp: 'deposited', expectedRootAtoms: 597 },
      { name: 'AF-KRAS', url: 'AF-P01116-F1-model_v6.cif', mvsj: afCase.exported.mvsj, bytes: afCase.bytes, expectedTargetAtoms: 1517, expectedTargetOp: 'deposited', expectedRootAtoms: 1517 },
    ];

    for (const item of runCases) {
      const result = await page.evaluate(async ({ url, mvsj, b64 }) => {
        const { loadMVSOffline } = await import('/viewer.js');
        const target = document.getElementById('stage');
        target.replaceChildren();
        const bytes = Uint8Array.fromBase64(b64);
        const session = await loadMVSOffline(target, mvsj, { [url]: bytes });
        const out = { view: session.view, structures: session.structures, labels: session.labels };
        session.dispose();
        return out;
      }, { url: item.url, mvsj: item.mvsj, b64: item.bytes.toString('base64') });

      // Confirm root structure AND exact targeted ASM-* / model label selection hit non-zero expected atoms!
      assert.ok(result.structures.some(s => s.elementCount === item.expectedRootAtoms), `${item.name} root atoms mismatch: ${JSON.stringify(result.structures)}`);
      const targetHit = result.labels.find(l =>
        l.elementCount === item.expectedTargetAtoms && l.operators.includes(item.expectedTargetOp));
      assert.ok(targetHit, `${item.name} target label selection mismatch (expected ${item.expectedTargetAtoms} on ${item.expectedTargetOp}): ${JSON.stringify(result.labels)}`);
      if (item.expectedTargetOp.startsWith('ASM-')) {
        assert.equal(result.view.selector.instance_id, item.expectedTargetOp);
      }
      report.mvsOffline.push({ case: item.name, url: item.url, labelText: targetHit.text, targetAtoms: targetHit.elementCount, targetOperators: targetHit.operators });
      console.log('Real Mol* loadMVS offline verified:', item.name, 'targetAtoms=', targetHit.elementCount, 'ops=', targetHit.operators);
    }

    // Also prove why the Stage 1 bare '2' bug mattered: raw legacy '2' hits 0 atoms in Mol* loadMVS while our 'ASM-2' hits 1123!
    const legacyRawMvsj = await readFile(join(repoRoot, 'apps/mol-spike/1HHO.mvsj'), 'utf8');
    const legacyProbe = await page.evaluate(async ({ mvsj, b64 }) => {
      const { loadMVSOffline } = await import('/viewer.js');
      const target = document.getElementById('stage');
      target.replaceChildren();
      const session = await loadMVSOffline(target, mvsj, { '1HHO.cif': Uint8Array.fromBase64(b64) });
      const out = { labels: session.labels, decodedSelector: session.view.selector };
      session.dispose();
      return out;
    }, { mvsj: legacyRawMvsj, b64: hhoCase.bytes.toString('base64') });
    assert.equal(legacyProbe.labels[0]?.elementCount, 0, 'Expected raw legacy bare instance_id "2" to hit 0 atoms in Mol* loadMVS');
    assert.equal(legacyProbe.decodedSelector.instance_id, 'ASM-2', 'decodeMVS normalizes legacy "2" to "ASM-2"');
    console.log('Confirmed Stage 1 bare "2" bug hits 0 atoms in raw loadMVS while Stage 2 "ASM-2" hits exact 1123 atoms');

    // Negative external URI checks in browser loadMVSOffline (ZERO network fetch allowed)
    for (const badUrl of ['https://example.invalid/7VH8.cif', 'http://127.0.0.1/7VH8.cif', 'file:///etc/passwd', '../7VH8.cif']) {
      const badMvsj = vh8Case.exported.mvsj.replace('"7VH8.cif"', JSON.stringify(badUrl));
      const errMsg = await page.evaluate(async ({ mvsj }) => {
        const { loadMVSOffline } = await import('/viewer.js');
        try {
          await loadMVSOffline(document.getElementById('stage'), mvsj, {});
          return null;
        } catch (e) { return e.message; }
      }, { mvsj: badMvsj });
      assert.match(errMsg ?? '', /EXTERNAL_URI_BLOCKED/);
    }
    assert.deepEqual(externalRequests, []);
    assert.deepEqual(pageErrors, []);
  } finally {
    await page.close();
    await core.close();
  }
}

async function runViewerStage2Verification() {
  const workspace = join(root, 'viewer-ws');
  const core = await createCore({ workspace, currentIdentity: () => ({ actorId: 'owner', can: () => true }) });
  const pageErrors = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  page.on('pageerror', err => pageErrors.push(err.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === 'http://127.0.0.1' && url.pathname === '/') {
      return route.fulfill({
        contentType: 'text/html;charset=utf-8',
        body: '<!doctype html><html><body style="margin:0"><div id="stage" style="width:900px;height:600px"></div></body></html>',
      });
    }
    if (url.origin === 'http://127.0.0.1' && url.pathname === '/viewer.js') {
      return route.fulfill({ contentType: 'text/javascript;charset=utf-8', body: viewerBundle });
    }
    return route.abort();
  });

  try {
    const { projectId } = core.projects.create({ name: 'Viewer Stage 2' }, key('p'));
    async function loadIntoCore(filePath, opts, idem) {
      const bytes = await readFile(filePath);
      const { uploadId } = core.uploads.stage({ projectId, bytes });
      const imp = await core.operations.invoke('structure.import', { projectId, uploadId, ...opts }, key(idem));
      const ref = imp.receipt.resultRefs[0];
      const doc = core.artifacts.get({ projectId, ref });
      const idx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: doc.assets[1].assetId }).base64, 'base64'));
      return { ref, doc, idx, bytes };
    }

    const zc9 = await loadIntoCore(join(stage2Dir, '2ZC9.cif'), { name: '2ZC9.cif', format: 'mmCIF' }, 'v-2zc9');
    const vh8Op1 = await loadIntoCore(join(stage2Dir, '7VH8.cif'), { name: '7VH8.cif', format: 'mmCIF', assemblyId: '1', operatorId: '1' }, 'v-7vh8-1');
    const vh8Op2 = await loadIntoCore(join(stage2Dir, '7VH8.cif'), { name: '7VH8.cif', format: 'mmCIF', assemblyId: '1', operatorId: '2' }, 'v-7vh8-2');
    const e0lCifM2 = await loadIntoCore(join(stage2Dir, '1E0L.cif'), { name: '1E0L.cif', format: 'mmCIF', modelId: '2' }, 'v-1e0l-cif-2');
    const e0lPdbM2 = await loadIntoCore(join(stage2Dir, '1E0L.pdb'), { name: '1E0L.pdb', format: 'PDB', modelId: '2' }, 'v-1e0l-pdb-2');
    const af = await loadIntoCore(join(stage2Dir, 'AF-P01116-F1-model_v6.cif'), { name: 'AF-P01116-F1-model_v6.cif', format: 'mmCIF' }, 'v-af');

    await page.goto('http://127.0.0.1/');

    const cases = [
      {
        label: '2ZC9-deposited-22U',
        bytes: zc9.bytes,
        source: { ...zc9.ref, format: 'mmCIF', parserVersion: 'structure-v2', sha256: zc9.doc.assets[0].sha256, modelId: '1' },
        expectedAtomCount: 2657,
        targets: [{
          instance: zc9.doc.payload.instance,
          objectIds: zc9.idx.atoms.filter(a => a.authCompId === '22U').map(a => a.objectId).sort(),
          granularity: 'residue',
        }],
      },
      {
        label: '7VH8-assembly-1-op1-op2-4WI',
        bytes: vh8Op1.bytes,
        source: {
          ...vh8Op1.ref, format: 'mmCIF', parserVersion: 'structure-v2', sha256: vh8Op1.doc.assets[0].sha256,
          modelId: '1', assemblyId: '1', copies: { '1': vh8Op1.ref, '2': vh8Op2.ref },
        },
        expectedAtomCount: 5600,
        targets: [
          {
            instance: vh8Op1.doc.payload.instance,
            objectIds: vh8Op1.idx.atoms.filter(a => a.authCompId === '4WI').map(a => a.objectId).sort(),
            granularity: 'residue',
          },
          {
            instance: vh8Op2.doc.payload.instance,
            objectIds: vh8Op2.idx.atoms.filter(a => a.authCompId === '4WI').map(a => a.objectId).sort(),
            granularity: 'residue',
          },
        ],
      },
      {
        label: '1E0L-cif-model-2',
        bytes: e0lCifM2.bytes,
        source: { ...e0lCifM2.ref, format: 'mmCIF', parserVersion: 'structure-v2', sha256: e0lCifM2.doc.assets[0].sha256, modelId: '2' },
        expectedAtomCount: 597,
        targets: [{
          instance: e0lCifM2.doc.payload.instance,
          objectIds: e0lCifM2.idx.atoms.filter(a => a.authSeqId === '10').map(a => a.objectId).sort(),
          granularity: 'residue',
        }],
      },
      {
        label: '1E0L-pdb-model-2',
        bytes: e0lPdbM2.bytes,
        source: { ...e0lPdbM2.ref, format: 'PDB', parserVersion: 'structure-v2', sha256: e0lPdbM2.doc.assets[0].sha256, modelId: '2' },
        expectedAtomCount: 597,
        targets: [{
          instance: e0lPdbM2.doc.payload.instance,
          objectIds: e0lPdbM2.idx.atoms.filter(a => a.authSeqId === '10').map(a => a.objectId).sort(),
          granularity: 'residue',
        }],
      },
      {
        label: 'AF-P01116-KRAS',
        bytes: af.bytes,
        source: { ...af.ref, format: 'mmCIF', parserVersion: 'structure-v2', sha256: af.doc.assets[0].sha256, modelId: '1' },
        expectedAtomCount: 1517,
        targets: [{
          instance: af.doc.payload.instance,
          objectIds: af.idx.atoms.filter(a => a.authSeqId === '12').map(a => a.objectId).sort(),
          granularity: 'residue',
        }],
      },
    ];

    for (const c of cases) {
      const outcome = await page.evaluate(async ({ source, b64, targets }) => {
        const { createViewer } = await import('/viewer.js');
        const host = document.getElementById('stage');
        host.replaceChildren();
        const bytes = Uint8Array.fromBase64(b64);
        const events = [];
        const viewer = createViewer(host, {
          read: async () => bytes,
          emit: e => events.push(e),
        });
        await viewer.load(source);
        const ready = events.find(e => e.type === 'ready');
        const echoed = [];
        for (const t of targets) {
          const ids = viewer.select({ instanceId: t.instance.instanceId, objectIds: t.objectIds, granularity: t.granularity }, true);
          const state = viewer.viewState();
          echoed.push({ ids, anchor: state.selection });
        }
        viewer.dispose();
        return { atomCount: ready?.atomCount, echoed };
      }, { source: c.source, b64: c.bytes.toString('base64'), targets: c.targets });

      assert.equal(outcome.atomCount, c.expectedAtomCount, c.label);
      for (let i = 0; i < c.targets.length; i++) {
        assert.deepEqual(outcome.echoed[i].ids, c.targets[i].objectIds);
        const resolved = core.selections.resolve({ projectId, anchor: outcome.echoed[i].anchor });
        assert.deepEqual(resolved.anchor.objectIds, c.targets[i].objectIds);
      }
      report.viewerStage2.push({ case: c.label, atomCount: outcome.atomCount, targetsVerified: c.targets.length });
      console.log('Viewer Stage 2 verified:', c.label, 'atoms=', outcome.atomCount);
    }
    assert.deepEqual(pageErrors, []);
  } finally {
    await page.close();
    await core.close();
  }
}

async function runStudioCoexistenceAndStage2E2E() {
  const location = { workspace: join(root, 'studio-ws'), discoveryDir: join(root, 'studio-disc') };
  let core = await createCore({ workspace: location.workspace, currentIdentity: () => ({ actorId: 'local', can: () => true }) });
  let projectId, frozenHhoRef, frozenSelRef, frozenSceneRef, frozenHhoAnchor;

  // 1. Seed frozen Stage 1 (archive-v1) 1HHO + selection + annotation + scene
  try {
    projectId = core.projects.create({ name: 'Stage 1 + Stage 2 Workbench' }, key('p')).projectId;
    const hhoBytes = await readFile(join(stage1Dir, '1HHO.cif'));
    const { uploadId } = core.uploads.stage({ projectId, bytes: hhoBytes });
    frozenHhoRef = (await core.operations.invoke('structure.import', {
      projectId, uploadId, name: '1HHO-legacy.cif', format: 'mmCIF', parserVersion: 'archive-v1',
    }, key('frozen-hho'))).receipt.resultRefs[0];
    const hhoDoc = core.artifacts.get({ projectId, ref: frozenHhoRef });
    const hhoIdx = JSON.parse(Buffer.from(core.assets.read({ projectId, assetId: hhoDoc.assets[1].assetId }).base64, 'base64'));
    const hemeIds = hhoIdx.atoms.filter(a => a.authCompId === 'HEM' && a.authSeqId === '143').map(a => a.objectId).sort();
    frozenHhoAnchor = {
      kind: 'molecular-object', parserVersion: 'archive-v1', instance: hhoDoc.payload.instance,
      granularity: 'residue', objectIds: hemeIds,
    };
    frozenSelRef = core.selections.save({ projectId, name: 'Frozen HEM 143', anchor: frozenHhoAnchor }, key('frozen-sel')).ref;
    const noteRef = core.annotations.create({
      projectId, name: 'Frozen Note', label: 'HEM', text: 'Stage 1 archive-v1 HEM 143', anchor: frozenHhoAnchor,
    }, key('frozen-note')).ref;
    frozenSceneRef = core.scenes.create({
      projectId, name: 'Frozen Stage 1 Scene',
      scene: { structure: frozenHhoRef, selection: frozenSelRef, annotations: [noteRef], measurements: [], display: { color: 'chain-id' } },
    }, key('frozen-scene')).ref;
  } finally {
    await core.close();
  }

  // Strip Stage 2 metadata from frozen 1HHO revision row
  let frozenRowHash;
  {
    const db = new DatabaseSync(join(location.workspace, 'core.sqlite'));
    try {
      const row = db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1').get(projectId, frozenHhoRef.id);
      const raw = JSON.parse(String(row.content));
      delete raw.details.schemaVersion;
      delete raw.details.operationVersion;
      delete raw.details.payload.license;
      delete raw.details.payload.redistribution;
      delete raw.details.payload.availableModels;
      const serialized = JSON.stringify(raw);
      db.prepare('UPDATE revision SET content=? WHERE project_id=? AND id=? AND revision=1').run(serialized, projectId, frozenHhoRef.id);
      frozenRowHash = sha256(serialized);
    } finally { db.close(); }
  }

  // 2. Open Studio, verify frozen Stage 1 scene, then import 2ZC9.cif via UI + AF-P01116 & 1E0L model 2 via SDK into SAME project
  let studio = await startStudio(location);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  let sceneName = '2ZC9 抑制剂 22U 场景';
  page.on('dialog', d => d.accept(d.type() === 'prompt' ? sceneName : undefined));
  await page.addInitScript(() => {
    window.__picks = [];
    window.addEventListener('studio-selection', e => window.__picks.push(e.detail));
  });
  const ready = () => page.waitForSelector('.stage[data-ready=true]');

  try {
    await page.goto(studio.url);
    await ready();
    // Open frozen Stage 1 scene and verify archive-v1 HEM 143 + annotation render cleanly
    await page.locator('.left .row').filter({ hasText: 'Frozen Stage 1 Scene' }).click();
    await ready();
    await page.locator('.object strong').filter({ hasText: 'HEM 143' }).waitFor();
    await page.locator('.right .row').filter({ hasText: 'Stage 1 archive-v1 HEM 143' }).waitFor();
    if (evidence) await page.screenshot({ path: join(evidence, 'studio-frozen-stage1.png') });

    // Import 2ZC9.cif via Studio's real file upload control (#file)
    await page.setInputFiles('#file', join(stage2Dir, '2ZC9.cif'));
    await page.waitForLoadState('load');
    await ready();
    // Non-heme ligand 22U 1501 must be detected generically and auto-selected (NO hardcoded HEM!)
    await page.locator('.branches button').filter({ hasText: '配体 22U 1501' }).waitFor();
    await page.locator('.object strong').filter({ hasText: '22U 1501' }).waitFor();
    if (evidence) await page.screenshot({ path: join(evidence, 'studio-2zc9-22u.png') });

    // Real WebGL canvas mouse click-pick on 2ZC9.cif (verify origin === 'viewer' & Core resolve)
    await page.getByRole('button', { name: '清除选区' }).click();
    const box = await page.locator('.view canvas').boundingBox();
    let canvasPicked = null;
    for (const [fx, fy] of [[0.5, 0.5], [0.46, 0.46], [0.54, 0.54], [0.42, 0.52], [0.58, 0.48], [0.5, 0.42], [0.5, 0.58]]) {
      await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
      await page.waitForTimeout(250);
      canvasPicked = await page.evaluate(() => window.__picks.findLast(p => p.origin === 'viewer') ?? null);
      if (canvasPicked) break;
    }
    assert.ok(canvasPicked && canvasPicked.objectIds.length > 0, 'Expected real canvas click-pick on 2ZC9.cif');
    // Re-select ligand 22U 1501 via tree for pinned save + cold reopen check
    await page.locator('.branches button').filter({ hasText: '配体 22U 1501' }).click();
    await page.locator('.object strong').filter({ hasText: '22U 1501' }).waitFor();

    // Save selection, create annotation, and save generalized MVS scene for 2ZC9.cif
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

    // Also import 7VH8 assembly 1 op 2, 1E0L model 2, and AF-P01116-F1-model_v6.cif (CC-BY-4.0) into the SAME project
    const sdk = await connect(await discoverService(location));
    let savedZc9SceneRef, savedZc9SelRef;
    try {
      const scenes = (await sdk.artifacts.list({ projectId, kind: 'scene' })).refs;
      for (const ref of scenes) {
        const doc = await sdk.artifacts.get({ projectId, ref });
        if (doc.name === '2ZC9 抑制剂 22U 场景') {
          savedZc9SceneRef = ref;
          assert.equal(doc.payload.mvs.root.children[0].params.url, '2ZC9.cif');
          assert.equal(doc.payload.mvs.root.children[0].children[0].children[0].params.type, 'model');
        }
      }
      assert.ok(savedZc9SceneRef, 'Expected saved 2ZC9 scene with generalized MVS');
      const sels = (await sdk.artifacts.list({ projectId, kind: 'selection' })).refs;
      for (const ref of sels) {
        const doc = await sdk.artifacts.get({ projectId, ref });
        if (doc.name === '2ZC9 配体 22U') {
          savedZc9SelRef = ref;
          assert.equal(doc.payload.anchor.parserVersion, 'structure-v2');
          assert.equal(doc.payload.anchor.objectIds.length, 27);
        }
      }
      assert.ok(savedZc9SelRef);

      for (const extra of [
        { file: '7VH8.cif', name: '7VH8-dimer.cif', format: 'mmCIF', assemblyId: '1', operatorId: '2' },
        { file: '1E0L.cif', name: '1E0L-m2.cif', format: 'mmCIF', modelId: '2' },
        { file: 'AF-P01116-F1-model_v6.cif', name: 'AF-P01116-F1-model_v6.cif', format: 'mmCIF', source: 'AlphaFold DB' },
      ]) {
        const bytes = await readFile(join(stage2Dir, extra.file));
        const { uploadId } = await sdk.uploads.stage({ projectId, bytes });
        await sdk.operations.invoke('structure.import', {
          projectId, uploadId, name: extra.name, format: extra.format,
          ...(extra.modelId ? { modelId: extra.modelId } : {}),
          ...(extra.assemblyId ? { assemblyId: extra.assemblyId } : {}),
          ...(extra.operatorId ? { operatorId: extra.operatorId } : {}),
          ...(extra.source ? { source: extra.source } : {}),
        }, { idempotencyKey: 'studio-' + extra.name });
      }
    } finally {
      await sdk.close();
    }

    // Cold restart Studio & verify ALL Stage 2 structures AND frozen Stage 1 scene open cleanly
    await studio.close();
    studio = await startStudio(location);
    await page.goto(studio.url);
    await ready();
    // Open saved 2ZC9 scene on cold-restarted origin -> exact 22U selection & annotation restored
    await page.locator('.left .row').filter({ hasText: '2ZC9 抑制剂 22U 场景' }).click();
    await ready();
    await page.locator('.object strong').filter({ hasText: '22U 1501' }).waitFor();
    await page.locator('.right .row').filter({ hasText: 'Thrombin 抑制剂 22U 实测拾取' }).waitFor();

    // Switch to 7VH8 assembly 1 op 2 -> verify generic non-heme ligand 4WI 401
    await page.locator('.line button').filter({ hasText: '7VH8-dimer.cif' }).click();
    await ready();
    await page.locator('.branches button').filter({ hasText: '配体 4WI 401' }).waitFor();
    await page.locator('.object strong').filter({ hasText: '4WI 401' }).waitFor();
    if (evidence) await page.screenshot({ path: join(evidence, 'studio-7vh8-4wi.png') });

    // Switch to AF-P01116-F1-model_v6.cif -> verify AlphaFold DB & CC-BY-4.0 metadata (no hardcoded wwPDB)
    await page.locator('.line button').filter({ hasText: 'AF-P01116-F1-model_v6.cif' }).click();
    await ready();
    await page.locator('.right').getByText('AlphaFold DB', { exact: false }).waitFor();
    await page.locator('.right').getByText('CC-BY-4.0', { exact: false }).waitFor();
    if (evidence) await page.screenshot({ path: join(evidence, 'studio-af-kras.png') });

    // Switch to 1E0L model 2 -> verify renders cleanly
    await page.locator('.line button').filter({ hasText: '1E0L-m2.cif' }).click();
    await ready();

    // Switch BACK to frozen Stage 1 archive-v1 scene -> verify 100% coexistence with zero silent reinterpretation
    await page.locator('.left .row').filter({ hasText: 'Frozen Stage 1 Scene' }).click();
    await ready();
    await page.locator('.object strong').filter({ hasText: 'HEM 143' }).waitFor();
    await page.locator('.right .row').filter({ hasText: 'Stage 1 archive-v1 HEM 143' }).waitFor();

    assert.deepEqual(errors, []);
    await studio.close();
    studio = undefined;

    // Verify frozen Stage 1 SQLite row hash is STILL untouched
    const db = new DatabaseSync(join(location.workspace, 'core.sqlite'), { readOnly: true });
    try {
      const after = db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1').get(projectId, frozenHhoRef.id);
      assert.equal(sha256(String(after.content)), frozenRowHash, 'Frozen Stage 1 SQLite row mutated during Studio session');
    } finally { db.close(); }

    report.studioCoexistence = {
      frozenHhoRef,
      savedZc9SceneRef,
      savedZc9SelRef,
      canvasClickPick: { origin: canvasPicked.origin, artifactRef: canvasPicked.artifactRef, objectCount: canvasPicked.objectIds.length },
      frozenRowHashUnchanged: true,
      structuresVerified: ['1HHO-legacy.cif (archive-v1)', '2ZC9.cif (22U)', '7VH8-dimer.cif (4WI, ASM-2)', '1E0L-m2.cif (model 2)', 'AF-P01116-F1-model_v6.cif (CC-BY-4.0)'],
    };
    console.log('Studio Stage 2 + Frozen Stage 1 coexistence passed:', report.studioCoexistence.structuresVerified.join(', '));
  } finally {
    await page.close();
    await studio?.close();
  }
}

try {
  await runOfflineMvsVerification();
  await runViewerStage2Verification();
  await runStudioCoexistenceAndStage2E2E();
  await saveJson('stage2-viewer-report.json', report);
  console.log('ALL Stage 2 Chromium Viewer, MVS loadMVS, and Studio Coexistence checks PASSED');
} finally {
  await browser.close();
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
