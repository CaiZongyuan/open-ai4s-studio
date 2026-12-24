import { MVSData } from 'molstar/lib/extensions/mvs/mvs-data.js';
import type { ColorT, ComponentExpressionT } from 'molstar/lib/extensions/mvs/tree/mvs/param-types.js';
import { deepEqual } from 'molstar/lib/mol-util/index.js';
import { Vec3 } from 'molstar/lib/mol-math/linear-algebra.js';
import { regexes } from 'zod/v4/core';

const timestamp = regexes.datetime({ offset: true });
const LOCAL_ASSET_URL_RE = /^(?!.*\.\.)(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
const STANDARD_INSTANCE_ID_RE = /^ASM-[A-Za-z0-9_-]+$/;
const LEGACY_INSTANCE_ID_RE = /^[12]$/;
const ALLOWED_SELECTOR_KEYS = new Set([
  'instance_id', 'label_asym_id', 'auth_asym_id', 'label_seq_id', 'auth_seq_id', 'label_comp_id', 'auth_comp_id',
]);

type Vector = [number, number, number];
export type MVSSelector =
  | 'all'
  | {
      instance_id?: string;
      label_asym_id?: string;
      auth_asym_id?: string;
      label_seq_id?: number;
      auth_seq_id?: number;
      label_comp_id?: string;
      auth_comp_id?: string;
    };

export type MVSView = {
  url?: string;
  format?: 'mmcif' | 'pdb';
  assemblyId?: string;
  modelIndex?: number;
  operator?: string;
  selector?: MVSSelector;
  camera: { position: Vector; target: Vector; up: Vector };
  representation: 'spacefill' | 'cartoon';
  color: string;
  label: string;
};

export function isSafeLocalAssetUrl(url: string): boolean {
  return typeof url === 'string' && LOCAL_ASSET_URL_RE.test(url);
}

export function toMvsInstanceId(operator: string): string {
  return operator.startsWith('ASM-') ? operator : 'ASM-' + operator;
}

export function fromMvsInstanceId(instanceId: string): string {
  return instanceId.startsWith('ASM-') ? instanceId.slice(4) : instanceId;
}

function buildSelector(view: MVSView, assemblyId: string | undefined, legacyShorthand: boolean): 'all' | ComponentExpressionT {
  const operator = view.operator;
  if (view.selector === 'all') {
    return assemblyId !== undefined && operator !== undefined
      ? { instance_id: toMvsInstanceId(operator) }
      : 'all';
  }
  if (view.selector && typeof view.selector === 'object') {
    const out: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(view.selector)) {
      if (v === undefined) continue;
      out[k] = k === 'instance_id' ? toMvsInstanceId(String(v)) : v;
    }
    if (assemblyId !== undefined && operator !== undefined) {
      out.instance_id = toMvsInstanceId(operator);
    }
    if (!Object.keys(out).length) throw new Error('UNSUPPORTED_MVS · selector');
    return out as ComponentExpressionT;
  }
  if (legacyShorthand && operator !== undefined) {
    return { instance_id: toMvsInstanceId(operator), label_asym_id: 'B' };
  }
  if (assemblyId !== undefined && operator !== undefined) {
    return { instance_id: toMvsInstanceId(operator) };
  }
  return 'all';
}

export function encodeMVS(view: MVSView): string {
  const { camera, representation, color, label } = view;
  const url = view.url ?? '1HHO.cif';
  if (!isSafeLocalAssetUrl(url)) throw new Error('EXTERNAL_URI_BLOCKED · download.url');
  const format = view.format ?? (url.toLowerCase().endsWith('.pdb') ? 'pdb' : 'mmcif');
  const legacyShorthand = view.url === undefined && view.assemblyId === undefined && view.operator !== undefined;
  const assemblyId = view.assemblyId ?? (legacyShorthand ? '1' : undefined);
  const builder = MVSData.createBuilder();
  const parsed = builder.download({ url }).parse({ format });
  const modelParams = view.modelIndex !== undefined ? { model_index: view.modelIndex } : undefined;
  const structure = assemblyId !== undefined
    ? parsed.assemblyStructure({ assembly_id: assemblyId, ...(modelParams ?? {}) })
    : parsed.modelStructure(modelParams);
  structure.component().representation({ type: representation }).color({ color: color as ColorT });
  structure.component({ selector: buildSelector(view, assemblyId, legacyShorthand) }).label({ text: label });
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
  if (!Array.isArray(data.root?.children) || data.root.children.length !== 2) {
    throw new Error('INVALID_MVS · root.children');
  }
  const [source, view] = data.root.children;
  const url = source?.params?.url;
  if (source?.kind !== 'download' || !isSafeLocalAssetUrl(url)) {
    throw new Error('EXTERNAL_URI_BLOCKED · download.url');
  }
  const issues = MVSData.validationIssues(data, { noExtra: true });
  if (issues) throw new Error('INVALID_MVS · ' + issues.join(', '));
  const parseNode = source.children?.[0];
  const format = parseNode?.params?.format;
  if (parseNode?.kind !== 'parse' || !['mmcif', 'pdb'].includes(format)) {
    throw new Error('UNSUPPORTED_MVS · parse.format');
  }
  const structureNode = parseNode.children?.[0];
  const structureType = structureNode?.params?.type;
  if (structureNode?.kind !== 'structure' || !['assembly', 'model'].includes(structureType)) {
    throw new Error('UNSUPPORTED_MVS · structure.type');
  }
  let assemblyId: string | undefined;
  if (structureType === 'assembly') {
    const rawAssembly = structureNode.params.assembly_id;
    if (format !== 'mmcif' || typeof rawAssembly !== 'string' || !rawAssembly.trim()) {
      throw new Error('UNSUPPORTED_MVS · structure.assembly_id');
    }
    assemblyId = rawAssembly;
  }
  const rawModelIndex = structureNode.params.model_index;
  if (rawModelIndex !== undefined && (!Number.isSafeInteger(rawModelIndex) || rawModelIndex < 0)) {
    throw new Error('UNSUPPORTED_MVS · structure.model_index');
  }
  const [all, selected] = structureNode.children ?? [];
  const representation = all?.children?.[0]?.params?.type;
  const color = all?.children?.[0]?.children?.[0]?.params?.color;
  const label = selected?.children?.[0]?.params?.text;
  if (!['spacefill', 'cartoon'].includes(representation)) throw new Error('UNSUPPORTED_MVS · representation.type');
  if (typeof label !== 'string' || !label.trim()) throw new Error('UNSUPPORTED_MVS · label');
  if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error('UNSUPPORTED_MVS · color');

  const rawSelector = selected?.params?.selector;
  let operator: string | undefined;
  let selector: MVSSelector;
  if (rawSelector === 'all') {
    selector = 'all';
  } else if (rawSelector && typeof rawSelector === 'object' && !Array.isArray(rawSelector)) {
    const entries = Object.entries(rawSelector);
    if (!entries.length) throw new Error('UNSUPPORTED_MVS · selector');
    const normalized: Record<string, string | number> = {};
    for (const [key, value] of entries) {
      if (!ALLOWED_SELECTOR_KEYS.has(key)) throw new Error('UNSUPPORTED_MVS · selector');
      if (key === 'instance_id') {
        if (structureType !== 'assembly' || typeof value !== 'string') throw new Error('UNSUPPORTED_MVS · selector');
        if (STANDARD_INSTANCE_ID_RE.test(value)) {
          operator = fromMvsInstanceId(value);
        } else if (LEGACY_INSTANCE_ID_RE.test(value)) {
          // Accept historical Stage 1 bare operator IDs ('1'/'2') on read and normalize to 'ASM-*'.
          operator = value;
        } else {
          throw new Error('UNSUPPORTED_MVS · selector');
        }
        normalized.instance_id = toMvsInstanceId(operator);
      } else if (key === 'label_seq_id' || key === 'auth_seq_id') {
        if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new Error('UNSUPPORTED_MVS · selector');
        normalized[key] = value;
      } else {
        if (typeof value !== 'string' || !value.trim()) throw new Error('UNSUPPORTED_MVS · selector');
        normalized[key] = value;
      }
    }
    selector = normalized as MVSSelector;
  } else {
    throw new Error('UNSUPPORTED_MVS · selector');
  }

  if (view?.kind !== 'camera') throw new Error('UNSUPPORTED_MVS · camera');
  const { position, target, up } = view.params;
  const direction = Vec3.sub(Vec3(), target, position);
  if (![...position, ...target, ...up].every(Number.isFinite) ||
      Vec3.magnitude(Vec3.cross(Vec3(), direction, up)) < 1e-6) throw new Error('INVALID_CAMERA');

  const state: MVSView = {
    url,
    format,
    ...(assemblyId !== undefined ? { assemblyId } : {}),
    ...(rawModelIndex !== undefined ? { modelIndex: rawModelIndex } : {}),
    ...(operator !== undefined ? { operator } : {}),
    selector,
    camera: { position, target, up },
    color,
    label,
    representation,
  };
  const canonical = JSON.parse(encodeMVS(state));
  const normalizedInputRoot = structuredClone(data.root);
  const inputSel = normalizedInputRoot.children[0].children[0].children[0].children[1].params.selector;
  if (inputSel && typeof inputSel === 'object' && typeof inputSel.instance_id === 'string' && LEGACY_INSTANCE_ID_RE.test(inputSel.instance_id)) {
    inputSel.instance_id = toMvsInstanceId(inputSel.instance_id);
  }
  if (!deepEqual(normalizedInputRoot, canonical.root)) throw new Error('UNSUPPORTED_MVS · root.children');
  if (!deepEqual({ ...data.metadata, timestamp: canonical.metadata.timestamp }, canonical.metadata)) {
    throw new Error('UNSUPPORTED_MVS · metadata');
  }
  return state;
}
