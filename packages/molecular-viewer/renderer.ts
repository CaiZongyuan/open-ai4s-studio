import { loadStructure, type MolecularAnchor } from '@open-ai4s/identity';
import { PluginContext } from 'molstar/lib/mol-plugin/context.js';
import { PluginBehaviors } from 'molstar/lib/mol-plugin/behavior.js';
import { DefaultPluginSpec } from 'molstar/lib/mol-plugin/spec.js';
import { StructureElement, type Structure, type Unit } from 'molstar/lib/mol-model/structure.js';
import { OrderedSet } from 'molstar/lib/mol-data/int.js';
import { Mat4 } from 'molstar/lib/mol-math/linear-algebra.js';
import { StateTransforms } from 'molstar/lib/mol-plugin-state/transforms.js';
import { Color } from 'molstar/lib/mol-util/color/index.js';
import { createStructureRepresentationParams } from 'molstar/lib/mol-plugin-state/helpers/structure-representation-params.js';
import { setSubtreeVisibility } from 'molstar/lib/mol-plugin/behavior/static/state.js';
import type { StructureSource } from './index';

type Index = Awaited<ReturnType<typeof loadStructure>>;
const Loci = StructureElement.Loci;

function mapSites(structure: Structure, indexes: Map<string, Index>) {
  const positions = new Map<string, { unit: Unit, offset: number }>();
  const ids = new Map<Unit, string[]>();
  const records = new Map<string, Map<string, string>>();
  for (const [operator, index] of indexes) {
    records.set(operator, new Map(index.atoms.map(atom => [atom.atomRecordId, atom.objectId])));
  }
  for (const unit of structure.units) {
    const assembly = unit.conformation.operator.assembly;
    if ((assembly && (assembly.id !== '1' || assembly.operList.length !== 1)) || unit.model.modelNum !== 1) {
      throw new Error('UNSUPPORTED_INSTANCE');
    }
    const sites = records.get(assembly?.operList[0] ?? 'deposited');
    const local = [];
    for (let offset = 0; offset < unit.elements.length; offset++) {
      const element = unit.elements[offset];
      const record = String(unit.model.atomicConformation.atomId.value(element));
      const id = sites?.get(record);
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
      const local = ids.get(unit);
      if (!local) throw new Error('UNREPRESENTABLE');
      operators.add(unit.conformation.operator.assembly?.operList[0] ?? 'deposited');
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
  onPick: (anchor: MolecularAnchor) => void, onError: (error: Error) => void, baseColor?: number,
  source?: StructureSource, signal?: AbortSignal) {
  const { id, revision, assemblyId, format } = source ?? {
    id: '1HHO', revision: 1, assemblyId: '1', format: 'mmCIF',
  };
  const indexes = new Map<string, Index>();
  for (const operatorId of assemblyId ? ['1', '2'] : [undefined]) {
    const structure = operatorId && source?.copies ? source.copies[operatorId] : { id, revision };
    if (!structure) throw new Error('AMBIGUOUS_OPERATOR');
    const index = await loadStructure(bytes, { structure, format, assemblyId, operatorId });
    signal?.throwIfAborted();
    if (source && source.sha256 !== index.instance.sha256) throw new Error('DIGEST_MISMATCH');
    indexes.set(operatorId ?? 'deposited', index);
  }
  const spec = DefaultPluginSpec();
  // The page owns click handling. Keep selection marking without Mol* auto-zoom.
  spec.behaviors = spec.behaviors.filter(({ transformer }) =>
    transformer !== PluginBehaviors.Camera.FocusLoci && transformer !== PluginBehaviors.Representation.FocusLoci);
  const plugin = new PluginContext(spec);
  try {
    await Promise.all([plugin.init(), plugin.initialized]);
    signal?.throwIfAborted();
    try {
      await Promise.all([plugin.mountAsync(target), plugin.canvas3dInitialized]);
    } catch (cause) {
      throw new Error('WEBGL_UNAVAILABLE', { cause });
    }
    signal?.throwIfAborted();
    const canvas = plugin.canvas3d!;
    canvas.setProps({ renderer: { backgroundColor: Color(0xf3f6fa), selectColor: Color(0xff9038) } });
    const builder = plugin.builders.structure;
    const data = await plugin.builders.data.rawData({ data: new TextDecoder().decode(bytes) });
    const trajectory = await builder.parseTrajectory(data, format === 'PDB' ? 'pdb' : 'mmcif');
    signal?.throwIfAborted();
    const model = await builder.createModel(trajectory);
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
    const { anchorOf, lociOf } = mapSites(structure, indexes);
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
    canvas.requestDraw();
    await new Promise(requestAnimationFrame);
    let disposed = false;
    let granularity: 'atom' | 'residue' | 'chain' = 'atom';
    const subscription = canvas.interaction.click.subscribe(({ current }) => {
      if (disposed || current.loci.kind === 'empty-loci') return;
      try {
        if (!Loci.is(current.loci) || (!source && Loci.size(current.loci) !== 1)) throw new Error('UNREPRESENTABLE');
        let picked = Loci.remap(current.loci, structure);
        if (granularity === 'residue') picked = Loci.extendToWholeResidues(picked);
        if (granularity === 'chain') picked = Loci.extendToWholeChains(picked);
        const level = source && granularity === 'atom' && Loci.size(picked) > 1 ? 'residue' : granularity;
        onPick(anchorOf(picked, level));
      } catch (error) {
        onError(error as Error);
      }
    });
    return {
      plugin, indexes, structure, representation,
      getFirstLocation: Loci.getFirstLocation,
      async setStyle(type: 'spacefill' | 'cartoon', color: 'chain-id' | 'element-symbol' | number) {
        const params = createStructureRepresentationParams(plugin, structure, typeof color === 'number'
          ? { type, color: 'uniform', colorParams: { value: Color(color) } } : { type, color });
        if (ligand) setSubtreeVisibility(plugin.state.data, ligand.ref, typeof color === 'number');
        await plugin.state.data.build().to(representation).update(params).commit();
      },
      focus(anchor: MolecularAnchor) {
        plugin.managers.camera.focusLoci(lociOf(anchor));
      },
      setGranularity(value: typeof granularity) { granularity = value; },
      select(anchor: MolecularAnchor) {
        if (disposed) throw new Error('VIEWER_DISPOSED');
        plugin.managers.interactivity.lociSelects.selectOnly({ loci: lociOf(anchor) }, false);
        const selected = plugin.managers.structure.selection.getLoci(structure);
        if (!Loci.is(selected)) throw new Error('UNREPRESENTABLE');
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
