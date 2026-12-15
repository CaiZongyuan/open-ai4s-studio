import { loadStructure, IdentityError } from '@open-ai4s/identity';
import type { Artifact, OperationInput } from '@open-ai4s/contracts';
import { authorize, requireIdentity, type CurrentIdentity, type Identity } from './access.js';
import { digest, fail } from './assets.js';
import type { openStore } from './store.js';

function asset(bytes: Uint8Array, mediaType: string) {
  return { bytes, sha256: digest(bytes), byteLength: bytes.length, mediaType };
}

function rejectArchive(error: unknown): never {
  if (!(error instanceof IdentityError)) throw error;
  switch (error.code) {
    case 'FORMAT_MISMATCH':
      fail('UNSUPPORTED_FORMAT', 'Format does not match the archive.', ['format']);
    case 'UNSUPPORTED_ASSEMBLY':
      fail('UNSUPPORTED_ASSEMBLY', 'Unsupported assembly for this archive.', ['assemblyId']);
    case 'AMBIGUOUS_OPERATOR':
    case 'UNSUPPORTED_OPERATOR':
      fail('UNSUPPORTED_ASSEMBLY', 'Select a supported assembly operator.', ['operatorId']);
    default:
      fail('INVALID_INPUT', 'Archive bytes differ from the supported sources.', ['sha256']);
  }
}

export function ingestion(storage: ReturnType<typeof openStore>, currentIdentity?: CurrentIdentity) {
  const { workspaceId } = storage;
  const uploads = new Map<string, Uint8Array>();

  function uploadKey(projectId: string, actorId: string, bytes: Uint8Array) {
    return digest(JSON.stringify([workspaceId, projectId, actorId, digest(bytes)]));
  }

  function stage({ projectId, bytes }: { projectId: string; bytes: Uint8Array }) {
    const identity = requireIdentity(currentIdentity);
    authorize(identity, 'structure:import', projectId);
    if (!(bytes instanceof Uint8Array) || !bytes.length) fail('INVALID_INPUT', 'Empty archive.', ['bytes']);
    const copy = new Uint8Array(bytes);
    const uploadId = uploadKey(projectId, identity.actorId, copy);
    uploads.set(uploadId, copy);
    return { uploadId };
  }

  async function importStructure(input: OperationInput<'structure.import'>, identity: Identity, options: {
    idempotencyKey?: string; background?: boolean;
  }) {
    const { projectId, name, uploadId, format, assemblyId, operatorId } = input;
    const { actorId } = identity;
    const { idempotencyKey } = options;
    if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) fail('INVALID_INPUT', 'Provide an idempotency key.');
    const context = { actorId, projectId, idempotencyKey };
    const requestDigest = digest(JSON.stringify(input));
    const previous = storage.replayImport(context, requestDigest);
    const job = storage.jobs.lookup(context, requestDigest);
    if (job) {
      if (job.status === 'queued') launch(job.jobId);
      return storage.jobs.acknowledge(job.jobId, requestDigest);
    }
    if (previous) return { output: { jobId: previous.receiptId }, receipt: previous };
    const bytes = uploads.get(uploadId);
    if (!bytes || uploadId !== uploadKey(projectId, actorId, bytes)) {
      fail('NOT_FOUND', 'Stage the source for this project and actor.', ['uploadId']);
    }
    if (options.background) {
      const jobId = storage.jobs.enqueue(context, requestDigest, bytes);
      uploads.delete(uploadId);
      launch(jobId);
      return storage.jobs.acknowledge(jobId, requestDigest);
    }
    const receipt = await publish(bytes);
    uploads.delete(uploadId);
    return { output: { jobId: receipt.receiptId }, receipt };

    function launch(jobId: string) {
      void storage.jobs.run(jobId, context, workspaceId, uploadId, source => publish(source, jobId));
    }

    async function publish(bytes: Uint8Array, jobId?: string) {
      const id = digest(JSON.stringify([workspaceId, projectId, actorId, idempotencyKey]));
      const structure = { id, revision: 1 };
      const parsed = await loadStructure(bytes, { structure, format, assemblyId, operatorId }).catch(rejectArchive);
      const { instance, atoms, parserVersion } = parsed;
      const index = Buffer.from(JSON.stringify({ instance, atoms }));
      return storage.persistImport(context, {
        id, name, parserVersion,
        source: asset(bytes, format === 'mmCIF' ? 'chemical/x-mmcif' : 'chemical/x-pdb'),
        index: asset(index, 'application/json'),
      }, {
        requestDigest, payload: { format, parserVersion, indexVersion: '1', instance, atomCount: atoms.length },
      }, jobId);
    }
  }

  function get({ projectId, ref }: OperationInput<'artifact.get'>): Artifact {
    const revision = storage.readRevision(projectId, ref);
    if ('kind' in revision) return revision;
    const { details, name, source, index } = revision;
    if (!details) fail('NOT_FOUND', 'Missing structure provenance.', ['provenance']);
    return {
      schemaVersion: 1, kind: 'structure', ...ref, name, sources: [], assets: [source, index],
      provenance: {
        actorId: details.actorId, createdAt: details.createdAt, operationId: 'structure.import',
        operationVersion: '1.0.0', engineVersion: revision.parserVersion,
        inputs: [], parametersHash: details.requestDigest,
      },
      payload: details.payload,
    };
  }

  function read({ projectId, assetId }: OperationInput<'asset.read'>) {
    const { asset, bytes } = storage.readAssetRecord(projectId, assetId);
    return { asset, base64: Buffer.from(bytes).toString('base64') };
  }

  return { stage, importStructure, get, read, clear: () => uploads.clear() };
}
