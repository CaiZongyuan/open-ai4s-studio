import { mkdir, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from './store.js';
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
  try {
    writer.exec('BEGIN IMMEDIATE');
    storage = openStore(workspace, currentIdentity);
  } catch (cause) {
    const acquiringWriter = !writer.isTransaction;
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
    projects: { inspect: storage.store.inspectProject },
    events: { read: storage.store.readEvents },
    async close() {
      if (!writer.isOpen) return;
      storage.close();
      writer.close();
    },
  };
}
