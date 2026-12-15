import {
  artifact, getOperation, operations,
  type ArtifactRef, type OperationInput, type OperationOutput,
} from '@open-ai4s/contracts';

const ref: ArtifactRef = { id: 'sel', revision: 1 };
const input: OperationInput<'artifact.get'> = { projectId: 'project', ref };
// @ts-expect-error fixed reads require a revision
const missing: OperationInput<'artifact.get'> = { projectId: 'project', ref: { id: 'sel' } };
const read = getOperation('artifact.get', '1.0.0');
if (!read.input.safeParse(input).success || read.input.safeParse(missing).success) throw Error('fixed ref drift');
const old: OperationOutput<'artifact.get'> = artifact.parse({
  ...ref, schemaVersion: 1, name: 'A', kind: 'selection',
  sources: [{ id: 'archive', revision: 1 }], assets: [],
  provenance: {
    actorId: 'owner', createdAt: '2026-12-15T00:00:00Z', operationId: 'selection.save',
    operationVersion: '1.0.0', inputs: [{ id: 'archive', revision: 1 }], parametersHash: 'a'.repeat(64),
  },
  payload: {
    anchor: {
      kind: 'molecular-object', parserVersion: 'archive-v1', granularity: 'atom',
      instance: {
        structure: { id: 'archive', revision: 1 }, modelId: '1', assemblyId: '1', operatorId: '1',
        instanceId: 'assembly:1/operator:1', unit: 'angstrom',
        sha256: '4d7b3ff09044c5d0a55f7adbfcfac71b0e33cbedd6c63896ecac5d865a05c434',
        frameId: 'source:0ddb5dab5a2cfb6c922a9978655da28c79ac58b73caff5482af5b266ccdfb5a7',
      },
      objectIds: ['0ddb5dab5a2cfb6c922a9978655da28c79ac58b73caff5482af5b266ccdfb5a7.2240'],
    },
  },
});
if (old.kind !== 'selection') throw Error('Unexpected kind');
console.log('v1 selection', old.payload.anchor.instance.instanceId, old.payload.anchor.objectIds);
export { old, operations, getOperation };
