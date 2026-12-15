import { mountViewer } from './viewer';
import type { MolecularAnchor } from '@open-ai4s/identity';

const viewport = document.getElementById('viewport')!;
const status = document.querySelector('output')!;
const level = document.querySelector('select')!;
const mount = document.querySelector<HTMLButtonElement>('#mount')!;
const projection = document.querySelector<HTMLButtonElement>('#projection')!;
const replay = document.querySelector<HTMLButtonElement>('#replay')!;
let viewer: Awaited<ReturnType<typeof mountViewer>> | undefined;

function failure(error: Error) {
  status.textContent = error.message;
}

function show(anchor: MolecularAnchor) {
  if (!viewer) return;
  const echo = viewer.select(anchor);
  const selected = viewer.indexes.get(anchor.instance.operatorId!)!.resolve(anchor);
  const site = selected[0];
  const equal = [...anchor.objectIds].sort().every((id, i) => id === echo.objectIds[i]);
  if (!equal || echo.objectIds.length !== anchor.objectIds.length) throw new Error('IDENTITY_MISMATCH');
  sessionStorage.setItem('selection', JSON.stringify(anchor));
  document.getElementById('instance')!.textContent = anchor.instance.instanceId;
  const label = [site.labelAsymId, site.authCompId, site.authSeqId, site.authAtomId];
  document.getElementById('site')!.textContent = anchor.granularity === 'chain' ? '链 ' + site.labelAsymId :
    label.slice(0, anchor.granularity === 'atom' ? 4 : 3).join(' · ');
  document.getElementById('counts')!.textContent = selected.length + ' / ' + echo.objectIds.length;
  document.getElementById('object')!.textContent = site.objectId;
  status.textContent = '对象集合一致';
  replay.disabled = false;
  window.dispatchEvent(new CustomEvent('selection', { detail: { anchor, echo } }));
}

function restore() {
  try {
    const saved = sessionStorage.getItem('selection');
    if (saved) show(JSON.parse(saved));
  } catch (error) {
    failure(error as Error);
  }
}

function updateProjection() {
  const mode = viewer!.plugin.canvas3d!.camera.state.mode;
  document.getElementById('projectionName')!.textContent = mode === 'perspective' ? '透视投影' : '正交投影';
}

function setLevel() {
  viewer?.setGranularity(level.value as 'atom' | 'residue' | 'chain');
}

async function load() {
  mount.disabled = true;
  status.textContent = '正在读取本地结构…';
  try {
    const response = await fetch('./1HHO.cif');
    if (!response.ok) throw new Error('ASSET_MISSING');
    viewer = await mountViewer(viewport, new Uint8Array(await response.arrayBuffer()), show, failure);
    setLevel();
    updateProjection();
    projection.disabled = false;
    status.textContent = viewer.structure.elementCount.toLocaleString('zh-CN') + ' 个原子位置，点击结构以核验';
    restore();
    window.dispatchEvent(new CustomEvent('viewer-ready', { detail: viewer }));
  } catch (error) {
    failure(error as Error);
  } finally {
    mount.textContent = viewer ? '卸载' : '重新加载';
    mount.disabled = false;
  }
}

mount.onclick = () => {
  if (!viewer) return load();
  viewer.dispose();
  viewer = undefined;
  projection.disabled = replay.disabled = true;
  mount.textContent = '重新加载';
  status.textContent = '视图已卸载';
  document.getElementById('counts')!.textContent = '—';
  document.getElementById('projectionName')!.textContent = '';
};
level.onchange = setLevel;
replay.onclick = restore;
projection.onclick = () => {
  const canvas = viewer!.plugin.canvas3d!;
  const mode = canvas.camera.state.mode === 'perspective' ? 'orthographic' : 'perspective';
  canvas.setProps({ camera: { mode } });
  updateProjection();
  restore();
};
void load();
