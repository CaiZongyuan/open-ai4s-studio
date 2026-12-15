import { PluginContext } from 'molstar/lib/mol-plugin/context.js';
import { PluginBehaviors } from 'molstar/lib/mol-plugin/behavior.js';
import { DefaultPluginSpec } from 'molstar/lib/mol-plugin/spec.js';
import { StateTransforms } from 'molstar/lib/mol-plugin-state/transforms.js';
import { Mat4, Vec2, Vec3 } from 'molstar/lib/mol-math/linear-algebra.js';
import { StructureElement } from 'molstar/lib/mol-model/structure.js';
import workloads from './workloads.json';

const panel = document.querySelector('output')!;
const tier = (location.search.slice(1) || 'basic') as keyof typeof workloads.tiers;
const files = workloads.tiers[tier] as (keyof typeof workloads.inputs)[];
const spec = DefaultPluginSpec();
spec.behaviors = spec.behaviors.filter(({ transformer }) =>
  transformer !== PluginBehaviors.Camera.FocusLoci && transformer !== PluginBehaviors.Representation.FocusLoci);
const plugin = new PluginContext(spec);
const now = () => performance.now();
const frame = () => new Promise(requestAnimationFrame);

async function run() {
  await plugin.init();
  if (!await plugin.mountAsync(document.querySelector('main')!)) throw Error('WebGL unavailable');
  const canvas = plugin.canvas3d!;
  canvas.setProps({ cameraResetDurationMs: 0 });
  const gl = canvas.webgl.gl;
  const renderer = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')!.UNMASKED_RENDERER_WEBGL);
  if (!(gl instanceof WebGL2RenderingContext)) throw Error('WebGL2 required');
  let lost = false;
  document.querySelector('canvas')!.addEventListener('webglcontextlost', () => { lost = true; });
  const builder = plugin.builders.structure;
  const fetches = new Map<string, string>();
  let parseMs = 0;
  let count = 0;
  const objects: Awaited<ReturnType<typeof builder.createStructure>>[] = [];
  for (const [i, id] of files.entries()) {
    if (!fetches.has(id)) fetches.set(id, await (await fetch('/' + id + '.cif')).text());
    const data = await plugin.builders.data.rawData({ data: fetches.get(id)! });
    const start = now();
    const trajectory = await builder.parseTrajectory(data, 'mmcif');
    const model = await builder.createModel(trajectory);
    const node = await builder.createStructure(model, { name: 'model', params: {} });
    parseMs += now() - start;
    const structure = node.obj!.data;
    if (structure.elementCount !== workloads.inputs[id].atoms) throw Error('Incomplete ' + id);
    count += structure.elementCount;
    // Display transform only. Keep the deposited coordinates and atom records unchanged.
    const center = structure.boundary.sphere.center;
    const delta = Vec3.sub(Vec3(), Vec3.create(i % 2 * 280, Math.floor(i / 2) * 280, 0), center);
    const matrix = Mat4.fromTranslation(Mat4(), delta);
    const placed = await plugin.state.data.build().to(node).insert(StateTransforms.Model.TransformStructureConformation,
      { transform: { name: 'matrix', params: { data: matrix, transpose: false } } }).commit();
    const repr = await builder.representation.addRepresentation(placed, { type: 'spacefill', color: 'chain-id' });
    if (!repr.obj?.data.repr.renderObjects.length) throw Error('Missing representation');
    objects.push(placed);
    if (tier === 'basic') await builder.representation.addRepresentation(placed, { type: 'cartoon' });
  }

  async function draw() {
    canvas.commit(true);
    const previous = canvas.didDraw.value;
    canvas.requestDraw();
    while (canvas.didDraw.value === previous) await frame();
    await canvas.webgl.waitForGpuCommandsComplete();
    if (lost || gl.isContextLost()) throw Error('WebGL context lost');
  }
  canvas.requestCameraReset({ durationMs: 0 });
  await draw();
  const frameMs = now();
  const { Loci } = StructureElement;
  function findPoint() {
    for (let y = 0.34; y <= 0.8; y += 0.08) {
      for (let x = 0.33; x <= 0.75; x += 0.04) {
        const point = Vec2.create(Math.round(innerWidth * x), Math.round(innerHeight * y));
        const hit = canvas.identify(point);
        if (!hit) continue;
        const loci = canvas.getLoci(hit.id).loci;
        if (!Loci.is(loci)) continue;
        const { unit, element } = Loci.getFirstLocation(loci)!;
        const slot = objects.findIndex(item => item.obj!.data === loci.structure);
        if (slot < 0) throw Error('Unmapped instance');
        return { point, slot, source: files[slot], record: unit.model.atomicConformation.atomId.value(element) };
      }
    }
    throw Error('No pickable position');
  }
  let target = findPoint();
  const interactiveMs = now();
  const transfers = performance.getEntriesByType('resource').filter(e => e.name.endsWith('.cif'))
    .map(e => (e as PerformanceResourceTiming).transferSize);
  const frames: number[] = [];
  let tracking = false;
  const draws = canvas.didDraw.subscribe(() => { if (tracking) frames.push(now()); });
  let clickedAt = 0;
  document.addEventListener('pointerdown', () => { clickedAt = now(); }, true);
  let measuring = false;
  const clicks = canvas.interaction.click.subscribe(async ({ current }) => {
    if (!Loci.is(current.loci)) return;
    const { unit, element } = Loci.getFirstLocation(current.loci)!;
    const record = unit.model.atomicConformation.atomId.value(element);
    if (measuring && (objects[target.slot].obj!.data !== current.loci.structure || record !== target.record)) {
      throw Error('Hit test drift ' + record + ' vs ' + target.record);
    }
    plugin.managers.interactivity.lociSelects.selectOnly({ loci: current.loci }, false);
    await draw();
    const selected = plugin.managers.structure.selection.getLoci(current.loci.structure);
    if (!Loci.is(selected) || !Loci.areEqual(Loci.remap(selected, current.loci.structure), current.loci)) {
      throw Error('Selection mismatch');
    }
    Object.assign(window, { feedback: now() - clickedAt });
  });
  const summary = [files.join(' + '), count.toLocaleString() + ' 个原子位置',
    '解析 ' + parseMs.toFixed(1) + ' ms', '首帧 ' + frameMs.toFixed(1) + ' ms',
    '可拾取 ' + interactiveMs.toFixed(1) + ' ms', '实例 ' + (target.slot + 1) + ' · 记录 ' + target.record];
  panel.textContent = summary.join('\n');
  const metrics = () => ({
    heap: (performance as Performance & { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize,
    webgl: canvas.webgl.resources.getByteCounts(), lost,
  });
  return {
    result: { count, parseMs, frameMs, interactiveMs, renderer, transfers, target, ...metrics() },
    resolve(slot: number, record: number) {
      const structure = objects[slot].obj!.data;
      for (const unit of structure.units) {
        for (let i = 0; i < unit.elements.length; i++) {
          const element = unit.elements[i];
          if (unit.model.atomicConformation.atomId.value(element) === record) return files[slot];
        }
      }
      throw Error('Missing atom after reload');
    },
    prepareClick() {
      measuring = true;
      target = findPoint();
      return target;
    },
    start() { tracking = true; },
    stop() { tracking = false; return frames; },
    async surface() {
      const start = now();
      for (const node of objects) {
        await builder.representation.addRepresentation(node, { type: 'gaussian-surface', typeParams: { resolution: 2 } });
      }
      await draw();
      return { surfaceMs: now() - start, ...metrics() };
    },
    dispose() {
      clicks.unsubscribe();
      draws.unsubscribe();
      plugin.dispose();
      return gl.isContextLost();
    },
  };
}
run().then(bench => Object.assign(window, { bench })).catch(error => {
  panel.textContent = String(error);
  Object.assign(window, { failure: String(error) });
});
