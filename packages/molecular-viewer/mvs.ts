import { MVSData } from 'molstar/lib/extensions/mvs/mvs-data.js';
import type { ColorT } from 'molstar/lib/extensions/mvs/tree/mvs/param-types.js';
import { deepEqual } from 'molstar/lib/mol-util/index.js';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra.js';
import { regexes } from 'zod/v4/core';

const timestamp = regexes.datetime({ offset: true });

type Vector = [number, number, number];
export type MVSView = {
  camera: { position: Vector; target: Vector; up: Vector };
  representation: 'spacefill' | 'cartoon';
  color: string;
  operator: '1' | '2';
  label: string;
};

export function encodeMVS({ camera, representation, color, label, operator }: MVSView): string {
  const builder = MVSData.createBuilder();
  const structure = builder.download({ url: '1HHO.cif' }).parse({ format: 'mmcif' })
    .assemblyStructure({ assembly_id: '1' });
  structure.component().representation({ type: representation }).color({ color: color as ColorT });
  structure.component({ selector: { instance_id: operator, label_asym_id: 'B' } }).label({ text: label });
  builder.camera(camera);
  return MVSData.toMVSJ(builder.getState());
}

export function decodeMVS(text: string): MVSView {
  const data = JSON.parse(text);
  if (data?.metadata?.version !== '1') throw new Error('INVALID_MVS · metadata.version');
  if (typeof data.metadata.timestamp !== 'string' || !timestamp.test(data.metadata.timestamp)) {
    throw new Error('INVALID_MVS · metadata.timestamp');
  }
  const extra = Object.keys(data).filter(key => key !== 'metadata' && key !== 'root');
  if (extra.length) throw new Error('UNSUPPORTED_MVS · ' + extra.join(', '));
  if (!Array.isArray(data.root?.children)) throw new Error('INVALID_MVS · root.children');
  const [source, view] = data?.root?.children ?? [];
  if (source?.params?.url !== '1HHO.cif') throw new Error('EXTERNAL_URI_BLOCKED · download.url');
  const issues = MVSData.validationIssues(data, { noExtra: true });
  if (issues) throw new Error('INVALID_MVS · ' + issues.join(', '));
  const [all, selected] = source.children?.[0]?.children?.[0]?.children ?? [];
  const representation = all?.children?.[0]?.params?.type;
  const color = all?.children?.[0]?.children?.[0]?.params?.color;
  const operator = selected?.params?.selector?.instance_id;
  const label = selected?.children?.[0]?.params?.text;
  if (!['spacefill', 'cartoon'].includes(representation)) throw new Error('UNSUPPORTED_MVS · representation.type');
  if (!['1', '2'].includes(operator) || selected.params.selector.label_asym_id !== 'B') throw new Error('UNSUPPORTED_MVS · selector');
  if (typeof label !== 'string' || !label.trim()) throw new Error('UNSUPPORTED_MVS · label');
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error('UNSUPPORTED_MVS · color');
  if (view?.kind !== 'camera') throw new Error('UNSUPPORTED_MVS · camera');
  const { position, target, up } = view.params;
  const direction = Vec3.sub(Vec3(), target, position);
  if (![...position, ...target, ...up].every(Number.isFinite) ||
      Vec3.magnitude(Vec3.cross(Vec3(), direction, up)) < 1e-6) throw new Error('INVALID_CAMERA');
  const state: MVSView = { camera: { position, target, up }, color, operator, label, representation };
  const canonical = JSON.parse(encodeMVS(state));
  if (!deepEqual(data.root, canonical.root)) throw new Error('UNSUPPORTED_MVS · root.children');
  if (!deepEqual({ ...data.metadata, timestamp: canonical.metadata.timestamp }, canonical.metadata)) {
    throw new Error('UNSUPPORTED_MVS · metadata');
  }
  return state;
}
