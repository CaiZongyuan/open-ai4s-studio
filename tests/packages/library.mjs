import { Server } from 'node:net';
import assert from 'node:assert/strict';

Server.prototype.listen = () => assert.fail('Library opened a port');
const { createCore } = await import('@open-ai4s/core');
const projectId = 'demo';
const admin = { actorId: 'host', can: () => true };
let identity = admin;
const opening = createCore({ workspace: '../workspace', currentIdentity: () => identity });
if (process.argv[2] === 'busy') {
  await assert.rejects(opening, { code: 'WORKSPACE_BUSY' });
  console.log('Library refused a second writer with WORKSPACE_BUSY');
} else {
  const core = await opening;
  const catalog = core.operations.list();
  assert.ok(catalog.operations.some(operation => operation.id === 'project.create'));
  assert.deepEqual(core.operations.call('workspace.inspect', {}), core.workspace.inspect());
  console.log('Installed operations', catalog.operations.map(item => item.id));
  const receipt = core.store.createProject({ projectId, actorId: admin.actorId, idempotencyKey: 'demo' }, 'Demo');
  assert.equal(core.projects.inspect({ projectId }).name, 'Demo');
  const { cursor } = core.events.read({ projectId, after: 0 });
  assert.equal(cursor, receipt.eventSequence);
  console.log(admin.actorId, projectId, 'cursor', cursor);
  identity = { actorId: 'guest', can: () => false };
  assert.deepEqual(core.store.listProjects(), []);
  assert.throws(() => core.projects.inspect({ projectId }), { code: 'PERMISSION_DENIED' });
  assert.throws(() => core.events.read({ projectId, after: 0 }), { code: 'PERMISSION_DENIED' });
  console.log(identity.actorId, 'project and events denied');
  await core.close();
  console.log('Library opened and closed without listening');
}
