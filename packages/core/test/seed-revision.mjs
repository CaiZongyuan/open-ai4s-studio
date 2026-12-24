import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { loadStructure } from '@open-ai4s/identity';
const bytes = readFileSync(new URL('../../../examples/fixtures/data/1HHO.cif', import.meta.url));

// The current importer creates revision 1. Seed historical revisions with the real archive parser.
export async function seedRevision(workspace, projectId, original, revision) {
  const structure = { id: original.id, revision };
  const db = new DatabaseSync(join(workspace, 'core.sqlite'));
  try {
    const doc = JSON.parse(db.prepare('SELECT content FROM revision WHERE project_id=? AND id=? AND revision=1')
      .get(projectId, original.id).content);
    const { instance, atoms } = await loadStructure(bytes, { structure, format: 'mmCIF', parserVersion: doc.parserVersion });
    const data = Buffer.from(JSON.stringify({ instance, atoms }));
    const sha256 = createHash('sha256').update(data).digest('hex');
    const path = join(workspace, 'assets', 'sha256', sha256.slice(0, 2));
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, sha256), data);
    doc.revision = revision;
    doc.index = { ...doc.index, sha256, assetId: sha256, byteLength: data.length };
    doc.details.payload.instance = instance;
    db.prepare('INSERT INTO revision VALUES (?, ?, ?, ?)').run(projectId, original.id, revision, JSON.stringify(doc));
    for (const asset of [doc.source, doc.index]) {
      db.prepare('INSERT INTO asset_ref VALUES (?, ?, ?, ?)').run(projectId, original.id, revision, asset.sha256);
    }
  } finally { db.close(); }
}
