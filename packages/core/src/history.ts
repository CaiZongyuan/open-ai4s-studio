import { isDeepStrictEqual } from 'node:util';
import type { Artifact, ArtifactRef, OperationInput } from '@open-ai4s/contracts';
import { fail } from './assets.js';

type Read = (input: OperationInput<'artifact.get'>) => Artifact;

function normalizeMvsOperator(instanceId: string) {
  return instanceId.startsWith('ASM-') ? instanceId.slice(4) : instanceId;
}

export function sceneSources(get: Read, projectId: string, scene: OperationInput<'scene.create'>['scene']) {
  const sources: ArtifactRef[] = [];
  const root = get({ projectId, ref: scene.structure });
  if (root.kind !== 'structure') fail('INVALID_INPUT', 'Choose a structure.', ['scene.structure']);
  const frameId = root.payload.instance.frameId;
  if (scene.mvs) {
    const [download, camera] = scene.mvs.root.children;
    const parse = download.children[0];
    const mvsStructure = parse.children[0];
    const label = mvsStructure.children[1];
    const expectedFormat = root.payload.format === 'PDB' ? 'pdb' : 'mmcif';
    if (parse.params.format !== expectedFormat) {
      fail('INVALID_INPUT', 'MVS format must match the scene structure.', ['scene.structure', 'scene.mvs']);
    }
    const selector = label.params.selector;
    if (typeof selector === 'object' && !Object.keys(selector).length) {
      fail('INVALID_INPUT', 'MVS component selector must not be empty.', ['scene.mvs']);
    }
    const selectorInstanceId = typeof selector === 'object' ? selector.instance_id : undefined;
    if (mvsStructure.params.type === 'assembly') {
      if (root.payload.format !== 'mmCIF' || root.payload.instance.assemblyId !== mvsStructure.params.assembly_id) {
        fail('INVALID_INPUT', 'MVS assembly must match the scene structure assembly.', ['scene.structure', 'scene.mvs']);
      }
      if (root.payload.instance.operatorId !== undefined) {
        if (selectorInstanceId === undefined) {
          fail('INVALID_INPUT', 'MVS assembly selector must specify instance_id for an operator-pinned structure.', ['scene.structure', 'scene.mvs']);
        }
        if (root.payload.parserVersion !== 'archive-v1' && !selectorInstanceId.startsWith('ASM-')) {
          fail('INVALID_INPUT', 'MVS assembly instance_id must use the standard ASM-* form.', ['scene.mvs']);
        }
        if (root.payload.instance.operatorId !== normalizeMvsOperator(selectorInstanceId)) {
          fail('INVALID_INPUT', 'MVS assembly instance_id must match the scene structure operator.', ['scene.structure', 'scene.mvs']);
        }
      } else if (selectorInstanceId !== undefined) {
        fail('INVALID_INPUT', 'MVS assembly selector cannot specify instance_id without an operator-pinned structure.', ['scene.structure', 'scene.mvs']);
      }
    } else {
      if (root.payload.instance.assemblyId !== undefined) {
        fail('INVALID_INPUT', 'MVS model structure cannot target an assembly structure.', ['scene.structure', 'scene.mvs']);
      }
      if (selectorInstanceId !== undefined) {
        fail('INVALID_INPUT', 'MVS model structure selector cannot specify an assembly instance_id.', ['scene.mvs']);
      }
    }
    const effectiveModelIndex = mvsStructure.params.model_index ?? 0;
    const models = root.payload.availableModels;
    const matchesModel = models?.length
      ? models[effectiveModelIndex] === root.payload.instance.modelId
      : effectiveModelIndex === 0 && root.payload.instance.modelId === '1';
    if (!matchesModel) {
      fail('INVALID_INPUT', 'MVS model_index must match the scene structure modelId.', ['scene.structure', 'scene.mvs']);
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
