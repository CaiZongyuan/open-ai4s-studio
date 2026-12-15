import { once } from 'node:events';
import packageInfo from '../package.json' with { type: 'json' };
import { createAdaptorServer } from '@hono/node-server';
import { createCore } from '@open-ai4s/core';
import { Hono } from 'hono';

const app = new Hono();
app.get('/v1/health', (context) => context.json({ version: packageInfo.version, protocol: { min: 1, max: 1 } }));

export async function startService({ workspace }: { workspace: string }) {
  const server = createAdaptorServer({ fetch: app.fetch });
  const core = await createCore({ workspace });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
    return {
      url: 'http://127.0.0.1:' + address.port,
      async close() {
        await server[Symbol.asyncDispose]();
        await core.close();
      },
    };
  } catch (error) {
    server.close();
    await core.close();
    throw error;
  }
}
