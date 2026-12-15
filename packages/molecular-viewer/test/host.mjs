import { createViewer } from '@open-ai4s/molecular-viewer';
import { samples } from './samples.js';

const view = document.querySelector('#view');
const status = document.querySelector('[role=status]');
const toggle = document.querySelector('#mount');
const action = document.querySelector('#action');
const events = [];
let current = samples[0];
const ports = {
  async read(source) { return samples.find(sample => sample.source.sha256 === source.sha256).bytes; },
  emit(event) {
    events.push(event);
    if (event.type === 'loading') {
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
      status.textContent = event.code === 'WEBGL_UNAVAILABLE' ? 'WebGL 不可用，请启用图形加速后重试' : event.code;
      action.textContent = '重试';
    }
  },
};
let viewer = createViewer(view, ports);
function load(sample) {
  current = sample;
  document.querySelector('#name').textContent = sample.name + ' · v' + sample.source.revision;
  for (const button of document.querySelectorAll('#files button')) {
    button.setAttribute('aria-current', String(button.textContent === sample.name));
  }
  return viewer.load(sample.source).catch(() => {}); // Error details arrive through the event port.
}
for (const sample of samples) {
  const button = document.createElement('button');
  button.textContent = sample.name;
  button.onclick = () => load(sample);
  document.querySelector('#files').append(button);
}
action.onclick = () => {
  if (action.textContent === '取消') {
    viewer.cancel();
    status.textContent = '已取消';
    action.textContent = '重试';
  } else if (action.textContent === '重试') load(current);
  else viewer.reset();
};
toggle.onclick = () => {
  if (viewer) {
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
window.demo = { ports, events, load, samples };
load(current);
