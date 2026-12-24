import { mkdir, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from './store.js';
import { createRegistry } from './registry.js';
import type { OperationDescription, OperationInput, OperationOutput, OperationSummary } from '@open-ai4s/contracts';
import { requireIdentity, type CurrentIdentity } from './access.js';
export type { CurrentIdentity, DeliveryAdapter, Identity, ViewerGrant } from './access.js';

type ListOperations = {
  (input: { projectId?: string; detail: 'summary' }): { operations: OperationSummary[] };
  (input?: { projectId?: string; detail?: 'full' }): { operations: OperationDescription[] };
  (input: OperationInput<'operation.list'>): OperationOutput<'operation.list'>;
};

export async function createCore({ workspace, currentIdentity }: {
  workspace: string;
  currentIdentity?: CurrentIdentity;
}) {
  workspace = resolve(workspace);
  await mkdir(workspace, { recursive: true });
  workspace = await realpath(workspace);
  // A separate SQLite file keeps writer ownership independent of data commits.
  const writer = new DatabaseSync(join(workspace, '.writer.sqlite'));
  let storage;
  let registry: ReturnType<typeof createRegistry>;
  try {
    writer.exec('BEGIN IMMEDIATE');
    storage = openStore(workspace, currentIdentity);
    registry = createRegistry(storage, () => writer.isOpen ? currentIdentity?.() : undefined);
  } catch (cause) {
    const acquiringWriter = !writer.isTransaction;
    storage?.close();
    writer.close();
    if (acquiringWriter && cause instanceof Error && 'errcode' in cause && cause.errcode === 5) {
      throw Object.assign(new Error('Release the active workspace writer before retrying.', { cause }), {
        code: 'WORKSPACE_BUSY',
      });
    }
    throw cause;
  }

  const { operations } = registry;
  const listOperations = ((input: OperationInput<'operation.list'> = {}) =>
    operations.call('operation.list', input)) as ListOperations;
  let unmount: (() => Promise<void>) | undefined;
  let closing: Promise<void> | undefined;
  return {
    serviceHost: {
      context() {
        if (!writer.isOpen || closing) throw new Error('Core is closed');
        return { workspace, workspaceId: storage.workspaceId, actorId: requireIdentity(currentIdentity).actorId };
      },
      attach(stop: () => Promise<void>) {
        if (unmount || !writer.isOpen || closing) throw new Error('Service already attached or Core closed');
        unmount = stop;
        return () => { if (unmount === stop) unmount = undefined; };
      },
    },
    store: storage.store,
    uploads: { stage: registry.stage },
    records: {
      archive: (input: OperationInput<'record.archive'>, options: { idempotencyKey: string }) =>
        operations.call('record.archive', input, options),
    },
    candidates: {
      accept: (input: OperationInput<'candidate.accept'>, options: { idempotencyKey: string }) =>
        operations.call('candidate.accept', input, options),
      reject: (input: OperationInput<'candidate.reject'>, options: { idempotencyKey: string }) =>
        operations.call('candidate.reject', input, options),
    },
    evidence: {
      attach: (input: OperationInput<'evidence.attach'>, options: { idempotencyKey: string }) =>
        operations.call('evidence.attach', input, options),
      list: (input: OperationInput<'evidence.list'>): OperationOutput<'evidence.list'> => operations.call('evidence.list', input),
    },
    results: {
      import: (input: OperationInput<'result.import'>, options: { idempotencyKey: string }) =>
        operations.call('result.import', input, options),
      inspect: (input: OperationInput<'result.inspect'>): OperationOutput<'result.inspect'> =>
        operations.call('result.inspect', input),
    },
    drafts: {
      create: (input: OperationInput<'draft.create'>, options: { idempotencyKey: string }): OperationOutput<'draft.create'> =>
        operations.call('draft.create', input, options),
      apply: (input: OperationInput<'draft.apply'>, options: { idempotencyKey: string }): OperationOutput<'draft.apply'> =>
        operations.call('draft.apply', input, options),
      submit: (input: OperationInput<'draft.submit'>, options: { idempotencyKey: string }): OperationOutput<'draft.submit'> =>
        operations.call('draft.submit', input, options),
    },
    deliveries: {
      connect: storage.deliveries.connect,
      get: (input: OperationInput<'delivery.get'>): OperationOutput<'delivery.get'> => operations.call('delivery.get', input),
      cancel: (input: OperationInput<'delivery.cancel'>, options: { idempotencyKey: string }) =>
        operations.call('delivery.cancel', input, options),
      acknowledge: (input: OperationInput<'delivery.acknowledge'>, options: { idempotencyKey: string }) =>
        operations.call('delivery.acknowledge', input, options),
    },
    sequences: {
      import: (input: OperationInput<'sequence.import'>, options: { idempotencyKey: string }) =>
        operations.call('sequence.import', input, options),
    },
    chemicals: {
      import: (input: OperationInput<'chemical.import'>, options: { idempotencyKey: string }) =>
        operations.call('chemical.import', input, options),
    },
    mappings: {
      inspect: (input: OperationInput<'mapping.inspect'>): OperationOutput<'mapping.inspect'> =>
        operations.call('mapping.inspect', input),
    },
    comparisons: {
      create: (input: OperationInput<'comparison.create'>, options: { idempotencyKey: string }) =>
        operations.call('comparison.create', input, options),
      inspect: (input: OperationInput<'comparison.inspect'>): OperationOutput<'comparison.inspect'> =>
        operations.call('comparison.inspect', input),
    },
    comments: {
      reply: (input: OperationInput<'comment.reply'>, options: { idempotencyKey: string }) =>
        operations.call('comment.reply', input, options),
      create: (input: OperationInput<'comment.create'>, options: { idempotencyKey: string }): OperationOutput<'comment.create'> =>
        operations.call('comment.create', input, options),
      send: (input: OperationInput<'comment.send'>, options: { idempotencyKey: string }): OperationOutput<'comment.send'> =>
        operations.call('comment.send', input, options),
      list: (input: OperationInput<'comment.list'>): OperationOutput<'comment.list'> => operations.call('comment.list', input),
    },
    observations: {
      bundle: (input: OperationInput<'observation.bundle'>): OperationOutput<'observation.bundle'> | Promise<OperationOutput<'observation.bundle'>> =>
        operations.call('observation.bundle', input),
    },
    viewer: {
      attach: registry.attachViewer,
      snapshot: (input: OperationInput<'viewer.snapshot'>): OperationOutput<'viewer.snapshot'> | Promise<OperationOutput<'viewer.snapshot'>> =>
        operations.call('viewer.snapshot', input),
    },
    scenes: {
      exportMVS: (input: OperationInput<'scene.exportMVS'>) => operations.call('scene.exportMVS', input),
      create: (input: OperationInput<'scene.create'>, options: { idempotencyKey: string }) =>
        operations.call('scene.create', input, options),
      save: (input: OperationInput<'scene.save'>, options: { idempotencyKey: string }) =>
        operations.call('scene.save', input, options),
    },
    history: {
      diff: (input: OperationInput<'history.diff'>) => operations.call('history.diff', input),
      restore: (input: OperationInput<'history.restore'>, options: { idempotencyKey: string }) =>
        operations.call('history.restore', input, options),
    },
    annotations: {
      create: (input: OperationInput<'annotation.create'>, options: { idempotencyKey: string }) =>
        operations.call('annotation.create', input, options),
      update: (input: OperationInput<'annotation.update'>, options: { idempotencyKey: string }) =>
        operations.call('annotation.update', input, options),
    },
    measurements: {
      create: (input: OperationInput<'measurement.create'>, options: { idempotencyKey: string }) =>
        operations.call('measurement.create', input, options),
    },
    selections: {
      resolve: (input: OperationInput<'selection.resolve'>) => operations.call('selection.resolve', input),
      save: (input: OperationInput<'selection.save'>, options: { idempotencyKey: string }) =>
        operations.call('selection.save', input, options),
      get: (input: OperationInput<'selection.get'>) => operations.call('selection.get', input),
    },
    structures: {
      import: (input: OperationInput<'structure.import'>, options: { idempotencyKey: string; background?: boolean }) =>
        operations.call('structure.import', input, options),
      inspect: (input: OperationInput<'structure.inspect'>) => operations.call('structure.inspect', input),
    },
    artifacts: {
      list: (input: OperationInput<'artifact.list'>) => operations.call('artifact.list', input),
      get: (input: OperationInput<'artifact.get'>): OperationOutput<'artifact.get'> => operations.call('artifact.get', input),
    },
    assets: { read: (input: OperationInput<'asset.read'>) => operations.call('asset.read', input) },
    operations: {
      ...operations,
      list: listOperations,
      describe: (input: OperationInput<'operation.describe'>): OperationOutput<'operation.describe'> =>
        operations.call('operation.describe', input),
    },
    workspace: {
      inspect: (input: OperationInput<'workspace.inspect'> = {}): OperationOutput<'workspace.inspect'> =>
        operations.call('workspace.inspect', input),
    },
    projects: {
      import: (input: OperationInput<'project.import'>, options?: { idempotencyKey?: string; signal?: AbortSignal }) =>
        operations.call('project.import', input, options),
      export: (input: OperationInput<'project.export'>, options?: { signal?: AbortSignal }) =>
        operations.call('project.export', input, options),
      list: () => operations.call('project.list', {}),
      inspect: (input: OperationInput<'project.inspect'>): OperationOutput<'project.inspect'> => operations.call('project.inspect', input),
      create: (input: OperationInput<'project.create'>, options: { idempotencyKey: string }) =>
        operations.call('project.create', input, options),
    },
    events: { read: (input: OperationInput<'events.subscribe'>) => operations.call('events.subscribe', input) },
    jobs: {
      get: (input: OperationInput<'job.get'>) => operations.call('job.get', input),
      cancel: (input: OperationInput<'job.cancel'>, options?: { idempotencyKey: string }) =>
        operations.call('job.cancel', input, options),
    },
    close() {
      closing ??= (async () => {
        try { if (unmount) await unmount(); }
        finally {
          registry.clear();
          storage.close();
          writer.close();
        }
      })();
      return closing;
    },
  };
}
