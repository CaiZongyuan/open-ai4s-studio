import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { connectWorkspace } from '@open-ai4s/sdk';
import * as service from '@open-ai4s/server';
import { frameSessions } from './frame-sessions.mjs';

const files = new Map([['/index.html', 'text/html'], ['/app.css', 'text/css'],
  ['/app.js', 'text/javascript'], ['/1HHO.cif', 'chemical/x-mmcif']]);
const reads = new Set(['operation.list', 'workspace.inspect', 'project.list', 'artifact.list', 'artifact.get', 'comparison.inspect',
  'asset.read', 'selection.resolve', 'selection.get', 'structure.inspect', 'scene.exportMVS', 'history.diff']);
const writes = new Set(['project.create', 'structure.import', 'selection.save', 'annotation.create', 'annotation.update',
  'measurement.create', 'scene.create', 'scene.save', 'history.restore']);

for (const id of ['comment.list', 'delivery.get', 'observation.bundle']) reads.add(id);
for (const id of ['comment.send', 'delivery.cancel', 'candidate.accept', 'candidate.reject', 'record.archive']) writes.add(id);

export async function startStudio({ workspace, discoveryDir, readOnly = false, port = 0, targets = [], embedOrigin }) {
  const destinations = targets.map(({ targetHostId, targetSessionId }) => ({ targetHostId, targetSessionId }));
  const connect = () => connectWorkspace({ workspace, discoveryDir }, service);
  const frames = embedOrigin ? frameSessions(embedOrigin, () => client) : undefined;
  let client = await connect();
  let reconnect;
  async function replaceClient() {
    await client.close();
    client = await connect();
  }
  const server = createServer(async (req, res) => {
    const respond = (data, status = 200) => res.writeHead(status, {
      'content-type': 'application/json', 'cache-control': 'no-store',
    }).end(JSON.stringify(data));
    const host = '127.0.0.1:' + server.address().port;
    if (req.headers.host !== host) return res.writeHead(403).end();
    const path = req.url === '/' ? '/index.html' : req.url;
    try {
      if (req.method === 'GET' && files.has(path)) {
        let body = await readFile(new URL('dist' + path, import.meta.url));
        if (path === '/index.html') {
          res.setHeader('Content-Security-Policy', 'frame-ancestors ' + (embedOrigin || "'none'"));
          if (frames) body = body.toString().replace('<title>', '<meta name="studio-host" content="' + embedOrigin + '"><title>');
        }
        return res.writeHead(200, { 'content-type': files.get(path), 'cache-control': 'no-store' }).end(body);
      }
      if (req.method !== 'POST' || req.headers.origin !== 'http://' + host) return res.writeHead(403).end();
      const grant = frames?.authorize(req.headers);
      const denied = () => respond({ error: 'PERMISSION_DENIED' }, 403);
      if (frames && !grant) return denied();
      if (grant && path === '/active') return respond({ active: true });
      const restricted = readOnly || grant?.access === 'read';
      if (path === '/reconnect') {
        reconnect ??= replaceClient().finally(() => { reconnect = undefined; });
        await reconnect;
      }
      if (path === '/session' || path === '/reconnect') {
        if (grant) {
          if (!frames.valid(grant)) return denied();
          return respond({ workspaceId: client.workspaceId, projects: [grant.project], scene: grant.scene,
            embedded: true, readOnly: restricted, targets: destinations, version: client.health.version });
        }
        const { projects } = await client.projects.list();
        return respond({ workspaceId: client.workspaceId, projects, readOnly, targets: destinations, version: client.health.version });
      }
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        if (length > 8 * 1024 * 1024) return respond({ error: 'LIMIT_EXCEEDED' }, 413);
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks);
      if (frames && !frames.valid(grant)) return denied();
      if (path === '/upload' && !restricted) {
        const projectId = req.headers['x-project-id'];
        if (grant && projectId !== grant.projectId) return denied();
        return respond(await client.uploads.stage({ projectId, bytes }));
      }
      if (path !== '/call') return respond({ error: 'PERMISSION_DENIED' }, 403);
      const { id, input, options } = JSON.parse(bytes);
      if (grant && (input?.projectId !== grant.projectId || id === 'project.create')) return denied();
      if (id === 'comment.send' && !destinations.some(target => target.targetHostId === input.targetHostId &&
          target.targetSessionId === input.targetSessionId)) return respond({ error: 'PERMISSION_DENIED' }, 403);
      if (!reads.has(id) && (restricted || !writes.has(id))) return denied();
      const result = await client.operations.invokeDynamic(id, input, options);
      if (grant && !frames.valid(grant)) return denied();
      if (grant) {
        const permitted = item => reads.has(item.id) ||
          (!restricted && item.id !== 'project.create' && writes.has(item.id));
        if (id === 'operation.list' && Array.isArray(result.output?.operations)) {
          result.output.operations = result.output.operations.filter(permitted);
        }
        if (id === 'workspace.inspect' && Array.isArray(result.output?.availableOperations)) {
          result.output.availableOperations = result.output.availableOperations.filter(permitted);
        }
      }
      return respond(result);
    } catch (error) {
      return respond({ error: error.code ?? 'SERVICE_OFFLINE', missing: error.missing, conflict: error.conflict,
        decision: error.decision }, error.status || 503);
    }
  });
  try {
    // Some Windows dynamic port ranges include browser-blocked ports such as 4045.
    for (let attempt = 0; ; attempt++) {
      server.listen(port || randomInt(10000, 49152), '127.0.0.1');
      try {
        await once(server, 'listening');
        break;
      } catch (error) {
        if (port || error.code !== 'EADDRINUSE' || attempt >= 5) throw error;
      }
    }
  } catch (error) { await client.close(); throw error; }
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    frames,
    async close() {
      frames?.revoke();
      await server[Symbol.asyncDispose]();
      await reconnect?.catch(() => undefined);
      await client.close();
    },
  };
}

if (import.meta.main) {
  const workspace = process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? join(homedir(), '.open-ai4s', 'studio');
  const studio = await startStudio({ workspace, readOnly: process.argv.includes('--read-only') });
  console.log(studio.url);
  process.once('SIGINT', studio.close);
  process.once('SIGTERM', studio.close);
}
