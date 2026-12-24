import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  CHROME_ARGS,
  VIEWER_BUNDLE_PATH,
  VIEWPORT,
  collectSystemMetadata,
  getChromeProcessList,
  getChromium,
  installWebglInstrumentation,
  loadVerifiedBenchmarks,
  parseCliArgs,
  percentile,
  resolveCacheDir,
  sampleWindowsProcessMemory,
  toMiB,
} from './common.mjs';

const opts = parseCliArgs(process.argv.slice(2));
const cacheDir = resolveCacheDir(opts);
const outPath = opts.out ? resolve(opts.out) : null;
if (!outPath) {
  throw new Error('Usage: node docs/benchmarks/m6/bench-switch-gc.mjs --cache-dir <dir> --out <file.jsonl> [--rounds 20] [--force]');
}
const rounds = Number(opts.rounds ?? 20);
assert.ok(Number.isInteger(rounds) && rounds >= 5, `Invalid --rounds (must be >= 5): ${opts.rounds}`);

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, '', { flag: opts.force ? 'w' : 'wx' });

const chromium = getChromium();
const benchmarks = await loadVerifiedBenchmarks(cacheDir, ['small', 'medium', 'large']);
const byTier = Object.fromEntries(benchmarks.map(b => [b.tier, b]));
const viewerJs = readFileSync(VIEWER_BUNDLE_PATH);

const profileDir = mkdtempSync(join(tmpdir(), 'm6-switch-gc-'));
const context = await chromium.launchPersistentContext(profileDir, {
  channel: 'chrome',
  args: CHROME_ARGS,
  viewport: VIEWPORT,
  deviceScaleFactor: 1,
  offline: true,
});

try {
  const browserCdp = await context.browser().newBrowserCDPSession();
  const chromeVersion = context.browser().version();
  const page = context.pages()[0] ?? await context.newPage();
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));
  await page.addInitScript(installWebglInstrumentation);
  const pageCdp = await context.newCDPSession(page);
  await pageCdp.send('HeapProfiler.enable');

  const routeMap = new Map([
    ['http://127.0.0.1/', ['text/html;charset=utf-8', Buffer.from('<!doctype html><html><body style="margin:0;overflow:hidden"><main id="stage" style="position:fixed;inset:0;width:1920px;height:1080px"></main></body></html>')]],
    ['http://127.0.0.1/viewer.js', ['text/javascript;charset=utf-8', viewerJs]],
  ]);
  for (const b of benchmarks) {
    routeMap.set(`http://127.0.0.1/${b.fileName}`, ['chemical/x-mmcif', b.bytes]);
  }
  await page.route('**/*', route => {
    const hit = routeMap.get(route.request().url());
    if (hit) return route.fulfill({ status: 200, contentType: hit[0], body: hit[1] });
    return route.abort();
  });

  await page.goto('http://127.0.0.1/');

  // Pre-fetch the 3 real structures once into memory inside the viewer port so switching tests Viewer lifecycle, not network I/O.
  const tierDescriptors = benchmarks.map(b => ({
    tier: b.tier,
    fileName: b.fileName,
    source: b.source,
    expectedAtomSites: b.atomSites,
    probeAnchor: {
      instanceId: b.index.instance.instanceId,
      objectIds: [b.index.atoms[0].objectId],
      granularity: 'atom',
    },
  }));

  const initInfo = await page.evaluate(async descriptors => {
    const { createViewer } = await import('/viewer.js');
    const byId = new Map();
    for (const d of descriptors) {
      const res = await fetch('/' + d.fileName);
      byId.set(d.source.id, new Uint8Array(await res.arrayBuffer()));
    }
    let lastReady = null;
    const errors = [];
    const viewer = createViewer(document.getElementById('stage'), {
      read: async source => byId.get(source.id),
      emit: ev => {
        if (ev.type === 'ready') lastReady = ev;
        else if (ev.type === 'error') errors.push(ev.code);
      },
    });
    window.__switchViewer = viewer;
    window.__switchErrors = errors;
    window.__switchTo = async descriptor => {
      const prevGl = document.querySelector('canvas')?.getContext('webgl2') ?? null;
      lastReady = null;
      const t0 = performance.now();
      await viewer.load(descriptor.source);
      const loadMs = performance.now() - t0;
      const prevLost = prevGl ? prevGl.isContextLost() : true;
      const ids = viewer.select(descriptor.probeAnchor);
      const state = viewer.viewState();
      const gl = document.querySelector('canvas')?.getContext('webgl2');
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      return {
        loadMs: Number(loadMs.toFixed(2)),
        atomCount: lastReady?.atomCount ?? -1,
        readyRecord: lastReady ? String(lastReady.record) : null,
        prevContextLost: prevLost,
        selectedIds: ids,
        selectionAnchor: state.selection,
        glInfo: dbg ? {
          vendor: gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL),
          renderer: gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL),
        } : null,
        perfHeap: performance.memory ? {
          usedJSHeapSize: performance.memory.usedJSHeapSize,
          totalJSHeapSize: performance.memory.totalJSHeapSize,
        } : null,
      };
    };
    return { preloaded: descriptors.map(d => d.fileName) };
  }, tierDescriptors);

  // Initial mount to obtain GL metadata before timed rounds.
  const firstMount = await page.evaluate(d => window.__switchTo(d), tierDescriptors.find(d => d.tier === 'small'));
  const glInfo = firstMount.glInfo;
  const hardwareWebGL = Boolean(glInfo?.renderer && !/swiftshader|llvmpipe|software/i.test(glInfo.renderer));

  const envHeader = {
    type: 'environment',
    suite: 'stage2-m6-switch-gc',
    rounds,
    pattern: 'Each round switches from 6VXX (small) -> alternating 5GJQ (medium, odd rounds) or 6QZP (large, even rounds) -> 6VXX (small), measuring post-GC heap on the identical resting structure (6VXX).',
    gcMethod: 'Chrome DevTools Protocol HeapProfiler.enable + 2x HeapProfiler.collectGarbage (50 ms settle between calls)',
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    chromeVersion,
    chromeArgs: CHROME_ARGS,
    webgl: { ...glInfo, hardwareWebGL },
    tiers: benchmarks.map(b => ({ tier: b.tier, accession: b.accession, sha256: b.sha256, atomSites: b.atomSites })),
    system: collectSystemMetadata(),
    preloaded: initInfo.preloaded,
  };
  appendFileSync(outPath, JSON.stringify(envHeader) + '\n');
  console.log(`[bench-switch-gc] Chrome ${chromeVersion} | ${glInfo?.renderer} | hardwareWebGL=${hardwareWebGL}`);

  async function forceGcAndMeasure(includeGpuCounters) {
    const preGc = await pageCdp.send('Runtime.getHeapUsage');
    await pageCdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(50);
    await pageCdp.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(50);
    const postGc = await pageCdp.send('Runtime.getHeapUsage');
    const perfAndGl = await page.evaluate(() => ({
      perfHeap: performance.memory ? {
        usedJSHeapSize: performance.memory.usedJSHeapSize,
        totalJSHeapSize: performance.memory.totalJSHeapSize,
      } : null,
      webglEstimate: window.__m6.getWebglEstimate(),
    }));
    const procs = await getChromeProcessList(browserCdp);
    const rendererPids = procs.filter(p => p.type === 'renderer').map(p => p.id);
    const gpuPid = procs.find(p => p.type === 'GPU')?.id ?? null;
    const osMem = sampleWindowsProcessMemory([...rendererPids, gpuPid].filter(Boolean), gpuPid, includeGpuCounters);
    let rendererProcess = null;
    for (const pid of rendererPids) {
      const info = osMem.processes[String(pid)];
      if (info && (!rendererProcess || info.privateBytes > rendererProcess.privateBytes)) {
        rendererProcess = info;
      }
    }
    return {
      preGcHeap: preGc,
      postGcHeap: {
        ...postGc,
        perfUsedJSHeapSize: perfAndGl.perfHeap?.usedJSHeapSize ?? null,
        perfTotalJSHeapSize: perfAndGl.perfHeap?.totalJSHeapSize ?? null,
      },
      webglEstimate: perfAndGl.webglEstimate,
      rendererProcess,
      gpuProcess: gpuPid ? (osMem.processes[String(gpuPid)] ?? null) : null,
      gpuVram: osMem.gpuVram,
      machinePhysical: osMem.machine,
    };
  }

  const descByTier = Object.fromEntries(tierDescriptors.map(d => [d.tier, d]));
  const postGcUsedBytes = [];
  let failures = 0;

  for (let round = 1; round <= rounds; round++) {
    const targetTier = round % 2 === 1 ? 'medium' : 'large';
    const row = { type: 'round', round, targetTier, failure: null };
    try {
      const toTarget = await page.evaluate(d => window.__switchTo(d), descByTier[targetTier]);
      assert.equal(toTarget.atomCount, byTier[targetTier].atomSites);
      assert.ok(byTier[targetTier].atomRecordIds.has(toTarget.readyRecord));
      assert.equal(toTarget.prevContextLost, true, 'Previous WebGL context not lost on switch to ' + targetTier);
      assert.deepEqual(toTarget.selectedIds, descByTier[targetTier].probeAnchor.objectIds);
      assert.equal(byTier[targetTier].index.resolve(toTarget.selectionAnchor).length, 1);

      const backSmall = await page.evaluate(d => window.__switchTo(d), descByTier.small);
      assert.equal(backSmall.atomCount, byTier.small.atomSites);
      assert.ok(byTier.small.atomRecordIds.has(backSmall.readyRecord));
      assert.equal(backSmall.prevContextLost, true, 'Previous WebGL context not lost on switch back to small');
      assert.deepEqual(backSmall.selectedIds, descByTier.small.probeAnchor.objectIds);
      assert.equal(byTier.small.index.resolve(backSmall.selectionAnchor).length, 1);

      const includeGpu = round === 1 || round === 5 || round === 10 || round === 15 || round === rounds;
      const mem = await forceGcAndMeasure(includeGpu);
      postGcUsedBytes.push(mem.postGcHeap.usedSize);

      Object.assign(row, {
        targetLoadMs: toTarget.loadMs,
        targetAtomCount: toTarget.atomCount,
        returnSmallLoadMs: backSmall.loadMs,
        returnSmallAtomCount: backSmall.atomCount,
        contextsReleased: toTarget.prevContextLost && backSmall.prevContextLost,
        identityVerified: true,
        memory: mem,
      });

      console.log(
        `[switch-gc] r=${String(round).padStart(2)}/${rounds} (${targetTier.padEnd(6)}->small) ` +
        `load=${toTarget.loadMs.toFixed(0)}/${backSmall.loadMs.toFixed(0)}ms ` +
        `postGcHeap=${toMiB(mem.postGcHeap.usedSize)}MiB (backing=${toMiB(mem.postGcHeap.backingStorageSize)}MiB) ` +
        `renPriv=${toMiB(mem.rendererProcess?.privateBytes)}MiB ` +
        `vram=${toMiB(mem.gpuVram?.dedicatedBytes) ?? 'n/a'}MiB`,
      );
    } catch (err) {
      failures++;
      row.failure = err instanceof Error ? err.message : String(err);
      console.error(`[switch-gc] FAIL r=${round}: ${row.failure}`);
    } finally {
      appendFileSync(outPath, JSON.stringify(row) + '\n');
    }
  }

  const disposed = await page.evaluate(() => {
    const gl = document.querySelector('canvas')?.getContext('webgl2');
    window.__switchViewer.dispose();
    return Boolean(gl?.isContextLost()) && !document.querySelector('canvas');
  });
  assert.equal(disposed, true, 'Final dispose failed');
  const postDisposeMem = await forceGcAndMeasure(true);
  const viewerErrors = await page.evaluate(() => window.__switchErrors);
  assert.deepEqual(viewerErrors, []);
  assert.deepEqual(pageErrors, []);

  const first5Med = percentile(postGcUsedBytes.slice(0, 5), 50);
  const last5Med = percentile(postGcUsedBytes.slice(-5), 50);
  const growthPct = Number((((last5Med - first5Med) / first5Med) * 100).toFixed(2));
  const r1ToR20Pct = Number((((postGcUsedBytes.at(-1) - postGcUsedBytes[0]) / postGcUsedBytes[0]) * 100).toFixed(2));

  const summaryRow = {
    type: 'summary',
    rounds,
    failures,
    disposed,
    first5MedianPostGcBytes: first5Med,
    last5MedianPostGcBytes: last5Med,
    first5MedianPostGcMiB: toMiB(first5Med),
    last5MedianPostGcMiB: toMiB(last5Med),
    growthPctMedian5: growthPct,
    growthPctFirstToLast: r1ToR20Pct,
    targetGrowthPct: 10,
    pass: failures === 0 && growthPct <= 10,
    postDisposeMemory: postDisposeMem,
  };
  appendFileSync(outPath, JSON.stringify(summaryRow) + '\n');
  console.log('[switch-gc] SUMMARY:', JSON.stringify({
    rounds, failures, disposed,
    first5MedMiB: summaryRow.first5MedianPostGcMiB,
    last5MedMiB: summaryRow.last5MedianPostGcMiB,
    growthPctMedian5: growthPct,
    growthPctFirstToLast: r1ToR20Pct,
    pass: summaryRow.pass,
    postDisposeHeapMiB: toMiB(postDisposeMem.postGcHeap.usedSize),
    postDisposeRenPrivMiB: toMiB(postDisposeMem.rendererProcess?.privateBytes),
    postDisposeVramMiB: toMiB(postDisposeMem.gpuVram?.dedicatedBytes),
  }));
  if (failures > 0) process.exitCode = 1;
} finally {
  await context.close();
  rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
