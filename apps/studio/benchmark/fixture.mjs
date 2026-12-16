import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCore } from '../../../packages/core/dist/index.js';
import { mountService } from '@open-ai4s/server';
import { startStudio } from '../server.mjs';
import plan from './plan.json' with { type: 'json' };

export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));
export const key = idempotencyKey => ({ idempotencyKey });
export const permissions = ['operation:read', 'artifact:read', 'asset:read', 'project:read', 'comment:read', 'delivery:read',
  'delivery:receive', 'delivery:acknowledge', 'draft:write', 'draft:submit', 'viewer:snapshot'];

export async function prepare(root, row) {
  const location = { workspace: join(root, 'work'), discoveryDir: join(root, 'discovery') };
  const owner = { actorId: 'fixture', can: () => true };
  let identity = owner;
  const open = () => createCore({ ...location, currentIdentity: () => identity });
  let core = await open();
  const { projectId } = core.projects.create({ name: 'Public display' }, key('fixture'));
  const agent = { actorId: 'benchmark', hostId: 'Claude Code', sessionId: row.session,
    can: (permission, id) => projectId === id && permissions.includes(permission) };
  const upload = core.uploads.stage({ projectId, bytes });
  const imported = await core.operations.invoke('structure.import', { projectId, ...upload,
    name: plan.archive, format: 'mmCIF' }, key('structure'));
  const [structure] = imported.receipt.resultRefs;
  const doc = core.artifacts.get({ projectId, ref: structure });
  const { atoms, instance } = JSON.parse(Buffer.from(core.store.readAsset(projectId, doc.assets[1].assetId)));
  const views = {};
  for (const target of ['143', '147']) {
    const objectIds = atoms.filter(a => a.authCompId === 'HEM' && a.authSeqId === target).map(a => a.objectId).sort();
    const anchor = { kind: 'molecular-object', instance, parserVersion: doc.payload.parserVersion,
      objectIds, granularity: 'residue' };
    const selection = core.selections.save({ projectId, name: 'HEM ' + target, anchor }, key('select-' + target)).ref;
    const scene = core.scenes.create({ projectId, name: 'View ' + target, scene: {
      structure, selection, annotations: [], measurements: [], display: { representation: 'cartoon' },
    } }, key('scene-' + target)).ref;
    views[target] = { selection, scene, anchor };
  }
  const path = join(root, 'display.json');
  const rows = atoms.map(a => ({ id: a.objectId, number: a.authSeqId, label: a.authCompId, xyz: a.xyz }));
  writeFileSync(path, JSON.stringify({ instance, rows,
    views: Object.fromEntries(Object.entries(views).map(([target, view]) => [target, view.scene])) }));
  const table = JSON.stringify({ kind: 'sequence', accession: 'display-gap', source: 'UI test', version: '1',
    numbering: 'display only', rows: [{ rowId: 'gap', number: '-', label: '?' }] });
  const { mapping } = core.sequences.import({ projectId, name: 'Missing link', file: table,
    sha256: hash(table), structure, method: 'explicit', pairs: [] }, key('gap'));
  const gap = core.mappings.inspect({ projectId, ref: mapping }).rows[0].status;
  const { anchor } = views[row.target];
  const { delivery } = core.comments.send({ projectId, comment: { target: structure, anchor, message: 'Check the display provenance.' },
    targetHostId: agent.hostId, targetSessionId: agent.sessionId, intent: 'edit',
    editScope: { refs: [structure], kinds: ['annotation'] } }, key('handoff'));
  identity = agent;
  core.deliveries.connect({ projectId, targetHostId: agent.hostId, targetSessionId: agent.sessionId,
    lookupIdentity: id => id === owner.actorId ? owner : agent, hasReceived: () => false, state: () => 'online', receive() {} });
  const context = { projectId, deliveryId: delivery.deliveryId };
  core.deliveries.acknowledge(context, key('ack'));
  const service = await mountService({ core, discoveryDir: location.discoveryDir });
  const studio = await startStudio({ ...location, readOnly: true });
  let stopped = false;
  async function stop() {
    if (stopped) return;
    stopped = true;
    await studio.close(); await service.close(); await core.close();
  }
  async function recover() {
    await stop();
    identity = owner;
    core = await open();
    try {
      const { scene, selection } = views[row.target];
      const old = core.artifacts.get({ projectId, ref: scene }).payload;
      const saved = core.selections.get({ projectId, ref: selection }).anchor;
      const proposals = core.deliveries.get(context).candidates;
      return { ids: saved.objectIds, scene: old, candidate: proposals?.[0]?.candidateId,
        source: hash(core.store.readAsset(projectId, doc.assets[0].assetId)) };
    } finally { await core.close(); }
  }
  return { core, context, projectId, structure, atoms, views, path, gap, url: studio.url, recover, stop };
}
