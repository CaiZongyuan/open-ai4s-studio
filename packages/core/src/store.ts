import { randomUUID } from 'node:crypto';
import { prepareResult } from './results.js';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  artifactSchemas, type Artifact, type ArtifactRef, type ArtifactSchemaRegistry,
  type OperationInput, type OperationOutput, type ProjectHistory, type Receipt,
} from '@open-ai4s/contracts';
import { authorize, checkRead, requireIdentity, type CurrentIdentity } from './access.js';
import { assetFiles, describe, digest, fail, type ImportAsset } from './assets.js';
import { importJobs, jobSchema } from './jobs.js';
import { commentSchema, discussion } from './comments.js';
import { deliveryQueue, deliverySchema } from './delivery.js';
import { proposalSchema, proposalStore } from './proposals.js';
import { decisionStore } from './decision.js';
import { archiveStore, scopeArchive } from './archive.js';
import { references } from './export.js';
import type { loadPackage } from './import.js';

type Context = { projectId: string; actorId: string; idempotencyKey: string };
type Import = {
  id: string; name: string; parserVersion: string; source: ImportAsset; index: ImportAsset;
};
type VerifiedImport = { payload: OperationOutput<'structure.inspect'>; requestDigest: string };
type Derived<K extends Artifact['kind']> = Pick<Extract<Artifact, { kind: K }>, 'kind' | 'payload' | 'sources'>;
type Editable = Extract<Artifact, { kind: 'annotation' | 'scene' }>;
type Change =
  | { operationId: 'annotation.update'; input: OperationInput<'annotation.update'> }
  | { operationId: 'scene.save'; input: OperationInput<'scene.save'>; sources: ArtifactRef[] }
  | { operationId: 'history.restore'; input: OperationInput<'history.restore'>; source: Editable };
type StoredRevision = ArtifactRef & {
  name: string;
  parserVersion: string;
  source: ReturnType<typeof describe>;
  index: ReturnType<typeof describe>;
  details?: VerifiedImport & {
    actorId: string;
    createdAt: string;
    schemaVersion?: number;
    operationVersion?: string;
  };
};

const schema = `
  BEGIN IMMEDIATE;
  CREATE TABLE project (project_id TEXT PRIMARY KEY, name TEXT NOT NULL) STRICT;
  CREATE TABLE revision (
    project_id TEXT REFERENCES project, id TEXT, revision INTEGER, content TEXT NOT NULL,
    PRIMARY KEY(project_id, id, revision)
  ) STRICT;
  CREATE TABLE asset_ref (
    project_id TEXT, id TEXT, revision INTEGER, sha256 TEXT,
    PRIMARY KEY(project_id, id, revision, sha256),
    FOREIGN KEY(project_id, id, revision) REFERENCES revision
  ) STRICT;
  CREATE TABLE event (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT, project_id TEXT NOT NULL REFERENCES project,
    operation_id TEXT NOT NULL, receipt_id TEXT NOT NULL UNIQUE
  ) STRICT;
  CREATE TABLE receipt (
    project_id TEXT, actor_id TEXT, operation_id TEXT, request_key TEXT,
    receipt_id TEXT NOT NULL UNIQUE REFERENCES event(receipt_id), content TEXT NOT NULL,
    PRIMARY KEY(project_id, actor_id, operation_id, request_key)
  ) STRICT;
  PRAGMA user_version = 1;
  COMMIT;
`;

function requireText(...values: string[]) {
  if (values.some(value => typeof value !== 'string' || !value.trim())) {
    fail('INVALID_INPUT', 'Provide non-empty names, identifiers and versions.');
  }
}

// Called only while holding the workspace writer lock.
export function openStore(
  workspace: string,
  currentIdentity?: CurrentIdentity,
  options: { schemaRegistry?: ArtifactSchemaRegistry<Artifact> } = {},
) {
  const schemaRegistry = options.schemaRegistry ?? artifactSchemas;
  const db = new DatabaseSync(join(workspace, 'core.sqlite'));
  try {
    const version = db.prepare('PRAGMA user_version').get()!.user_version;
    if (version === 0) db.exec(schema);
    if (version === 0 || version === 1) {
      db.exec('BEGIN IMMEDIATE');
      db.exec('CREATE TABLE workspace (id TEXT PRIMARY KEY) STRICT');
      db.prepare('INSERT INTO workspace VALUES (?)').run(randomUUID());
      db.exec('PRAGMA user_version = 2; COMMIT');
    } else if (![2, 3, 4, 5, 6, 7, 8].includes(Number(version))) fail('UNSUPPORTED_VERSION', 'Unsupported workspace schema.');
    if (Number(version) < 3) db.exec(jobSchema);
    if (Number(version) < 4) db.exec(commentSchema);
    if (Number(version) < 5) db.exec(deliverySchema);
    if (Number(version) < 6) db.exec(proposalSchema);
    if (Number(version) < 7) db.exec('BEGIN IMMEDIATE; ALTER TABLE candidate ADD COLUMN decision TEXT; PRAGMA user_version=7; COMMIT');
    if (Number(version) < 8) db.exec(`BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS project_copy (
        project_id TEXT PRIMARY KEY REFERENCES project, mapping TEXT NOT NULL, history TEXT NOT NULL
      ) STRICT;
      PRAGMA user_version=8; COMMIT`);
    const workspaceId = db.prepare('SELECT id FROM workspace').get()?.id;
    if (typeof workspaceId !== 'string') fail('INVALID_INPUT', 'Missing workspace identifier.');
    const files = assetFiles(workspace);
    const references = db.prepare('SELECT DISTINCT sha256 FROM asset_ref').all();
    files.recover(new Set(references.map(row => String(row.sha256))));
    const origin = digest(process.platform === 'win32' ? workspace.toLowerCase() : workspace);
    return { workspaceId, workspace, schemaRegistry, ...methods(db, files, origin, currentIdentity, schemaRegistry), close: () => db.close() };
  } catch (error) {
    db.close();
    throw error;
  }
}

function methods(
  db: DatabaseSync,
  files: ReturnType<typeof assetFiles>,
  origin: string,
  currentIdentity: CurrentIdentity | undefined,
  schemaRegistry: ArtifactSchemaRegistry<Artifact>,
) {
  const jobs = importJobs(db, currentIdentity);
  function check(permission: string, projectId: string, actorId?: string) {
    const identity = requireIdentity(currentIdentity);
    if (actorId !== undefined && identity.actorId !== actorId) {
      fail('PERMISSION_DENIED', 'The actor must match the current identity.');
    }
    requireText(projectId);
    authorize(identity, permission, projectId);
    return identity;
  }

  function readSchemaDocument(value: unknown): Artifact {
    const parsed = schemaRegistry.safeRead(value);
    if (!parsed.success) {
      if (parsed.reason === 'unsupported-version') {
        fail('UNSUPPORTED_FORMAT', 'Unsupported artifact schema version.', ['schemaVersion']);
      }
      fail('INVALID_INPUT', 'Invalid stored artifact revision.');
    }
    return parsed.data;
  }

  function materializeStructure(raw: StoredRevision, ref: ArtifactRef): Artifact {
    const { details, name, source, index } = raw;
    if (!details) fail('NOT_FOUND', 'Missing structure provenance.', ['provenance']);
    return readSchemaDocument({
      schemaVersion: details.schemaVersion ?? 1,
      kind: 'structure',
      ...ref,
      name,
      sources: [],
      assets: [source, index],
      provenance: {
        actorId: details.actorId,
        createdAt: details.createdAt,
        operationId: 'structure.import',
        operationVersion: details.operationVersion ?? '1.0.0',
        engineVersion: raw.parserVersion,
        inputs: [],
        parametersHash: details.requestDigest,
      },
      payload: details.payload,
    });
  }

  function previousReceipt(context: Context, operationId: string, requestDigest: string, operationVersion = '1.0.0') {
    const { projectId, actorId, idempotencyKey } = context;
    requireText(projectId, actorId, idempotencyKey);
    const previous = db.prepare(`SELECT content FROM receipt
      WHERE project_id=? AND actor_id=? AND operation_id=? AND request_key=?`)
      .get(projectId, actorId, operationId, idempotencyKey);
    if (previous) {
      const receipt: Receipt = JSON.parse(String(previous.content));
      if (receipt.requestDigest !== requestDigest || receipt.operationVersion !== operationVersion) {
        fail('INVALID_INPUT', 'Idempotency key already used for different input.');
      }
      return receipt;
    }
  }

  function commit(context: Context, operationId: string, requestDigest: string, publish: () => ArtifactRef[],
    jobId?: string, warnings: string[] = [], operationVersion = '1.0.0'): Receipt {
    const { projectId, actorId, idempotencyKey } = context;
    const previous = previousReceipt(context, operationId, requestDigest, operationVersion);
    if (previous) return previous;
    db.exec('BEGIN IMMEDIATE');
    try {
      const resultRefs = publish();
      const receiptId = randomUUID();
      const event = db.prepare('INSERT INTO event(project_id, operation_id, receipt_id) VALUES (?, ?, ?)')
        .run(projectId, operationId, receiptId);
      const receipt: Receipt = {
        receiptId, operationId, operationVersion, requestDigest, resultRefs,
        warnings, eventSequence: Number(event.lastInsertRowid),
      };
      db.prepare('INSERT INTO receipt VALUES (?, ?, ?, ?, ?, ?)')
        .run(projectId, actorId, operationId, idempotencyKey, receiptId, JSON.stringify(receipt));
      if (jobId) jobs.finish(jobId, receipt);
      db.exec('COMMIT');
      return receipt;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }

  function createProject(context: Context, name: string, operationVersion = '1.0.0') {
    context = { ...context };
    const identity = requireIdentity(currentIdentity);
    authorize(identity, 'project:create');
    if (context.actorId !== identity.actorId) fail('PERMISSION_DENIED', 'Actor does not match.');
    requireText(name);
    const { projectId } = context;
    return commit(context, 'project.create', digest(JSON.stringify({ projectId, name })), () => {
      const created = db.prepare('INSERT INTO project VALUES (?, ?) ON CONFLICT DO NOTHING').run(projectId, name);
      if (!created.changes) fail('REVISION_CONFLICT', 'Project already exists.');
      return [];
    }, undefined, [], operationVersion);
  }

  function replayProject(context: Context, requestDigest: string, operationVersion = '1.0.0') {
    const identity = requireIdentity(currentIdentity);
    if (identity.actorId !== context.actorId) fail('PERMISSION_DENIED', 'Project importer changed.');
    authorize(identity, 'project:import');
    authorize(identity, 'project:create');
    const receipt = previousReceipt(context, 'project.import', requestDigest, operationVersion);
    if (!receipt) return;
    const { imported } = inspectProject({ projectId: context.projectId, includeHistory: false });
    if (!imported) fail('NOT_FOUND', 'Missing project identity mapping.');
    return { output: imported, receipt };
  }

  function publishProject(context: Context, requestDigest: string, output: OperationOutput<'project.import'>,
    archive: Awaited<ReturnType<typeof loadPackage>>, operationVersion = '1.0.0') {
    const previous = replayProject(context, requestDigest, operationVersion);
    if (previous) return previous;
    const { projectId } = context;
    const receipt = commit(context, 'project.import', requestDigest, () => {
      db.prepare('INSERT INTO project VALUES (?, ?)').run(projectId, archive.manifest.project.name);
      for (const asset of archive.assets) files.place(asset);
      for (const doc of archive.docs) {
        if (doc.kind !== 'structure') {
          appendRevision(projectId, doc);
          continue;
        }
        const { id, revision, name, payload, provenance, assets, schemaVersion } = doc;
        const stored: StoredRevision = {
          id, revision, name, parserVersion: payload.parserVersion, source: assets[0], index: assets[1],
          details: {
            payload, actorId: provenance.actorId, createdAt: provenance.createdAt,
            requestDigest: provenance.parametersHash,
            schemaVersion, operationVersion: provenance.operationVersion,
          },
        };
        db.prepare('INSERT INTO revision VALUES (?, ?, ?, ?)').run(projectId, id, revision, JSON.stringify(stored));
        for (const asset of assets) db.prepare('INSERT INTO asset_ref VALUES (?, ?, ?, ?)').run(projectId, id, revision, asset.sha256);
      }
      for (const comment of archive.history.comments) {
        db.prepare('INSERT INTO comment VALUES (?, ?, ?)').run(projectId, comment.commentId, JSON.stringify({ ...comment, projectId }));
      }
      // Imported deliveries, decisions and drafts are never inserted into active local queues.
      db.prepare('INSERT INTO project_copy VALUES (?, ?, ?)').run(projectId, JSON.stringify(output), JSON.stringify(archive.history));
      return [];
    }, undefined, [], operationVersion);
    return { output, receipt };
  }

  function replayImport(context: Context, requestDigest: string, operationVersion = '1.0.0') {
    check('structure:import', context.projectId, context.actorId);
    return previousReceipt(context, 'structure.import', requestDigest, operationVersion);
  }

  function commitImport(context: Context, input: Import) {
    if ('details' in input) fail('INVALID_INPUT', 'Structure metadata must come from the archive parser.');
    return persistImport(context, input);
  }

  function persistImport(context: Context, input: Import, details?: VerifiedImport, jobId?: string, operationVersion = '1.0.0') {
    context = { ...context };
    check('structure:import', context.projectId, context.actorId);
    const { projectId } = context;
    const { id, name, parserVersion, source, index } = input;
    requireText(projectId, id, name, parserVersion);
    if (!db.prepare('SELECT 1 FROM project WHERE project_id=?').get(projectId)) fail('NOT_FOUND', 'Unknown project.');
    const revision: StoredRevision = {
      id, revision: 1, name, parserVersion, source: describe(source), index: describe(index),
    };
    const requestDigest = details?.requestDigest ?? digest(JSON.stringify(revision));
    // A background request may have claimed this key while the foreground parser yielded.
    if (!jobId && jobs.lookup(context, requestDigest, operationVersion)) {
      fail('INVALID_INPUT', 'Replay the pending import by its original request.');
    }
    return commit(context, 'structure.import', requestDigest, () => {
      if (details) {
        revision.details = {
          ...details, actorId: context.actorId, createdAt: new Date().toISOString(),
          schemaVersion: schemaRegistry.defaultVersion('structure'), operationVersion,
        };
      }
      if (db.prepare('SELECT 1 FROM revision WHERE project_id=? AND id=?').get(projectId, id)) {
        fail('REVISION_CONFLICT', 'Artifact already exists.');
      }
      files.place(source);
      files.place(index);
      db.prepare('INSERT INTO revision VALUES (?, ?, 1, ?)').run(projectId, id, JSON.stringify(revision));
      const link = db.prepare('INSERT INTO asset_ref VALUES (?, ?, 1, ?) ON CONFLICT DO NOTHING');
      link.run(projectId, id, revision.source.sha256);
      link.run(projectId, id, revision.index.sha256);
      return [{ id, revision: 1 }];
    }, jobId, [], operationVersion);
  }

  function appendRevision(projectId: string, content: Artifact) {
    const parsed = schemaRegistry.safeParse(content);
    if (!parsed.success) {
      if (parsed.reason === 'unsupported-version') {
        fail('UNSUPPORTED_FORMAT', 'Unsupported artifact schema version.', ['schemaVersion']);
      }
      throw parsed.error;
    }
    const document = parsed.data;
    const { id, revision } = document;
    if (document.kind === 'scene') {
      document.assets = [];
      if (document.payload.mvs) {
        const bytes = Buffer.from(JSON.stringify(document.payload.mvs));
        const file = { bytes, byteLength: bytes.length, sha256: digest(bytes), mediaType: 'application/json' };
        files.place(file);
        document.assets.push(describe(file));
      }
    }
    db.prepare('INSERT INTO revision VALUES (?, ?, ?, ?)').run(projectId, id, revision, JSON.stringify(document));
    for (const asset of document.assets) {
      db.prepare('INSERT INTO asset_ref VALUES (?, ?, ?, ?)').run(projectId, id, revision, asset.sha256);
    }
    return [{ id, revision }];
  }

  function saveResult(context: Context, manifest: OperationInput<'result.import'>['manifest'], requestDigest: string,
    getFiles: () => ImportAsset[], operationVersion = '1.0.0') {
    const { projectId, actorId } = context;
    check('artifact:read', projectId, actorId);
    check('artifact:write', projectId, actorId);
    const sources = [...manifest.inputs];
    for (const ref of manifest.inputs) {
      const input = readRevision(projectId, ref);
      if (!('kind' in input) && !input.details) fail('NOT_FOUND', 'Unverified input revision.', ['manifest.inputs']);
    }
    const mapping = manifest.mapping && readRevision(projectId, manifest.mapping);
    if (mapping && (!('kind' in mapping) || mapping.kind !== 'mapping')) {
      fail('INVALID_INPUT', 'Expected a mapping revision.', ['manifest.mapping']);
    }
    if (manifest.mapping) sources.push(manifest.mapping);
    const operationId = 'result.import';
    const warnings: string[] = [];
    return commit(context, operationId, requestDigest, () => {
      const originals = getFiles();
      const payload = prepareResult(manifest, originals, mapping?.payload);
      if (payload.rows.some(row => row.link.status !== 'unique')) warnings.push('UNLINKED_ROWS');
      if (payload.fields.some(field => field.semantics === 'unknown')) warnings.push('UNKNOWN_FIELDS');
      for (const original of originals) files.place(original);
      return appendRevision(projectId, {
        id: randomUUID(), revision: 1, schemaVersion: schemaRegistry.defaultVersion('result') as 1, kind: 'result',
        name: manifest.title, payload, sources, assets: manifest.files,
        provenance: { actorId, createdAt: new Date().toISOString(), operationId, operationVersion,
          inputs: sources, parametersHash: requestDigest, externalRunId: manifest.producer.externalRunId },
      });
    }, undefined, warnings, operationVersion);
  }

  function saveMapping(context: Context, name: string, requestDigest: string, original: ImportAsset,
    payload: Extract<Artifact, { kind: 'sequence' | 'chemical' }>['payload'], links: Omit<OperationOutput<'mapping.inspect'>, 'from'>,
    operationVersion = '1.0.0') {
    const { projectId, actorId } = context;
    check('artifact:read', projectId, actorId);
    check('artifact:write', projectId, actorId);
    requireText(name);
    const operationId = payload.kind + '.import';
    return commit(context, operationId, requestDigest, () => {
      const from = { id: randomUUID(), revision: 1 };
      const mapping = { id: randomUUID(), revision: 1 };
      const provenance = { actorId, createdAt: new Date().toISOString(), operationId,
        operationVersion, parametersHash: requestDigest };
      files.place(original);
      const resource = payload.kind === 'sequence'
        ? { kind: 'sequence' as const, payload }
        : { kind: 'chemical' as const, payload };
      appendRevision(projectId, {
        ...from, schemaVersion: schemaRegistry.defaultVersion(payload.kind) as 1, name, ...resource, sources: [],
        assets: [describe(original)], provenance: { ...provenance, inputs: [] },
      });
      const sources = [from, links.to];
      appendRevision(projectId, {
        ...mapping, schemaVersion: schemaRegistry.defaultVersion('mapping') as 1, name: name + ' mapping',
        kind: 'mapping', sources, assets: [], payload: { from, ...links }, provenance: { ...provenance, inputs: sources },
      });
      return [from, mapping];
    }, undefined, [], operationVersion);
  }

  function saveDerived(context: Context, name: string, record: { engineVersion: string } &
    (Derived<'selection'> | Derived<'measurement'> | Derived<'annotation'> | Derived<'scene'> | Derived<'comparison'> | Derived<'evidence'>),
    operationVersion = '1.0.0') {
    const { projectId, actorId } = context;
    check('artifact:write', projectId, actorId);
    requireText(name);
    const { engineVersion, ...content } = record;
    const { kind, payload, sources } = content;
    const operationId = kind === 'selection' ? 'selection.save' : kind === 'evidence' ? 'evidence.attach' : kind + '.create';
    const request = kind === 'selection' ? { projectId, name, ...payload } : { projectId, name, sources, ...payload };
    const requestDigest = digest(JSON.stringify(request));
    return commit(context, operationId, requestDigest, () => {
      const ref = { id: randomUUID(), revision: 1 };
      return appendRevision(projectId, {
        ...ref, schemaVersion: schemaRegistry.defaultVersion(kind) as 1, name, ...content, assets: [],
        provenance: {
          actorId, createdAt: new Date().toISOString(), operationId, operationVersion,
          inputs: sources, parametersHash: requestDigest, engineVersion,
        },
      });
    }, undefined, [], operationVersion);
  }

  function revise(context: Context, change: Change, engineVersion: string, operationVersion = '1.0.0') {
    const { projectId, actorId } = context;
    check('artifact:read', projectId, actorId);
    check('artifact:write', projectId, actorId);
    const { input, operationId } = change;
    const { expectedRevision } = input;
    const id = 'ref' in input ? input.ref.id : input.id;
    const requestDigest = digest(JSON.stringify(input));
    return commit(context, operationId, requestDigest, () => {
      const row = db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? ORDER BY revision DESC LIMIT 1')
        .get(projectId, id);
      if (!row) fail('NOT_FOUND', 'Unknown artifact in this project.', ['id']);
      const raw: StoredRevision | Artifact = JSON.parse(String(row.content));
      if (!('kind' in raw)) fail('INVALID_INPUT', 'Choose a scene or annotation.', ['id']);
      const current = readSchemaDocument(raw);
      if (current.kind !== 'annotation' && current.kind !== 'scene') {
        fail('INVALID_INPUT', 'Choose a scene or annotation.', ['id']);
      }
      const next = revisedContent(current, change);
      const currentRef = { id, revision: current.revision };
      if (current.revision !== expectedRevision) {
        throw Object.assign(new Error('Read the current revision and compare your proposed change.'), {
          code: 'REVISION_CONFLICT', missing: [], conflict: { currentRef, expectedRevision, requestDigest },
        });
      }
      return appendRevision(projectId, {
        ...next, schemaVersion: schemaRegistry.defaultVersion(next.kind) as 1, revision: current.revision + 1,
        provenance: {
          actorId, createdAt: new Date().toISOString(), operationId, operationVersion,
          inputs: [currentRef, ...(next.restoredFrom ? [next.restoredFrom] : []), ...next.sources],
          parametersHash: requestDigest, engineVersion,
        },
      });
    }, undefined, [], operationVersion);
  }

  function evidenceRefs(projectId: string, result: ArtifactRef, rowId?: string): ArtifactRef[] {
    return db.prepare(`SELECT id, revision FROM revision WHERE project_id=? AND json_extract(content, '$.kind')='evidence'
      AND json_extract(content, '$.payload.result.id')=? AND json_extract(content, '$.payload.result.revision')=?
      AND (? IS NULL OR json_extract(content, '$.payload.rowId')=?) ORDER BY rowid`)
      .all(projectId, result.id, result.revision, rowId ?? null, rowId ?? null)
      .map(item => ({ id: String(item.id), revision: Number(item.revision) }));
  }

  function readRevision(projectId: string, ref: ArtifactRef): StoredRevision | Artifact {
    const identity = check('artifact:read', projectId);
    checkRead(identity, projectId, ref);
    const row = db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=?')
      .get(projectId, ref.id, ref.revision);
    if (!row) fail('NOT_FOUND', 'Unknown artifact revision in this project.', ['ref']);
    const raw: StoredRevision | Artifact = JSON.parse(String(row.content));
    if (!('kind' in raw)) return raw;
    const document = readSchemaDocument(raw);
    if (document.kind === 'research-record') {
      const exists = db.prepare('SELECT 1 FROM revision WHERE project_id=? AND id=? AND revision=?');
      return scopeArchive(document, projectId, identity, item => !!exists.get(projectId, item.id, item.revision));
    }
    if (document.kind === 'evidence') {
      readRevision(projectId, document.payload.result);
      for (const source of document.sources) checkRead(identity, projectId, source);
    }
    if (document.kind === 'result') {
      for (const source of document.sources) checkRead(identity, projectId, source);
      if (document.payload.manifest.mapping) readRevision(projectId, document.payload.manifest.mapping);
    }
    if (document.kind === 'scene' && document.payload.comparison) {
      for (const source of document.sources) checkRead(identity, projectId, source);
    }
    if (document.kind === 'comparison' || document.kind === 'mapping') {
      checkRead(identity, projectId, document.payload.from);
      checkRead(identity, projectId, document.payload.to);
    }
    return document;
  }

  function readArtifactDocument(projectId: string, ref: ArtifactRef): Artifact {
    const revision = readRevision(projectId, ref);
    return 'kind' in revision ? revision : materializeStructure(revision, ref);
  }

  function readArtifact(projectId: string, ref: ArtifactRef): StoredRevision {
    const revision = readRevision(projectId, ref);
    if ('kind' in revision) fail('INVALID_INPUT', 'Use artifact.get for a saved artifact.', ['ref']);
    return revision;
  }

  function readIndex(projectId: string, ref: ArtifactRef) {
    const revision = readRevision(projectId, ref);
    let structureDoc: Artifact;
    if ('kind' in revision) {
      if (revision.kind !== 'structure' || revision.assets.length < 2) {
        fail('UNRESOLVED_SELECTION', 'Choose a verified structure revision.', ['anchor.instance.structure']);
      }
      structureDoc = revision;
    } else {
      if (!revision.details) {
        fail('UNRESOLVED_SELECTION', 'Choose a verified structure revision.', ['anchor.instance.structure']);
      }
      structureDoc = materializeStructure(revision, ref);
    }
    if (structureDoc.kind !== 'structure' || structureDoc.assets.length < 2) {
      fail('UNRESOLVED_SELECTION', 'Choose a verified structure revision.', ['anchor.instance.structure']);
    }
    const bytes = files.read(structureDoc.assets[1].sha256);
    const index: { atoms: { objectId: string; xyz?: number[] }[] } = JSON.parse(new TextDecoder().decode(bytes));
    return { ...structureDoc.payload, atoms: index.atoms };
  }

  function readAssetRecord(projectId: string, assetId: string) {
    check('asset:read', projectId);
    const row = db.prepare(`SELECT content FROM asset_ref JOIN revision USING (project_id, id, revision)
      WHERE project_id=? AND sha256=?`).get(projectId, assetId);
    if (!row) fail('NOT_FOUND', 'Unknown project asset.');
    const revision: StoredRevision | Artifact = JSON.parse(String(row.content));
    if ('kind' in revision && revision.kind === 'result') readRevision(projectId, revision);
    const assets = 'kind' in revision ? revision.assets : [revision.source, revision.index];
    const asset = assets.find(item => item.assetId === assetId);
    if (!asset) fail('NOT_FOUND', 'Missing asset reference.', ['assetId']);
    return { asset, bytes: files.read(asset.sha256) };
  }

  function readAsset(projectId: string, assetId: string) {
    return readAssetRecord(projectId, assetId).bytes;
  }

  function listProjects() {
    const identity = requireIdentity(currentIdentity);
    return db.prepare('SELECT project_id, name FROM project ORDER BY project_id').all()
      .map(row => ({ projectId: String(row.project_id), name: String(row.name) }))
      .filter(project => identity.can('project:read', project.projectId) === true);
  }

  function listArtifacts(projectId: string, publishedOnly = false, kind?: Artifact['kind']): ArtifactRef[] {
    check('artifact:read', projectId);
    return db.prepare(`SELECT id, max(revision) AS revision FROM revision WHERE project_id=?
      AND (?=0 OR json_type(content, '$.details')='object' OR json_type(content, '$.kind')='text')
      AND (? IS NULL OR COALESCE(json_extract(content, '$.kind'), 'structure')=?) GROUP BY id ORDER BY id`)
      .all(projectId, Number(publishedOnly), kind ?? null, kind ?? null)
      .map(row => ({ id: String(row.id), revision: Number(row.revision) }));
  }

  function listReceipts(projectId: string): Receipt[] {
    check('events:read', projectId);
    const visible = requireIdentity(currentIdentity).can('job:read', projectId) === true;
    return db.prepare(`SELECT content FROM receipt JOIN event USING (receipt_id)
      WHERE receipt.project_id=? AND (job_id IS NULL OR ?) ORDER BY sequence`)
      .all(projectId, Number(visible)).map(row => JSON.parse(String(row.content)));
  }

  function inspectProject({ projectId, includeHistory }: OperationInput<'project.inspect'>): OperationOutput<'project.inspect'> {
    const identity = check('project:read', projectId);
    const project = db.prepare('SELECT name FROM project WHERE project_id=?').get(projectId);
    if (!project) fail('NOT_FOUND', 'Unknown project.');
    const info: OperationOutput<'project.inspect'> = { projectId, name: String(project.name) };
    const copy = db.prepare('SELECT mapping, history FROM project_copy WHERE project_id=?').get(projectId);
    if (!copy) return info;
    const imported: OperationOutput<'project.import'> = JSON.parse(String(copy.mapping));
    if (identity.can('artifact:read', projectId) && imported.refs.every(ref => identity.can('artifact:read', projectId, ref))) {
      info.imported = imported;
    }
    if (includeHistory) {
      for (const permission of ['artifact:read', 'comment:read', 'delivery:read', 'draft:read', 'candidate:read', 'events:read']) {
        authorize(identity, permission, projectId);
      }
      const history: ProjectHistory = JSON.parse(String(copy.history));
      for (const ref of references(history)) checkRead(identity, projectId, ref);
      for (const draft of history.drafts) {
        if (!identity.can('draft:read', projectId, draft.baseline)) fail('PERMISSION_DENIED', 'Draft history unavailable.');
      }
      for (const candidate of history.candidates) {
        if (!identity.can('candidate:read', projectId, candidate.baseline)) fail('PERMISSION_DENIED', 'Review history unavailable.');
      }
      info.history = history;
    }
    return info;
  }

  function readEvents({ projectId, after }: { projectId: string; after: number }) {
    check('events:read', projectId);
    if (!Number.isSafeInteger(after) || after < 0) fail('INVALID_INPUT', 'Invalid event cursor.');
    const visible = requireIdentity(currentIdentity).can('job:read', projectId) === true;
    const events = db.prepare(`SELECT sequence, operation_id, receipt_id, job_id, job_status FROM event
      WHERE project_id=? AND sequence>? AND (job_id IS NULL OR ?) ORDER BY sequence`)
      .all(projectId, after, Number(visible)).map(row => ({
      sequence: Number(row.sequence), projectId,
      operationId: String(row.operation_id),
      ...(row.job_id ? { jobId: String(row.job_id), status: row.job_status as OperationOutput<'job.get'>['status'] } : {}),
      ...(!row.job_id || row.job_status === 'succeeded' ? { receiptId: String(row.receipt_id) } : {}),
    }));
    return { events, cursor: events.at(-1)?.sequence ?? after };
  }

  const store = {
    createProject, commitImport, readArtifact, readAsset, listProjects, listArtifacts, listReceipts,
    inspectProject, readEvents,
  };
  const records = discussion(db, commit, origin);
  const deliveries = deliveryQueue(db, origin, records, commit, currentIdentity);
  const drafts = proposalStore(db, commit);
  function exportRows(projectId: string, full: boolean, withComments: boolean) {
    const refs = db.prepare('SELECT id, revision FROM revision WHERE project_id=? ORDER BY id, revision')
      .all(projectId).map(row => ({ id: String(row.id), revision: Number(row.revision) }));
    const revisions = full ? db.prepare('SELECT draft_id, revision FROM draft WHERE project_id=? ORDER BY rowid').all(projectId) : [];
    const candidates = full ? db.prepare('SELECT candidate_id FROM candidate WHERE project_id=? ORDER BY rowid').all(projectId) : [];
    const discussion = withComments ? records.read({ projectId }) : { comments: [], deliveries: [] };
    return {
      refs, ...discussion,
      decisions: db.prepare('SELECT decision FROM candidate WHERE project_id=? AND status=? ORDER BY rowid')
        .all(projectId, 'accepted').map(row => JSON.parse(String(row.decision)) as OperationOutput<'candidate.accept'>['decision']),
      drafts: revisions.map(row => drafts.read(projectId, String(row.draft_id), Number(row.revision))),
      candidates: candidates.map(row => drafts.get(projectId, String(row.candidate_id))),
    };
  }
  const decide = decisionStore(db, commit, drafts.get, appendRevision, schemaRegistry);
  return {
    store, jobs, discussion: records, deliveries, drafts, decide,
    archives: archiveStore(db, commit, appendRevision, schemaRegistry),
    persistImport, replayImport, exportRows, replayProject, publishProject,
    readAssetRecord, readRevision, readArtifactDocument, readIndex, evidenceRefs,
    saveDerived, saveMapping, saveResult, revise, appendRevision,
  };
}

function revisedContent(current: Editable, change: Change): Editable {
  if (change.operationId === 'history.restore') return { ...change.source, restoredFrom: change.input.ref };
  const { restoredFrom, ...base } = current;
  if (change.operationId === 'annotation.update' && base.kind === 'annotation') {
    return { ...base, payload: { ...base.payload, text: change.input.text } };
  }
  if (change.operationId === 'scene.save' && base.kind === 'scene') {
    return { ...base, payload: change.input.scene, sources: change.sources };
  }
  fail('INVALID_INPUT', 'Artifact kind does not match this operation.', ['id']);
}
