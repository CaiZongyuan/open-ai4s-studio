import { resultFile, type ResultManifest, type OperationOutput } from '@open-ai4s/contracts';
import { fail, type ImportAsset } from './assets.js';

type Result = OperationOutput<'result.inspect'>;
type Mapping = OperationOutput<'mapping.inspect'>;
type Link = Result['rows'][number]['link'];

function readTable(file: ImportAsset, field: string) {
  if (file.mediaType !== 'application/json' && file.mediaType !== 'application/x-ndjson') {
    fail('UNSUPPORTED_FORMAT', 'Provide a JSON array or NDJSON table.', [field + '.mediaType']);
  }
  let records: unknown;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
    records = file.mediaType === 'application/json' ? JSON.parse(text)
      : text.trimEnd().split(/\r?\n/).map(line => JSON.parse(line));
  } catch { fail('INVALID_INPUT', 'Invalid UTF-8 or JSON result file.', [field]); }
  const parsed = resultFile.safeParse(records);
  if (!parsed.success) fail('INVALID_INPUT', 'Check result rows and field values.', [field]);
  return parsed.data;
}

export function prepareResult(manifest: ResultManifest, originals: ImportAsset[], mapping?: Mapping): Result {
  if (mapping && !manifest.inputs.some(ref => ref.id === mapping.to.id && ref.revision === mapping.to.revision)) {
    fail('INVALID_INPUT', 'Include the pinned mapping target in inputs.', ['manifest.mapping']);
  }
  const links = new Map(mapping?.rows.map(row => [row.rowId, row]));
  function link(target?: string): Link {
    if (!mapping || !target) return { status: 'missing', reason: !mapping ? 'no-mapping' : 'no-target' };
    const row = links.get(target);
    if (!row) return { status: 'missing', reason: 'unknown-target' };
    if (row.status !== 'unique') return { status: row.status, reason: row.reason };
    return { status: 'unique', objectId: row.objectId };
  }
  const metrics = new Set<string>();
  for (const metric of manifest.metrics) {
    if (metrics.has(metric.key)) fail('INVALID_INPUT', 'Duplicate metric key.', ['manifest.metrics']);
    metrics.add(metric.key);
  }
  if (new Set(manifest.files.map(file => file.assetId)).size !== manifest.files.length) {
    fail('INVALID_INPUT', 'Duplicate result files.', ['manifest.files']);
  }
  const seen = new Set<string>();
  const fields = new Set<string>();
  const rows: Result['rows'] = [];
  for (const [i, file] of originals.entries()) {
    const declared = manifest.files[i];
    const field = 'manifest.files.' + i;
    if (file.sha256 !== declared.sha256 || file.sha256 !== declared.assetId || file.byteLength !== declared.byteLength) {
      fail('INVALID_INPUT', 'Result digest, asset ID or length mismatch.', [field]);
    }
    for (const row of readTable(file, field)) {
      if (seen.has(row.rowId)) fail('INVALID_INPUT', 'Duplicate result row ID.', [field]);
      seen.add(row.rowId);
      for (const key of Object.keys(row.values)) fields.add(key);
      rows.push({ ...row, assetId: declared.assetId, link: link(row.targetRowId) });
    }
  }
  return { manifest, rows, fields: Array.from(fields, key => ({ key, semantics: metrics.has(key) ? 'declared' : 'unknown' })) };
}
