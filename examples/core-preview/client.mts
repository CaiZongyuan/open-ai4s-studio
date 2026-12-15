import { connect, type Connection } from '@open-ai4s/sdk';
import { artifactRef, type ArtifactRef } from '@open-ai4s/contracts';
import catalog from '@open-ai4s/contracts/catalog.json' with { type: 'json' };

export async function readSelection(connection: Connection, projectId: string, ref: ArtifactRef) {
  const client = await connect(connection);
  try {
    const input = { projectId, ref: artifactRef.parse(ref) };
    const { operations } = await client.operations.list({ projectId });
    const selection = await client.selections.get(input);
    const resolved = await client.selections.resolve({ projectId, anchor: selection.anchor });
    return { catalog, operations, selection, resolved };
  } finally {
    await client.close();
  }
}
