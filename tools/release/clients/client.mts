import { connect, type Connection, type ArtifactRef, type OperationInput } from '@open-ai4s/sdk';
export { connect };

export async function check(connection: Connection, request: OperationInput<'result.import'>, ref: ArtifactRef) {
  const client = await connect(connection);
  try {
    const scope = { projectId: request.projectId };
    const { operations } = await client.operations.list(scope);
    const result = await client.operations.invoke('result.import', request, { idempotencyKey: 'existing' });
    const artifact = await client.artifacts.get({ ...scope, ref });
    const payload = await client.operations.call('result.inspect', { ...scope, ref });
    const events = await client.events.read({ ...scope, after: 0 });
    return { operations, result, artifact, payload, events };
  } finally { await client.close(); }
}
