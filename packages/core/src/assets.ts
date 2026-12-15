import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

export type ImportAsset = {
  bytes: Uint8Array;
  sha256: string;
  byteLength: number;
  mediaType: string;
};

export function fail(code: string, message: string, missing: string[] = []): never {
  throw Object.assign(new Error(message), { code, missing });
}

export function digest(bytes: Uint8Array | string) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function describe(asset: ImportAsset) {
  if (!(asset?.bytes instanceof Uint8Array) || !asset.bytes.length ||
      asset.bytes.length !== asset.byteLength || typeof asset.mediaType !== 'string' ||
      !asset.mediaType.trim() || digest(asset.bytes) !== asset.sha256) {
    fail('INVALID_INPUT', 'Check the non-empty asset bytes, media type, length and SHA-256.');
  }
  const { sha256, byteLength, mediaType } = asset;
  return { assetId: sha256, sha256, byteLength, mediaType };
}

export function assetFiles(workspace: string) {
  const staging = join(workspace, 'staging');
  const assets = join(workspace, 'assets', 'sha256');
  mkdirSync(staging, { recursive: true });
  mkdirSync(assets, { recursive: true });

  function location(hash: string) {
    return join(assets, hash.slice(0, 2), hash);
  }

  function read(hash: string): Uint8Array {
    if (!existsSync(location(hash))) fail('NOT_FOUND', 'Missing local asset.', ['assetId']);
    const bytes = readFileSync(location(hash));
    if (digest(bytes) !== hash) fail('ASSET_CORRUPT', 'Stored asset failed SHA-256 verification.');
    return bytes;
  }

  function place(asset: ImportAsset) {
    const target = location(asset.sha256);
    if (existsSync(target)) {
      read(asset.sha256);
      return;
    }
    const temp = join(staging, 'import-' + randomUUID() + '.tmp');
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(temp, asset.bytes, { flag: 'wx', flush: true });
    if (digest(readFileSync(temp)) !== asset.sha256) fail('ASSET_CORRUPT', 'Staged bytes changed.');
    renameSync(temp, target);
  }

  function recover(referenced: Set<string>) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    function expire(path: string) {
      if (statSync(path).mtimeMs < cutoff) unlinkSync(path);
    }
    for (const file of readdirSync(staging, { withFileTypes: true })) {
      if (file.isFile() && /^import-[a-f0-9-]{36}\.tmp$/.test(file.name)) expire(join(staging, file.name));
    }
    for (const prefix of readdirSync(assets, { withFileTypes: true })) {
      if (!prefix.isDirectory() || !/^[a-f0-9]{2}$/.test(prefix.name)) continue;
      for (const file of readdirSync(join(assets, prefix.name), { withFileTypes: true })) {
        if (file.isFile() && /^[a-f0-9]{64}$/.test(file.name) && file.name.startsWith(prefix.name) &&
            !referenced.has(file.name)) expire(location(file.name));
      }
    }
  }

  return { read, place, recover };
}
