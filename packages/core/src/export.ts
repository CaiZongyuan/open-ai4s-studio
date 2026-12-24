import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { projectManifest, projectHistory, type Artifact, type ArtifactRef,
  type OperationInput, type OperationOutput, type ProjectHistory, type ProjectManifest } from '@open-ai4s/contracts';
import { requireIdentity, type CurrentIdentity, type Identity } from './access.js';
import { digest, fail } from './assets.js';
import type { openStore } from './store.js';

type Input = OperationInput<'project.export'>;
type Store = ReturnType<typeof openStore>;
const key = (ref: ArtifactRef) => ref.id + '/' + ref.revision;
const json = (value: unknown) => Buffer.from(JSON.stringify(value));

export function artifactPolicy(document: Artifact): {
  license: string;
  redistribution: 'allowed' | 'restricted';
  source?: string;
  attribution?: string;
} {
  if (document.kind === 'structure') {
    const license = document.payload.license?.trim() || 'CC0-1.0';
    const redistribution = license.toLowerCase() === 'restricted'
      ? 'restricted'
      : (document.payload.redistribution ?? 'allowed');
    return {
      license,
      redistribution,
      ...(document.payload.source ? { source: document.payload.source } : {}),
      ...(document.payload.attribution ? { attribution: document.payload.attribution } : {}),
    };
  }
  return { license: 'project-grant', redistribution: 'allowed' };
}

export function mergeAssetPolicy(
  existing: { license: string; redistribution: 'allowed' | 'restricted' } | undefined,
  policy: { license: string; redistribution: 'allowed' | 'restricted' },
): { license: string; redistribution: 'allowed' | 'restricted' } {
  if (!existing) return { license: policy.license, redistribution: policy.redistribution };
  const redistribution = existing.redistribution === 'restricted' || policy.redistribution === 'restricted'
    ? 'restricted' : 'allowed';
  let license = existing.license;
  if (policy.redistribution === 'restricted' && existing.redistribution !== 'restricted') {
    license = policy.license;
  } else if (existing.license === 'project-grant' && policy.license !== 'project-grant') {
    license = policy.license;
  }
  return { license, redistribution };
}

// Only the canonical references are traversed. Labels and file contents are opaque.
export function references(value: unknown): ArtifactRef[] {
  const refs = new Map<string, ArtifactRef>();
  function visit(item: unknown) {
    if (!item || typeof item !== 'object') return;
    if ('id' in item && 'revision' in item && typeof item.id === 'string' &&
        typeof item.revision === 'number' && Object.keys(item).length === 2) {
      const ref = { id: item.id, revision: item.revision };
      refs.set(key(ref), ref);
      return;
    }
    for (const [field, child] of Object.entries(item)) {
      if (field !== 'values') visit(child);
    }
  }
  visit(value);
  return [...refs.values()];
}

function capture(storage: Store, get: (input: OperationInput<'artifact.get'>) => Artifact, input: Input, user: Identity) {
  const { projectId, mode = 'full' } = input;
  const full = mode === 'full';
  if (full && (input.refs || input.includeComments === false || input.includeHistory === false)) {
    fail('INVALID_INPUT', 'Use share to narrow project contents.', ['mode']);
  }
  if (!full && !input.refs?.length) fail('INVALID_INPUT', 'Select fixed revisions to share.', ['refs']);
  const includeComments = full || !!input.includeComments;
  const includeHistory = full || !!input.includeHistory;
  const checks: Array<{ permission: string; ref?: ArtifactRef }> = [];
  function permit(permission: string, ref?: ArtifactRef) {
    if (user.can(permission, projectId, ref) !== true) {
      fail('PERMISSION_DENIED', 'Export requires ' + permission + '.', [ref ? key(ref) : permission]);
    }
    checks.push({ permission, ref });
  }
  permit('project:export');
  permit('project:read');
  permit('artifact:read');
  const { name, history: prior } = storage.store.inspectProject({ projectId, includeHistory: full });
  const project = { name, projectId };
  const rows = storage.exportRows(projectId, full, includeComments);
  const roots = full ? rows.refs : input.refs!;
  const docs = new Map<string, Artifact>();
  function collect(refs: ArtifactRef[]) {
    const pending = [...refs];
    for (const ref of pending) {
      if (docs.has(key(ref))) continue;
      permit('artifact:read', ref);
      permit('artifact:distribute', ref);
      let document: Artifact;
      try { document = storage.schemaRegistry.parse(get({ projectId, ref })); }
      catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'PERMISSION_DENIED') throw error;
        fail('NOT_FOUND', 'Missing or invalid dependency.', [key(ref)]);
      }
      if (document.id !== ref.id || document.revision !== ref.revision || !/^[A-Za-z0-9_-]+$/.test(document.id)) {
        fail('INVALID_INPUT', 'Invalid revision identity.', [key(ref)]);
      }
      if (document.kind === 'research-record' && (document.payload.unavailable.length ||
          (!full && (!includeHistory || !includeComments || document.payload.review?.decision.status !== 'accepted')))) {
        fail('PERMISSION_DENIED', 'This review cannot be included in the requested scope.', [key(ref)]);
      }
      if (!full && artifactPolicy(document).redistribution === 'restricted') {
        fail('PERMISSION_DENIED', 'Restricted artifact is not authorized for share export.', [key(ref)]);
      }
      docs.set(key(ref), document);
      pending.push(...references(document));
    }
  }
  collect(roots);
  const comments = rows.comments.filter(comment => full || docs.has(key(comment.scene ?? comment.target)));
  const commentIds = new Set(comments.map(comment => comment.commentId));
  const deliveries = rows.deliveries.filter(item => commentIds.has(item.commentId));
  for (const comment of comments) permit('comment:read', comment.target);
  for (const delivery of deliveries) permit('delivery:read', delivery.selectionSnapshot.anchor.instance.structure);
  for (const draft of rows.drafts) permit('draft:read', draft.baseline);
  for (const candidate of rows.candidates) permit('candidate:read', candidate.baseline);
  const history: ProjectHistory = {
    comments, deliveries: full ? deliveries : [], drafts: rows.drafts, candidates: rows.candidates,
    snapshots: deliveries.map(({ deliveryId, commentId, selectionSnapshot }) => ({ deliveryId, commentId, selectionSnapshot })),
    decisions: full ? rows.candidates.flatMap(item => item.decision ? [item.decision] : [])
      : includeHistory ? rows.decisions.filter(item => item.resultRef && docs.has(key(item.resultRef))) : [],
    receipts: [], events: [],
  };
  if (includeHistory) {
    permit('events:read');
    if (full) permit('job:read');
    for (const decision of history.decisions) permit('candidate:read', decision.resultRef);
    history.receipts = storage.store.listReceipts(projectId).filter(receipt => full ||
      (receipt.resultRefs.length && receipt.resultRefs.every(ref => docs.has(key(ref)))));
    const receiptIds = new Set(history.receipts.map(item => item.receiptId));
    history.events = storage.store.readEvents({ projectId, after: 0 }).events.filter(event =>
      full || (event.receiptId && receiptIds.has(event.receiptId)));
  }
  // Keep past decisions and unsent work archival across repeated full transfers.
  if (prior) {
    history.drafts.unshift(...prior.drafts);
    history.candidates.unshift(...prior.candidates);
    history.decisions.unshift(...prior.decisions);
    history.deliveries.unshift(...prior.deliveries);
    history.snapshots.unshift(...prior.snapshots);
    history.events.unshift(...prior.events);
    history.receipts.unshift(...prior.receipts);
  }
  collect(references(history));
  const members = new Map<string, Buffer>();
  function add(path: string, data: Buffer) {
    members.set(path, data);
    return { path, byteLength: data.length, sha256: digest(data) };
  }
  const assets = new Map<string, ProjectManifest['assets'][number]>();
  const artifacts: ProjectManifest['artifacts'] = [];
  for (const document of docs.values()) {
    const ref = { id: document.id, revision: document.revision };
    const policy = artifactPolicy(document);
    for (const asset of document.assets) {
      permit('asset:read', ref);
      if (asset.assetId !== asset.sha256) fail('INVALID_INPUT', 'Invalid asset identity.', [asset.assetId]);
      const path = 'assets/' + asset.sha256;
      if (!members.has(path)) {
        let bytes: Buffer;
        try { bytes = Buffer.from(storage.store.readAsset(projectId, asset.assetId)); }
        catch (error) {
          if (error instanceof Error && 'code' in error && error.code === 'PERMISSION_DENIED') throw error;
          fail('NOT_FOUND', 'Missing or damaged asset.', [asset.sha256]);
        }
        add(path, bytes);
        assets.set(asset.sha256, { ...asset, path, ...mergeAssetPolicy(undefined, policy) });
      } else {
        const existing = assets.get(asset.sha256)!;
        const merged = mergeAssetPolicy(
          { license: existing.license ?? policy.license, redistribution: existing.redistribution ?? 'allowed' },
          policy,
        );
        existing.license = merged.license;
        existing.redistribution = merged.redistribution;
      }
      if (members.get(path)!.length !== asset.byteLength) fail('INVALID_INPUT', 'Asset length mismatch.', [asset.sha256]);
    }
    const dependencies = references(document).filter(item => key(item) !== key(ref));
    artifacts.push({
      ref, kind: document.kind, dependencies,
      license: policy.license, redistribution: policy.redistribution,
      ...(policy.source ? { source: policy.source } : {}),
      ...(policy.attribution ? { attribution: policy.attribution } : {}),
      ...add('artifacts/' + key(ref) + '.json', json(document)),
    });
  }
  const manifest = projectManifest.parse({
    schemaVersion: 1, workspaceId: storage.workspaceId, project, mode, roots, includeComments, includeHistory,
    artifacts, assets: [...assets.values()], history: add('events/history.json', json(projectHistory.parse(history))),
  });
  return { manifest, members, checks };
}

export async function exportProject(storage: Store, get: (input: OperationInput<'artifact.get'>) => Artifact,
  input: Input, identity: Identity, currentIdentity?: CurrentIdentity, signal?: AbortSignal): Promise<OperationOutput<'project.export'>> {
  function checkCancellation() {
    if (signal?.aborted) fail('CANCELLED', 'Project export cancelled.');
  }
  checkCancellation();
  // Freeze all public documents and bytes before yielding the single writer to the next request.
  const { manifest, members, checks } = capture(storage, get, input, identity);
  const body = json(manifest);
  const sha256 = digest(body);
  const base = join(storage.workspace, 'exports');
  const destination = join(base, sha256);
  const stage = mkdtempSync(join(storage.workspace, 'staging', 'export-'));
  try {
    members.set('manifest.json', body);
    for (const [path, data] of members) {
      await setImmediate();
      checkCancellation();
      const file = join(stage, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, data, { flag: 'wx', flush: true });
      if (!readFileSync(file).equals(data)) fail('INVALID_INPUT', 'Export verification failed.', [path]);
    }
    const user = requireIdentity(currentIdentity);
    if (user.actorId !== identity.actorId || checks.some(check => user.can(check.permission, input.projectId, check.ref) !== true)) {
      fail('PERMISSION_DENIED', 'Export authorization changed.');
    }
    checkCancellation();
    mkdirSync(base, { recursive: true });
    try { renameSync(stage, destination); }
    catch (error) {
      if (!(error instanceof Error && 'code' in error && ['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(String(error.code)))) throw error;
      for (const [path, data] of members) {
        if (!readFileSync(join(destination, path)).equals(data)) fail('INVALID_INPUT', 'Existing export changed.', [path]);
      }
    }
    return { packageId: sha256, sha256, manifest };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
