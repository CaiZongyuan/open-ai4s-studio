import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, freemem, release, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { loadStructure, STRUCTURE_V2 } from '../../../packages/identity/dist/index.js';

export const REPO_ROOT = resolve(import.meta.dirname, '../../..');
export const MANIFEST_PATH = join(REPO_ROOT, 'examples/fixtures/stage2/manifest.json');
export const VIEWER_BUNDLE_PATH = join(REPO_ROOT, 'packages/molecular-viewer/dist/index.js');
export const CHROME_ARGS = [
  '--use-angle=d3d11',
  '--force-high-performance-gpu',
  '--enable-precise-memory-info',
  '--disk-cache-size=536870912',
];
export const VIEWPORT = { width: 1920, height: 1080 };

const viewerRequire = createRequire(join(REPO_ROOT, 'packages/molecular-viewer/package.json'));

export function getChromium() {
  return viewerRequire('playwright').chromium;
}

export function parseCliArgs(argv) {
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

export function resolveCacheDir(opts) {
  const dir = opts['cache-dir'] || process.env.AI4S_BENCHMARK_CACHE;
  if (!dir || typeof dir !== 'string') {
    throw new Error(
      'Missing Stage 2 benchmark cache directory. Pass --cache-dir <dir> or set AI4S_BENCHMARK_CACHE.\n' +
      'Prepare cache via: node examples/fixtures/stage2/verify.mjs --fetch-benchmark <dir>',
    );
  }
  return resolve(dir);
}

export function loadManifest() {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  assert.equal(manifest.version, 2, 'Expected Stage 2 manifest version 2');
  return manifest;
}

export async function loadVerifiedBenchmarks(cacheDir, selectedTiers = ['small', 'medium', 'large']) {
  const manifest = loadManifest();
  const benchmarkFiles = manifest.files.filter(f => f.tier === 'benchmark-fetch');
  const byTier = new Map(benchmarkFiles.map(f => [f.benchmarkTier, f]));
  const result = [];

  for (const tier of selectedTiers) {
    const record = byTier.get(tier);
    if (!record) {
      throw new Error(`Unknown Stage 2 benchmark tier: ${tier} (expected small, medium, large)`);
    }
    const filePath = join(cacheDir, record.name);
    const bytes = readFileSync(filePath);
    const actualSha256 = createHash('sha256').update(bytes).digest('hex');
    assert.equal(
      bytes.length,
      record.bytes,
      `${record.name} byte length mismatch: expected ${record.bytes}, got ${bytes.length}`,
    );
    assert.equal(
      actualSha256,
      record.sha256,
      `${record.name} SHA-256 mismatch: expected ${record.sha256}, got ${actualSha256}`,
    );
    const entry = manifest.entries[record.accession];
    assert.equal(record.atomSites, entry.atomSites, `${record.name} manifest atomSites mismatch`);

    const source = {
      id: record.accession,
      revision: 1,
      sha256: actualSha256,
      format: 'mmCIF',
      parserVersion: STRUCTURE_V2,
      modelId: '1',
    };
    const index = await loadStructure(bytes, {
      structure: { id: source.id, revision: source.revision },
      format: 'mmCIF',
      parserVersion: STRUCTURE_V2,
      modelId: '1',
    });
    assert.equal(
      index.atoms.length,
      record.atomSites,
      `${record.name} structure-v2 atom count mismatch: expected ${record.atomSites}, got ${index.atoms.length}`,
    );
    const atomRecordIds = new Set(index.atoms.map(a => a.atomRecordId));
    result.push({
      tier,
      accession: record.accession,
      fileName: record.name,
      filePath,
      bytes,
      byteLength: bytes.length,
      sha256: actualSha256,
      atomSites: record.atomSites,
      chainCount: entry.chainCount,
      source,
      index,
      atomRecordIds,
      license: record.license,
      attribution: record.attribution,
    });
  }
  return result;
}

function safeExec(command, args, timeout = 10000) {
  try {
    return execFileSync(command, args, { encoding: 'utf8', timeout, windowsHide: true }).trim();
  } catch {
    return null;
  }
}

export function collectSystemMetadata() {
  const gitCommit = safeExec('git', ['-C', REPO_ROOT, 'rev-parse', 'HEAD']);
  const gitShort = safeExec('git', ['-C', REPO_ROOT, 'rev-parse', '--short', 'HEAD']);
  const gitDirty = Boolean(safeExec('git', ['-C', REPO_ROOT, 'status', '--porcelain']));
  const pnpmVersion = safeExec('cmd.exe', ['/d', '/s', '/c', 'pnpm -v']);
  const viewerPkg = JSON.parse(readFileSync(join(REPO_ROOT, 'packages/molecular-viewer/package.json'), 'utf8'));

  let osInfo = { platform: process.platform, release: release(), totalRamBytes: totalmem() };
  let gpuControllers = null;
  if (process.platform === 'win32') {
    const psOut = safeExec('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      '$o = Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber, TotalVisibleMemorySize; ' +
      '$g = @(Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion, AdapterRAM); ' +
      '@{ os = $o; gpus = $g } | ConvertTo-Json -Depth 4 -Compress',
    ], 15000);
    if (psOut) {
      try {
        const parsed = JSON.parse(psOut);
        osInfo = { ...osInfo, ...parsed.os };
        gpuControllers = parsed.gpus;
      } catch {
        // Ignore parse failure, keep basic osInfo
      }
    }
  }

  let nvidiaSmi = null;
  const smiOut = safeExec('nvidia-smi', [
    '--query-gpu=name,driver_version,memory.total,memory.used',
    '--format=csv,noheader',
  ]);
  if (smiOut) {
    nvidiaSmi = {
      summary: smiOut,
      perProcessVramNote:
        'On Windows WDDM, nvidia-smi reports [N/A] for per-process graphics/compute memory; per-PID GPU dedicated/shared VRAM is queried via Windows Performance Counter "\\GPU Process Memory(pid_<GPU_PID>_*)\\Dedicated Usage" and "Shared Usage".',
    };
  }

  const cpuList = cpus();
  return {
    capturedAt: new Date().toISOString(),
    gitCommit,
    gitShort,
    gitDirty,
    nodeVersion: process.version,
    pnpmVersion,
    molstarVersion: viewerPkg.devDependencies.molstar,
    playwrightVersion: viewerPkg.devDependencies.playwright,
    os: osInfo,
    cpu: {
      model: cpuList[0]?.model ?? 'unknown',
      logicalCores: cpuList.length,
    },
    ramTotalBytes: totalmem(),
    gpuControllers,
    nvidiaSmi,
  };
}

export async function getChromeProcessList(browserCdp) {
  const { processInfo } = await browserCdp.send('SystemInfo.getProcessInfo');
  return processInfo;
}

export function sampleWindowsProcessMemory(pids, gpuPid, includeGpuCounters = true) {
  const uniquePids = [...new Set(pids.filter(id => Number.isInteger(id) && id > 0))];
  const machine = {
    totalBytes: totalmem(),
    freeBytes: freemem(),
    usedBytes: totalmem() - freemem(),
  };
  if (process.platform !== 'win32' || uniquePids.length === 0) {
    return { processes: {}, gpuVram: null, machine };
  }

  const pidList = uniquePids.join(',');
  const gpuQuery = includeGpuCounters && Number.isInteger(gpuPid) && gpuPid > 0
    ? `
      $gpuDed = 0; $gpuShr = 0; $gpuCounterOk = $false;
      try {
        $ded = Get-Counter "\\GPU Process Memory(pid_${gpuPid}_*)\\Dedicated Usage" -ErrorAction Stop;
        $shr = Get-Counter "\\GPU Process Memory(pid_${gpuPid}_*)\\Shared Usage" -ErrorAction Stop;
        $gpuDed = [int64](($ded.CounterSamples | Measure-Object CookedValue -Sum).Sum);
        $gpuShr = [int64](($shr.CounterSamples | Measure-Object CookedValue -Sum).Sum);
        $gpuCounterOk = $true;
      } catch { $gpuCounterOk = $false }
    `
    : '$gpuDed = $null; $gpuShr = $null; $gpuCounterOk = $false;';

  const ps = `
    $procs = @{};
    foreach ($p in @(Get-Process -Id ${pidList} -ErrorAction SilentlyContinue)) {
      $procs[[string]$p.Id] = @{
        pid = $p.Id;
        privateBytes = $p.PrivateMemorySize64;
        workingSetBytes = $p.WorkingSet64;
        peakWorkingSetBytes = $p.PeakWorkingSet64;
      };
    }
    ${gpuQuery}
    @{
      processes = $procs;
      gpuVram = if ($gpuCounterOk) { @{ gpuPid = ${gpuPid ?? 'null'}; dedicatedBytes = $gpuDed; sharedBytes = $gpuShr; source = 'WDDM Performance Counter (GPU Process Memory)' } } else { $null }
    } | ConvertTo-Json -Depth 4 -Compress
  `;
  const raw = safeExec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], 15000);
  if (!raw) return { processes: {}, gpuVram: null, machine };
  try {
    const parsed = JSON.parse(raw);
    return { processes: parsed.processes ?? {}, gpuVram: parsed.gpuVram ?? null, machine };
  } catch {
    return { processes: {}, gpuVram: null, machine };
  }
}

export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((sorted.length * p) / 100) - 1));
  return Number(sorted[idx].toFixed(2));
}

export function summarize(values) {
  const valid = values.filter(v => typeof v === 'number' && Number.isFinite(v));
  if (!valid.length) return { n: 0, min: null, p50: null, p95: null, max: null, mean: null };
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  return {
    n: valid.length,
    min: percentile(valid, 0),
    p50: percentile(valid, 50),
    p95: percentile(valid, 95),
    max: percentile(valid, 100),
    mean: Number(mean.toFixed(2)),
  };
}

export function toMiB(bytes) {
  return typeof bytes === 'number' && Number.isFinite(bytes) ? Number((bytes / 1048576).toFixed(2)) : null;
}

export function toGiB(bytes) {
  return typeof bytes === 'number' && Number.isFinite(bytes) ? Number((bytes / 1073741824).toFixed(3)) : null;
}

// Non-invasive WebGL2 allocation & draw counter injected via Playwright addInitScript (identical for before & after).
export function installWebglInstrumentation() {
  const proto = WebGL2RenderingContext.prototype;
  const buffers = new Map();
  const textures = new Map();
  const renderbuffers = new Map();
  let nextId = 1;
  const idOf = obj => {
    if (!obj) return 0;
    if (!obj.__m6Id) obj.__m6Id = nextId++;
    return obj.__m6Id;
  };
  const boundBuf = { [proto.ARRAY_BUFFER]: null, [proto.ELEMENT_ARRAY_BUFFER]: null, [proto.PIXEL_PACK_BUFFER]: null };
  const boundTex = { [proto.TEXTURE_2D]: null, [proto.TEXTURE_3D]: null, [proto.TEXTURE_CUBE_MAP]: null };
  let boundRb = null;

  const bytesPerTexel = (internalFormat, format, type) => {
    const f = internalFormat || format;
    if (f === proto.RGBA32F || f === proto.DEPTH32F_STENCIL8) return 16;
    if (f === proto.RGB32F) return 12;
    if (f === proto.RGBA16F || f === proto.RG32F) return 8;
    if (f === proto.RGB16F) return 6;
    if (f === proto.RGBA || f === proto.RGBA8 || f === proto.DEPTH24_STENCIL8 || f === proto.DEPTH_COMPONENT32F || f === proto.R32F || f === proto.RG16F) return 4;
    if (f === proto.RGB || f === proto.RGB8) return 3;
    if (f === proto.RG || f === proto.RG8 || f === proto.R16F || f === proto.DEPTH_COMPONENT16) return 2;
    if (f === proto.RED || f === proto.R8 || f === proto.ALPHA || f === proto.LUMINANCE) return 1;
    if (type === proto.FLOAT) return 16;
    if (type === proto.HALF_FLOAT) return 8;
    return 4;
  };

  const wrap = (name, fn) => {
    const orig = proto[name];
    if (typeof orig !== 'function') return;
    proto[name] = function (...args) {
      try { fn.call(this, args); } catch { /* ignore instrumentation edge cases */ }
      return orig.apply(this, args);
    };
  };

  wrap('bindBuffer', ([target, buffer]) => { boundBuf[target] = buffer; });
  wrap('bufferData', ([target, srcOrSize]) => {
    const b = boundBuf[target];
    if (b) buffers.set(idOf(b), typeof srcOrSize === 'number' ? srcOrSize : (srcOrSize?.byteLength ?? 0));
  });
  wrap('deleteBuffer', ([b]) => { if (b?.__m6Id) buffers.delete(b.__m6Id); });

  wrap('bindTexture', ([target, tex]) => { boundTex[target] = tex; });
  wrap('texImage2D', args => {
    const tex = boundTex[args[0] === proto.TEXTURE_2D ? proto.TEXTURE_2D : args[0]];
    if (tex && args.length >= 6 && typeof args[3] === 'number' && typeof args[4] === 'number') {
      textures.set(idOf(tex), args[3] * args[4] * bytesPerTexel(args[2], args[6], args[7]));
    }
  });
  wrap('texStorage2D', ([target, levels, internalFormat, width, height]) => {
    const tex = boundTex[target];
    if (tex) textures.set(idOf(tex), Math.round(width * height * bytesPerTexel(internalFormat, 0, 0) * (levels > 1 ? 1.33 : 1)));
  });
  wrap('texImage3D', args => {
    const tex = boundTex[args[0]];
    if (tex && typeof args[3] === 'number' && typeof args[4] === 'number' && typeof args[5] === 'number') {
      textures.set(idOf(tex), args[3] * args[4] * args[5] * bytesPerTexel(args[2], args[7], args[8]));
    }
  });
  wrap('texStorage3D', ([target, levels, internalFormat, width, height, depth]) => {
    const tex = boundTex[target];
    if (tex) textures.set(idOf(tex), Math.round(width * height * depth * bytesPerTexel(internalFormat, 0, 0) * (levels > 1 ? 1.33 : 1)));
  });
  wrap('deleteTexture', ([t]) => { if (t?.__m6Id) textures.delete(t.__m6Id); });

  wrap('bindRenderbuffer', ([, rb]) => { boundRb = rb; });
  wrap('renderbufferStorage', ([, internalFormat, width, height]) => {
    if (boundRb) renderbuffers.set(idOf(boundRb), width * height * bytesPerTexel(internalFormat, 0, 0));
  });
  wrap('renderbufferStorageMultisample', ([, samples, internalFormat, width, height]) => {
    if (boundRb) renderbuffers.set(idOf(boundRb), width * height * Math.max(1, samples) * bytesPerTexel(internalFormat, 0, 0));
  });
  wrap('deleteRenderbuffer', ([rb]) => { if (rb?.__m6Id) renderbuffers.delete(rb.__m6Id); });

  let drawCount = 0;
  let sceneDrawCount = 0;
  let firstSceneDrawAt = null;
  let firstRenderMs = null;
  let linkProgramCount = 0;
  let createFramebufferCount = 0;

  const sumMap = m => { let s = 0; for (const v of m.values()) s += v; return s; };
  const onDraw = vertexCount => {
    drawCount++;
    // Wait until molecular geometry buffers (>512 KiB) are uploaded and drawn so axes/quad blits do not trigger firstRenderMs.
    if (vertexCount >= 1000 && sumMap(buffers) >= 524288) {
      sceneDrawCount++;
      if (firstSceneDrawAt === null) {
        firstSceneDrawAt = performance.now();
        requestAnimationFrame(() => {
          if (firstRenderMs === null) firstRenderMs = performance.now();
        });
      }
    }
  };
  wrap('drawElements', ([, count]) => onDraw(count));
  wrap('drawElementsInstanced', ([, count]) => onDraw(count));
  wrap('drawArrays', ([, , count]) => onDraw(count));
  wrap('drawArraysInstanced', ([, , count]) => onDraw(count));
  wrap('linkProgram', () => { linkProgramCount++; });
  wrap('createFramebuffer', () => { createFramebufferCount++; });

  window.__m6 = {
    getDrawCount: () => drawCount,
    getSceneDrawCount: () => sceneDrawCount,
    getFirstRenderMs: () => firstRenderMs ?? firstSceneDrawAt,
    getGlCounters: () => ({ drawCount, sceneDrawCount, linkProgramCount, createFramebufferCount }),
    getWebglEstimate: () => {
      const bufferBytes = sumMap(buffers);
      const textureBytes = sumMap(textures);
      const renderbufferBytes = sumMap(renderbuffers);
      return {
        bufferBytes,
        textureBytes,
        renderbufferBytes,
        totalBytes: bufferBytes + textureBytes + renderbufferBytes,
        note: 'Estimated from intercepted WebGL2 bufferData/texImage/texStorage/renderbufferStorage allocations; excludes driver-internal overhead.',
      };
    },
  };
}
