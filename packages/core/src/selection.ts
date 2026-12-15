import type { OperationInput } from '@open-ai4s/contracts';
import { fail } from './assets.js';
import type { openStore } from './store.js';

export function resolveSelection(storage: ReturnType<typeof openStore>, { projectId, anchor }: OperationInput<'selection.resolve'>) {
  const { instance, parserVersion, atoms } = storage.readIndex(projectId, anchor.instance.structure);
  const missing: string[] = [];
  if (anchor.parserVersion !== parserVersion) missing.push('anchor.parserVersion');
  for (const field of ['sha256', 'modelId', 'assemblyId', 'operatorId', 'instanceId', 'frameId', 'unit'] as const) {
    if (instance[field] !== anchor.instance[field]) missing.push('anchor.instance.' + field);
  }
  const known = new Set(atoms.map(atom => atom.objectId));
  anchor.objectIds.forEach((id, i) => {
    if (!known.has(id)) missing.push('anchor.objectIds.' + i);
  });
  if (missing.length) fail('UNRESOLVED_SELECTION', 'Check the pinned source, instance and missing object IDs.', missing);
  const objectIds = [...new Set(anchor.objectIds)].sort();
  return { anchor: { ...anchor, instance, parserVersion, objectIds } };
}
