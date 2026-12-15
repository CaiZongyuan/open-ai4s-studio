import { Server } from 'node:net';
import assert from 'node:assert/strict';

Server.prototype.listen = () => assert.fail('Library opened a port');
const { createCore } = await import('@open-ai4s/core');
const opening = createCore({ workspace: '../workspace' });
if (process.argv[2] === 'busy') {
  await assert.rejects(opening, { code: 'WORKSPACE_BUSY' });
  console.log('Library refused a second writer with WORKSPACE_BUSY');
} else {
  await (await opening).close();
  console.log('Library opened and closed without listening');
}
