import { loadStructure, STRUCTURE_V2, type MolecularAnchor } from '@open-ai4s/identity';
import { PluginContext } from 'molstar/lib/mol-plugin/context.js';
import { PluginBehaviors } from 'molstar/lib/mol-plugin/behavior.js';
import { DefaultPluginSpec, PluginSpec } from 'molstar/lib/mol-plugin/spec.js';
import { MolViewSpec } from 'molstar/lib/extensions/mvs/behavior.js';
import { loadMVS } from 'molstar/lib/extensions/mvs/load.js';
import { MVSData } from 'molstar/lib/extensions/mvs/mvs-data.js';
import { substructureFromSelector } from 'molstar/lib/extensions/mvs/components/selector.js';
import { Asset } from 'molstar/lib/mol-util/assets.js';
import { PluginStateObject } from 'molstar/lib/mol-plugin-state/objects.js';
import { Task } from 'molstar/lib/mol-task/index.js';
import { StructureElement, type Structure, type Unit } from 'molstar/lib/mol-model/structure.js';
import { OrderedSet } from 'molstar/lib/mol-data/int.js';
import { Mat4 } from 'molstar/lib/mol-math/linear-algebra.js';
import { StateTransforms } from 'molstar/lib/mol-plugin-state/transforms.js';
import { Color } from 'molstar/lib/mol-util/color/index.js';
import { MarkerAction } from 'molstar/lib/mol-util/marker-action.js';
import { now } from 'molstar/lib/mol-util/now.js';
import { createStructureRepresentationParams } from 'molstar/lib/mol-plugin-state/helpers/structure-representation-params.js';
import { setSubtreeVisibility } from 'molstar/lib/mol-plugin/behavior/static/state.js';
import type { StructureSource } from './index';
import { decodeMVS } from './mvs.js';

type Index = Awaited<ReturnType<typeof loadStructure>>;
const Loci = StructureElement.Loci;

function createPluginSpec() {
  const spec = DefaultPluginSpec();
  // The page owns click handling. Keep selection marking without Mol* auto-zoom.
  spec.behaviors = spec.behaviors.filter(({ transformer }) =>
    transformer !== PluginBehaviors.Camera.FocusLoci && transformer !== PluginBehaviors.Representation.FocusLoci);
  spec.behaviors.push(PluginSpec.Behavior(MolViewSpec));
  return spec;
}

async function initPlugin(target: HTMLElement, signal?: AbortSignal) {
  const plugin = new PluginContext(createPluginSpec());
  try {
    await Promise.all([plugin.init(), plugin.initialized]);
    signal?.throwIfAborted();
    try {
      await Promise.all([plugin.mountAsync(target), plugin.canvas3dInitialized]);
    } catch (cause) {
      throw new Error('WEBGL_UNAVAILABLE', { cause });
    }
    signal?.throwIfAborted();
    return plugin;
  } catch (error) {
    plugin.dispose();
    throw error;
  }
}

function structureOperators(structure: Structure): string[] {
  return [...new Set(structure.units.map(u =>
    u.conformation.operator.assembly ? 'ASM-' + u.conformation.operator.assembly.operList.join('-') : 'deposited'))];
}

function operatorKeyOf(unit: Unit, expectedModelId: string, expectedAssemblyId?: string): string {
  if (String(unit.model.modelNum) !== expectedModelId) {
    throw new Error('UNSUPPORTED_INSTANCE');
  }
  const assembly = unit.conformation.operator.assembly;
  if (expectedAssemblyId !== undefined) {
    if (!assembly || assembly.id !== expectedAssemblyId || !assembly.operList.length) {
      throw new Error('UNSUPPORTED_INSTANCE');
    }
    return assembly.operList.join('-');
  }
  if (assembly) throw new Error('UNSUPPORTED_INSTANCE');
  return 'deposited';
}

function mapSites(
  structure: Structure,
  indexes: Map<string, Index>,
  expectedModelId: string,
  expectedAssemblyId?: string,
  declaredOperators?: ReadonlySet<string>,
) {
  const positions = new Map<string, { unit: Unit, offset: number }>();
  const ids = new Map<Unit, string[]>();
  const records = new Map<string, Map<string, string>>();
  for (const [operator, index] of indexes) {
    records.set(operator, new Map(index.atoms.map(atom => [atom.atomRecordId, atom.objectId])));
  }
  for (const unit of structure.units) {
    const operatorKey = operatorKeyOf(unit, expectedModelId, expectedAssemblyId);
    if (declaredOperators && !declaredOperators.has(operatorKey)) {
      throw new Error('UNSUPPORTED_INSTANCE');
    }
    const sites = records.get(operatorKey);
    if (!sites) continue; // Valid declared symmetry mate not imported into this viewer scope.
    const local = [];
    for (let offset = 0; offset < unit.elements.length; offset++) {
      const element = unit.elements[offset];
      const record = String(unit.model.atomicConformation.atomId.value(element));
      const id = sites.get(record);
      if (!id || positions.has(id)) throw new Error('IDENTITY_MISMATCH');
      positions.set(id, { unit, offset });
      local.push(id);
    }
    ids.set(unit, local);
  }
  const total = [...indexes.values()].reduce((count, index) => count + index.atoms.length, 0);
  if (total !== positions.size) throw new Error('INCOMPLETE_STRUCTURE');

  function anchorOf(loci: StructureElement.Loci, granularity: MolecularAnchor['granularity']) {
    const objectIds: string[] = [];
    const operators = new Set<string>();
    for (const { unit, indices } of loci.elements) {
      const operatorKey = operatorKeyOf(unit, expectedModelId, expectedAssemblyId);
      const local = ids.get(unit);
      if (!local) {
        throw new Error(declaredOperators?.has(operatorKey) ? 'INSTANCE_MISMATCH' : 'UNREPRESENTABLE');
      }
      operators.add(operatorKey);
      OrderedSet.forEach(indices, offset => objectIds.push(local[offset]));
    }
    if (operators.size !== 1) throw new Error('AMBIGUOUS_OPERATOR');
    return indexes.get([...operators][0])!.anchor(objectIds.sort(), granularity);
  }

  function lociOf(anchor: MolecularAnchor) {
    const operator = anchor.instance.assemblyId ? anchor.instance.operatorId : 'deposited';
    if (!operator) throw new Error('AMBIGUOUS_OPERATOR');
    const index = indexes.get(operator);
    if (!index) throw new Error('UNREPRESENTABLE');
    const groups = new Map<Unit, number[]>();
    for (const atom of index.resolve(anchor)) {
      const { unit, offset } = positions.get(atom.objectId)!;
      if (!groups.has(unit)) groups.set(unit, []);
      groups.get(unit)!.push(offset);
    }
    return Loci(structure, [...groups].map(([unit, offsets]) => ({
      unit, indices: OrderedSet.ofSortedArray(Int32Array.from(offsets).sort()) as OrderedSet<StructureElement.UnitIndex>,
    })));
  }
  return { anchorOf, lociOf };
}

export async function mountViewer(target: HTMLElement, bytes: Uint8Array,
  onPick: (anchor: MolecularAnchor, loci: StructureElement.Loci) => void, onError: (error: Error) => void, baseColor?: number,
  source?: StructureSource, signal?: AbortSignal) {
  const { id, revision, assemblyId, format } = source ?? {
    id: '1HHO', revision: 1, assemblyId: '1', format: 'mmCIF' as const,
  };
  const parserVersion = source?.parserVersion ?? STRUCTURE_V2;
  const modelId = source?.modelId ?? '1';
  const indexes = new Map<string, Index>();
  let declaredOperators: Set<string> | undefined;
  if (assemblyId === undefined) {
    const index = await loadStructure(bytes, { structure: { id, revision }, format, parserVersion, modelId });
    signal?.throwIfAborted();
    if (source && source.sha256 !== index.instance.sha256) throw new Error('DIGEST_MISMATCH');
    indexes.set('deposited', index);
  } else {
    const restrictedOps = new Set<string>();
    if (source?.copies) {
      for (const opId of Object.keys(source.copies)) restrictedOps.add(opId);
    }
    if (source?.operatorId !== undefined) restrictedOps.add(source.operatorId);
    const seedOp = source?.operatorId ?? (restrictedOps.size > 0 ? [...restrictedOps][0] : undefined);
    const seed = seedOp !== undefined
      ? await loadStructure(bytes, {
          structure: source?.copies?.[seedOp] ?? { id, revision },
          format, parserVersion, modelId, assemblyId, operatorId: seedOp,
        })
      : await loadStructure(bytes, { structure: { id, revision }, format, parserVersion, modelId });
    signal?.throwIfAborted();
    if (source && source.sha256 !== seed.instance.sha256) throw new Error('DIGEST_MISMATCH');
    const assembly = seed.metadata.availableAssemblies.find(item => item.assemblyId === assemblyId);
    if (!assembly || !assembly.operators.length) throw new Error('UNSUPPORTED_ASSEMBLY');
    declaredOperators = new Set(assembly.operators.map(op => op.id));
    for (const opId of restrictedOps) {
      if (!declaredOperators.has(opId)) throw new Error('UNSUPPORTED_ASSEMBLY');
    }
    if (seedOp !== undefined) indexes.set(seedOp, seed);
    const targetOps = restrictedOps.size > 0 ? [...restrictedOps] : assembly.operators.map(op => op.id);
    for (const opId of targetOps) {
      if (indexes.has(opId)) continue;
      const structureRef = source?.copies?.[opId] ?? { id, revision };
      const index = await loadStructure(bytes, {
        structure: structureRef, format, parserVersion, modelId, assemblyId, operatorId: opId,
      });
      signal?.throwIfAborted();
      if (source && source.sha256 !== index.instance.sha256) throw new Error('DIGEST_MISMATCH');
      indexes.set(opId, index);
    }
  }
  const plugin = await initPlugin(target, signal);
  try {
    const canvas = plugin.canvas3d!;
    canvas.setProps({ renderer: { backgroundColor: Color(0xf3f6fa), selectColor: Color(0xff9038) } });
    const builder = plugin.builders.structure;
    const data = await plugin.builders.data.rawData({ data: new TextDecoder().decode(bytes) });
    const trajectory = await builder.parseTrajectory(data, format === 'PDB' ? 'pdb' : 'mmcif');
    signal?.throwIfAborted();
    const trajData = trajectory.obj!.data;
    let modelIndex = 0;
    if (trajData.frameCount > 1 || modelId !== '1') {
      let found = -1;
      for (let i = 0; i < trajData.frameCount; i++) {
        const rawFrame = trajData.getFrameAtIndex(i);
        const frame = Task.is(rawFrame) ? await rawFrame.run() : rawFrame;
        if (String(frame.modelNum) === modelId) {
          found = i;
          break;
        }
      }
      if (found < 0) throw new Error('UNSUPPORTED_MODEL');
      modelIndex = found;
    }
    const model = await builder.createModel(trajectory, { modelIndex });
    let node = await builder.createStructure(model, assemblyId
      ? { name: 'assembly', params: { id: assemblyId } }
      : { name: 'model', params: {} });
    if (source?.primaryToSource) {
      const matrix = Mat4.fromArray(Mat4(), [...source.primaryToSource], 0);
      Mat4.transpose(matrix, matrix);
      if (source.primaryToSource.length !== 16 || !source.primaryToSource.every(Number.isFinite) ||
          !Mat4.tryInvert(matrix, matrix)) throw new Error('INVALID_DISPLAY_TRANSFORM');
      node = await plugin.state.data.build().to(node).insert(StateTransforms.Model.TransformStructureConformation,
        { transform: { name: 'matrix', params: { data: matrix, transpose: false } } }).commit();
    }
    signal?.throwIfAborted();
    const structure = node.obj!.data;
    const { anchorOf, lociOf } = mapSites(structure, indexes, modelId, assemblyId, declaredOperators);
    const representation = await builder.representation.addRepresentation(node, source ? {
      type: 'cartoon', color: 'chain-id', colorParams: {
        palette: { name: 'colors', params: { list: { kind: 'set', colors: [Color(0x00b8ae), Color(0x7967ed)] } } },
      },
    } : baseColor === undefined ? { type: 'spacefill', color: 'chain-id' }
      : { type: 'spacefill', color: 'uniform', colorParams: { value: Color(baseColor) } });
    const ligand = source ? await builder.tryCreateComponentStatic(node, 'ligand') : undefined;
    if (ligand) await builder.representation.addRepresentation(ligand, {
      type: 'ball-and-stick', color: 'uniform', colorParams: { value: Color(0xf59b12) },
    });
    signal?.throwIfAborted();
    canvas.requestCameraReset({ durationMs: 0 });
    canvas.commit(true);
    // Start parallel compilation of color, pick, and marking shader programs before the first frame draws.
    canvas.webgl.resources.linkPrograms(['color', 'pick', 'marking']);
    let disposed = false;
    let granularity: 'atom' | 'residue' | 'chain' = 'atom';

    function firstAtomLoci() {
      const unit = structure.units[0];
      if (!unit || !unit.elements.length) return undefined;
      return Loci(structure, [{
        unit,
        indices: OrderedSet.ofSingleton(0 as StructureElement.UnitIndex),
      }]);
    }

    function warmUpMarking(loci?: StructureElement.Loci) {
      if (disposed || canvas.webgl.gl.isContextLost()) return;
      canvas.webgl.resources.linkPrograms(['pick', 'marking']);
      const targetLoci = loci ?? firstAtomLoci();
      if (!targetLoci) return;
      // Pre-warm Mol*'s lazy MarkingPass (marking shaders, overlay SSAO shader, antialiasing FBOs, and base frame)
      // while preserving zero active selection/highlight state on screen.
      const existing = plugin.managers.structure.selection.getLoci(structure);
      if (Loci.is(existing) && !Loci.isEmpty(existing)) {
        canvas.tick(now(), { isSynchronous: true });
        return;
      }
      canvas.mark({ loci: targetLoci }, MarkerAction.Select);
      canvas.tick(now(), { isSynchronous: true });
      canvas.mark({ loci: targetLoci }, MarkerAction.Deselect);
      canvas.tick(now(), { isSynchronous: true });
    }

    const subscription = canvas.interaction.click.subscribe(({ current }) => {
      if (disposed || current.loci.kind === 'empty-loci') return;
      try {
        if (!Loci.is(current.loci) || (!source && Loci.size(current.loci) !== 1)) throw new Error('UNREPRESENTABLE');
        let picked = Loci.remap(current.loci, structure);
        if (granularity === 'residue') picked = Loci.extendToWholeResidues(picked);
        if (granularity === 'chain') picked = Loci.extendToWholeChains(picked);
        const level = source && granularity === 'atom' && Loci.size(picked) > 1 ? 'residue' : granularity;
        onPick(anchorOf(picked, level), picked);
      } catch (error) {
        onError(error as Error);
      }
    });
    return {
      plugin, indexes, structure, representation,
      defaultOperator: assemblyId ? source?.operatorId : 'deposited',
      getFirstLocation: Loci.getFirstLocation,
      warmUpMarking,
      async setStyle(type: 'spacefill' | 'cartoon', color: 'chain-id' | 'element-symbol' | number) {
        const params = createStructureRepresentationParams(plugin, structure, typeof color === 'number'
          ? { type, color: 'uniform', colorParams: { value: Color(color) } } : { type, color });
        if (ligand) setSubtreeVisibility(plugin.state.data, ligand.ref, typeof color === 'number');
        await plugin.state.data.build().to(representation).update(params).commit();
        if (!disposed && !canvas.webgl.gl.isContextLost()) {
          canvas.commit(true);
          canvas.webgl.resources.linkPrograms(['color', 'pick', 'marking']);
          canvas.requestDraw();
          warmUpMarking();
        }
      },
      focus(anchor: MolecularAnchor) {
        plugin.managers.camera.focusLoci(lociOf(anchor));
      },
      setGranularity(value: typeof granularity) { granularity = value; },
      select(anchor: MolecularAnchor, verifiedLoci?: StructureElement.Loci) {
        if (disposed) throw new Error('VIEWER_DISPOSED');
        const targetLoci = verifiedLoci ?? lociOf(anchor);
        plugin.managers.interactivity.lociSelects.selectOnly({ loci: targetLoci }, false);
        const selected = plugin.managers.structure.selection.getLoci(structure);
        if (!Loci.is(selected)) throw new Error('UNREPRESENTABLE');
        if (verifiedLoci && Loci.areEqual(selected, verifiedLoci)) return anchor;
        return anchorOf(selected, anchor.granularity);
      },
      dispose() {
        disposed = true;
        subscription.unsubscribe();
        plugin.dispose();
      },
    };
  } catch (error) {
    plugin.dispose();
    throw error;
  }
}

export async function loadMVSOffline(
  target: HTMLElement,
  mvsj: string,
  assets: Readonly<Record<string, Uint8Array>>,
  signal?: AbortSignal,
) {
  const view = decodeMVS(mvsj);
  const url = view.url!;
  const raw = Object.hasOwn(assets, url) ? assets[url] : undefined;
  if (!(raw instanceof Uint8Array) || !raw.byteLength) throw new Error('ASSET_MISSING');
  const plugin = await initPlugin(target, signal);
  try {
    const archiveId = `ai4s-mvs-${crypto.randomUUID()}`;
    const baseUrl = `arcp://${archiveId}/`;
    const assetUrl = new URL(url, baseUrl).href;
    const urlAsset = Asset.getUrlAsset(plugin.managers.asset, assetUrl);
    plugin.managers.asset.set(urlAsset, new File([new Uint8Array(raw)], url), { isStatic: true, tag: 'ai4s-mvs-local' });
    const registeredAssetIds = new Set<string>([urlAsset.id]);
    const assetManager = plugin.managers.asset;
    const originalResolve = assetManager.resolve.bind(assetManager);
    assetManager.resolve = ((asset, type, store) => {
      if (!registeredAssetIds.has(asset.id)) {
        return Task.create('Blocked external asset', async () => {
          throw new Error('EXTERNAL_URI_BLOCKED');
        });
      }
      return originalResolve(asset, type, store);
    }) as typeof assetManager.resolve;
    const data = MVSData.fromMVSJ(mvsj);
    await loadMVS(plugin, data, {
      sanityChecks: true,
      sourceUrl: new URL('index.mvsj', baseUrl).href,
      appendSnapshots: false,
    });
    signal?.throwIfAborted();
    const canvas = plugin.canvas3d!;
    canvas.requestDraw();
    await new Promise(requestAnimationFrame);
    const structureCells = plugin.state.data.selectQ(q => q.ofType(PluginStateObject.Molecule.Structure));
    const structures = structureCells.map(cell => {
      const s = cell.obj!.data;
      return {
        ref: cell.transform.ref,
        label: cell.obj!.label,
        elementCount: s.elementCount,
        operators: structureOperators(s),
      };
    });
    const labels: Array<{ text: string; elementCount: number; operators: string[] }> = [];
    const reprCells = plugin.state.data.selectQ(q => q.ofType(PluginStateObject.Molecule.Structure.Representation3D));
    for (const cell of reprCells) {
      const params = cell.transform.params as { type?: { name?: string; params?: { items?: Array<{ text: string; position?: { name?: string; params?: { selector?: unknown } } }> } } } | undefined;
      if (params?.type?.name !== 'mvs-custom-label') continue;
      const parent = plugin.state.data.cells.get(cell.transform.parent);
      const rootStructure = parent?.obj?.data as Structure | undefined;
      if (!rootStructure) continue;
      for (const item of params.type.params?.items ?? []) {
        if (item.position?.name !== 'selection' || !item.position.params?.selector) continue;
        const sub = substructureFromSelector(rootStructure, item.position.params.selector as Parameters<typeof substructureFromSelector>[1]);
        labels.push({
          text: item.text,
          elementCount: sub.elementCount,
          operators: structureOperators(sub),
        });
      }
    }
    return {
      plugin, view, structures, labels,
      dispose() {
        plugin.managers.asset.clearTag('ai4s-mvs-local');
        plugin.dispose();
      },
    };
  } catch (error) {
    plugin.dispose();
    throw error;
  }
}
