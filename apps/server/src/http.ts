import type { createCore } from '@open-ai4s/core';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import packageInfo from '../package.json' with { type: 'json' };
import type { Connection } from './discovery.js';

type Core = Awaited<ReturnType<typeof createCore>>;
const statusByCode = {
  INVALID_INPUT: 400, NOT_FOUND: 404, PERMISSION_DENIED: 403, REVISION_CONFLICT: 409,
  WORKSPACE_BUSY: 409, CANCELLED: 409, LIMIT_EXCEEDED: 413, FRAME_MISMATCH: 422,
  UNSUPPORTED_FORMAT: 422, UNSUPPORTED_ASSEMBLY: 422, UNRESOLVED_SELECTION: 422, AMBIGUOUS_MAPPING: 422,
  VIEWER_UNAVAILABLE: 503, CANDIDATE_ALREADY_DECIDED: 409,
};

function reject(code: keyof typeof statusByCode, message: string): never {
  throw Object.assign(new Error(message), { code, missing: [] });
}

async function readBytes(request: Request, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) reject('LIMIT_EXCEEDED', 'Request exceeds byte limit.');
  const reader = request.body?.getReader();
  if (!reader) reject('INVALID_INPUT', 'Request body required.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      reject('LIMIT_EXCEEDED', 'Request exceeds byte limit.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}

export function routes(core: Core, connection: Connection, actorId: string, limit: number) {
  const app = new Hono();
  function authenticate(request: Request) {
    if (request.headers.get('authorization') !== 'Bearer ' + connection.token ||
        Date.now() >= connection.expiresAt || request.headers.get('x-ai4s-workspace') !== connection.workspaceId ||
        core.serviceHost.context().actorId !== actorId) {
      reject('PERMISSION_DENIED', 'Check service credentials and workspace.');
    }
  }
  app.onError((cause, c) => {
    if ('code' in cause && typeof cause.code === 'string' && Object.hasOwn(statusByCode, cause.code)) {
      const code = cause.code as keyof typeof statusByCode;
      const missing = 'missing' in cause ? cause.missing : [];
      const conflict = 'conflict' in cause ? cause.conflict : undefined;
      const decision = 'decision' in cause ? cause.decision : undefined;
      return Response.json({ error: { code, message: cause.message, missing, conflict, decision } }, { status: statusByCode[code] });
    }
    return c.json({ error: { code: 'INVALID_INPUT', message: 'Could not process this request.', missing: [] } }, 400);
  });
  app.get('/v1/health', c => c.json({ version: packageInfo.version, protocol: { min: 1, max: 1 } }));
  app.use('/v1/*', async (c, next) => {
    authenticate(c.req.raw);
    if (c.req.header('x-ai4s-protocol') !== '1') {
      return Response.json({ error: { code: 'INVALID_INPUT', message: 'Protocol 1 required.', missing: ['protocol'] } }, { status: 426 });
    }
    await next();
  });
  app.get('/v1/operations', c => {
    const projectId = c.req.query('projectId');
    const detail = c.req.query('detail');
    const input = {
      ...(projectId !== undefined ? { projectId } : {}),
      ...(detail !== undefined ? { detail } : {}),
    } as Parameters<Core['operations']['list']>[0];
    return Response.json(core.operations.list(input));
  });
  app.get('/v1/operations/:id', c => {
    const projectId = c.req.query('projectId');
    const version = c.req.query('version');
    return Response.json(core.operations.describe({
      id: c.req.param('id'),
      ...(projectId !== undefined ? { projectId } : {}),
      ...(version !== undefined ? { version } : {}),
    }));
  });
  app.post('/v1/operations/:id', async c => {
    const body = JSON.parse((await readBytes(c.req.raw, 1024 * 1024)).toString('utf8'));
    if (!body || typeof body !== 'object' || Object.keys(body).some(key => !['input', 'version', 'idempotencyKey', 'background'].includes(key)) ||
        (body.background !== undefined && typeof body.background !== 'boolean') ||
        (body.version !== undefined && typeof body.version !== 'string')) {
      reject('INVALID_INPUT', 'Expected operation input and options.');
    }
    const { input, version, idempotencyKey, background } = body;
    authenticate(c.req.raw);
    const id = c.req.param('id') as Parameters<Core['operations']['invoke']>[0];
    return Response.json(await core.operations.invoke(id, input, { version, idempotencyKey, background }));
  });
  app.get('/v1/artifacts/:id/revisions/:revision', c => Response.json(core.artifacts.get({
    projectId: c.req.query('projectId') ?? '', ref: { id: c.req.param('id'), revision: Number(c.req.param('revision')) },
  })));
  app.get('/v1/jobs/:jobId', c => Response.json(core.jobs.get({
    projectId: c.req.query('projectId') ?? '', jobId: c.req.param('jobId'),
  })));
  app.post('/v1/uploads', async c => {
    const projectId = c.req.query('projectId') ?? '';
    core.projects.inspect({ projectId });
    const bytes = await readBytes(c.req.raw, limit);
    authenticate(c.req.raw);
    return Response.json(core.uploads.stage({ projectId, bytes }));
  });
  app.get('/v1/assets/:assetId', c => {
    const projectId = c.req.query('projectId') ?? '';
    if (!projectId) reject('INVALID_INPUT', 'Project required.');
    const bytes = core.store.readAsset(projectId, c.req.param('assetId'));
    return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'application/octet-stream' } });
  });
  app.get('/v1/events', c => {
    const projectId = c.req.query('projectId') ?? '';
    const after = Number(c.req.header('last-event-id') ?? c.req.query('after') ?? 0);
    let page = core.events.read({ projectId, after });
    return streamSSE(c, async stream => {
      await stream.write(': connected\n\n');
      while (!stream.aborted && !c.req.raw.signal.aborted) {
        for (const event of page.events) {
          await stream.writeSSE({ id: String(event.sequence), data: JSON.stringify(event) });
        }
        await stream.sleep(100);
        try {
          authenticate(c.req.raw);
          page = core.events.read({ projectId, after: page.cursor });
        } catch { break; }
      }
    });
  });
  return app;
}
