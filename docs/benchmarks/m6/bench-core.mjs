import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { loadStructure, STRUCTURE_V2 } from '../../../packages/identity/dist/index.js';
import { createCore } from '../../../packages/core/dist/index.js';
import {
  collectSystemMetadata,
  loadVerifiedBenchmarks,
  parseCliArgs,
  resolveCacheDir,
  summarize,
  toMiB,
} from './common.mjs';

const opts = parseCliArgs(process.argv.slice(2));
const cacheDir = resolveCacheDir(opts);
const outPath = opts.out ? resolve(opts.out) : null;
if (!outPath) {
  throw new Error('Usage: node --expose-gc docs/benchmarks/m6/bench-core.mjs --cache-dir <dir> --out <file.jsonl> [--iterations 20] [--force]');
}
const iterations = Number(opts.iterations ?? 20);
assert.ok(Number.isInteger(iterations) && iterations >= 1, `Invalid --iterations: ${opts.iterations}`);

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, '', { flag: opts.force ? 'w' : 'wx' });

const gcAvailable = typeof globalThis.gc === 'function';
const benchmarks = await loadVerifiedBenchmarks(cacheDir, ['small', 'medium', 'large']);

const envHeader = {
  type: 'environment',
  suite: 'stage2-m6-core-headless',
  iterations,
  gcExposed: gcAvailable,
  nodeExecArgv: process.execArgv,
  tiers: benchmarks.map(b => ({
    tier: b.tier,
    accession: b.accession,
    fileName: b.fileName,
    bytes: b.byteLength,
    sha256: b.sha256,
    atomSites: b.atomSites,
  })),
  system: collectSystemMetadata(),
};
appendFileSync(outPath, JSON.stringify(envHeader) + '\n');
console.log(`[bench-core] Node ${process.version} | iterations=${iterations} | expose-gc=${gcAvailable}`);

function forceGc() {
  if (gcAvailable) {
    globalThis.gc();
    globalThis.gc();
  }
}

let failures = 0;

// 1. Pure Node structure-v2 parsing (loadStructure)
for (const b of benchmarks) {
  const durations = [];
  const heapDeltas = [];
  for (let i = 1; i <= iterations; i++) {
    forceGc();
    const memBefore = process.memoryUsage();
    const row = { type: 'parseStructure', tier: b.tier, accession: b.accession, iteration: i, failure: null };
    try {
      const t0 = performance.now();
      const index = await loadStructure(b.bytes, {
        structure: { id: b.accession, revision: 1 },
        format: 'mmCIF',
        parserVersion: STRUCTURE_V2,
        modelId: '1',
      });
      const parseMs = Number((performance.now() - t0).toFixed(2));
      const memAfter = process.memoryUsage();
      assert.equal(index.atoms.length, b.atomSites);
      assert.equal(index.instance.sha256, b.sha256);
      const anchor = index.anchor([index.atoms[0].objectId], 'atom');
      assert.equal(index.resolve(anchor).length, 1);

      durations.push(parseMs);
      heapDeltas.push(memAfter.heapUsed - memBefore.heapUsed);
      Object.assign(row, {
        parseMs,
        atomCount: index.atoms.length,
        identityVerified: true,
        heapUsedBeforeBytes: memBefore.heapUsed,
        heapUsedAfterBytes: memAfter.heapUsed,
        heapUsedDeltaBytes: memAfter.heapUsed - memBefore.heapUsed,
        rssBeforeBytes: memBefore.rss,
        rssAfterBytes: memAfter.rss,
        rssDeltaBytes: memAfter.rss - memBefore.rss,
      });
    } catch (err) {
      failures++;
      row.failure = err instanceof Error ? err.message : String(err);
    } finally {
      appendFileSync(outPath, JSON.stringify(row) + '\n');
    }
  }
  console.log(
    `[core:parseStructure] ${b.tier.padEnd(6)} (${b.accession}) ms=${JSON.stringify(summarize(durations))} ` +
    `heapDeltaMiB=${JSON.stringify(summarize(heapDeltas.map(toMiB)))}`,
  );
}

// 2. Headless Core structure.import into fresh SQLite workspace + selection.resolve round-trip
for (const b of benchmarks) {
  const importDurations = [];
  const resolveDurations = [];
  const rssAfterList = [];
  for (let i = 1; i <= iterations; i++) {
    forceGc();
    const ws = mkdtempSync(join(tmpdir(), `m6-core-${b.tier}-${i}-`));
    const memBefore = process.memoryUsage();
    const row = { type: 'structureImport', tier: b.tier, accession: b.accession, iteration: i, failure: null };
    let core;
    try {
      core = await createCore({ workspace: ws, currentIdentity: () => ({ actorId: 'bench', can: () => true }) });
      const { projectId } = core.projects.create({ name: `Bench ${b.accession}` }, { idempotencyKey: `proj-${i}` });
      const { uploadId } = core.uploads.stage({ projectId, bytes: b.bytes });
      const t0 = performance.now();
      const imported = await core.operations.invoke('structure.import', {
        projectId,
        uploadId,
        name: b.fileName,
        format: 'mmCIF',
        parserVersion: STRUCTURE_V2,
        modelId: '1',
        license: b.license,
        attribution: b.attribution,
      }, { idempotencyKey: `imp-${b.accession}-${i}` });
      const importMs = Number((performance.now() - t0).toFixed(2));
      const memAfter = process.memoryUsage();

      const ref = imported.receipt.resultRefs[0];
      const doc = core.artifacts.get({ projectId, ref });
      assert.equal(doc.payload.atomCount, b.atomSites);
      assert.equal(doc.payload.parserVersion, STRUCTURE_V2);
      assert.equal(doc.assets[0].sha256, b.sha256);
      const indexAssetBytes = doc.assets[1].byteLength;

      // Verify selection.resolve against persisted SQLite index.
      const probeAtom = b.index.atoms[0];
      const probeAnchor = {
        kind: 'molecular-object',
        parserVersion: STRUCTURE_V2,
        instance: doc.payload.instance,
        granularity: 'atom',
        objectIds: [doc.payload.instance.frameId.slice('source:'.length) + '.' + probeAtom.atomRecordId],
      };
      const tRes0 = performance.now();
      const resolved = core.selections.resolve({ projectId, anchor: probeAnchor });
      const resolveMs = Number((performance.now() - tRes0).toFixed(2));
      assert.equal(resolved.anchor.objectIds.length, 1);

      importDurations.push(importMs);
      resolveDurations.push(resolveMs);
      rssAfterList.push(memAfter.rss);

      Object.assign(row, {
        importMs,
        resolveMs,
        atomCount: doc.payload.atomCount,
        sourceBytes: b.byteLength,
        indexAssetBytes,
        identityVerified: true,
        heapUsedBeforeBytes: memBefore.heapUsed,
        heapUsedAfterBytes: memAfter.heapUsed,
        heapUsedDeltaBytes: memAfter.heapUsed - memBefore.heapUsed,
        rssBeforeBytes: memBefore.rss,
        rssAfterBytes: memAfter.rss,
        rssDeltaBytes: memAfter.rss - memBefore.rss,
      });
    } catch (err) {
      failures++;
      row.failure = err instanceof Error ? err.message : String(err);
      console.error(`[core:structureImport] FAIL ${b.tier} i=${i}: ${row.failure}`);
    } finally {
      if (core) await core.close();
      rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      appendFileSync(outPath, JSON.stringify(row) + '\n');
    }
  }
  console.log(
    `[core:structure.import] ${b.tier.padEnd(6)} (${b.accession}) importMs=${JSON.stringify(summarize(importDurations))} ` +
    `resolveMs=${JSON.stringify(summarize(resolveDurations))} rssMaxMiB=${toMiB(Math.max(...rssAfterList))}`,
  );
}

// 3. Compact Operation Discovery vs Full Catalog
{
  const ws = mkdtempSync(join(tmpdir(), 'm6-core-discovery-'));
  let core;
  try {
    core = await createCore({ workspace: ws, currentIdentity: () => ({ actorId: 'agent', can: () => true }) });
    const { projectId } = core.projects.create({ name: 'Discovery Bench' }, { idempotencyKey: 'disc-proj' });

    const cases = [
      {
        mode: 'workspace.inspect(compact)',
        run: () => core.workspace.inspect({ projectId, includeOperations: true }),
        countOf: out => out.availableOperations.length,
      },
      {
        mode: 'operation.list(summary)',
        run: () => core.operations.list({ projectId, detail: 'summary' }),
        countOf: out => out.operations.length,
      },
      {
        mode: 'operation.list(full)',
        run: () => core.operations.list({ projectId, detail: 'full' }),
        countOf: out => out.operations.length,
      },
      {
        mode: 'operation.describe(structure.import)',
        run: () => core.operations.describe({ projectId, id: 'structure.import' }),
        countOf: () => 1,
      },
    ];

    for (const c of cases) {
      const durations = [];
      let payloadBytes = 0;
      let opCount = 0;
      for (let i = 1; i <= iterations; i++) {
        const row = { type: 'operationDiscovery', mode: c.mode, iteration: i, failure: null };
        try {
          const t0 = performance.now();
          const out = c.run();
          const callMs = Number((performance.now() - t0).toFixed(4));
          const serialized = JSON.stringify(out);
          const bytes = Buffer.byteLength(serialized, 'utf8');
          const count = c.countOf(out);
          assert.ok(count > 0);
          durations.push(callMs);
          payloadBytes = bytes;
          opCount = count;
          Object.assign(row, { callMs, operationCount: count, payloadBytes: bytes });
        } catch (err) {
          failures++;
          row.failure = err instanceof Error ? err.message : String(err);
        } finally {
          appendFileSync(outPath, JSON.stringify(row) + '\n');
        }
      }
      console.log(
        `[core:discovery] ${c.mode.padEnd(36)} ops=${opCount} payloadBytes=${payloadBytes} ms=${JSON.stringify(summarize(durations))}`,
      );
    }
  } finally {
    if (core) await core.close();
    rmSync(ws, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

if (failures > 0) {
  console.error(`Total failures: ${failures}`);
  process.exitCode = 1;
}
