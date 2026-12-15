import { randomUUID } from 'node:crypto';
import {
  getOperation, type OperationDescription, type OperationId, type OperationInput,
  type OperationOutput, type Receipt,
} from '@open-ai4s/contracts';
import { requireIdentity, type CurrentIdentity, type Identity } from './access.js';
import { digest, fail } from './assets.js';
import type { openStore } from './store.js';

type Options = { version?: string; idempotencyKey?: string };
type Result<Output> = { output: Output; receipt: Receipt };
type Binding = {
  description: OperationDescription;
  parse(input: unknown): unknown;
  execute(input: unknown, identity: Identity, options: Options): Result<unknown>;
};

// Bindings are private to the Core instance. The public API exposes only dispatch.
export function createRegistry(storage: ReturnType<typeof openStore>, currentIdentity?: CurrentIdentity) {
  const { store, workspaceId } = storage;
  const bindings = new Map<string, Binding>();
  const version = '1.0.0';

  function bind<Id extends OperationId>(id: Id, handler: (
    input: OperationInput<Id>, identity: Identity, options: Options,
  ) => { output: OperationOutput<Id>; receipt?: Receipt }) {
    const key = id + '@' + version;
    if (bindings.has(key)) throw new Error('Duplicate operation ' + key);
    const { input, output, ...metadata } = getOperation(id, version);
    const description = {
      ...metadata, inputSchema: input.toJSONSchema(), outputSchema: output.toJSONSchema(),
    } as OperationDescription;
    bindings.set(key, {
      description,
      parse(value) {
        const parsed = input.safeParse(value);
        if (!parsed.success) fail('INVALID_INPUT', 'Check input against the operation schema.');
        return parsed.data;
      },
      execute(value, identity, options) {
        const result = handler(value as OperationInput<Id>, identity, options);
        const checked = output.parse(result.output);
        const receipt = result.receipt ?? {
          receiptId: randomUUID(), operationId: id, operationVersion: version,
          requestDigest: digest(JSON.stringify(value)), resultRefs: [], warnings: [],
        };
        return { output: checked, receipt };
      },
    });
  }

  function allowed(identity: Identity, description: OperationDescription, projectId?: string) {
    const { id, permissions } = description;
    const scope = ['workspace.inspect', 'project.list', 'project.create'].includes(id) ? undefined : projectId;
    if (permissions.every(permission => identity.can(permission, scope) === true)) return true;
    // An actor may be allowed to list only individual projects.
    return id === 'project.list' && store.listProjects().length > 0;
  }

  function invoke<Id extends OperationId>(id: Id, input: OperationInput<Id>, options: Options = {}): Result<OperationOutput<Id>> {
    const identity = requireIdentity(currentIdentity);
    if (options.version !== undefined && options.version !== version) fail('NOT_FOUND', 'Unknown operation version.');
    const binding = bindings.get(id + '@' + version);
    if (!binding) fail('NOT_FOUND', 'Unknown operation or version.');
    const parsed = binding.parse(input) as { projectId?: string };
    if (!allowed(identity, binding.description, parsed.projectId)) {
      fail('PERMISSION_DENIED', 'Operation unavailable for the current identity.');
    }
    return binding.execute(parsed, identity, options) as Result<OperationOutput<Id>>;
  }

  function call<Id extends OperationId>(id: Id, input: OperationInput<Id>, options?: Options): OperationOutput<Id> {
    return invoke(id, input, options).output;
  }

  function discover(identity: Identity, projectId?: string) {
    if (projectId !== undefined) store.inspectProject({ projectId });
    return Array.from(bindings.values(), item => item.description)
      .filter(description => allowed(identity, description, projectId));
  }

  bind('operation.list', ({ projectId }, identity) => ({ output: { operations: discover(identity, projectId) } }));
  bind('operation.describe', ({ projectId, id, version }, identity) => {
    const output = discover(identity, projectId).find(item => item.id === id && item.version === version);
    if (!output) fail('NOT_FOUND', 'Unknown or unavailable operation.');
    return { output };
  });
  bind('workspace.inspect', () => ({ output: { workspaceId } }));
  bind('project.list', () => ({ output: { projects: store.listProjects() } }));
  bind('project.inspect', input => ({ output: store.inspectProject(input) }));
  bind('project.create', ({ name }, { actorId }, { idempotencyKey }) => {
    if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) fail('INVALID_INPUT', 'Provide an idempotency key.');
    const projectId = digest(JSON.stringify([workspaceId, actorId, idempotencyKey]));
    const receipt = store.createProject({ projectId, actorId, idempotencyKey }, name);
    return { output: { projectId, name }, receipt };
  });
  bind('events.subscribe', input => ({ output: store.readEvents(input) }));

  return { bind, operations: { invoke, call } };
}
