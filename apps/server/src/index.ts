import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createAdaptorServer } from '@hono/node-server';
import { createCore, type CurrentIdentity } from '@open-ai4s/core';
import { publish, type Connection } from './discovery.js';
import { routes } from './http.js';

export { discoverService, type Connection } from './discovery.js';

type Options = { port?: number; discoveryDir?: string; maxUploadBytes?: number };
type Core = Awaited<ReturnType<typeof createCore>>;

export async function mountService({ core, port = 0, discoveryDir, maxUploadBytes = 8 * 1024 * 1024 }:
  Options & { core: Core }) {
  if (!Number.isSafeInteger(maxUploadBytes) || maxUploadBytes <= 0) throw new Error('Invalid upload limit');
  const { workspace, workspaceId, actorId } = core.serviceHost.context();
  const connection: Connection = {
    workspaceId, url: '', token: randomBytes(32).toString('base64url'), expiresAt: Date.now() + 900000,
  };
  const app = routes(core, connection, actorId, maxUploadBytes);
  const server = createAdaptorServer({ fetch: app.fetch });
  let listening: Promise<unknown> | undefined;
  let publication: ReturnType<typeof publish> | undefined;
  let closing: Promise<void> | undefined;
  const detach = core.serviceHost.attach(close);
  function close() {
    closing ??= (async () => {
      try {
        connection.expiresAt = 0;
        // Disposing before listen settles can suppress the listening event.
        await listening?.catch(() => undefined);
        const stopped = server[Symbol.asyncDispose]();
        if ('closeAllConnections' in server) server.closeAllConnections();
        await stopped;
        if (publication) await (await publication)();
      } finally { detach(); }
    })();
    return closing;
  }
  try {
    server.listen(port, '127.0.0.1');
    listening = once(server, 'listening');
    await listening;
    if (closing) throw new Error('Core closed while mounting service');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
    connection.url = 'http://127.0.0.1:' + address.port;
    publication = publish({ workspace, discoveryDir }, connection);
    await publication;
    if (closing) throw new Error('Core closed while mounting service');
    return { ...connection, close };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function startService({ workspace, currentIdentity, ...options }:
  Options & { workspace: string; currentIdentity?: CurrentIdentity }) {
  const local = () => ({ actorId: 'local', can: () => true });
  const core = await createCore({ workspace, currentIdentity: currentIdentity ?? local });
  try {
    const service = await mountService({ ...options, core });
    return { ...service, close: core.close };
  } catch (error) {
    await core.close();
    throw error;
  }
}
