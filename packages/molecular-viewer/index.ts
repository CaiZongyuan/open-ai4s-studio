import { Vec2, Vec3 } from 'molstar/lib/mol-math/linear-algebra.js';
import { fovAdjustedPosition, fovNormalizedCameraPosition } from 'molstar/lib/mol-util/camera.js';
export { decodeMVS, encodeMVS } from './mvs';
import { StructureElement } from 'molstar/lib/mol-model/structure.js';
import { mountViewer } from './renderer';

export type StructureSource = Readonly<{
  id: string;
  revision: number;
  sha256: string;
  format: 'mmCIF' | 'PDB';
  assemblyId?: '1';
  copies?: Readonly<Record<string, { id: string; revision: number }>>;
}>;

export interface ViewerSelection {
  instanceId: string;
  objectIds: string[];
  granularity: 'atom' | 'residue' | 'chain' | 'component';
}

export type ViewerEvent = { source: StructureSource } & (
  | { type: 'loading' }
  | { type: 'ready'; atomCount: number; renderer: string; record: number }
  | ({ type: 'selection' } & ViewerSelection)
  | { type: 'error'; code: string }
);
export interface ViewerPorts {
  read(source: StructureSource, signal: AbortSignal): Promise<Uint8Array>;
  emit(event: ViewerEvent): void;
}

type Session = Awaited<ReturnType<typeof mountViewer>>;

async function firstPick(session: Session, target: HTMLElement, signal: AbortSignal) {
  const canvas = session.plugin.canvas3d!;
  const before = canvas.didDraw.value;
  canvas.requestDraw();
  while (canvas.didDraw.value === before) {
    signal.throwIfAborted();
    if (!target.clientWidth || !target.clientHeight) throw new Error('VIEWPORT_HIDDEN');
    if (canvas.webgl.gl.isContextLost()) throw new Error('WEBGL_CONTEXT_LOST');
    await new Promise(requestAnimationFrame);
  }
  await canvas.webgl.waitForGpuCommandsComplete();
  signal.throwIfAborted();
  for (let y = 0.25; y < 0.8; y += 0.045) {
    for (let x = 0.25; x < 0.8; x += 0.045) {
      const hit = canvas.identify(Vec2.create(target.clientWidth * x, target.clientHeight * y));
      if (!hit) continue;
      const { loci } = canvas.getLoci(hit.id);
      if (!StructureElement.Loci.is(loci)) continue;
      const location = StructureElement.Loci.getFirstLocation(loci);
      if (location) return location.unit.model.atomicConformation.atomId.value(location.element);
    }
  }
  throw new Error('NO_PICKABLE_STRUCTURE');
}

function move(session: Session, event: KeyboardEvent) {
  const canvas = session.plugin.canvas3d!;
  const { target, position, up } = canvas.camera.getSnapshot();
  const eye = Vec3.sub(Vec3(), position, target);
  if (event.key === 'Home') {
    canvas.requestCameraReset({ durationMs: 0 });
  } else if (['+', '=', '-'].includes(event.key)) {
    Vec3.scaleAndAdd(position, target, eye, event.key === '-' ? 1.15 : 1 / 1.15);
    canvas.camera.setState({ position });
  } else if (event.key.startsWith('Arrow')) {
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    const direction = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : -1;
    const right = Vec3.normalize(Vec3(), Vec3.cross(Vec3(), up, eye));
    if (event.shiftKey) {
      const delta = Vec3.scale(Vec3(), horizontal ? right : up, direction * Vec3.magnitude(eye) * 0.04);
      Vec3.add(position, position, delta);
      Vec3.add(target, target, delta);
    } else {
      const axis = horizontal ? Vec3.clone(up) : right;
      Vec3.rotateAroundAxis(eye, eye, axis, direction * 0.15);
      Vec3.rotateAroundAxis(up, up, axis, direction * 0.15);
      Vec3.add(position, target, eye);
    }
    canvas.camera.setState({ position, target, up });
  } else return;
  canvas.requestDraw();
  event.preventDefault();
}

export function createViewer(host: HTMLElement, ports: ViewerPorts) {
  const frame = document.createElement('div');
  frame.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
  frame.tabIndex = 0;
  frame.setAttribute('aria-label', '分子视图，方向键旋转，Shift 加方向键平移，加减键缩放，Home 复位');
  host.append(frame);
  let disposed = false;
  let controller: AbortController | undefined;
  let session: Session | undefined;
  const observer = new ResizeObserver(() => session?.plugin.handleResize());
  observer.observe(frame);
  frame.onkeydown = event => {
    if (session && !event.ctrlKey && !event.metaKey && !event.altKey) move(session, event);
  };

  function cancel() {
    controller?.abort();
    controller = undefined;
    session?.dispose();
    session = undefined;
    frame.replaceChildren();
  }

  async function load(input: StructureSource) {
    if (disposed) throw new Error('VIEWER_DISPOSED');
    cancel();
    controller = new AbortController();
    const { signal } = controller;
    const source = Object.freeze(structuredClone(input));
    frame.style.visibility = 'visible';
    const stage = document.createElement('div');
    stage.style.cssText = 'position:absolute;inset:0';
    frame.append(stage);
    const error = (reason: Error) => {
      if (!signal.aborted) ports.emit({ source, type: 'error', code: reason.message });
    };
    let pending: Session | undefined;
    try {
      ports.emit({ type: 'loading', source });
      signal.throwIfAborted();
      const cancelled = new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
      const bytes = await Promise.race([ports.read(source, signal), cancelled]);
      signal.throwIfAborted();
      pending = await mountViewer(stage, new Uint8Array(bytes), anchor => {
        if (!signal.aborted && session) {
          session.select(anchor);
          ports.emit({ type: 'selection', source, instanceId: anchor.instance.instanceId,
            objectIds: anchor.objectIds, granularity: anchor.granularity });
        }
      }, error, undefined, source, signal);
      signal.throwIfAborted();
      const record = await firstPick(pending, stage, signal);
      signal.throwIfAborted();
      session = pending;
      const atomCount = session.structure.elementCount;
      stage.querySelector('canvas')!.addEventListener('webglcontextlost', () => {
        error(new Error('WEBGL_CONTEXT_LOST'));
      }, { once: true, signal });
      ports.emit({ type: 'ready', source, atomCount, renderer: 'Mol* 5.14.0', record });
    } catch (cause) {
      pending?.dispose();
      stage.remove();
      if (signal.aborted) return;
      error(cause instanceof Error ? cause : new Error('LOAD_FAILED'));
      throw cause;
    }
  }

  function active() {
    if (!session) throw new Error('VIEWER_UNAVAILABLE');
    return session;
  }

  return {
    load, cancel,
    setGranularity(level: 'atom' | 'residue' | 'chain') { active().setGranularity(level); },
    setVisible(visible: boolean) { frame.style.visibility = visible ? 'visible' : 'hidden'; },
    camera() {
      const { position, target, up, mode, fov } = active().plugin.canvas3d!.camera.getSnapshot();
      const vector = (v: Vec3): [number, number, number] => [v[0], v[1], v[2]];
      return { target: vector(target), position: vector(fovNormalizedCameraPosition(target, position, mode, fov)), up: vector(up) };
    },
    setCamera(view: { target: [number, number, number]; position: [number, number, number]; up: [number, number, number] }) {
      const canvas = active().plugin.canvas3d!;
      const { mode, fov } = canvas.camera.state;
      const target = Vec3.create(...view.target);
      const position = fovAdjustedPosition(target, Vec3.create(...view.position), mode, fov);
      canvas.requestCameraReset({ snapshot: { target, position, up: Vec3.create(...view.up) }, durationMs: 0 });
      canvas.commit(true);
      canvas.requestDraw();
    },
    setStyle(type: 'spacefill' | 'cartoon', color: 'chain-id' | 'element-symbol' | number) {
      return active().setStyle(type, color);
    },
    clearSelection() { active().plugin.managers.interactivity.lociSelects.deselectAll(); },
    select(pick: ViewerSelection, focus = false) {
      const current = active();
      const index = [...current.indexes.values()].find(entry => entry.instance.instanceId === pick.instanceId);
      if (!index) throw new Error('INSTANCE_MISMATCH');
      const anchor = index.anchor(pick.objectIds, pick.granularity);
      const selected = current.select(anchor);
      if (focus) current.focus(anchor);
      return selected.objectIds;
    },
    reset() { session?.plugin.canvas3d!.requestCameraReset({ durationMs: 0 }); },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      observer.disconnect();
      frame.onkeydown = null;
      frame.remove();
    },
  };
}
