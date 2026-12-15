import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';

const manifest = JSON.parse(await readFile(new URL('./manifest.json', import.meta.url), 'utf8'));
const data = new URL('./data/', import.meta.url);
const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--refetch')) {
  throw new Error('Usage: node verify.mjs [--refetch]');
}

function verify(file, bytes, origin) {
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.equal(digest, file.sha256, file.name + ' SHA-256 mismatch (' + origin + ')');
  assert.equal(bytes.length, file.bytes, file.name + ' length mismatch');
  console.log('OK', origin, file.name, bytes.length, digest);
}

assert.equal(manifest.license, 'CC0-1.0');
assert.ok(manifest.files.length > 0, 'empty manifest');
assert.deepEqual((await readdir(data)).sort(), manifest.files.map(file => file.name).sort());
for (const file of manifest.files) {
  assert.match(file.name, /^[A-Z0-9]{4}\.(cif|pdb)$/);
  assert.equal(file.source, 'https://files.rcsb.org/download/' + file.name);
  assert.ok(manifest.entries[file.accession] && file.name.startsWith(file.accession + '.'));
  verify(file, await readFile(new URL(file.name, data)), 'local');
  if (args.includes('--refetch')) {
    const response = await fetch(file.source, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(file.source + ' HTTP ' + response.status);
    verify(file, Buffer.from(await response.arrayBuffer()), 'RCSB');
  }
}
