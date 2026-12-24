import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const USAGE =
  'Usage: node verify.mjs [--refetch | --fetch-benchmark <dir> | --verify-benchmark <dir>]';

const SHA256_RE = /^[0-9a-f]{64}$/;
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

const manifest = JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8'));
const dataDir = new URL('./data/', import.meta.url);
const negativesDir = new URL('./negatives/', import.meta.url);

function parseArgs(argv) {
  if (argv.length === 0) return { mode: 'offline' };
  if (argv.length === 1 && argv[0] === '--refetch') return { mode: 'refetch' };
  if (argv.length === 2 && (argv[0] === '--fetch-benchmark' || argv[0] === '--verify-benchmark')) {
    return { mode: argv[0].slice(2), benchmarkDir: resolve(argv[1]) };
  }
  throw new Error(USAGE);
}

function verifyBytes(record, bytes, origin) {
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.equal(digest, record.sha256, `${record.name} SHA-256 mismatch (${origin})`);
  assert.equal(bytes.length, record.bytes, `${record.name} length mismatch (${origin})`);
  console.log('OK', origin, record.name, bytes.length, digest);
}

function validateLicenseMetadata(record) {
  const policy = manifest.policies[record.license];
  assert.ok(policy, `${record.name}: unknown license ${record.license}`);
  assert.equal(record.licenseUrl, policy.licenseUrl, `${record.name}: licenseUrl mismatch`);
  if (record.policyUrl !== undefined) {
    assert.equal(record.policyUrl, policy.policyUrl, `${record.name}: policyUrl mismatch`);
  }
  assert.ok(typeof record.attribution === 'string' && record.attribution.length > 0, `${record.name}: missing attribution`);
  assert.match(record.downloadedAt, ISO_UTC_RE, `${record.name}: invalid downloadedAt`);
  assert.ok(Number.isInteger(record.bytes) && record.bytes > 0, `${record.name}: invalid bytes`);
  assert.match(record.sha256, SHA256_RE, `${record.name}: invalid sha256`);
}

function validateManifest() {
  assert.equal(manifest.version, 2, 'manifest version must be 2');
  assert.equal(manifest.coordinateUnit, 'Å', 'coordinateUnit must be Å');
  assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0, 'empty manifest files');
  assert.ok(Array.isArray(manifest.negatives) && manifest.negatives.length > 0, 'empty negatives');
  assert.ok(Array.isArray(manifest.negativeRequests) && manifest.negativeRequests.length > 0, 'empty negativeRequests');

  const bundledNames = new Set();
  const seenFileNames = new Set();
  for (const file of manifest.files) {
    assert.ok(!seenFileNames.has(file.name), `${file.name}: duplicate file entry`);
    assert.ok(!/[\\/]|^\.\.?$/.test(file.name), `${file.name}: invalid filename`);
    seenFileNames.add(file.name);
    assert.ok(file.tier === 'bundled' || file.tier === 'benchmark-fetch', `${file.name}: invalid tier`);
    assert.ok(typeof file.version === 'string' && file.version.length > 0, `${file.name}: missing version`);
    assert.match(file.source, /^https:\/\//, `${file.name}: source must be https URL`);
    assert.ok(Array.isArray(file.citation) && file.citation.length > 0, `${file.name}: missing citation`);
    const entry = manifest.entries[file.accession];
    assert.ok(entry, `${file.name}: missing entry ${file.accession}`);
    assert.ok(Array.isArray(entry.authors) && entry.authors.length > 0, `${file.name}: missing entry authors`);
    assert.equal(file.license, entry.license, `${file.name}: license differs from entry`);
    validateLicenseMetadata(file);
    if (file.tier === 'bundled') bundledNames.add(file.name);
    if (file.tier === 'benchmark-fetch') {
      assert.ok(['small', 'medium', 'large'].includes(file.benchmarkTier), `${file.name}: invalid benchmarkTier`);
      assert.ok(Number.isInteger(file.atomSites) && file.atomSites > 0, `${file.name}: missing atomSites`);
    }
  }

  for (const file of manifest.files) {
    if (file.derivedFrom) {
      assert.ok(bundledNames.has(file.derivedFrom), `${file.name}: derivedFrom ${file.derivedFrom} not bundled`);
    }
    if (file.companionStructure) {
      assert.ok(bundledNames.has(file.companionStructure), `${file.name}: companionStructure not bundled`);
    }
  }

  for (const neg of manifest.negatives) {
    assert.ok(typeof neg.source === 'string' && neg.source.length > 0, `${neg.name}: missing source`);
    assert.ok(typeof neg.expectedError === 'string' && neg.expectedError.length > 0, `${neg.name}: missing expectedError`);
    assert.ok(typeof neg.reason === 'string' && neg.reason.length > 0, `${neg.name}: missing reason`);
    validateLicenseMetadata(neg);
  }

  for (const req of manifest.negativeRequests) {
    assert.ok(bundledNames.has(req.file), `negativeRequest ${req.id}: unknown bundled file ${req.file}`);
    assert.ok(typeof req.expectedError === 'string' && req.expectedError.length > 0, `negativeRequest ${req.id}: missing expectedError`);
  }
}

async function fetchUrl(url, timeoutMs = 120000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

async function verifyBundled(refetch) {
  const bundled = manifest.files.filter(f => f.tier === 'bundled');
  assert.deepEqual(
    (await readdir(dataDir)).sort(),
    bundled.map(f => f.name).sort(),
    'data/ files do not match bundled manifest entries',
  );
  assert.deepEqual(
    (await readdir(negativesDir)).sort(),
    manifest.negatives.map(f => f.name).sort(),
    'negatives/ files do not match manifest negatives',
  );

  for (const file of bundled) {
    verifyBytes(file, await readFile(new URL(file.name, dataDir)), 'local');
    if (refetch) {
      if (file.derivedFrom) {
        console.log('OK derived-skip-refetch', file.name, 'derived from', file.derivedFrom);
      } else {
        verifyBytes(file, await fetchUrl(file.source, 60000), 'upstream');
      }
    }
  }

  for (const neg of manifest.negatives) {
    verifyBytes(neg, await readFile(new URL(neg.name, negativesDir)), 'negative');
  }

  const benchmarkCount = manifest.files.filter(f => f.tier === 'benchmark-fetch').length;
  console.log(
    `OK manifest summary: ${bundled.length} bundled, ${manifest.negatives.length} negatives, ${manifest.negativeRequests.length} negative requests, ${benchmarkCount} benchmark-fetch pinned`,
  );
}

async function handleBenchmark(mode, dir) {
  const benchmarks = manifest.files.filter(f => f.tier === 'benchmark-fetch');
  assert.ok(benchmarks.length > 0, 'no benchmark-fetch files in manifest');
  if (mode === 'fetch-benchmark') {
    await mkdir(dir, { recursive: true });
  }
  for (const file of benchmarks) {
    const dest = resolve(dir, file.name);
    if (mode === 'verify-benchmark') {
      verifyBytes(file, await readFile(dest), 'benchmark-local');
      continue;
    }
    try {
      const existing = await readFile(dest);
      const digest = createHash('sha256').update(existing).digest('hex');
      if (digest === file.sha256 && existing.length === file.bytes) {
        console.log('OK benchmark-cached', file.name, existing.length, digest);
        continue;
      }
    } catch {
      // Missing or unreadable cache file; fetch from upstream.
    }
    const bytes = await fetchUrl(file.source, 180000);
    verifyBytes(file, bytes, 'benchmark-fetch');
    await writeFile(dest, bytes);
  }
}

const opts = parseArgs(process.argv.slice(2));
validateManifest();
if (opts.mode === 'offline' || opts.mode === 'refetch') {
  await verifyBundled(opts.mode === 'refetch');
} else {
  await handleBenchmark(opts.mode, opts.benchmarkDir);
}
