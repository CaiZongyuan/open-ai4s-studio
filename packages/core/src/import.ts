import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { artifactSchemas, projectHistory, projectManifest, type Artifact, type ArtifactRef,
  type ArtifactSchemaRegistry, type OperationInput, type OperationOutput, type ProjectHistory, type ProjectManifest } from '@open-ai4s/contracts';
import { digest, fail, type ImportAsset } from './assets.js';
import type { Identity } from './access.js';
import { artifactPolicy, mergeAssetPolicy, references } from './export.js';
import { loadStructure } from './ingest.js';
import type { openStore } from './store.js';

const key = (ref: ArtifactRef) => ref.id + '/' + ref.revision;
const limit = 256 * 1024 * 1024;
const invalid = (field: string): never => fail('INVALID_INPUT', 'Invalid project package member.', [field]);

function decode(bytes: Buffer, path: string) {
  try { return JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(bytes)); }
  catch { return invalid(path); }
}

function directory(root: string, packageId: string) {
  const inbox = join(root, 'imports');
  const folder = join(inbox, packageId);
  const files = new Map<string, number>();
  let total = 0;
  function walk(path: string, prefix: string) {
    if (prefix.split('/').length > 4) invalid(prefix);
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const name = prefix + entry.name;
      const full = join(path, entry.name);
      if (entry.isDirectory()) walk(full, name + '/');
      else {
        if (!entry.isFile()) invalid(name);
        const size = lstatSync(full).size;
        total += size;
        if (total > limit || files.size >= 10000) fail('LIMIT_EXCEEDED', 'Reduce package size or entry count.', [name]);
        files.set(name, size);
      }
    }
  }
  try {
    if (!lstatSync(inbox).isDirectory() || !lstatSync(folder).isDirectory()) invalid('packageId');
    walk(folder, '');
  } catch (error) {
    if (error instanceof Error && 'missing' in error) throw error;
    fail('NOT_FOUND', 'Stage a readable project directory under imports.', ['packageId']);
  }
  function read(path: string, sha256: string, length?: number) {
    const size = files.get(path);
    if (size === undefined) fail('NOT_FOUND', 'Missing project package member.', [path]);
    if (length !== undefined && size !== length) invalid(path);
    const bytes = readFileSync(join(folder, path));
    if (digest(bytes) !== sha256) invalid(path);
    files.delete(path);
    return bytes;
  }
  return { files, read };
}

function validateHistory(manifest: ProjectManifest, history: ProjectHistory) {
  const comments = new Set(history.comments.map(comment => comment.commentId));
  const deliveries = new Set(history.deliveries.map(delivery => delivery.deliveryId));
  const snapshots = new Set(history.snapshots.map(item => item.selectionSnapshot.snapshotId));
  for (const comment of history.comments) {
    if (comment.projectId !== manifest.project.projectId || (comment.parentCommentId && !comments.has(comment.parentCommentId))) invalid('comments');
  }
  for (const entry of [...history.snapshots, ...history.deliveries]) {
    if (!comments.has(entry.commentId) || !snapshots.has(entry.selectionSnapshot.snapshotId)) invalid('snapshots');
  }
  for (const entry of [...history.drafts, ...history.candidates]) {
    if (!deliveries.has(entry.deliveryId) || !snapshots.has(entry.snapshotId)) invalid('drafts');
  }
  if (manifest.mode === 'share' && (history.drafts.length || history.candidates.length || history.deliveries.length ||
      history.decisions.some(item => item.status !== 'accepted'))) invalid('mode');
  if (!manifest.includeComments && (comments.size || snapshots.size || deliveries.size)) invalid('includeComments');
  if (!manifest.includeHistory && (history.events.length || history.receipts.length || history.decisions.length)) invalid('includeHistory');
}

async function verifyStructure(doc: Extract<Artifact, { kind: 'structure' }>, assets: Map<string, ImportAsset>) {
  if (doc.assets.length !== 2) invalid('structure.assets');
  const [raw, index] = doc.assets.map(asset => assets.get(asset.sha256)!);
  const { format, parserVersion, instance } = doc.payload;
  const parsed = await loadStructure(raw.bytes, { format, parserVersion, structure: { id: doc.id, revision: doc.revision },
    assemblyId: instance.assemblyId, operatorId: instance.operatorId, modelId: instance.modelId })
    .catch(() => invalid('structure.source'));
  const expected = { instance: parsed.instance, atoms: parsed.atoms };
  if (doc.payload.indexVersion !== '1' || parsed.atoms.length !== doc.payload.atomCount ||
      !isDeepStrictEqual(JSON.parse(JSON.stringify(parsed.instance)), instance) || digest(JSON.stringify(expected)) !== index.sha256) {
    invalid('structure.index');
  }
}

export async function loadPackage(
  root: string,
  packageId: string,
  schemaRegistry: ArtifactSchemaRegistry<Artifact> = artifactSchemas,
) {
  const { files, read } = directory(root, packageId);
  const data = decode(read('manifest.json', packageId), 'manifest.json');
  if (data?.schemaVersion !== 1) fail('UNSUPPORTED_FORMAT', 'Unsupported package schema.', ['schemaVersion']);
  const manifest = projectManifest.safeParse(data);
  if (!manifest.success) return invalid('manifest.json');
  const { history, artifacts, roots } = manifest.data;
  if (history.path !== 'events/history.json') invalid('history.path');
  const decoded = projectHistory.safeParse(decode(read(history.path, history.sha256, history.byteLength), history.path));
  if (!decoded.success) return invalid(history.path);
  validateHistory(manifest.data, decoded.data);
  const assets = new Map<string, ImportAsset>();
  for (const { path, assetId, sha256, byteLength, mediaType, license, redistribution } of manifest.data.assets) {
    if (assetId !== sha256 || path !== 'assets/' + sha256) invalid('assets.path');
    if (manifest.data.mode === 'share' &&
        (redistribution === 'restricted' || license?.trim().toLowerCase() === 'restricted')) {
      fail('PERMISSION_DENIED', 'Restricted asset cannot be imported from a share package.', [path]);
    }
    assets.set(sha256, { bytes: read(path, sha256, byteLength), sha256, byteLength, mediaType });
  }
  const docs = new Map<string, Artifact>();
  const used = new Set<string>();
  const expectedAssetPolicies = new Map<string, { license: string; redistribution: 'allowed' | 'restricted' }>();
  for (const entry of artifacts) {
    if (!/^[A-Za-z0-9_-]+$/.test(entry.ref.id) || entry.path !== 'artifacts/' + key(entry.ref) + '.json') invalid('artifacts.path');
    if (!entry.license.trim()) {
      fail('PERMISSION_DENIED', 'Missing artifact license declaration.', [entry.path]);
    }
    const parsed = schemaRegistry.safeParse(decode(read(entry.path, entry.sha256, entry.byteLength), entry.path));
    if (!parsed.success) {
      if (parsed.reason === 'unsupported-version') fail('UNSUPPORTED_FORMAT', 'Unsupported artifact schema version.', [entry.path]);
      return invalid(entry.path);
    }
    const doc = parsed.data;
    if (entry.kind !== doc.kind || key(entry.ref) !== key(doc)) invalid(entry.path);
    const expected = artifactPolicy(doc);
    const entryIsRestricted = entry.license.trim().toLowerCase() === 'restricted';
    const declaredRedistribution = entryIsRestricted ? 'restricted' : (entry.redistribution ?? 'allowed');
    if (entry.license !== expected.license || declaredRedistribution !== expected.redistribution ||
        (entryIsRestricted && entry.redistribution === 'allowed')) {
      fail('PERMISSION_DENIED', 'Declared license or redistribution policy does not match artifact metadata.', [entry.path]);
    }
    if (manifest.data.mode === 'share' && expected.redistribution === 'restricted') {
      fail('PERMISSION_DENIED', 'Restricted artifact cannot be imported from a share package.', [entry.path]);
    }
    if ((entry.source !== undefined && entry.source !== expected.source) ||
        (entry.attribution !== undefined && entry.attribution !== expected.attribution)) {
      invalid(entry.path);
    }
    const dependencies = references(doc).filter(ref => key(ref) !== key(doc));
    if (!isDeepStrictEqual(dependencies, entry.dependencies)) invalid(entry.path);
    for (const file of doc.assets) {
      const source = assets.get(file.sha256);
      if (!source || file.assetId !== source.sha256 || file.byteLength !== source.byteLength || file.mediaType !== source.mediaType) invalid('assets');
      expectedAssetPolicies.set(file.sha256, mergeAssetPolicy(expectedAssetPolicies.get(file.sha256), expected));
      used.add(file.sha256);
    }
    if (doc.kind === 'structure') await verifyStructure(doc, assets);
    docs.set(key(doc), doc);
  }
  if (files.size || used.size !== assets.size) invalid('unlisted-members');
  for (const { path, sha256, license, redistribution } of manifest.data.assets) {
    const expectedAsset = expectedAssetPolicies.get(sha256)!;
    if (license !== undefined && (!license.trim() || license !== expectedAsset.license)) {
      fail('PERMISSION_DENIED', 'Manifest asset license does not match referencing artifact metadata.', [path]);
    }
    if (redistribution !== undefined && redistribution !== expectedAsset.redistribution) {
      fail('PERMISSION_DENIED', 'Manifest asset redistribution policy does not match referencing artifact metadata.', [path]);
    }
    if (manifest.data.mode === 'share' && expectedAsset.redistribution === 'restricted') {
      fail('PERMISSION_DENIED', 'Restricted asset cannot be imported from a share package.', [path]);
    }
  }
  const reachable = new Set<string>();
  const pending = [...roots, ...references(decoded.data)];
  for (const ref of pending) {
    if (reachable.has(key(ref))) continue;
    const doc = docs.get(key(ref));
    if (!doc) fail('NOT_FOUND', 'Missing fixed dependency.', [key(ref)]);
    reachable.add(key(ref));
    pending.push(...references(doc));
  }
  if (reachable.size !== docs.size) invalid('unreachable-revisions');
  return { manifest: manifest.data, history: decoded.data, docs: [...docs.values()], assets: [...assets.values()] };
}

export async function importProject(storage: ReturnType<typeof openStore>, input: OperationInput<'project.import'>,
  identity: Identity, options: { version?: string; idempotencyKey?: string; signal?: AbortSignal }) {
  const { packageId, importId = packageId, newCopy = false } = input;
  if (newCopy && !options.idempotencyKey) fail('INVALID_INPUT', 'Supply a distinct key for a new copy.', ['idempotencyKey']);
  const { actorId } = identity;
  const idempotencyKey = newCopy ? options.idempotencyKey! : importId;
  const projectId = digest(JSON.stringify([storage.workspaceId, actorId, importId, newCopy, idempotencyKey]));
  const requestDigest = digest(JSON.stringify({ packageId, importId, newCopy }));
  const context = { actorId, projectId, idempotencyKey };
  const operationVersion = options.version ?? '1.0.0';
  const previous = storage.replayProject(context, requestDigest, operationVersion);
  if (previous) return previous;
  const archive = await loadPackage(storage.workspace, packageId, storage.schemaRegistry);
  if (options.signal?.aborted) fail('CANCELLED', 'Project import cancelled.');
  const output: OperationOutput<'project.import'> = {
    projectId, packageId, workspaceId: storage.workspaceId,
    origin: { workspaceId: archive.manifest.workspaceId, projectId: archive.manifest.project.projectId },
    refs: archive.manifest.artifacts.map(entry => entry.ref),
  };
  return storage.publishProject(context, requestDigest, output, archive, operationVersion);
}
