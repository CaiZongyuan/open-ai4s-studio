import type { OperationInput } from '@open-ai4s/contracts';
import { fail } from './assets.js';
import { resolveObjects } from './selection.js';
import type { openStore } from './store.js';

type Storage = ReturnType<typeof openStore>;
type Input = OperationInput<'measurement.create'>;

function endpoint(storage: Storage, input: Input, side: 'from' | 'to') {
  const { projectId } = input;
  const value = input[side];
  let anchor;
  if ('id' in value) {
    const saved = storage.readRevision(projectId, value);
    if (!('kind' in saved) || saved.kind !== 'selection') {
      fail('INVALID_INPUT', 'Choose a saved selection revision.', [side]);
    }
    anchor = saved.payload.anchor;
  } else {
    anchor = value;
  }
  const resolved = resolveObjects(storage, { projectId, anchor });
  if (resolved.anchor.granularity !== 'atom' || resolved.objects.length !== 1) {
    fail('AMBIGUOUS_MAPPING', 'Each distance endpoint must identify one atom.', [side]);
  }
  const xyz = resolved.objects[0].xyz;
  if (xyz?.length !== 3 || !xyz.every(Number.isFinite)) {
    fail('UNRESOLVED_SELECTION', 'Missing atom coordinates.', [side + '.xyz']);
  }
  const source = 'id' in value ? value : anchor.instance.structure;
  return { source, anchor: resolved.anchor, xyz };
}

export function measure(storage: Storage, input: Input) {
  const from = endpoint(storage, input, 'from');
  const to = endpoint(storage, input, 'to');
  const { frameId, unit } = from.anchor.instance;
  if (frameId !== to.anchor.instance.frameId) {
    fail('FRAME_MISMATCH', 'Both endpoints must share one source frame.', ['from.instance.frameId', 'to.instance.frameId']);
  }
  const [x, y, z] = from.xyz;
  const value = Math.hypot(x - to.xyz[0], y - to.xyz[1], z - to.xyz[2]);
  const payload = {
    from: from.anchor, to: to.anchor, value, unit, frameId, algorithmVersion: 'euclidean-3d-v1',
  };
  return { payload, sources: [from.source, to.source] };
}
