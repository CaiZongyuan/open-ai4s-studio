import { isDeepStrictEqual } from 'node:util';
import type { Artifact, ArtifactRef, OperationInput } from '@open-ai4s/contracts';
import { fail } from './assets.js';

type Read = (input: OperationInput<'artifact.get'>) => Artifact;

export function sceneSources(get: Read, projectId: string, scene: OperationInput<'scene.create'>['scene']) {
  const sources: ArtifactRef[] = [];
  const root = get({ projectId, ref: scene.structure });
  if (root.kind !== 'structure') fail('INVALID_INPUT', 'Choose a structure.', ['scene.structure']);
  const frameId = root.payload.instance.frameId;
  if (scene.mvs) {
    const [download, camera] = scene.mvs.root.children;
    const label = download.children[0].children[0].children[1];
    if (root.payload.format !== 'mmCIF' || root.payload.instance.assemblyId !== '1' ||
        root.payload.instance.operatorId !== label.params.selector.instance_id) {
      fail('INVALID_INPUT', 'Use the matching 1HHO.cif assembly copy.', ['scene.structure', 'scene.mvs']);
    }
    const { position, target, up } = camera.params;
    const [x, y, z] = target.map((value, i) => value - position[i]);
    const length = Math.hypot(y * up[2] - z * up[1], z * up[0] - x * up[2], x * up[1] - y * up[0]);
    if (!Number.isFinite(length) || length < 1e-6) fail('INVALID_INPUT', 'Invalid camera.', ['scene.mvs.camera']);
  }
  sources.push(scene.structure);
  if (scene.comparison) {
    const record = get({ projectId, ref: scene.comparison });
    if (record.kind !== 'comparison' || !isDeepStrictEqual(record.payload.from, scene.structure)) {
      fail('INVALID_INPUT', 'Choose a comparison using the scene source.', ['scene.comparison']);
    }
    sources.push(scene.comparison, record.payload.to);
  }

  function include(ref: ArtifactRef, kind: 'selection' | 'annotation' | 'measurement', field: string) {
    const item = get({ projectId, ref });
    if (item.kind !== kind) fail('INVALID_INPUT', 'Unexpected scene reference kind.', [field]);
    const anchors = item.kind === 'measurement' ? [item.payload.from, item.payload.to] : [item.payload.anchor];
    for (const anchor of anchors) {
      const { id, revision } = anchor.instance.structure;
      if (id !== root.id || revision !== root.revision || anchor.instance.frameId !== frameId) {
        fail('INVALID_INPUT', 'Choose a reference from the scene structure and frame.', [field]);
      }
    }
    sources.push(ref);
  }
  if (scene.selection) include(scene.selection, 'selection', 'scene.selection');
  scene.annotations.forEach((ref, i) => include(ref, 'annotation', 'scene.annotations.' + i));
  scene.measurements.forEach((ref, i) => include(ref, 'measurement', 'scene.measurements.' + i));
  return sources;
}

export function diff(get: Read, { projectId, from, to }: OperationInput<'history.diff'>) {
  if (from.id !== to.id) fail('INVALID_INPUT', 'Compare revisions of the same artifact.', ['to.id']);
  const left = get({ projectId, ref: from });
  const right = get({ projectId, ref: to });
  const a: Record<string, unknown> = left.payload;
  const b: Record<string, unknown> = right.payload;
  const fields = new Set([...Object.keys(a), ...Object.keys(b)]);
  const changedPaths = [...fields].sort().filter(key => !isDeepStrictEqual(a[key], b[key]))
    .map(key => '/payload/' + key);
  if (left.name !== right.name) changedPaths.unshift('/name');
  return { from, to, changedPaths };
}
