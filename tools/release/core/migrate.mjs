import { resolve, join } from 'node:path';
import { statSync } from 'node:fs';
import { createCore } from '@open-ai4s/core';

if (!process.argv[2]) throw Error('Provide an existing workspace.');
const workspace = resolve(process.argv[2]);
if (!statSync(join(workspace, 'core.sqlite')).isFile()) throw Error('Workspace metadata required.');
const core = await createCore({ workspace, currentIdentity: () => ({ actorId: 'migration', can: permission =>
  ['project:read', 'workspace:read'].includes(permission) }) });
try {
  console.log('Migration complete', core.workspace.inspect(), 'projects', core.projects.list().projects.length);
} finally { await core.close(); }
