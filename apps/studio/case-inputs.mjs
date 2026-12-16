import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import archive from '../../examples/fixtures/manifest.json' with { type: 'json' };

const hash = data => createHash('sha256').update(data).digest('hex');
const key = idempotencyKey => ({ idempotencyKey });

export async function prepare(sdk, route) {
  const { projectId } = await sdk.projects.create({ name: '案例 ' + route + ' · 1HHO' }, key('project'));
  async function load(name, format) {
    const bytes = await readFile('../../examples/fixtures/data/' + name);
    const staged = await sdk.uploads.stage({ projectId, bytes });
    const { receipt } = await sdk.operations.invoke('structure.import', { projectId, name, format, ...staged }, key(name));
    const [ref] = receipt.resultRefs;
    const doc = await sdk.artifacts.get({ projectId, ref });
    const raw = await sdk.assets.read({ projectId, assetId: doc.assets[1].assetId });
    const { atoms } = JSON.parse(Buffer.from(raw));
    const records = new Map(atoms.map(atom => [atom.atomRecordId, atom.objectId]));
    return { ref, sha256: hash(bytes), frame: doc.payload.instance.frameId, records };
  }
  const from = await load('1HHO.cif', 'mmCIF');
  const imports = [];
  async function save(id, input, tag) {
    const result = await sdk.operations.invoke(id, { projectId, ...input }, key(tag));
    imports.push(result.receipt);
    return result.output;
  }
  const chemical = route === 'A';
  const positions = [[2,2],[2,0],[0,2],[4,2],[2,4]];
  const source = chemical ? [['FE','2240'],['NA','2236'],['NB','2237'],['NC','2238'],['ND','2239']]
    : [['A','2'],['B','1071']];
  const rows = source.map(([rowId, number], i) => ({ rowId, number, label: rowId,
    ...(chemical ? { position: positions[i] } : { chain: rowId }) }));
  if (!chemical) rows.push({ rowId: 'gap', label: '—', number: 'gap', chain: 'A' });
  const pairs = source.map(([rowId, number]) => ({ rowId, objectId: from.records.get(number) }));
  const kind = chemical ? 'chemical' : 'sequence';
  const file = JSON.stringify({ kind, accession: '1HHO', version: '2.3', numbering: 'atom_site.id',
    source: chemical ? 'wwPDB · HEM 143 局部显示' : 'wwPDB · 两条链的归档标记与测试缺口', rows,
    edges: chemical ? ['NA','NB','NC','ND'].map(to => ({ from: 'FE', to, label: 'sing' })) : undefined });
  const records = await save(kind + '.import', { name: '档案记录', structure: from.ref, file, sha256: hash(file),
    method: '固定记录号', pairs: chemical ? pairs.slice(0,4) : pairs }, 'rows');
  const receipts = { projectId, source: from.ref, sha256: from.sha256, records, imports, pairs };
  if (route === 'B') {
    const to = await load('1HHO.pdb', 'PDB');
    const objectIds = pairs.map(pair => pair.objectId);
    const links = ['2','1072'].map((record, i) => ({ rowId: objectIds[i], objectId: to.records.get(record) }));
    const comparison = await save('comparison.create', { name: '双格式归档对照', from: from.ref, to: to.ref,
      source: 'wwPDB', method: '明确记录对应', version: '1', objectIds, pairs: links, transform: {
        direction: 'from-to', unit: 'angstrom', fromFrame: from.frame, toFrame: to.frame,
        matrix: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1],
      } }, 'comparison');
    return { ...receipts, comparison: comparison.ref, target: to.ref, targetSha256: to.sha256 };
  }
  const original = archive.entries['1HHO'];
  const table = Buffer.from(JSON.stringify([
    { rowId: 'entry', values: { resolution: original.results[0].value, tokens: '002.10' } },
    ...source.slice(0,2).map(([targetRowId, record]) => ({ rowId: 'row-' + targetRowId, targetRowId, values: { record } })),
  ]));
  const staged = await sdk.uploads.stage({ projectId, bytes: table });
  const result = await save('result.import', { uploadIds: [staged.uploadId], manifest: {
    schemaVersion: 1, sourceKind: 'database', title: '1HHO 归档表', inputs: [from.ref], mapping: records.mapping,
    producer: { name: 'wwPDB 归档示例', version: original.revision }, sourceUri: archive.files[0].source,
    files: [{ mediaType: 'application/json', sha256: hash(table), assetId: hash(table), byteLength: table.length }],
    limitations: ['分辨率仅适用于完整条目'], metrics: [{ key: 'resolution', label: '分辨率',
      definition: original.results[0].field, unit: 'Å', direction: 'none', uncertainty: 'unknown' }],
  } }, 'results');
  for (const { rowId } of JSON.parse(table)) {
    const entry = rowId === 'entry';
    await save('evidence.attach', { result: result.ref, rowId, fieldKey: entry ? 'resolution' : 'record',
      sourceKind: entry ? 'human-annotation' : 'database', source: 'wwPDB 1HHO', sourceVersion: original.revision,
      interpretation: entry ? '人工说明 · 条目级属性' : '原始位置记录号', limitations: ['仅用于核对档案'] }, rowId);
  }
  return { ...receipts, result: result.ref };
}
