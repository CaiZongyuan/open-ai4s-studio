import { mkdir, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from './store.js';
import { createRegistry } from './registry.js';
import type { OperationInput, OperationOutput } from '@open-ai4s/contracts';
import type { CurrentIdentity } from './access.js';
export type { CurrentIdentity, Identity } from './access.js';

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
  let operations: ReturnType<typeof createRegistry>['operations'];
  try {
    writer.exec('BEGIN IMMEDIATE');
    storage = openStore(workspace, currentIdentity);
    operations = createRegistry(storage, () => writer.isOpen ? currentIdentity?.() : undefined).operations;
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

  return {
    store: storage.store,
    operations: {
      ...operations,
      list: (input: OperationInput<'operation.list'> = {}): OperationOutput<'operation.list'> =>
        operations.call('operation.list', input),
      describe: (input: OperationInput<'operation.describe'>): OperationOutput<'operation.describe'> =>
        operations.call('operation.describe', input),
    },
    workspace: { inspect: () => operations.call('workspace.inspect', {}) },
    projects: {
      list: () => operations.call('project.list', {}),
      inspect: (input: OperationInput<'project.inspect'>) => operations.call('project.inspect', input),
      create: (input: OperationInput<'project.create'>, options: { idempotencyKey: string }) =>
        operations.call('project.create', input, options),
    },
    events: { read: (input: OperationInput<'events.subscribe'>) => operations.call('events.subscribe', input) },
    async close() {
      if (!writer.isOpen) return;
      storage.close();
      writer.close();
    },
  };
}
