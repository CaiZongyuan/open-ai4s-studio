import { z } from 'zod';
import { exportInput, exportOutput, importInput, importOutput, projectInfo } from './project.js';
import { createDraft, applyDraft, submitDraft, draft, candidate } from './proposals.js';
import { comment, delivery, createComment, sendComment, listComments, deliveryRef, reply } from './comments.js';
import { bundle, bundleInput, snapshot, snapshotInput } from './observation.js';
import {
  annotation, artifact, artifactRef, assetRef, endpoints, errorCode, format, kinds, measurement,
  project, receipt, revision, scene, selection, structure, text, mapping, pair, sha256,
  comparisonRecord, comparison, decision, resultManifest, result, evidence, evidenceInput,
  type Artifact, type OperationError,
} from './schemas.js';

const effect = z.enum(['read', 'import', 'derive', 'draft-write', 'comment-write', 'commit', 'export', 'workspace-admin']);
const summary = z.strictObject({
  id: text, version: text, description: text, effect, mode: z.enum(['sync', 'job']),
  permissions: z.array(text).min(1), errorCodes: z.array(errorCode), kinds: z.array(z.enum(kinds)),
});
const schema = z.record(text, z.json());
const description = summary.extend({ inputSchema: schema, outputSchema: schema });
export type OperationDescription = z.infer<typeof description>;

type Kind = Artifact['kind'];
type Code = OperationError['code'];
function operation<const Id extends string, Input, Output>(
  id: Id, description: string, effect: OperationDescription['effect'], required: string | [string, ...string[]],
  input: z.ZodType<Input>, output: z.ZodType<Output>, kinds: Kind[] = [], errors: Code[] = [],
) {
  const errorCodes: Code[] = ['INVALID_INPUT', 'NOT_FOUND', 'PERMISSION_DENIED', ...errors];
  const mode: OperationDescription['mode'] = id === 'structure.import' ? 'job' : 'sync';
  const permissions = typeof required === 'string' ? [required] : required;
  return { id, version: '1.0.0' as const, description, effect, permissions, mode, errorCodes, kinds, input, output };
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
  operation('project.import', 'Restore a verified offline project copy', 'import', ['project:import', 'project:create'],
    importInput, importOutput, kinds, ['LIMIT_EXCEEDED', 'UNSUPPORTED_FORMAT', 'CANCELLED']),
  operation('project.export', 'Export a fixed project or selected revisions', 'export',
    ['project:read', 'project:export', 'artifact:read'], exportInput, exportOutput, kinds, ['CANCELLED']),
  operation('sequence.import', 'Import supplied sequence display records', 'import', ['artifact:read', 'artifact:write'],
    displayImport, imported, ['sequence', 'mapping'], ['LIMIT_EXCEEDED']),
  operation('chemical.import', 'Import supplied component display records', 'import', ['artifact:read', 'artifact:write'],
    displayImport, imported, ['chemical', 'mapping'], ['LIMIT_EXCEEDED']),
  operation('mapping.inspect', 'Read explicit links for pinned endpoints', 'read', 'artifact:read',
    fixed.extend({ from: artifactRef.optional(), to: artifactRef.optional() }), mapping, ['mapping'], ['REVISION_CONFLICT']),
  operation('comparison.create', 'Save supplied display correspondence and transform', 'commit', ['artifact:read', 'artifact:write'],
    named.extend(comparisonRecord.shape), committed, ['comparison'], ['UNRESOLVED_SELECTION']),
  operation('comparison.inspect', 'Check display eligibility against fixed inputs', 'read', 'artifact:read',
    fixed.extend({ from: artifactRef.optional(), to: artifactRef.optional() }), comparison, ['comparison']),
  operation('result.import', 'Store supplied result files with fixed provenance', 'import', ['artifact:read', 'artifact:write'],
    scope.extend({ manifest: resultManifest, uploadIds: z.array(text).min(1) }), committed, ['result'], ['LIMIT_EXCEEDED', 'UNSUPPORTED_FORMAT']),
  operation('result.inspect', 'Read an existing table with field definitions and link status', 'read', 'artifact:read',
    fixed, result, ['result']),
  operation('evidence.attach', 'Attach cited evidence to a fixed result row', 'commit', ['artifact:read', 'artifact:write'],
    scope.extend(evidenceInput.shape), committed, ['result', 'evidence'], unresolved),
  operation('evidence.list', 'Read evidence for one pinned result or row', 'read', 'artifact:read',
    scope.extend({ result: artifactRef, rowId: text.optional() }), object({ entries: z.array(object({
      ref: artifactRef, authorId: text, createdAt: text, payload: evidence,
    })) }), ['result', 'evidence']),
  operation('operation.list', 'List authorized operations', 'read', 'operation:read',
    discovery, object({ operations: z.array(description) })),
  operation('operation.describe', 'Read a versioned operation schema', 'read', 'operation:read',
    discovery.extend({ id: text, version: text }), description),
  operation('workspace.inspect', 'Inspect the current workspace', 'read', 'workspace:read',
    object({}), object({ workspaceId: text })),
  operation('project.list', 'List accessible projects', 'read', 'project:read',
    object({}), object({ projects: z.array(project) })),
  operation('project.create', 'Create a project', 'workspace-admin', 'project:create',
    object({ name: text }), project),
  operation('project.inspect', 'Inspect project metadata', 'read', 'project:read',
    scope.extend({ includeHistory: z.boolean().optional() }), projectInfo),
  operation('artifact.list', 'List current artifact references', 'read', 'artifact:read',
    scope.extend({ kind: z.enum(kinds).optional() }), object({ refs: z.array(artifactRef) }), kinds),
  operation('artifact.get', 'Read one fixed revision', 'read', 'artifact:read', fixed, artifact, kinds),
  operation('asset.read', 'Read verified asset bytes', 'read', 'asset:read',
    scope.extend({ assetId: text }), object({ asset: assetRef, base64: z.base64() }), kinds, ['LIMIT_EXCEEDED']),
  operation('structure.import', 'Import a staged structure', 'import', 'structure:import',
    named.extend({ uploadId: text, format, assemblyId: text.optional(), operatorId: text.optional() }),
    object({ jobId: text }), ['structure'], ['UNSUPPORTED_FORMAT', 'UNSUPPORTED_ASSEMBLY', 'LIMIT_EXCEEDED', 'CANCELLED']),
  operation('structure.inspect', 'Read indexed structure metadata', 'read', 'artifact:read', fixed, structure, ['structure']),
  operation('selection.resolve', 'Resolve a set of source objects', 'read', 'artifact:read',
    scope.extend(selection.shape), selection, ['structure', 'selection'], unresolved),
  operation('selection.save', 'Save an anchored selection', 'commit', ['artifact:read', 'artifact:write'],
    named.extend(selection.shape), committed, ['selection'], unresolved),
  operation('selection.get', 'Read a saved selection', 'read', 'artifact:read', fixed, selection, ['selection']),
  operation('measurement.create', 'Record a same-frame atom distance from fixed selections or anchors', 'derive', ['artifact:read', 'artifact:write'],
    named.extend(endpoints.shape), committed.extend(measurement.shape), ['measurement'], [...unresolved, 'FRAME_MISMATCH']),
  operation('annotation.create', 'Create an anchored annotation', 'commit', ['artifact:read', 'artifact:write'],
    named.extend(annotation.shape), committed, ['annotation'], unresolved),
  operation('annotation.update', 'Revise annotation text', 'commit', ['artifact:read', 'artifact:write'],
    update.extend({ text }), committed, ['annotation'], ['REVISION_CONFLICT']),
  operation('scene.create', 'Save an initial scene', 'commit', ['artifact:read', 'artifact:write'],
    named.extend({ scene }), committed, ['scene']),
  operation('scene.save', 'Revise a scene', 'commit', ['artifact:read', 'artifact:write'],
    update.extend({ scene }), committed, ['scene'], ['REVISION_CONFLICT']),
  operation('history.diff', 'Compare fixed revisions', 'read', 'artifact:read',
    scope.extend({ from: artifactRef, to: artifactRef }),
    object({ from: artifactRef, to: artifactRef, changedPaths: z.array(text) }), kinds),
  operation('history.restore', 'Restore an old revision as a new revision', 'commit', ['artifact:read', 'artifact:write'],
    fixed.extend({ expectedRevision: revision }), committed.extend({ restoredFrom: artifactRef }),
    ['annotation', 'scene'], ['REVISION_CONFLICT']),
  operation('job.get', 'Read job state', 'read', 'job:read', jobRef, job),
  operation('job.cancel', 'Request cancellation before commit', 'commit', ['job:read', 'job:cancel'], jobRef, job, [], ['CANCELLED']),
  operation('events.subscribe', 'Resume events after a cursor', 'read', 'events:read',
    scope.extend({ after: cursor }), object({ events: z.array(event), cursor })),
  operation('scene.exportMVS', 'Export the pinned local MVSJ document', 'export', ['artifact:read', 'asset:read'],
    fixed, object({ ref: artifactRef, asset: assetRef, mvsj: text, warnings: z.array(text) }), ['scene'], ['UNSUPPORTED_FORMAT']),
  operation('observation.bundle', 'Read a bounded page of a fixed observation', 'read', ['project:read', 'artifact:read'],
    bundleInput, bundle, kinds, ['LIMIT_EXCEEDED', 'VIEWER_UNAVAILABLE']),
  operation('viewer.snapshot', 'Capture an authorized viewer', 'read', ['project:read', 'artifact:read', 'viewer:snapshot'],
    snapshotInput, snapshot, ['scene'], ['LIMIT_EXCEEDED', 'VIEWER_UNAVAILABLE']),
  operation('comment.create', 'Leave a project comment', 'comment-write', ['artifact:read', 'comment:write'],
    createComment, object({ comment }), ['structure'], unresolved),
  operation('comment.send', 'Freeze a comment for delivery to the specified session', 'comment-write',
    ['artifact:read', 'comment:read', 'comment:write', 'comment:send'], sendComment,
    object({ comment, delivery }), ['structure'], unresolved),
  operation('comment.list', 'Read comments and immutable delivery snapshots', 'read', ['artifact:read', 'comment:read'],
    listComments, object({ comments: z.array(comment), deliveries: z.array(delivery) }), ['structure']),
  operation('delivery.get', 'Read one handoff', 'read', ['artifact:read', 'comment:read', 'delivery:read'],
    deliveryRef, object({ delivery, candidates: z.array(candidate).optional() })),
  operation('delivery.acknowledge', 'Confirm receipt by the target session', 'comment-write',
    ['artifact:read', 'comment:read', 'delivery:acknowledge'], deliveryRef, object({ delivery }), [], ['REVISION_CONFLICT']),
  operation('delivery.cancel', 'Cancel a pending handoff', 'comment-write',
    ['artifact:read', 'comment:read', 'delivery:cancel'], deliveryRef, object({ delivery }), [], ['REVISION_CONFLICT']),
  operation('comment.reply', 'Reply to an acknowledged handoff', 'comment-write',
    ['artifact:read', 'comment:read', 'comment:reply'], reply, object({ comment }), ['structure'], ['REVISION_CONFLICT']),
  operation('draft.create', 'Draft a scoped change', 'draft-write', drafting,
    createDraft, object({ draft }), ['annotation', 'scene']),
  operation('draft.apply', 'Revise a draft or fork a submitted proposal', 'draft-write', drafting,
    applyDraft, object({ draft }), ['annotation', 'scene'], ['REVISION_CONFLICT']),
  operation('draft.submit', 'Submit a verified immutable proposal', 'draft-write', [...drafting, 'draft:submit'],
    submitDraft, object({ candidate }), ['annotation', 'scene'], ['REVISION_CONFLICT']),
  operation('candidate.accept', 'Accept a reviewed proposal', 'commit',
    ['candidate:review', 'candidate:read', 'artifact:read', 'artifact:write'], review, object({ decision }),
    ['annotation', 'scene'], ['REVISION_CONFLICT', 'CANDIDATE_ALREADY_DECIDED', 'UNRESOLVED_SELECTION']),
  operation('candidate.reject', 'Retain the proposal and reason for rejection', 'commit',
    ['candidate:review', 'candidate:read', 'artifact:read'], review.extend({ reason: z.string().trim().min(1) }),
    object({ decision }), ['annotation', 'scene'], ['CANDIDATE_ALREADY_DECIDED']),
  operation('record.archive', 'Archive one reviewed handoff with fixed observation evidence', 'commit',
    ['record:archive', 'artifact:write', 'artifact:read', 'candidate:read', 'comment:read', 'delivery:read', 'events:read'],
    named.extend({ candidateId: text, observationId: text, externalRunId: z.string().regex(/^[a-zA-Z0-9_.:-]{1,255}$/).optional() }),
    committed, ['research-record'], ['REVISION_CONFLICT']),
] as const;

export type OperationId = typeof operations[number]['id'];
type Definition<Id> = Extract<typeof operations[number], { id: Id }>;
export type OperationInput<Id extends OperationId> = z.infer<Definition<Id>['input']>;
export type OperationOutput<Id extends OperationId> = z.infer<Definition<Id>['output']>;

export function getOperation(id: string, version: string) {
  const operation = operations.find(item => item.id === id && item.version === version);
  if (!operation) throw new Error('Unsupported operation ' + id + '@' + version);
  return operation;
}
