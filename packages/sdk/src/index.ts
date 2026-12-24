import { getOperation, receipt, type OperationDescription, type OperationError, type OperationId, type OperationInput,
  type OperationListDetail, type OperationOutput, type OperationSummary, type Receipt } from '@open-ai4s/contracts';

export type {
  Artifact, ArtifactRef, OperationDescription, OperationId, OperationInput,
  OperationListDetail, OperationOutput, OperationSummary, Receipt,
} from '@open-ai4s/contracts';
export type Connection = { url: string; token: string; workspaceId: string; expiresAt: number };
export type Workspace = { workspace: string; discoveryDir?: string };
export interface ServiceHost {
  discoverService(options: Workspace): Promise<Connection | undefined>;
  startService(options: Workspace): Promise<Connection & { close(): Promise<void> }>;
}
export type Options = { version?: string; idempotencyKey?: string; background?: boolean };
export type ServiceEvent = OperationOutput<'events.subscribe'>['events'][number];
type Health = { version: string; protocol: { min: number; max: number } };
type Result<T> = { output: T; receipt: Receipt };
type Method<Id extends OperationId> = (input: OperationInput<Id>, options?: Options) => Promise<OperationOutput<Id>>;
type ListOperations = {
  (input: { projectId?: string; detail: 'summary' }): Promise<{ operations: OperationSummary[] }>;
  (input?: { projectId?: string; detail?: 'full' }): Promise<{ operations: OperationDescription[] }>;
  (input: OperationInput<'operation.list'>): Promise<OperationOutput<'operation.list'>>;
};

export class ServiceError extends Error {
  readonly code: OperationError['code'] | 'UNREACHABLE';
  readonly missing: string[];
  readonly conflict?: OperationError['conflict'];
  readonly decision?: OperationError['decision'];
  constructor(readonly status: number, error: Omit<OperationError, 'code'> & { code: ServiceError['code'] }) {
    super(error.message);
    this.code = error.code;
    this.missing = error.missing;
    this.conflict = error.conflict;
    this.decision = error.decision;
  }
}

async function checked(response: Response) {
  if (!response.ok) {
    const { error } = await response.json();
    throw new ServiceError(response.status, error);
  }
  return response;
}

export async function connect(connection: Connection, stop?: () => Promise<void>) {
  const { url, token, workspaceId } = connection;
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw new Error('Expected a local Core Service URL');
  const healthResponse = await fetch(url + '/v1/health', {
    redirect: 'error', signal: AbortSignal.timeout(5000),
  }).catch(() => {
    throw new ServiceError(0, { code: 'UNREACHABLE', message: 'Local service unavailable.', missing: [] });
  });
  const health: Health = await (await checked(healthResponse)).json();
  if (!(health.protocol?.min <= 1 && health.protocol.max >= 1)) {
    throw new ServiceError(426, { code: 'INVALID_INPUT', message: 'Protocol 1 required.', missing: ['protocol'] });
  }
  const lifetime = new AbortController();
  const headers = { authorization: 'Bearer ' + token, 'x-ai4s-workspace': workspaceId, 'x-ai4s-protocol': '1' };
  async function request(path: string, body?: string | Uint8Array<ArrayBuffer>) {
    lifetime.signal.throwIfAborted();
    const response = await fetch(url + '/v1/' + path, {
      method: body === undefined ? 'GET' : 'POST', signal: lifetime.signal, redirect: 'error', body,
      headers: { ...headers, 'content-type': typeof body === 'string' ? 'application/json' : 'application/octet-stream' },
    });
    return checked(response);
  }

  async function invokeDynamic(id: string, input: unknown, options: Options = {}): Promise<Result<unknown>> {
    const { version, idempotencyKey, background } = options;
    const payload = { input, ...(version !== undefined ? { version } : {}), idempotencyKey, background };
    const response = await request('operations/' + encodeURIComponent(id), JSON.stringify(payload));
    const result = await response.json();
    return { output: result.output, receipt: receipt.parse(result.receipt) };
  }
  async function invoke<Id extends OperationId>(id: Id, input: OperationInput<Id>, options?: Options): Promise<Result<OperationOutput<Id>>> {
    const result = await invokeDynamic(id, input, options);
    const contract = getOperation(id, options?.version ?? result.receipt.operationVersion);
    return { output: contract.output.parse(result.output) as OperationOutput<Id>, receipt: result.receipt };
  }
  async function call<Id extends OperationId>(id: Id, input: OperationInput<Id>, options?: Options): Promise<OperationOutput<Id>> {
    return (await invoke(id, input, options)).output;
  }
  function method<Id extends OperationId>(id: Id): Method<Id> {
    return (input, options) => call(id, input, options);
  }

  async function* subscribe({ projectId, after }: OperationInput<'events.subscribe'>): AsyncGenerator<ServiceEvent> {
    const query = new URLSearchParams({ projectId, after: String(after) });
    const response = await request('events?' + query);
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    try {
      while (!lifetime.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) return;
        buffer += value;
        const lines = buffer.split('\n');
        buffer = lines.pop()!;
        for (const line of lines) {
          if (lifetime.signal.aborted) return;
          if (!line.startsWith('data:')) continue;
          const event: ServiceEvent = JSON.parse(line.slice(5));
          if (event.projectId !== projectId || !(event.sequence > after)) throw new Error('Invalid event cursor or project');
          after = event.sequence;
          yield event;
        }
      }
    } catch (error) {
      if (!lifetime.signal.aborted) throw error;
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  }

  const listOperations = ((input: OperationInput<'operation.list'> = {}) =>
    call('operation.list', input)) as ListOperations;

  let closing: Promise<void> | undefined;
  return {
    health, workspaceId,
    workspace: {
      inspect: (input: OperationInput<'workspace.inspect'> = {}): Promise<OperationOutput<'workspace.inspect'>> =>
        call('workspace.inspect', input),
    },
    operations: { invoke, invokeDynamic, call, describe: method('operation.describe'), list: listOperations },
    projects: { create: method('project.create'), list: () => call('project.list', {}), inspect: method('project.inspect') },
    structures: { import: method('structure.import'), inspect: method('structure.inspect') },
    selections: { get: method('selection.get'), save: method('selection.save'), resolve: method('selection.resolve') },
    artifacts: { list: method('artifact.list'), get: method('artifact.get') },
    events: { subscribe, read: method('events.subscribe') },
    uploads: {
      async stage({ projectId, bytes }: { projectId: string; bytes: Uint8Array }): Promise<{ uploadId: string }> {
        return (await request('uploads?' + new URLSearchParams({ projectId }), new Uint8Array(bytes))).json();
      },
    },
    assets: {
      async read({ projectId, assetId }: OperationInput<'asset.read'>) {
        const response = await request('assets/' + encodeURIComponent(assetId) + '?' + new URLSearchParams({ projectId }));
        return new Uint8Array(await response.arrayBuffer());
      },
    },
    close() {
      lifetime.abort();
      closing ??= stop?.() ?? Promise.resolve();
      return closing;
    },
  };
}

export type Client = Awaited<ReturnType<typeof connect>>;

export async function connectWorkspace(options: Workspace, host: ServiceHost): Promise<Client> {
  async function discover() {
    const connection = await host.discoverService(options);
    if (!connection) return;
    try { return await connect(connection); }
    catch (error) {
      if (!(error instanceof ServiceError && error.code === 'UNREACHABLE')) throw error;
    }
  }
  const existing = await discover();
  if (existing) return existing;
  let service;
  try {
    service = await host.startService(options);
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'WORKSPACE_BUSY')) throw error;
    const concurrent = await discover();
    if (concurrent) return concurrent;
    throw new ServiceError(409, { code: 'WORKSPACE_BUSY', message: 'Mount the host interface or release the workspace and retry.', missing: [] });
  }
  try { return await connect(service, service.close); }
  catch (error) { await service.close(); throw error; }
}
