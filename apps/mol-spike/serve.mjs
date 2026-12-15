import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';

export async function serve() {
  const types = new Map([['/index.html', 'text/html'], ['/page.js', 'text/javascript'], ['/1HHO.cif', 'text/plain']]);
  const server = createServer(async (request, response) => {
    const path = request.url === '/' ? '/index.html' : request.url;
    if (!types.has(path)) return response.writeHead(404).end();
    try {
      const bytes = await readFile(new URL('dist' + path, import.meta.url));
      response.writeHead(200, { 'Content-Type': types.get(path) + '; charset=utf-8' }).end(bytes);
    } catch {
      response.writeHead(500).end('Build apps/mol-spike first');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  console.log(url);
  return { server, url };
}

if (import.meta.main) await serve();
