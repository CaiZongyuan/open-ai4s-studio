import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export type Connection = { url: string; token: string; workspaceId: string; expiresAt: number };
export type Discovery = { workspace: string; discoveryDir?: string };

async function location({ workspace, discoveryDir }: Discovery) {
  const canonical = await realpath(workspace);
  const key = createHash('sha256').update(process.platform === 'win32' ? canonical.toLowerCase() : canonical).digest('hex');
  return join(discoveryDir ?? join(homedir(), '.open-ai4s', 'services'), key + '.json');
}

export async function discoverService(options: Discovery): Promise<Connection | undefined> {
  try {
    const file = await location(options);
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (!data || !/^http:\/\/127\.0\.0\.1:\d+$/.test(data.url) || typeof data.token !== 'string' ||
        typeof data.workspaceId !== 'string' || !Number.isFinite(data.expiresAt)) {
      throw new Error('Invalid local service descriptor');
    }
    return data;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw error;
  }
}

export async function publish(options: Discovery, connection: Connection) {
  const file = await location(options);
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + '.' + randomUUID();
  try {
    await writeFile(temp, JSON.stringify(connection), { flag: 'wx', mode: 0o600 });
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
  return async () => {
    if ((await discoverService(options))?.token === connection.token) await rm(file, { force: true });
  };
}
