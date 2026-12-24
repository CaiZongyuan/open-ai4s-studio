import { connect, type Connection, type ArtifactRef } from '@open-ai4s/sdk';

export async function importFile(connection: Connection, bytes: Uint8Array) {
  const client = await connect(connection);
  try {
    const { projectId } = await client.projects.create({ name: 'SDK demo' }, { idempotencyKey: 'create' });
    const { operations } = await client.operations.list({ projectId });
    const { operations: summaries } = await client.operations.list({ projectId, detail: 'summary' });
    const inspected = await client.workspace.inspect({ projectId, includeOperations: true });
    if (summaries.length !== operations.length || inspected.availableOperations?.length !== summaries.length) {
      throw Error('Summary discovery parity drift');
    }
    const capability = summaries.find(entry => entry.id === 'structure.import');
    if (!capability) throw Error('Import unavailable');
    const described = await client.operations.describe({ projectId, id: capability.id, version: capability.version });
    if (described.id !== capability.id || described.version !== capability.version) throw Error('Describe drift');
    const version = capability.version;
    const { uploadId } = await client.uploads.stage({ projectId, bytes });
    const input = { projectId, name: '1HHO', format: 'mmCIF' as const, uploadId };
    const options = { version, idempotencyKey: 'import' };
    const imported = await client.operations.invoke('structure.import', input, options);
    const replay = await client.operations.invoke('structure.import', input, options);
    const ref: ArtifactRef = imported.receipt.resultRefs[0];
    const resource = await client.artifacts.get({ projectId, ref });
    const generic = await client.operations.call('artifact.get', { projectId, ref });
    const source = await client.assets.read({ projectId, assetId: resource.assets[0].assetId });
    return { projectId, ref, resource, generic, source, imported, replay };
  } finally {
    await client.close();
  }
}

// A revision must be present at compile time even outside the workspace.
export function negative(client: Awaited<ReturnType<typeof connect>>) {
  // @ts-expect-error missing revision
  return client.artifacts.get({ projectId: 'sample', ref: { id: 'structure' } });
}
