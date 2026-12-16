import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadStructure } from '../../identity/dist/index.js';

function asset(bytes, mediaType) {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { bytes, byteLength: bytes.length, sha256, mediaType };
}

export const context = { projectId: 'alpha', actorId: 'local', idempotencyKey: 'first' };
export const currentIdentity = () => ({ actorId: context.actorId, can: () => true });

export async function sample(id, name) {
  const bytes = readFileSync(new URL('../../../examples/fixtures/data/' + name, import.meta.url));
  const structure = await loadStructure(bytes, { structure: { id, revision: 1 }, format: 'mmCIF' });
  const index = Buffer.from(JSON.stringify({ instance: structure.instance, atoms: structure.atoms }));
  return {
    id, name, parserVersion: structure.parserVersion,
    source: asset(bytes, 'chemical/x-mmcif'), index: asset(index, 'application/json'),
  };
}
