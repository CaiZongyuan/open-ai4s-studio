import { randomUUID } from 'node:crypto';
import {
  defaultOperationVersion, getOperation, summarizeOperation,
  type OperationDescription, type OperationId, type OperationInput, type OperationOutput, type Receipt,
} from '@open-ai4s/contracts';
import { authorize, requireIdentity, type CurrentIdentity, type Identity } from './access.js';
import { digest, fail } from './assets.js';
import type { openStore } from './store.js';
import { ingestion } from './ingest.js';
import { evidenceOperations } from './evidence.js';
import { resolveSelection } from './selection.js';
import { measure } from './measurement.js';
import { mappingOperations } from './mapping.js';
import { comparisonOperations } from './comparison.js';
import { comments } from './comments.js';
import { archive } from './archive.js';
import { proposals } from './proposals.js';
import { reviewer } from './decision.js';
import { observations } from './observation.js';
import { viewerBridge } from './viewer.js';
import { exportProject } from './export.js';
import { importProject } from './import.js';
import { diff, sceneSources } from './history.js';
import packageInfo from '../package.json' with { type: 'json' };

type Options = { version?: string; idempotencyKey?: string; background?: boolean; signal?: AbortSignal };
type Result<Output> = { output: Output; receipt: Receipt };
type Completion<Id, T> = Id extends 'structure.import' | 'project.export' | 'project.import' ? Promise<T>
  : Id extends 'observation.bundle' | 'viewer.snapshot' ? MaybeAsync<T> : T;
type MaybeAsync<T> = T | Promise<T>;
type Handled<T> = { output: T; receipt?: Receipt };
type Handler<Input = unknown, Output = unknown> = (input: Input, identity: Identity, options: Options) => MaybeAsync<Handled<Output>>;
type AnyHandler = (input: never, identity: Identity, options: Options) => MaybeAsync<Handled<unknown>>;
type Binding = {
  description: OperationDescription;
  parse(input: unknown): unknown;
  execute(input: unknown, identity: Identity, options: Options): MaybeAsync<Result<unknown>>;
};

// Bindings are private to the Core instance. The public API exposes only dispatch.
export function createRegistry(storage: ReturnType<typeof openStore>, currentIdentity?: CurrentIdentity) {
  const { store, workspaceId } = storage;
  const bindings = new Map<string, Binding>();
  const defaultVersions = new Map<string, string>();

  function bind<Id extends OperationId>(id: Id, handler: (
    input: OperationInput<Id>, identity: Identity, options: Options,
  ) => Completion<Id, Handled<OperationOutput<Id>>>): void;
  function bind<Id extends OperationId>(id: Id, version: string, handler: (
    input: OperationInput<Id>, identity: Identity, options: Options,
  ) => Completion<Id, Handled<OperationOutput<Id>>>): void;
  function bind(id: string, version: string, handler: Handler<unknown, unknown>): void;
  function bind(id: string, handler: Handler<unknown, unknown>): void;
  function bind(
    id: string,
    versionOrHandler: string | AnyHandler,
    maybeHandler?: AnyHandler,
  ) {
    const explicitVersion = typeof versionOrHandler === 'string' ? versionOrHandler : undefined;
    const handler = typeof versionOrHandler === 'string' ? maybeHandler : versionOrHandler;
    if (typeof handler !== 'function') throw new Error('Missing handler for operation ' + id);
    const resolved = explicitVersion ?? defaultOperationVersion(id);
    if (!resolved) throw new Error('Unsupported operation ' + id + '@default');
    const operationVersion: string = resolved;
    const key = id + '@' + operationVersion;
    if (bindings.has(key)) throw new Error('Duplicate operation ' + key);
    const { input, output, ...metadata } = getOperation(id, operationVersion);
    const description = {
      ...metadata, inputSchema: input.toJSONSchema(), outputSchema: output.toJSONSchema(),
    } as OperationDescription;
    if (!defaultVersions.has(id) || operationVersion === '1.0.0') {
      defaultVersions.set(id, operationVersion);
    }
    bindings.set(key, {
      description,
      parse(value) {
        const parsed = input.safeParse(value);
        if (!parsed.success) {
          const missing = parsed.error.issues.flatMap(issue => issue.code === 'unrecognized_keys'
            ? issue.keys.map(key => [...issue.path, key].join('.')) : [issue.path.join('.')]).filter(Boolean);
          if (id === 'structure.import' && missing.includes('format')) {
            fail('UNSUPPORTED_FORMAT', 'Choose mmCIF or PDB.', ['format']);
          }
          fail('INVALID_INPUT', 'Check input against the operation schema.', missing);
        }
        return parsed.data;
      },
      execute(value, identity, options) {
        const resolvedOptions = { ...options, version: operationVersion };
        const result = (handler as Handler<unknown, unknown>)(value, identity, resolvedOptions);
        function finish(response: Handled<unknown>): Result<unknown> {
          const checked = output.parse(response.output);
          const receipt: Receipt = response.receipt ?? {
            receiptId: randomUUID(), operationId: id, operationVersion,
            requestDigest: digest(JSON.stringify(value)), resultRefs: [], warnings: [],
          };
          return { output: checked, receipt };
        }
        return result instanceof Promise ? result.then(finish) : finish(result);
      },
    });
  }

  function allowed(identity: Identity, description: OperationDescription, projectId?: string) {
    const { id, permissions } = description;
    if (id.startsWith('candidate.') && !reviewer(identity)) return false;
    const scope = ['workspace.inspect', 'project.list', 'project.create', 'project.import'].includes(id) ? undefined : projectId;
    if (permissions.every(permission => identity.can(permission, scope) === true)) return true;
    // An actor may be allowed to list only individual projects.
    return id === 'project.list' && store.listProjects().length > 0;
  }

  function invoke<Id extends OperationId>(id: Id, input: OperationInput<Id>, options?: Options): Completion<Id, Result<OperationOutput<Id>>>;
  function invoke(id: string, input: unknown, options?: Options): MaybeAsync<Result<unknown>>;
  function invoke(id: string, input: unknown, options: Options = {}): MaybeAsync<Result<unknown>> {
    const identity = requireIdentity(currentIdentity);
    const targetVersion = options.version ?? defaultVersions.get(id);
    const binding = targetVersion === undefined ? undefined : bindings.get(id + '@' + targetVersion);
    if (!binding) fail('NOT_FOUND', 'Unknown operation or version.');
    const parsed = binding.parse(input) as { projectId?: string };
    if (!allowed(identity, binding.description, parsed.projectId)) {
      fail('PERMISSION_DENIED', 'Operation unavailable for the current identity.');
    }
    return binding.execute(parsed, identity, options);
  }

  function call<Id extends OperationId>(id: Id, input: OperationInput<Id>, options?: Options): Completion<Id, OperationOutput<Id>>;
  function call(id: string, input: unknown, options?: Options): MaybeAsync<unknown>;
  function call(id: string, input: unknown, options?: Options): MaybeAsync<unknown> {
    const result = invoke(id, input, options);
    return result instanceof Promise ? result.then(item => item.output) : result.output;
  }

  function discover(identity: Identity, projectId?: string) {
    if (projectId !== undefined) store.inspectProject({ projectId });
    return Array.from(bindings.values(), item => item.description)
      .filter(description => allowed(identity, description, projectId));
  }

  bind('operation.list', ({ projectId, detail }, identity) => {
    const entries = discover(identity, projectId);
    return { output: { operations: detail === 'summary' ? entries.map(summarizeOperation) : entries } };
  });
  bind('operation.describe', ({ projectId, id, version }, identity) => {
    const targetVersion = version ?? defaultVersions.get(id);
    const output = targetVersion === undefined ? undefined
      : discover(identity, projectId).find(item => item.id === id && item.version === targetVersion);
    if (!output) fail('NOT_FOUND', 'Unknown or unavailable operation.');
    return { output };
  });
  bind('workspace.inspect', ({ projectId, includeOperations }, identity) => {
    if (!includeOperations) {
      if (projectId !== undefined) {
        fail('INVALID_INPUT', 'Set includeOperations to scope workspace discovery to a project.', ['projectId']);
      }
      return { output: { workspaceId } };
    }
    authorize(identity, 'operation:read', projectId);
    return { output: { workspaceId, availableOperations: discover(identity, projectId).map(summarizeOperation) } };
  });
  bind('project.list', () => ({ output: { projects: store.listProjects() } }));
  bind('project.inspect', input => ({ output: store.inspectProject(input) }));
  bind('project.create', ({ name }, { actorId }, { idempotencyKey, version }) => {
    if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) fail('INVALID_INPUT', 'Provide an idempotency key.');
    const projectId = digest(JSON.stringify([workspaceId, actorId, idempotencyKey]));
    const receipt = store.createProject({ projectId, actorId, idempotencyKey }, name, version);
    return { output: { projectId, name }, receipt };
  });
  bind('events.subscribe', input => ({ output: store.readEvents(input) }));
  bind('job.get', input => ({ output: storage.jobs.get(input) }));
  bind('job.cancel', (input, _identity, options) => storage.jobs.cancel(input, options.idempotencyKey, options.version));

  const ingest = ingestion(storage, currentIdentity);
  bind('project.import', (input, identity, options) => importProject(storage, input, identity, options));
  bind('project.export', async (input, identity, options) => ({
    output: await exportProject(storage, ingest.get, input, identity, currentIdentity, options.signal),
  }));
  bind('result.import', ingest.importResult);
  const evidence = evidenceOperations(storage, packageInfo.version);
  bind('evidence.attach', evidence.attach);
  bind('evidence.list', (input, identity) => ({ output: evidence.list(input, identity) }));
  bind('result.inspect', input => {
    const doc = ingest.get(input);
    if (doc.kind !== 'result') fail('INVALID_INPUT', 'Choose a result revision.', ['ref']);
    return { output: doc.payload };
  });
  const mappings = mappingOperations(storage);
  bind('sequence.import', mappings.importer('sequence'));
  bind('chemical.import', mappings.importer('chemical'));
  bind('mapping.inspect', input => ({ output: mappings.inspect(input) }));
  const comparison = comparisonOperations(storage, packageInfo.version);
  bind('comparison.create', comparison.create);
  bind('comparison.inspect', input => ({ output: comparison.inspect(input) }));
  bind('artifact.list', ({ projectId, kind }) => ({ output: { refs: store.listArtifacts(projectId, true, kind) } }));
  bind('artifact.get', input => ({ output: ingest.get(input) }));
  bind('asset.read', input => ({ output: ingest.read(input) }));
  bind('structure.import', ingest.importStructure);
  bind('structure.inspect', input => {
    const document = ingest.get(input);
    if (document.kind !== 'structure') fail('INVALID_INPUT', 'Choose a structure revision.', ['ref']);
    return { output: document.payload };
  });
  bind('selection.resolve', input => ({ output: resolveSelection(storage, input) }));
  bind('selection.save', (input, { actorId }, { idempotencyKey, version }) => {
    if (!idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    const payload = resolveSelection(storage, input);
    const receipt = storage.saveDerived({ projectId: input.projectId, actorId, idempotencyKey }, input.name, {
      kind: 'selection', payload, sources: [payload.anchor.instance.structure], engineVersion: payload.anchor.parserVersion,
    }, version);
    return { output: { ref: receipt.resultRefs[0] }, receipt };
  });
  bind('selection.get', input => {
    const document = ingest.get(input);
    if (document.kind !== 'selection') fail('INVALID_INPUT', 'Choose a saved selection.', ['ref']);
    return { output: document.payload };
  });

  bind('measurement.create', (input, { actorId }, { idempotencyKey, version }) => {
    if (!idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    const measurement = measure(storage, input);
    const receipt = storage.saveDerived({ projectId: input.projectId, actorId, idempotencyKey }, input.name, {
      kind: 'measurement', ...measurement, engineVersion: packageInfo.version,
    }, version);
    return { output: { ref: receipt.resultRefs[0], ...measurement.payload }, receipt };
  });

  bind('annotation.create', (input, { actorId }, { idempotencyKey, version }) => {
    if (!idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    const { anchor } = resolveSelection(storage, input);
    const receipt = storage.saveDerived({ projectId: input.projectId, actorId, idempotencyKey }, input.name, {
      kind: 'annotation', payload: { anchor, text: input.text, label: input.label },
      sources: [anchor.instance.structure], engineVersion: packageInfo.version,
    }, version);
    return { output: { ref: receipt.resultRefs[0] }, receipt };
  });
  bind('annotation.update', (input, { actorId }, { idempotencyKey, version }) => {
    if (!idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    const context = { projectId: input.projectId, actorId, idempotencyKey };
    const receipt = storage.revise(context, { operationId: 'annotation.update', input }, packageInfo.version, version);
    return { output: { ref: receipt.resultRefs[0] }, receipt };
  });

  bind('scene.create', (input, { actorId }, { idempotencyKey, version }) => {
    if (!idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    const sources = sceneSources(ingest.get, input.projectId, input.scene);
    const receipt = storage.saveDerived({ projectId: input.projectId, actorId, idempotencyKey }, input.name, {
      kind: 'scene', payload: input.scene, sources, engineVersion: packageInfo.version,
    }, version);
    return { output: { ref: receipt.resultRefs[0] }, receipt };
  });
  bind('scene.save', (input, { actorId }, { idempotencyKey, version }) => {
    if (!idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    const sources = sceneSources(ingest.get, input.projectId, input.scene);
    const context = { projectId: input.projectId, actorId, idempotencyKey };
    const receipt = storage.revise(context, { operationId: 'scene.save', input, sources }, packageInfo.version, version);
    return { output: { ref: receipt.resultRefs[0] }, receipt };
  });
  bind('history.diff', input => ({ output: diff(ingest.get, input) }));
  bind('history.restore', (input, { actorId }, { idempotencyKey, version }) => {
    if (!idempotencyKey) fail('INVALID_INPUT', 'Provide an idempotency key.', ['idempotencyKey']);
    const source = ingest.get(input);
    if (source.kind === 'scene') sceneSources(ingest.get, input.projectId, source.payload);
    else if (source.kind === 'annotation') resolveSelection(storage, { projectId: input.projectId, anchor: source.payload.anchor });
    else fail('INVALID_INPUT', 'Choose a scene or annotation.', ['ref']);
    const context = { projectId: input.projectId, actorId, idempotencyKey };
    const receipt = storage.revise(context, { operationId: 'history.restore', input, source }, packageInfo.version, version);
    return { output: { ref: receipt.resultRefs[0], restoredFrom: input.ref }, receipt };
  });

  const discussion = comments(storage);
  bind('comment.create', (input, identity, options) => discussion.create(input, identity, options.idempotencyKey ?? '', options.version));
  bind('comment.send', (input, identity, options) => {
    const result = discussion.send(input, identity, options.idempotencyKey ?? '', options.version);
    storage.deliveries.wake(input.projectId, result.output.delivery);
    return result;
  });
  bind('comment.list', (input, identity) => ({ output: discussion.list(input, identity) }));
  const drafts = proposals(storage);
  function validate(candidate: OperationOutput<'draft.submit'>['candidate']) {
    const { projectId, baseline, anchor } = candidate;
    resolveSelection(storage, { projectId, anchor });
    for (const ref of candidate.references) ingest.get({ projectId, ref });
    const target = ingest.get({ projectId, ref: baseline });
    if (target.kind === 'scene') sceneSources(ingest.get, projectId, target.payload);
  }
  bind('candidate.accept', (input, identity, options) =>
    storage.decide(input, identity, options.idempotencyKey ?? '', packageInfo.version, validate, options.version));
  bind('candidate.reject', (input, identity, options) =>
    storage.decide(input, identity, options.idempotencyKey ?? '', packageInfo.version, validate, options.version));
  bind('draft.create', (input, identity, options) => drafts.write(input, identity, options.idempotencyKey ?? '', options.version));
  bind('draft.apply', (input, identity, options) => drafts.write(input, identity, options.idempotencyKey ?? '', options.version));
  bind('draft.submit', (input, identity, options) => drafts.submit(input, identity, options.idempotencyKey ?? '', options.version));
  bind('delivery.get', (input, identity) => {
    const output = storage.deliveries.get(input, identity);
    if (identity.can('candidate:read', input.projectId) !== true) return { output };
    const candidates = storage.drafts.list(input.projectId, input.deliveryId)
      .filter(item => item.references.every(ref => identity.can('artifact:read', input.projectId, ref) === true));
    return { output: { ...output, candidates } };
  });
  bind('delivery.acknowledge', (input, identity, options) =>
    storage.deliveries.change(input, identity, options.idempotencyKey ?? '', 'acknowledge', options.version));
  bind('delivery.cancel', (input, identity, options) =>
    storage.deliveries.change(input, identity, options.idempotencyKey ?? '', 'cancel', options.version));
  bind('comment.reply', (input, identity, options) =>
    storage.deliveries.reply(input, identity, options.idempotencyKey ?? '', options.version));

  bind('scene.exportMVS', ({ projectId, ref }) => {
    const scene = ingest.get({ projectId, ref });
    if (scene.kind !== 'scene' || !scene.payload.mvs || !scene.assets.length) {
      fail('UNSUPPORTED_FORMAT', 'Choose a scene with a supported MVS document.', ['scene.mvs']);
    }
    const { asset, bytes } = storage.readAssetRecord(projectId, scene.assets[0].assetId);
    const mvsUrl = scene.payload.mvs.root.children[0].params.url;
    const warnings = [
      `Keep ${mvsUrl} alongside the MVSJ.`,
      'Studio layout, visibility and selection references stay in Core.',
    ];
    return { output: { ref, asset, mvsj: new TextDecoder().decode(bytes), warnings } };
  });

  const bridge = viewerBridge(storage, currentIdentity);
  const observation = observations(
    projectId => store.listArtifacts(projectId, true),
    ingest.get,
    id => defaultVersions.get(id) ?? defaultOperationVersion(id) ?? '1.0.0',
    bridge,
    currentIdentity,
  );
  bind('record.archive', (input, identity, options) =>
    archive(storage, observation.recorded, input, identity, options.idempotencyKey ?? '', options.version));
  bind('observation.bundle', (input, identity) => {
    store.inspectProject(input);
    const result = observation.bundle(input, identity);
    return result instanceof Promise ? result.then(output => ({ output })) : { output: result };
  });
  bind('viewer.snapshot', (input, identity) => {
    store.inspectProject(input);
    return bridge.snapshot(input, identity.actorId, bridge.generation(input.viewerId)).then(output => ({ output }));
  });

  return {
    bind, operations: { invoke, call }, stage: ingest.stage,
    attachViewer: bridge.attach,
    clear() {
      bridge.clear();
      ingest.clear();
      observation.clear();
      storage.deliveries.clear();
    },
  };
}
