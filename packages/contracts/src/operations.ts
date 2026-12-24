import { z } from 'zod';
import { exportInput, exportOutput, importInput, importOutput, projectInfo } from './project.js';
import { createDraft, applyDraft, submitDraft, draft, candidate } from './proposals.js';
import { comment, delivery, createComment, sendComment, listComments, deliveryRef, reply } from './comments.js';
import { bundle, bundleInput, snapshot, snapshotInput } from './observation.js';
import {
  annotation, artifact, artifactRef, assetRef, endpoints, errorCode, format, kinds, measurement,
  project, receipt, redistribution, revision, scene, selection, structure, text, mapping, pair, sha256,
  comparisonRecord, comparison, decision, resultManifest, result, evidence, evidenceInput,
  type Artifact, type OperationError,
} from './schemas.js';

const effect = z.enum(['read', 'import', 'derive', 'draft-write', 'comment-write', 'commit', 'export', 'workspace-admin']);
export const operationListDetail = z.enum(['full', 'summary']);
export type OperationListDetail = z.infer<typeof operationListDetail>;
export const operationSummary = z.strictObject({
  id: text, version: text, description: text, effect, mode: z.enum(['sync', 'job']),
  permissions: z.array(text).min(1),
});
export type OperationSummary = z.infer<typeof operationSummary>;
const schema = z.record(text, z.json());
export const operationDescription = operationSummary.extend({
  errorCodes: z.array(errorCode), kinds: z.array(z.enum(kinds)), inputSchema: schema, outputSchema: schema,
});
export type OperationDescription = z.infer<typeof operationDescription>;

type Kind = Artifact['kind'];
type Code = OperationError['code'];
export type OperationContract<
  Id extends string = string,
  Version extends string = string,
  Input = unknown,
  Output = unknown,
> = {
  readonly id: Id;
  readonly version: Version;
  readonly description: string;
  readonly effect: OperationDescription['effect'];
  readonly permissions: [string, ...string[]];
  readonly mode: OperationDescription['mode'];
  readonly errorCodes: Code[];
  readonly kinds: Kind[];
  readonly input: z.ZodType<Input>;
  readonly output: z.ZodType<Output>;
};

export function defineOperation<const Id extends string, const Version extends string, Input, Output>(spec: {
  id: Id;
  version: Version;
  description: string;
  effect: OperationDescription['effect'];
  permissions: string | [string, ...string[]];
  input: z.ZodType<Input>;
  output: z.ZodType<Output>;
  mode?: OperationDescription['mode'];
  kinds?: Kind[];
  errors?: Code[];
}): OperationContract<Id, Version, Input, Output> {
  const errorCodes: Code[] = ['INVALID_INPUT', 'NOT_FOUND', 'PERMISSION_DENIED', ...(spec.errors ?? [])];
  const mode: OperationDescription['mode'] = spec.mode ?? (spec.id === 'structure.import' ? 'job' : 'sync');
  const permissions: [string, ...string[]] = typeof spec.permissions === 'string' ? [spec.permissions] : spec.permissions;
  return {
    id: spec.id, version: spec.version, description: spec.description, effect: spec.effect,
    permissions, mode, errorCodes, kinds: spec.kinds ?? [], input: spec.input, output: spec.output,
  };
}

export function summarizeOperation(entry: OperationDescription): OperationSummary {
  const { id, version, description, effect, mode, permissions } = entry;
  return { id, version, description, effect, mode, permissions };
}

function operation<const Id extends string, const Version extends string, Input, Output>(
  id: Id, version: Version, description: string, effect: OperationDescription['effect'], required: string | [string, ...string[]],
  input: z.ZodType<Input>, output: z.ZodType<Output>, kinds: Kind[] = [], errors: Code[] = [],
) {
  return defineOperation({ id, version, description, effect, permissions: required, input, output, kinds, errors });
}

const object = z.strictObject;
const drafting: [string, ...string[]] = ['artifact:read', 'comment:read', 'delivery:read', 'draft:write'];
const scope = object({ projectId: text });
const review = scope.extend({ candidateId: text, digest: sha256 });
const discovery = scope.partial();
const fixed = scope.extend({ ref: artifactRef });
const update = scope.extend({ id: text, expectedRevision: revision });
const named = scope.extend({ name: text });
const displayImport = named.extend({ structure: artifactRef, file: text, sha256, method: text, pairs: z.array(pair) });
const imported = object({ ref: artifactRef, mapping: artifactRef });
const committed = object({ ref: artifactRef });
const unresolved: Code[] = ['UNRESOLVED_SELECTION', 'AMBIGUOUS_MAPPING'];
const jobRef = scope.extend({ jobId: text });
const status = z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']);
const job = object({
  jobId: text, status, processedBytes: z.int().nonnegative().optional(), totalBytes: z.int().nonnegative().optional(),
  receipt: receipt.optional(), errorCode: errorCode.optional(),
});
const cursor = z.int().nonnegative();
const event = object({
  sequence: cursor, projectId: text, operationId: text, receiptId: text.optional(),
  jobId: text.optional(), status: status.optional(),
});

export const operations = [
  operation('project.import', '1.0.0', 'Restore a verified offline project copy', 'import', ['project:import', 'project:create'],
    importInput, importOutput, kinds, ['LIMIT_EXCEEDED', 'UNSUPPORTED_FORMAT', 'CANCELLED']),
  operation('project.export', '1.0.0', 'Export a fixed project or selected revisions', 'export',
    ['project:read', 'project:export', 'artifact:read'], exportInput, exportOutput, kinds, ['CANCELLED']),
  operation('sequence.import', '1.0.0', 'Import supplied sequence display records', 'import', ['artifact:read', 'artifact:write'],
    displayImport, imported, ['sequence', 'mapping'], ['LIMIT_EXCEEDED']),
  operation('chemical.import', '1.0.0', 'Import supplied component display records', 'import', ['artifact:read', 'artifact:write'],
    displayImport, imported, ['chemical', 'mapping'], ['LIMIT_EXCEEDED']),
  operation('mapping.inspect', '1.0.0', 'Read explicit links for pinned endpoints', 'read', 'artifact:read',
    fixed.extend({ from: artifactRef.optional(), to: artifactRef.optional() }), mapping, ['mapping'], ['REVISION_CONFLICT']),
  operation('comparison.create', '1.0.0', 'Save supplied display correspondence and transform', 'commit', ['artifact:read', 'artifact:write'],
    named.extend(comparisonRecord.shape), committed, ['comparison'], ['UNRESOLVED_SELECTION']),
  operation('comparison.inspect', '1.0.0', 'Check display eligibility against fixed inputs', 'read', 'artifact:read',
    fixed.extend({ from: artifactRef.optional(), to: artifactRef.optional() }), comparison, ['comparison']),
  operation('result.import', '1.0.0', 'Store supplied result files with fixed provenance', 'import', ['artifact:read', 'artifact:write'],
    scope.extend({ manifest: resultManifest, uploadIds: z.array(text).min(1) }), committed, ['result'], ['LIMIT_EXCEEDED', 'UNSUPPORTED_FORMAT']),
  operation('result.inspect', '1.0.0', 'Read an existing table with field definitions and link status', 'read', 'artifact:read',
    fixed, result, ['result']),
  operation('evidence.attach', '1.0.0', 'Attach cited evidence to a fixed result row', 'commit', ['artifact:read', 'artifact:write'],
    scope.extend(evidenceInput.shape), committed, ['result', 'evidence'], unresolved),
  operation('evidence.list', '1.0.0', 'Read evidence for one pinned result or row', 'read', 'artifact:read',
    scope.extend({ result: artifactRef, rowId: text.optional() }), object({ entries: z.array(object({
      ref: artifactRef, authorId: text, createdAt: text, payload: evidence,
    })) }), ['result', 'evidence']),
  operation('operation.list', '1.0.0', 'List authorized operations', 'read', 'operation:read',
    discovery.extend({ detail: operationListDetail.optional() }),
    object({ operations: z.array(z.union([operationDescription, operationSummary])) })),
  operation('operation.describe', '1.0.0', 'Read a versioned operation schema', 'read', 'operation:read',
    discovery.extend({ id: text, version: text.optional() }), operationDescription),
  operation('workspace.inspect', '1.0.0', 'Inspect the current workspace', 'read', 'workspace:read',
    discovery.extend({ includeOperations: z.boolean().optional() }),
    object({ workspaceId: text, availableOperations: z.array(operationSummary).optional() })),
  operation('project.list', '1.0.0', 'List accessible projects', 'read', 'project:read',
    object({}), object({ projects: z.array(project) })),
  operation('project.create', '1.0.0', 'Create a project', 'workspace-admin', 'project:create',
    object({ name: text }), project),
  operation('project.inspect', '1.0.0', 'Inspect project metadata', 'read', 'project:read',
    scope.extend({ includeHistory: z.boolean().optional() }), projectInfo),
  operation('artifact.list', '1.0.0', 'List current artifact references', 'read', 'artifact:read',
    scope.extend({ kind: z.enum(kinds).optional() }), object({ refs: z.array(artifactRef) }), kinds),
  operation('artifact.get', '1.0.0', 'Read one fixed revision', 'read', 'artifact:read', fixed, artifact, kinds),
  operation('asset.read', '1.0.0', 'Read verified asset bytes', 'read', 'asset:read',
    scope.extend({ assetId: text }), object({ asset: assetRef, base64: z.base64() }), kinds, ['LIMIT_EXCEEDED']),
  operation('structure.import', '1.0.0', 'Import a staged structure', 'import', 'structure:import',
    named.extend({
      uploadId: text, format, modelId: text.optional(), assemblyId: text.optional(), operatorId: text.optional(),
      parserVersion: text.optional(), symmetryExpansion: text.optional(),
      source: text.optional(), license: text.optional(), redistribution: redistribution.optional(), attribution: text.optional(),
    }),
    object({ jobId: text }), ['structure'], ['UNSUPPORTED_FORMAT', 'UNSUPPORTED_ASSEMBLY', 'LIMIT_EXCEEDED', 'CANCELLED']),
  operation('structure.inspect', '1.0.0', 'Read indexed structure metadata', 'read', 'artifact:read', fixed, structure, ['structure']),
  operation('selection.resolve', '1.0.0', 'Resolve a set of source objects', 'read', 'artifact:read',
    scope.extend(selection.shape), selection, ['structure', 'selection'], unresolved),
  operation('selection.save', '1.0.0', 'Save an anchored selection', 'commit', ['artifact:read', 'artifact:write'],
    named.extend(selection.shape), committed, ['selection'], unresolved),
  operation('selection.get', '1.0.0', 'Read a saved selection', 'read', 'artifact:read', fixed, selection, ['selection']),
  operation('measurement.create', '1.0.0', 'Record a same-frame atom distance from fixed selections or anchors', 'derive', ['artifact:read', 'artifact:write'],
    named.extend(endpoints.shape), committed.extend(measurement.shape), ['measurement'], [...unresolved, 'FRAME_MISMATCH']),
  operation('annotation.create', '1.0.0', 'Create an anchored annotation', 'commit', ['artifact:read', 'artifact:write'],
    named.extend(annotation.shape), committed, ['annotation'], unresolved),
  operation('annotation.update', '1.0.0', 'Revise annotation text', 'commit', ['artifact:read', 'artifact:write'],
    update.extend({ text }), committed, ['annotation'], ['REVISION_CONFLICT']),
  operation('scene.create', '1.0.0', 'Save an initial scene', 'commit', ['artifact:read', 'artifact:write'],
    named.extend({ scene }), committed, ['scene']),
  operation('scene.save', '1.0.0', 'Revise a scene', 'commit', ['artifact:read', 'artifact:write'],
    update.extend({ scene }), committed, ['scene'], ['REVISION_CONFLICT']),
  operation('history.diff', '1.0.0', 'Compare fixed revisions', 'read', 'artifact:read',
    scope.extend({ from: artifactRef, to: artifactRef }),
    object({ from: artifactRef, to: artifactRef, changedPaths: z.array(text) }), kinds),
  operation('history.restore', '1.0.0', 'Restore an old revision as a new revision', 'commit', ['artifact:read', 'artifact:write'],
    fixed.extend({ expectedRevision: revision }), committed.extend({ restoredFrom: artifactRef }),
    ['annotation', 'scene'], ['REVISION_CONFLICT']),
  operation('job.get', '1.0.0', 'Read job state', 'read', 'job:read', jobRef, job),
  operation('job.cancel', '1.0.0', 'Request cancellation before commit', 'commit', ['job:read', 'job:cancel'], jobRef, job, [], ['CANCELLED']),
  operation('events.subscribe', '1.0.0', 'Resume events after a cursor', 'read', 'events:read',
    scope.extend({ after: cursor }), object({ events: z.array(event), cursor })),
  operation('scene.exportMVS', '1.0.0', 'Export the pinned local MVSJ document', 'export', ['artifact:read', 'asset:read'],
    fixed, object({ ref: artifactRef, asset: assetRef, mvsj: text, warnings: z.array(text) }), ['scene'], ['UNSUPPORTED_FORMAT']),
  operation('observation.bundle', '1.0.0', 'Read a bounded page of a fixed observation', 'read', ['project:read', 'artifact:read'],
    bundleInput, bundle, kinds, ['LIMIT_EXCEEDED', 'VIEWER_UNAVAILABLE']),
  operation('viewer.snapshot', '1.0.0', 'Capture an authorized viewer', 'read', ['project:read', 'artifact:read', 'viewer:snapshot'],
    snapshotInput, snapshot, ['scene'], ['LIMIT_EXCEEDED', 'VIEWER_UNAVAILABLE']),
  operation('comment.create', '1.0.0', 'Leave a project comment', 'comment-write', ['artifact:read', 'comment:write'],
    createComment, object({ comment }), ['structure'], unresolved),
  operation('comment.send', '1.0.0', 'Freeze a comment for delivery to the specified session', 'comment-write',
    ['artifact:read', 'comment:read', 'comment:write', 'comment:send'], sendComment,
    object({ comment, delivery }), ['structure'], unresolved),
  operation('comment.list', '1.0.0', 'Read comments and immutable delivery snapshots', 'read', ['artifact:read', 'comment:read'],
    listComments, object({ comments: z.array(comment), deliveries: z.array(delivery) }), ['structure']),
  operation('delivery.get', '1.0.0', 'Read one handoff', 'read', ['artifact:read', 'comment:read', 'delivery:read'],
    deliveryRef, object({ delivery, candidates: z.array(candidate).optional() })),
  operation('delivery.acknowledge', '1.0.0', 'Confirm receipt by the target session', 'comment-write',
    ['artifact:read', 'comment:read', 'delivery:acknowledge'], deliveryRef, object({ delivery }), [], ['REVISION_CONFLICT']),
  operation('delivery.cancel', '1.0.0', 'Cancel a pending handoff', 'comment-write',
    ['artifact:read', 'comment:read', 'delivery:cancel'], deliveryRef, object({ delivery }), [], ['REVISION_CONFLICT']),
  operation('comment.reply', '1.0.0', 'Reply to an acknowledged handoff', 'comment-write',
    ['artifact:read', 'comment:read', 'comment:reply'], reply, object({ comment }), ['structure'], ['REVISION_CONFLICT']),
  operation('draft.create', '1.0.0', 'Draft a scoped change', 'draft-write', drafting,
    createDraft, object({ draft }), ['annotation', 'scene']),
  operation('draft.apply', '1.0.0', 'Revise a draft or fork a submitted proposal', 'draft-write', drafting,
    applyDraft, object({ draft }), ['annotation', 'scene'], ['REVISION_CONFLICT']),
  operation('draft.submit', '1.0.0', 'Submit a verified immutable proposal', 'draft-write', [...drafting, 'draft:submit'],
    submitDraft, object({ candidate }), ['annotation', 'scene'], ['REVISION_CONFLICT']),
  operation('candidate.accept', '1.0.0', 'Accept a reviewed proposal', 'commit',
    ['candidate:review', 'candidate:read', 'artifact:read', 'artifact:write'], review, object({ decision }),
    ['annotation', 'scene'], ['REVISION_CONFLICT', 'CANDIDATE_ALREADY_DECIDED', 'UNRESOLVED_SELECTION']),
  operation('candidate.reject', '1.0.0', 'Retain the proposal and reason for rejection', 'commit',
    ['candidate:review', 'candidate:read', 'artifact:read'], review.extend({ reason: z.string().trim().min(1) }),
    object({ decision }), ['annotation', 'scene'], ['CANDIDATE_ALREADY_DECIDED']),
  operation('record.archive', '1.0.0', 'Archive one reviewed handoff with fixed observation evidence', 'commit',
    ['record:archive', 'artifact:write', 'artifact:read', 'candidate:read', 'comment:read', 'delivery:read', 'events:read'],
    named.extend({ candidateId: text, observationId: text, externalRunId: z.string().regex(/^[a-zA-Z0-9_.:-]{1,255}$/).optional() }),
    committed, ['research-record'], ['REVISION_CONFLICT']),
] as const;

export type OperationId = typeof operations[number]['id'];
export type OperationVersion<Id extends OperationId = OperationId> = Extract<typeof operations[number], { id: Id }>['version'];
type Definition<Id extends OperationId, Version extends OperationVersion<Id> = OperationVersion<Id>> =
  Extract<typeof operations[number], { id: Id; version: Version }>;
export type OperationInput<Id extends OperationId, Version extends OperationVersion<Id> = OperationVersion<Id>> =
  z.infer<Definition<Id, Version>['input']>;
export type OperationOutput<Id extends OperationId, Version extends OperationVersion<Id> = OperationVersion<Id>> =
  z.infer<Definition<Id, Version>['output']>;

export function listOperationVersions(id: string, source: readonly OperationContract<string, string, unknown, unknown>[] = operations): string[] {
  return source.filter(item => item.id === id).map(item => item.version);
}

export function defaultOperationVersion(
  id: string,
  source: readonly OperationContract<string, string, unknown, unknown>[] = operations,
): string | undefined {
  const versions = listOperationVersions(id, source);
  if (!versions.length) return undefined;
  return versions.includes('1.0.0') ? '1.0.0' : versions[0];
}

export function getOperation(
  id: string,
  version?: string,
  source: readonly OperationContract<string, string, unknown, unknown>[] = operations,
) {
  const target = version ?? defaultOperationVersion(id, source);
  const found = target === undefined ? undefined : source.find(item => item.id === id && item.version === target);
  if (!found) throw new Error('Unsupported operation ' + id + '@' + (version ?? 'default'));
  return found;
}
