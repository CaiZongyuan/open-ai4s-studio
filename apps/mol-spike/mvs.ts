import { MVSData } from 'molstar/lib/extensions/mvs/mvs-data.js';
import type { ColorT } from 'molstar/lib/extensions/mvs/tree/mvs/param-types.js';
import { deepEqual } from 'molstar/lib/mol-util/index.js';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra.js';

type Vector = [number, number, number];
export type Camera = { position: Vector, target: Vector, up: Vector };
export type Scene = { camera: Camera, color: ColorT, label: string, operator: string };

export function encode({ camera, color, label, operator }: Scene) {
  const builder = MVSData.createBuilder();
  const structure = builder.download({ url: '1HHO.cif' }).parse({ format: 'mmcif' })
    .assemblyStructure({ assembly_id: '1' });
  structure.component().representation({ type: 'spacefill' }).color({ color });
  structure.component({ selector: { instance_id: operator, label_asym_id: 'B' } }).label({ text: label });
  builder.camera(camera);
  return builder.getState();
}

export function decode(text: string) {
  const data = JSON.parse(text);
  if (data?.metadata?.version !== '1' || MVSData.validationIssues(data, { noExtra: true })) {
    throw new Error('INVALID_MVS');
  }
  const [source, view] = data.root.children ?? [];
  if (source?.params?.url !== '1HHO.cif') throw new Error('EXTERNAL_URI_BLOCKED');
  const [all, selected] = source.children?.[0]?.children?.[0]?.children ?? [];
  const color = all?.children?.[0]?.children?.[0]?.params?.color;
  const operator = selected?.params?.selector?.instance_id;
  const label = selected?.children?.[0]?.params?.text;
  if (!['1', '2'].includes(operator) || typeof label !== 'string' || !label.trim() ||
      !/^#[0-9a-fA-F]{6}$/.test(color) || view?.kind !== 'camera') throw new Error('UNSUPPORTED_MVS');
  const { position, target, up } = view.params;
  const direction = Vec3.sub(Vec3(), target, position);
  if (![...position, ...target, ...up].every(Number.isFinite) ||
      Vec3.magnitude(Vec3.cross(Vec3(), direction, up)) < 1e-6) throw new Error('INVALID_CAMERA');
  const scene: Scene = { camera: { position, target, up }, color, operator, label };
  // Exact canonical tree prevents silent loss of unsupported parameters or nested sources.
  const canonical = JSON.parse(MVSData.toMVSJ(encode(scene)));
  if (!deepEqual(data.root, canonical.root)) throw new Error('UNSUPPORTED_MVS');
  return scene;
}
