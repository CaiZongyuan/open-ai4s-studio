import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseCliArgs, summarize, toGiB, toMiB } from './common.mjs';

const opts = parseCliArgs(process.argv.slice(2));
const rawDir = resolve(opts['raw-dir'] ?? join(import.meta.dirname, 'raw'));

function readJsonl(filePath) {
  return readFileSync(filePath, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));
}

function summarizeViewer(rows) {
  const env = rows.find(r => r.type === 'environment');
  const samples = rows.filter(r => r.type === 'sample');
  const tiers = ['small', 'medium', 'large'];
  const out = {};
  for (const tier of tiers) {
    const all = samples.filter(s => s.tier === tier);
    const failed = all.filter(s => s.failure);
    const cold = all.filter(s => s.mode === 'cold' && !s.failure);
    const warm = all.filter(s => s.mode === 'warm' && !s.failure);
    const allOk = [...cold, ...warm];
    const steady = allOk.flatMap(s => s.steadyPicks);
    const drawIntervals = warm.flatMap(s => s.drawIntervalsMs ?? []);
    const coldVramDed = cold.map(s => s.memory?.gpuVram?.dedicatedBytes).filter(v => typeof v === 'number');
    const coldVramShr = cold.map(s => s.memory?.gpuVram?.sharedBytes).filter(v => typeof v === 'number');

    out[tier] = {
      accession: env.tiers.find(t => t.tier === tier)?.accession,
      atomSites: env.tiers.find(t => t.tier === tier)?.atomSites,
      totalSamples: all.length,
      failures: failed.length,
      loadIdentityPass: `${allOk.filter(s => s.loadIdentityVerified).length}/${allOk.length}`,
      firstPickIdentityPass: `${allOk.filter(s => s.firstPick?.identityVerified).length}/${allOk.length}`,
      steadyPickIdentityPass: `${steady.filter(s => s.identityVerified).length}/${steady.length}`,
      coldFirstRenderMs: summarize(cold.map(s => s.firstRenderMs)),
      warmFirstRenderMs: summarize(warm.map(s => s.firstRenderMs)),
      coldPickableMs: summarize(cold.map(s => s.pickableMs)),
      warmPickableMs: summarize(warm.map(s => s.pickableMs)),
      coldFirstPickMs: summarize(cold.map(s => s.firstPick.pickMs)),
      coldFirstPickEventMs: summarize(cold.map(s => s.firstPick.eventMs)),
      coldFirstPickLinks: summarize(cold.map(s => s.firstPick.linkedDuringPick)),
      warmFirstPickMs: summarize(warm.map(s => s.firstPick.pickMs)),
      warmFirstPickEventMs: summarize(warm.map(s => s.firstPick.eventMs)),
      steadyPickMs: summarize(steady.map(s => s.pickMs)),
      steadyPickEventMs: summarize(steady.map(s => s.eventMs)),
      drawIntervalMs: summarize(drawIntervals),
      drawAbove33ms: drawIntervals.filter(v => v > 33).length,
      memoryCold: {
        rendererPrivateMiB: summarize(cold.map(s => toMiB(s.memory?.rendererProcess?.privateBytes))),
        rendererWorkingSetMiB: summarize(cold.map(s => toMiB(s.memory?.rendererProcess?.workingSetBytes))),
        jsHeapUsedMiB: summarize(cold.map(s => toMiB(s.memory?.jsHeap?.usedJSHeapSize))),
        jsHeapCdpUsedMiB: summarize(cold.map(s => toMiB(s.memory?.jsHeap?.cdpUsedSize))),
        jsHeapBackingMiB: summarize(cold.map(s => toMiB(s.memory?.jsHeap?.cdpBackingStorageSize))),
        webglEstimateMiB: summarize(cold.map(s => toMiB(s.memory?.webglEstimate?.totalBytes))),
        gpuProcessPrivateMiB: summarize(cold.map(s => toMiB(s.memory?.gpuProcess?.privateBytes))),
        gpuVramDedicatedMiB: summarize(coldVramDed.map(toMiB)),
        gpuVramSharedMiB: summarize(coldVramShr.map(toMiB)),
        machinePhysicalUsedGiB: summarize(cold.map(s => toGiB(s.memory?.machinePhysical?.usedBytes))),
      },
      memoryWarm: {
        rendererPrivateMiB: summarize(warm.map(s => toMiB(s.memory?.rendererProcess?.privateBytes))),
        jsHeapUsedMiB: summarize(warm.map(s => toMiB(s.memory?.jsHeap?.usedJSHeapSize))),
        webglEstimateMiB: summarize(warm.map(s => toMiB(s.memory?.webglEstimate?.totalBytes))),
      },
    };
  }
  return { env, tiers: out };
}

function summarizeSwitch(rows) {
  const env = rows.find(r => r.type === 'environment');
  const rounds = rows.filter(r => r.type === 'round');
  const summary = rows.find(r => r.type === 'summary');
  const ok = rounds.filter(r => !r.failure);
  return {
    env,
    rounds: rounds.length,
    failures: rounds.length - ok.length,
    identityPass: `${ok.filter(r => r.identityVerified).length}/${ok.length}`,
    contextsReleasedPass: `${ok.filter(r => r.contextsReleased).length}/${ok.length}`,
    postGcHeapMiB: summarize(ok.map(r => toMiB(r.memory?.postGcHeap?.usedSize))),
    rendererPrivateMiB: summarize(ok.map(r => toMiB(r.memory?.rendererProcess?.privateBytes))),
    summary,
  };
}

function summarizeCore(rows) {
  const env = rows.find(r => r.type === 'environment');
  const parses = rows.filter(r => r.type === 'parseStructure');
  const imports = rows.filter(r => r.type === 'structureImport');
  const disc = rows.filter(r => r.type === 'operationDiscovery');
  const tiers = ['small', 'medium', 'large'];
  const parseByTier = {};
  const importByTier = {};
  for (const tier of tiers) {
    const pOk = parses.filter(r => r.tier === tier && !r.failure);
    const iOk = imports.filter(r => r.tier === tier && !r.failure);
    parseByTier[tier] = {
      n: pOk.length,
      failures: parses.filter(r => r.tier === tier && r.failure).length,
      identityPass: `${pOk.filter(r => r.identityVerified).length}/${pOk.length}`,
      parseMs: summarize(pOk.map(r => r.parseMs)),
      heapDeltaMiB: summarize(pOk.map(r => toMiB(r.heapUsedDeltaBytes))),
      rssAfterMiB: summarize(pOk.map(r => toMiB(r.rssAfterBytes))),
    };
    importByTier[tier] = {
      n: iOk.length,
      failures: imports.filter(r => r.tier === tier && r.failure).length,
      identityPass: `${iOk.filter(r => r.identityVerified).length}/${iOk.length}`,
      importMs: summarize(iOk.map(r => r.importMs)),
      resolveMs: summarize(iOk.map(r => r.resolveMs)),
      indexAssetMiB: toMiB(iOk[0]?.indexAssetBytes),
      heapDeltaMiB: summarize(iOk.map(r => toMiB(r.heapUsedDeltaBytes))),
      rssAfterMiB: summarize(iOk.map(r => toMiB(r.rssAfterBytes))),
    };
  }
  const discModes = [...new Set(disc.map(r => r.mode))];
  const discovery = {};
  for (const mode of discModes) {
    const ok = disc.filter(r => r.mode === mode && !r.failure);
    discovery[mode] = {
      n: ok.length,
      failures: disc.filter(r => r.mode === mode && r.failure).length,
      operationCount: ok[0]?.operationCount,
      payloadBytes: ok[0]?.payloadBytes,
      callMs: summarize(ok.map(r => r.callMs)),
    };
  }
  return { env, parseByTier, importByTier, discovery };
}

const report = {};
for (const [key, file, fn] of [
  ['beforeViewer', 'before-viewer.jsonl', summarizeViewer],
  ['afterViewer', 'after-viewer.jsonl', summarizeViewer],
  ['switchGc', 'switch-gc.jsonl', summarizeSwitch],
  ['core', 'core.jsonl', summarizeCore],
]) {
  try {
    report[key] = fn(readJsonl(join(rawDir, file)));
  } catch (err) {
    report[key] = { missingOrError: err.message };
  }
}

console.log(JSON.stringify(report, null, 2));
