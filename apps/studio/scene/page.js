import { createViewer, encodeMVS, decodeMVS } from '@open-ai4s/molecular-viewer';

const byId = id => document.getElementById(id);
const status = document.querySelector('output');
const resources = document.querySelector('.resources');
const host = await window.project();
const call = async (id, input, options) => {
  const reply = await window.sceneOperation(id, { ...input, projectId: host.projectId }, options);
  if (reply.error) throw Error([reply.error, ...(reply.missing ?? [])].join(' · '));
  return reply.output;
};
let generation = 0;
let current;
let renderer;
const viewer = createViewer(byId('view'), {
  async read(source, signal) {
    const { base64 } = await call('asset.read', { assetId: source.sha256 });
    signal.throwIfAborted();
    return Uint8Array.fromBase64(base64);
  },
  emit(event) {
    if (event.type === 'ready') renderer = event.renderer;
    if (event.type === 'error') status.textContent = event.code;
  },
});
function setPanel(show) {
  resources.hidden = !show;
  byId('panel').setAttribute('aria-expanded', String(show));
}
function visibility() {
  viewer.setVisible(byId('visible').checked);
  byId('tag').hidden = !byId('visible').checked;
}
function style() {
  return viewer.setStyle(byId('style').value, parseInt(byId('color').value.slice(1), 16));
}
function cancel() {
  generation++;
  current = undefined;
  viewer.cancel();
  byId('tag').textContent = byId('selection').textContent = byId('info').textContent = '';
  byId('save').disabled = byId('export').disabled = true;
  status.textContent = '已卸载';
}
function addRevision(ref) {
  const button = document.createElement('button');
  button.textContent = '修订 ' + ref.revision;
  button.onclick = () => load(ref);
  byId('versions').append(button);
}
async function load(ref, file) {
  cancel();
  const token = generation;
  status.textContent = '正在核对场景…';
  try {
    const scene = ref ? (await call('artifact.get', { ref })).payload : host.scene;
    const text = file ? await file.text() : (await call('scene.exportMVS', { ref })).mvsj;
    const state = decodeMVS(text);
    const structure = await call('artifact.get', { ref: scene.structure });
    const { instance, format, parserVersion } = structure.payload;
    if ((state.operator ?? undefined) !== (instance.operatorId ?? undefined)) throw Error('INSTANCE_MISMATCH · 请使用当前装配实例');
    const { anchor } = await call('selection.get', { ref: scene.selection });
    if (generation !== token) return;
    await viewer.load({
      ...scene.structure, format, parserVersion, sha256: instance.sha256,
      modelId: instance.modelId, assemblyId: instance.assemblyId, operatorId: instance.operatorId,
    });
    if (generation !== token) return;
    setPanel(scene.display.resources ?? true);
    byId('visible').checked = scene.display.visible ?? true;
    byId('style').value = state.representation;
    byId('color').value = state.color;
    byId('label').value = byId('tag').textContent = state.label;
    await style();
    if (generation !== token) return;
    viewer.setCamera(state.camera);
    const ids = viewer.select({ ...anchor, instanceId: anchor.instance.instanceId });
    if (ids.length !== anchor.objectIds.length || ids.some((id, i) => id !== anchor.objectIds[i])) throw Error('IDENTITY_MISMATCH');
    visibility();
    byId('source').textContent = '结构 v' + scene.structure.revision + (state.operator ? ' · 操作符 ' + state.operator : '');
    byId('digest').textContent = instance.sha256;
    byId('selection').textContent = '已保存选区 v' + scene.selection.revision + ' · ' + ids.length + ' 个位置';
    byId('info').textContent = renderer + ' · ' + (ref ? '场景 v' + ref.revision : '外部 MVSJ 草案');
    current = { ref, scene, state };
    byId('save').disabled = false;
    byId('export').disabled = !ref;
    status.textContent = ref ? '已恢复修订 ' + ref.revision : '已导入本地场景';
    window.dispatchEvent(new CustomEvent('scene-ready', { detail: { ref, ids, camera: viewer.camera(), state, renderer } }));
  } catch (error) {
    if (token === generation) {
      cancel();
      status.textContent = error.message.includes('NOT_FOUND') ? '缺少固定资产或引用 · ' + error.message : error.message;
    }
  }
}
byId('style').onchange = byId('color').onchange = () => current && style();
byId('visible').onchange = visibility;
byId('label').oninput = () => { byId('tag').textContent = byId('label').value; };
byId('panel').onclick = () => setPanel(resources.hidden);
byId('cancel').onclick = cancel;
byId('file').onchange = event => {
  const file = event.target.files[0];
  if (file) void load(undefined, file);
  event.target.value = '';
};
byId('save').onclick = async () => {
  const draft = current;
  byId('save').disabled = true;
  try {
    const view = { ...draft.state, label: byId('label').value, camera: viewer.camera(),
      representation: byId('style').value, color: byId('color').value };
    const scene = { ...draft.scene, mvs: JSON.parse(encodeMVS(view)),
      display: { resources: !resources.hidden, visible: byId('visible').checked, renderer } };
    const ref = draft.ref;
    const input = ref ? { id: ref.id, expectedRevision: ref.revision, scene } : { name: view.label, scene };
    const result = await call(ref ? 'scene.save' : 'scene.create', input, { idempotencyKey: crypto.randomUUID() });
    if (current !== draft) return;
    draft.ref = result.ref;
    addRevision(result.ref);
    byId('export').disabled = false;
    byId('info').textContent = renderer + ' · 场景 v' + result.ref.revision;
    status.textContent = '已保存修订 ' + result.ref.revision;
  } catch (error) {
    if (current === draft) status.textContent = error.message + ' · 已保留草案';
  } finally {
    if (current === draft) byId('save').disabled = false;
  }
};
byId('export').onclick = async () => {
  const draft = current;
  try {
    const { mvsj, asset } = await call('scene.exportMVS', { ref: draft.ref });
    if (draft !== current) return;
    const link = document.createElement('a');
    link.download = 'scene.mvsj';
    link.href = URL.createObjectURL(new Blob([mvsj], { type: asset.mediaType }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    status.textContent = '已导出 · SHA-256 ' + asset.sha256;
  } catch (error) {
    if (draft === current) status.textContent = error.message;
  }
};
window.addEventListener('pagehide', () => { cancel(); viewer.dispose(); }, { once: true });
host.refs.forEach(addRevision);
if (host.start) void load(host.start);
