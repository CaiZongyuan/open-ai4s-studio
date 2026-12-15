import { createViewer, decodeMVS, encodeMVS } from '@open-ai4s/molecular-viewer';
import { samples, scene } from './samples.js';

const view = document.querySelector('#view');
const status = document.querySelector('[role=status]');
const toggle = document.querySelector('#mount');
const action = document.querySelector('#action');
const events = [];
const save = document.querySelector('#save');
const restore = document.querySelector('#restore');
const write = new URLSearchParams(location.search).has('edit') ? download : undefined;
if (write) document.querySelector('#mode').textContent = '独立 Viewer · 本地导出';
let current = samples[0];
let generation = 0;
let restored;
function download(payload) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: 'application/json' }));
  link.download = 'selection.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 500);
}
const ports = {
  async read(source) {
    const sample = samples.find(sample => sample.source.sha256 === source.sha256);
    if (!sample) throw Error('ASSET_MISSING');
    return sample.bytes;
  },
  emit(event) {
    events.push(event);
    if (event.type === 'loading') {
      restored = undefined;
      save.hidden = true;
      status.textContent = '正在加载…';
      action.textContent = '取消';
      document.querySelector('#info').textContent = '';
      document.querySelector('code').textContent = '';
    } else if (event.type === 'ready') {
      action.textContent = '复位';
      status.textContent = event.renderer + ' · 已就绪';
      document.querySelector('#info').textContent = event.atomCount + ' 个原子位置 · SHA-256';
      document.querySelector('code').textContent = event.source.sha256;
    } else if (event.type === 'selection') {
      status.textContent = event.instanceId + ' · 选中 ' + event.objectIds.length + ' 个位置';
      document.querySelector('#info').textContent = '首个对象 ID';
      document.querySelector('code').textContent = event.objectIds[0];
    } else {
      save.hidden = true;
      restored = undefined;
      status.textContent = event.code === 'WEBGL_UNAVAILABLE' ? 'WebGL 不可用，请启用图形加速后重试' : event.code;
      action.textContent = '重试';
    }
  },
};
let viewer = createViewer(view, ports);
async function load(sample) {
  const token = ++generation;
  current = sample;
  document.querySelector('#name').textContent = sample.name + ' · v' + sample.source.revision;
  for (const button of document.querySelectorAll('#files button')) {
    button.setAttribute('aria-current', String(button.textContent === sample.name));
  }
  try {
    await viewer.load(sample.source);
    if (token !== generation || sample !== scene) return;
    const view = decodeMVS(scene.mvsj);
    await viewer.setStyle(view.representation, parseInt(view.color.slice(1), 16));
    if (token !== generation) return;
    viewer.setCamera(view.camera);
    const ids = viewer.select(scene.selection);
    restored = viewer.viewState();
    document.querySelector('#info').textContent = view.label + ' · ' + view.representation + ' · ' + view.color;
    status.textContent = '已恢复原选区 · ' + ids.length + ' 个位置';
    save.hidden = !write;
  } catch (error) {
    if (token === generation && events.at(-1)?.type !== 'error') status.textContent = error.message;
  }
}
restore.onclick = () => load(scene);
save.onclick = () => {
  const state = viewer.viewState();
  const mvsj = encodeMVS({ ...decodeMVS(scene.mvsj), camera: viewer.camera() });
  write?.({ selection: state.selection, mvsj });
};
for (const sample of samples) {
  const button = document.createElement('button');
  button.textContent = sample.name;
  button.onclick = () => load(sample);
  document.querySelector('#files').append(button);
}
action.onclick = () => {
  if (action.textContent === '取消') {
    generation++;
    viewer.cancel();
    status.textContent = '已取消';
    action.textContent = '重试';
  } else if (action.textContent === '重试') load(current);
  else viewer.reset();
};
toggle.onclick = () => {
  if (viewer) {
    generation++;
    viewer.dispose();
    viewer = undefined;
    toggle.textContent = '重新挂载';
    status.textContent = '已卸载';
    document.querySelector('#info').textContent = '';
    document.querySelector('code').textContent = '';
  } else {
    viewer = createViewer(view, ports);
    toggle.textContent = '卸载';
    load(current);
  }
  for (const button of document.querySelectorAll('main button')) button.disabled = !viewer;
};
window.demo = { ports, events, load, samples, scene, state: () => restored };
load(current);
