import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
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
  resolveCacheDir,
  sampleWindowsProcessMemory,
  summarize,
  toMiB,
} from './common.mjs';

const opts = parseCliArgs(process.argv.slice(2));
const cacheDir = resolveCacheDir(opts);
const outPath = opts.out ? resolve(opts.out) : null;
if (!outPath) {
  throw new Error('Usage: node docs/benchmarks/m6/bench-viewer.mjs --cache-dir <dir> --out <file.jsonl> [--rounds 20] [--label before|after] [--tiers small,medium,large] [--force]');
}
const rounds = Number(opts.rounds ?? 20);
const label = String(opts.label ?? 'run');
const selectedTiers = String(opts.tiers ?? 'small,medium,large').split(',').map(s => s.trim()).filter(Boolean);
assert.ok(Number.isInteger(rounds) && rounds >= 1, `Invalid --rounds: ${opts.rounds}`);

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, '', { flag: opts.force ? 'w' : 'wx' });

const chromium = getChromium();
const benchmarks = await loadVerifiedBenchmarks(cacheDir, selectedTiers);
const viewerJs = readFileSync(VIEWER_BUNDLE_PATH);

const HTML_SHELL = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Stage 2 M6 Viewer Benchmark</title></head>
<body style="margin:0;padding:0;overflow:hidden;background:#f3f6fa">
  <main id="stage" style="position:fixed;inset:0;width:1920px;height:1080px"></main>
</body>
</html>`;

const routes = new Map([
  ['/', ['text/html;charset=utf-8', Buffer.from(HTML_SHELL)]],
  ['/viewer.js', ['text/javascript;charset=utf-8', viewerJs]],
]);
for (const b of benchmarks) {
  routes.set('/' + b.fileName, ['chemical/x-mmcif', b.bytes]);
}

const server = createServer((req, res) => {
  const pathname = (req.url ?? '/').split('?')[0];
  const entry = routes.get(pathname);
  if (!entry) return res.writeHead(404).end();
  res.writeHead(200, {
    'Content-Type': entry[0],
    'Cache-Control': 'public, max-age=3600',
  }).end(entry[1]);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function verifySelectionAnchor(benchmark, selection, viewStateSelection) {
  assert.ok(selection && Array.isArray(selection.objectIds) && selection.objectIds.length > 0, 'Empty selection');
  assert.equal(selection.instanceId, benchmark.index.instance.instanceId, 'Instance ID mismatch');
  assert.ok(viewStateSelection, 'Missing viewState.selection');
  assert.deepEqual(viewStateSelection.objectIds, selection.objectIds, 'viewState selection mismatch');
  const resolved = benchmark.index.resolve(viewStateSelection);
  assert.equal(resolved.length, selection.objectIds.length, 'Resolved atom count mismatch');
  return resolved.length;
}

async function mountAndLoadPage(page, benchmark) {
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));
  await page.goto(`${baseUrl}/?tier=${benchmark.tier}`, { waitUntil: 'domcontentloaded' });
  const loadInfo = await page.evaluate(async ({ fileName, source }) => {
    const { createViewer } = await import('/viewer.js');
    const stage = document.getElementById('stage');
    stage.replaceChildren();
    window.__selWaiters = [];
    window.__viewerErrors = [];
    let readyResolve;
    const readyPromise = new Promise(r => { readyResolve = r; });

    const viewer = createViewer(stage, {
      read: async () => {
        const res = await fetch('/' + fileName);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return new Uint8Array(await res.arrayBuffer());
      },
      emit: ev => {
        const ts = performance.now();
        if (ev.type === 'ready') readyResolve({ ev, ts });
        else if (ev.type === 'error') window.__viewerErrors.push(ev.code);
        else if (ev.type === 'selection') {
          const waiter = window.__selWaiters.shift();
          if (waiter) waiter({ ev, ts });
        }
      },
    });
    window.__viewer = viewer;
    const loadStartMs = performance.now();
    await viewer.load(source);
    const ready = await readyPromise;
    const pickableMs = ready.ts;
    const firstRenderMs = window.__m6.getFirstRenderMs() ?? pickableMs;

    const canvas = stage.querySelector('canvas');
    const gl = canvas.getContext('webgl2');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const glInfo = {
      webgl2: gl instanceof WebGL2RenderingContext,
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null,
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null,
    };

    const cifEntry = performance.getEntriesByType('resource').find(e => e.name.endsWith('/' + fileName));
    const transferSize = cifEntry ? cifEntry.transferSize : -1;

    window.__gl = gl;
    window.__pointerDownTs = 0;
    document.addEventListener('pointerdown', () => { window.__pointerDownTs = performance.now(); }, true);

    window.__pendingPick = null;
    window.__armPick = (timeoutMs = 4000) => {
      window.__pendingPick = new Promise(resolve => {
        const glBefore = window.__m6.getGlCounters();
        const timer = setTimeout(() => {
          const idx = window.__selWaiters.indexOf(onSel);
          if (idx >= 0) window.__selWaiters.splice(idx, 1);
          resolve({ hit: false, viewerErrors: [...window.__viewerErrors] });
        }, timeoutMs);
        function onSel({ ev, ts }) {
          clearTimeout(timer);
          const pdown = window.__pointerDownTs;
          const eventMs = ts - pdown;
          const drawAtSel = window.__m6.getDrawCount();
          const waitRendered = () => {
            if (window.__m6.getDrawCount() > drawAtSel) {
              window.__gl.finish();
              const endTs = performance.now();
              const glAfter = window.__m6.getGlCounters();
              const state = viewer.viewState();
              resolve({
                hit: true,
                eventMs: Number(eventMs.toFixed(2)),
                pickMs: Number((endTs - pdown).toFixed(2)),
                selection: {
                  instanceId: ev.instanceId,
                  granularity: ev.granularity,
                  objectIds: ev.objectIds,
                },
                viewStateSelection: state.selection,
                linkedDuringPick: glAfter.linkProgramCount - glBefore.linkProgramCount,
                fbosCreatedDuringPick: glAfter.createFramebufferCount - glBefore.createFramebufferCount,
              });
              return;
            }
            requestAnimationFrame(waitRendered);
          };
          requestAnimationFrame(waitRendered);
        }
        window.__selWaiters.push(onSel);
      });
    };
    window.__awaitPick = () => window.__pendingPick;

    const drawTimes = [];
    let trackingDraws = false;
    let lastObservedDraws = 0;
    const trackLoop = () => {
      if (!trackingDraws) return;
      const cur = window.__m6.getDrawCount();
      if (cur > lastObservedDraws) {
        drawTimes.push(performance.now());
        lastObservedDraws = cur;
      }
      requestAnimationFrame(trackLoop);
    };
    window.__startDrawTracking = () => {
      drawTimes.length = 0;
      lastObservedDraws = window.__m6.getDrawCount();
      trackingDraws = true;
      requestAnimationFrame(trackLoop);
    };
    window.__stopDrawTracking = () => {
      trackingDraws = false;
      return drawTimes.slice(1).map((t, i) => Number((t - drawTimes[i]).toFixed(2)));
    };

    const mem = performance.memory ? {
      usedJSHeapSize: performance.memory.usedJSHeapSize,
      totalJSHeapSize: performance.memory.totalJSHeapSize,
    } : null;

    return {
      loadStartMs: Number(loadStartMs.toFixed(2)),
      firstRenderMs: Number(firstRenderMs.toFixed(2)),
      pickableMs: Number(pickableMs.toFixed(2)),
      loadToFirstRenderMs: Number((firstRenderMs - loadStartMs).toFixed(2)),
      loadToPickableMs: Number((pickableMs - loadStartMs).toFixed(2)),
      atomCount: ready.ev.atomCount,
      readyRecord: String(ready.ev.record),
      transferSize,
      glInfo,
      jsHeapPerf: mem,
      webglEstimate: window.__m6.getWebglEstimate(),
      glCountersAtReady: window.__m6.getGlCounters(),
      viewerErrors: [...window.__viewerErrors],
    };
  }, { fileName: benchmark.fileName, source: benchmark.source });

  return { loadInfo, pageErrors };
}

async function clickAndMeasure(page, x, y, timeoutMs = 4000) {
  await page.evaluate(ms => window.__armPick(ms), timeoutMs);
  await page.mouse.click(x, y);
  return page.evaluate(() => window.__awaitPick());
}

// Separate calibration pass (closed before benchmarking) to locate 3 distinct, solid-interior clickable sites per structure.
async function calibrateClickPoints() {
  const calibrated = new Map();
  const calDir = mkdtempSync(join(tmpdir(), 'm6-cal-'));
  const context = await chromium.launchPersistentContext(calDir, {
    channel: 'chrome',
    args: CHROME_ARGS,
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
  });
  let glInfo = null;
  const chromeVersion = context.browser().version();
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.addInitScript(installWebglInstrumentation);
    for (const b of benchmarks) {
      const { loadInfo } = await mountAndLoadPage(page, b);
      glInfo ??= loadInfo.glInfo;
      await page.waitForTimeout(250);

      const points = [];
      const seenKeys = new Set();
      // Deterministic scan across central region for 3 well-separated, solid-interior sites (center + 4 neighbors hit).
      // Use a short 120ms probe timeout during calibration (hits fire in <350ms on first click, <20ms after).
      let firstProbe = true;
      for (let fy = 0.36; fy <= 0.68 && points.length < 3; fy += 0.035) {
        for (let fx = 0.36; fx <= 0.68 && points.length < 3; fx += 0.035) {
          const x = Math.round(VIEWPORT.width * fx);
          const y = Math.round(VIEWPORT.height * fy);
          if (points.some(p => Math.hypot(p.x - x, p.y - y) < 60)) continue;
          const res = await clickAndMeasure(page, x, y, firstProbe ? 1000 : 120);
          if (!res.hit) continue;
          firstProbe = false;
          const key = res.selection.objectIds.join(',');
          if (seenKeys.has(key)) continue;
          verifySelectionAnchor(b, res.selection, res.viewStateSelection);
          // Confirm it's not a 1px grazing edge: verify 4 adjacent offsets also hit structure.
          let solid = true;
          for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) {
            const nr = await clickAndMeasure(page, x + dx, y + dy, 120);
            if (!nr.hit) { solid = false; break; }
          }
          if (!solid) continue;
          seenKeys.add(key);
          points.push({ x, y, expectedObjectIds: res.selection.objectIds, granularity: res.selection.granularity });
        }
      }
      assert.equal(points.length, 3, `Calibration found only ${points.length}/3 solid interior hit points for ${b.tier} (${b.fileName})`);
      calibrated.set(b.tier, points);
      await page.evaluate(() => window.__viewer.dispose());
    }
  } finally {
    await context.close();
    rmSync(calDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return { calibrated, glInfo, chromeVersion };
}

async function runSinglePhase(page, browserCdp, pageCdp, benchmark, points, mode, includeGpuCounters) {
  const { loadInfo, pageErrors } = await mountAndLoadPage(page, benchmark);
  assert.deepEqual(pageErrors, [], `Page errors during load: ${pageErrors.join('; ')}`);
  assert.deepEqual(loadInfo.viewerErrors, [], `Viewer errors during load: ${loadInfo.viewerErrors.join('; ')}`);
  assert.equal(loadInfo.atomCount, benchmark.atomSites, `Atom count mismatch for ${benchmark.fileName}`);
  assert.ok(benchmark.atomRecordIds.has(loadInfo.readyRecord), `Ready record ${loadInfo.readyRecord} not found in structure-v2 index`);
  if (mode === 'cold') {
    assert.ok(loadInfo.transferSize > 0, `Expected cold HTTP transferSize > 0, got ${loadInfo.transferSize}`);
  } else {
    assert.equal(loadInfo.transferSize, 0, `Expected warm HTTP cache transferSize === 0, got ${loadInfo.transferSize}`);
  }

  // Memory snapshot strictly outside timed windows.
  const procsNow = await getChromeProcessList(browserCdp);
  const rendererPids = procsNow.filter(p => p.type === 'renderer').map(p => p.id);
  const gpuPid = procsNow.find(p => p.type === 'GPU')?.id ?? null;
  const cdpHeap = await pageCdp.send('Runtime.getHeapUsage');
  const osMem = sampleWindowsProcessMemory([...rendererPids, gpuPid].filter(Boolean), gpuPid, includeGpuCounters);
  // Pick the active viewer renderer process (largest private memory among Chrome renderers in this single-page browser).
  let rendererProcess = null;
  for (const pid of rendererPids) {
    const info = osMem.processes[String(pid)];
    if (info && (!rendererProcess || info.privateBytes > rendererProcess.privateBytes)) {
      rendererProcess = info;
    }
  }

  await page.waitForTimeout(250);

  // First click on calibrated point[0] (ZERO prior hover/clicks on this mount!)
  const firstRes = await clickAndMeasure(page, points[0].x, points[0].y, 4000);
  assert.equal(firstRes.hit, true, `First pick missed calibrated point (${points[0].x},${points[0].y}) on ${benchmark.fileName}`);
  const firstVerifiedCount = verifySelectionAnchor(benchmark, firstRes.selection, firstRes.viewStateSelection);

  // Steady picks on distinct calibrated points (1 on cold, 2 on warm -> 3 steady picks/round = 60/tier at N=20).
  const steadyTargets = mode === 'cold' ? [points[1]] : [points[1], points[2]];
  const steadyPicks = [];
  let prevKey = firstRes.selection.objectIds.join(',');
  for (const pt of steadyTargets) {
    await page.waitForTimeout(150);
    const res = await clickAndMeasure(page, pt.x, pt.y, 4000);
    assert.equal(res.hit, true, `Steady pick missed calibrated point (${pt.x},${pt.y}) on ${benchmark.fileName}`);
    const verifiedCount = verifySelectionAnchor(benchmark, res.selection, res.viewStateSelection);
    const key = res.selection.objectIds.join(',');
    assert.notEqual(key, prevKey, `Steady pick returned identical site as previous pick on ${benchmark.fileName}`);
    prevKey = key;
    steadyPicks.push({
      x: pt.x,
      y: pt.y,
      eventMs: res.eventMs,
      pickMs: res.pickMs,
      objectCount: verifiedCount,
      identityVerified: true,
      linkedDuringPick: res.linkedDuringPick,
      fbosCreatedDuringPick: res.fbosCreatedDuringPick,
    });
  }

  // Interactive drag + wheel zoom draw intervals on warm runs.
  let drawIntervalsMs = null;
  if (mode === 'warm') {
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__startDrawTracking());
    await page.mouse.move(points[0].x, points[0].y);
    await page.mouse.down();
    await page.mouse.move(points[0].x + 160, points[0].y + 80, { steps: 30 });
    await page.mouse.up();
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(250);
    drawIntervalsMs = await page.evaluate(() => window.__stopDrawTracking());
    assert.ok(drawIntervalsMs.length >= 2, `Expected >=2 draw intervals during drag/zoom, got ${drawIntervalsMs.length}`);
  }

  const disposed = await page.evaluate(() => {
    const gl = document.querySelector('canvas')?.getContext('webgl2');
    window.__viewer.dispose();
    return Boolean(gl?.isContextLost()) && !document.querySelector('canvas');
  });
  assert.equal(disposed, true, 'WebGL context was not lost or canvas remained after dispose()');
  assert.deepEqual(pageErrors, [], `Page errors after interaction: ${pageErrors.join('; ')}`);

  return {
    firstRenderMs: loadInfo.firstRenderMs,
    pickableMs: loadInfo.pickableMs,
    loadToFirstRenderMs: loadInfo.loadToFirstRenderMs,
    loadToPickableMs: loadInfo.loadToPickableMs,
    atomCount: loadInfo.atomCount,
    readyRecord: loadInfo.readyRecord,
    loadIdentityVerified: true,
    transferSize: loadInfo.transferSize,
    firstPick: {
      x: points[0].x,
      y: points[0].y,
      eventMs: firstRes.eventMs,
      pickMs: firstRes.pickMs,
      objectCount: firstVerifiedCount,
      identityVerified: true,
      linkedDuringPick: firstRes.linkedDuringPick,
      fbosCreatedDuringPick: firstRes.fbosCreatedDuringPick,
    },
    steadyPicks,
    drawIntervalsMs,
    memory: {
      rendererProcess,
      gpuProcess: gpuPid ? (osMem.processes[String(gpuPid)] ?? null) : null,
      gpuVram: osMem.gpuVram,
      jsHeap: {
        usedJSHeapSize: loadInfo.jsHeapPerf?.usedJSHeapSize ?? null,
        totalJSHeapSize: loadInfo.jsHeapPerf?.totalJSHeapSize ?? null,
        cdpUsedSize: cdpHeap.usedSize,
        cdpTotalSize: cdpHeap.totalSize,
        cdpBackingStorageSize: cdpHeap.backingStorageSize,
      },
      webglEstimate: loadInfo.webglEstimate,
      machinePhysical: osMem.machine,
    },
    disposed,
  };
}

try {
  const { calibrated, glInfo, chromeVersion } = await calibrateClickPoints();
  const sysMeta = collectSystemMetadata();
  const hardwareWebGL = Boolean(glInfo?.renderer && !/swiftshader|llvmpipe|software/i.test(glInfo.renderer));

  const envHeader = {
    type: 'environment',
    suite: 'stage2-m6-viewer',
    label,
    rounds,
    viewport: VIEWPORT,
    deviceScaleFactor: 1,
    chromeVersion,
    chromeArgs: CHROME_ARGS,
    webgl: { ...glInfo, hardwareWebGL },
    tiers: benchmarks.map(b => ({
      tier: b.tier,
      accession: b.accession,
      fileName: b.fileName,
      bytes: b.byteLength,
      sha256: b.sha256,
      atomSites: b.atomSites,
      chainCount: b.chainCount,
      license: b.license,
      calibratedPoints: calibrated.get(b.tier).map(({ x, y }) => [x, y]),
    })),
    system: sysMeta,
  };
  appendFileSync(outPath, JSON.stringify(envHeader) + '\n');
  console.log(`[bench-viewer:${label}] Chrome ${chromeVersion} | ${glInfo.renderer} | hardwareWebGL=${hardwareWebGL}`);

  let totalFailures = 0;

  for (const benchmark of benchmarks) {
    const points = calibrated.get(benchmark.tier);
    const tierColdFirstPick = [];
    const tierWarmFirstPick = [];
    const tierSteadyPick = [];
    const tierColdPickable = [];
    const tierWarmPickable = [];

    for (let round = 1; round <= rounds; round++) {
      // Fresh Chrome persistent profile per round ensures genuinely cold HTTP disk cache, V8 cache, AND GPU process shader cache on cold,
      // while allowing real HTTP disk caching of large 25 MB mmCIF files (transferSize === 0) on the paired warm run!
      const profileDir = mkdtempSync(join(tmpdir(), `m6-${benchmark.tier}-r${round}-`));
      const context = await chromium.launchPersistentContext(profileDir, {
        channel: 'chrome',
        args: CHROME_ARGS,
        viewport: VIEWPORT,
        deviceScaleFactor: 1,
      });
      try {
        const browserCdp = await context.browser().newBrowserCDPSession();
        const page = context.pages()[0] ?? await context.newPage();
        await page.addInitScript(installWebglInstrumentation);
        const pageCdp = await context.newCDPSession(page);

        for (const mode of ['cold', 'warm']) {
          const row = {
            type: 'sample',
            label,
            tier: benchmark.tier,
            accession: benchmark.accession,
            round,
            mode,
            failure: null,
          };
          try {
            const result = await runSinglePhase(
              page,
              browserCdp,
              pageCdp,
              benchmark,
              points,
              mode,
              mode === 'cold',
            );
            Object.assign(row, result);

            if (mode === 'cold') {
              tierColdPickable.push(result.pickableMs);
              tierColdFirstPick.push(result.firstPick.pickMs);
            } else {
              tierWarmPickable.push(result.pickableMs);
              tierWarmFirstPick.push(result.firstPick.pickMs);
            }
            for (const sp of result.steadyPicks) tierSteadyPick.push(sp.pickMs);

            console.log(
              `[${label}] ${benchmark.tier.padEnd(6)} r=${String(round).padStart(2)}/${rounds} ${mode.padEnd(4)} ` +
              `firstRender=${result.firstRenderMs.toFixed(1)}ms pickable=${result.pickableMs.toFixed(1)}ms ` +
              `firstPick=${result.firstPick.pickMs.toFixed(1)}ms(ev=${result.firstPick.eventMs.toFixed(1)}ms,link=${result.firstPick.linkedDuringPick}) ` +
              `steady=${result.steadyPicks.map(s => s.pickMs.toFixed(1)).join('/')}ms ` +
              `renPriv=${toMiB(result.memory.rendererProcess?.privateBytes) ?? 'n/a'}MiB ` +
              `vram=${toMiB(result.memory.gpuVram?.dedicatedBytes) ?? 'n/a'}MiB`,
            );
          } catch (err) {
            totalFailures++;
            row.failure = err instanceof Error ? err.message : String(err);
            console.error(`[${label}] FAIL ${benchmark.tier} r=${round} ${mode}: ${row.failure}`);
          } finally {
            appendFileSync(outPath, JSON.stringify(row) + '\n');
          }
        }
      } finally {
        await context.close();
        rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      }
    }

    console.log(
      `=== [${label}] ${benchmark.tier} (${benchmark.accession}) summary ===\n` +
      `  coldPickableMs:  ${JSON.stringify(summarize(tierColdPickable))}\n` +
      `  warmPickableMs:  ${JSON.stringify(summarize(tierWarmPickable))}\n` +
      `  coldFirstPickMs: ${JSON.stringify(summarize(tierColdFirstPick))}\n` +
      `  warmFirstPickMs: ${JSON.stringify(summarize(tierWarmFirstPick))}\n` +
      `  steadyPickMs:    ${JSON.stringify(summarize(tierSteadyPick))}`,
    );
  }

  if (totalFailures > 0) {
    console.error(`Total failures: ${totalFailures}`);
    process.exitCode = 1;
  }
} finally {
  server.close();
}
