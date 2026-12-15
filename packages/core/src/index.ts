import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export async function createCore({ workspace }: { workspace: string }) {
  await mkdir(workspace, { recursive: true });
  // A separate SQLite file keeps writer ownership independent of data commits.
  const writer = new DatabaseSync(join(workspace, '.writer.sqlite'));
  try {
    writer.exec('BEGIN IMMEDIATE');
  } catch (cause) {
    writer.close();
    if (cause instanceof Error && 'errcode' in cause && cause.errcode === 5) {
      throw Object.assign(new Error('Release the active workspace writer before retrying.', { cause }), {
        code: 'WORKSPACE_BUSY',
      });
    }
    throw cause;
  }

  return {
    async close() {
      if (writer.isOpen) writer.close();
    },
  };
}
