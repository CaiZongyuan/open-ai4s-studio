import { createViewer } from '@open-ai4s/molecular-viewer';
import { createEditor } from './editor.js';

const $ = selector => document.querySelector(selector);
const status = $('output');
const { projectId, workspaceId, refs, distance } = await window.project();
const read = async (id, input) => {
  const { output, error } = await window.readOperation(id, { projectId, ...input });
  if (error) throw new Error(error);
  return output;
};
const copies = new Map();
let viewer;
let active;
let generation = 0;
let hidden = false;
const editor = window.actionPort && createEditor({
  projectId, read, invoke: window.actionPort,
  locate: anchor => locate({ workspaceId, projectId, anchor }, true),
  setLevel(level) {
    $('#level').value = level;
    viewer.setGranularity(level);
  },
});

function message(error) {
  const labels = {
    PERMISSION_DENIED: '当前身份无读取权限，请恢复授权后重试。',
    PROJECT_MISMATCH: '引用来自其他项目，请切换到原项目。',
    AMBIGUOUS_OPERATOR: '两个实例都有 HEM 143，请在左栏选择实例。',
    INSTANCE_MISMATCH: '该对称实例未导入当前项目，无法拾取。',
    HIDDEN: '目标已隐藏，显示结构后可重新定位。',
    NOT_FOUND: '来源版本已更换，请重新选择当前结构。',
    UNRESOLVED_SELECTION: '来源或对象已改变，请重新选择。',
  };
  status.textContent = labels[error.message] ?? '无法定位 · ' + error.message;
}

function clear() {
  generation++;
  viewer?.clearSelection();
  active = undefined;
  editor?.select();
  $('article').hidden = $('#retry').hidden = $('#focus').disabled = true;
  status.textContent = '点击结构或从左栏选择对象';
}

function show(anchor, atom) {
  const { instance, objectIds, granularity } = anchor;
  $('h1').textContent = granularity === 'chain' ? '链 ' + atom.labelAsymId :
    atom.authCompId + ' ' + atom.authSeqId + (granularity === 'atom' ? ' · ' + atom.authAtomId : '');
  const fields = {
    来源: '1HHO.cif · v' + instance.structure.revision,
    装配: instance.assemblyId,
    操作符: instance.operatorId,
    作者链: atom.authAsymId,
    标签链: atom.labelAsymId,
    原子位置: objectIds.length,
    固定来源: instance.structure.id,
  };
  $('dl').replaceChildren();
  for (const [key, value] of Object.entries(fields)) {
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = key;
    description.textContent = value;
    $('dl').append(term, description);
  }
  $('code').textContent = objectIds.join(' ');
  status.textContent = 'Core 已核对 · ' + instance.instanceId;
  $('article').hidden = $('#focus').disabled = false;
  window.dispatchEvent(new CustomEvent('resolved', { detail: anchor }));
}

async function locate(pin, focus = false, fromCanvas = false) {
  const token = ++generation;
  $('#retry').hidden = true;
  try {
    if (pin.projectId !== projectId || pin.workspaceId !== workspaceId) throw new Error('PROJECT_MISMATCH');
    if (hidden) throw new Error('HIDDEN');
    const { anchor } = await read('selection.resolve', { anchor: pin.anchor });
    if (token !== generation) return;
    const { instanceId } = anchor.instance;
    const copy = copies.get(instanceId);
    if (!copy || copy.instance.structure.id !== anchor.instance.structure.id) throw new Error('NOT_FOUND');
    const ids = viewer.select({ instanceId, objectIds: anchor.objectIds, granularity: anchor.granularity }, focus);
    if (ids.length !== anchor.objectIds.length || ids.some((id, i) => id !== anchor.objectIds[i])) {
      throw new Error('UNRESOLVED_SELECTION');
    }
    active = { projectId, workspaceId, anchor };
    show(anchor, copy.atoms.get(ids[0]));
    editor?.select(anchor, fromCanvas);
  } catch (error) {
    if (token !== generation) return;
    clear();
    message(error);
    $('#retry').hidden = false;
    $('#retry').onclick = () => locate(pin, focus);
  }
}

function pick({ instanceId, objectIds, granularity }, fromCanvas = false) {
  const target = copies.get(instanceId);
  if (!target) return message(new Error('INSTANCE_MISMATCH'));
  const { instance, parserVersion } = target;
  return locate({ projectId, workspaceId,
    anchor: { kind: 'molecular-object', instance, parserVersion, objectIds, granularity } }, false, fromCanvas);
}

async function start() {
  const token = ++generation;
  copies.clear();
  $('#copies').replaceChildren();
  const structures = {};
  const asset = async assetId => Uint8Array.fromBase64((await read('asset.read', { assetId })).base64);
  for (const ref of refs) {
    const { assets, payload } = await read('artifact.get', { ref });
    const { instance, parserVersion } = payload;
    const { atoms } = JSON.parse(new TextDecoder().decode(await asset(assets[1].assetId)));
    if (token !== generation) return;
    copies.set(instance.instanceId, { instance, parserVersion, atoms: new Map(atoms.map(atom => [atom.objectId, atom])) });
    structures[instance.operatorId] = ref;
    const button = document.createElement('button');
    button.textContent = '实例 ' + instance.operatorId + '　·　HEM 143';
    const heme = atoms.filter(a => a.authAsymId === 'A' && a.authSeqId === '143' && a.authCompId === 'HEM');
    if (heme.length) {
      button.onclick = () => pick({ instanceId: instance.instanceId, granularity: 'residue', objectIds: heme.map(a => a.objectId) });
      $('#copies').append(button);
    }
  }
  const { instance, parserVersion } = copies.values().next().value;
  const measurement = await read('artifact.get', { ref: distance });
  if (token !== generation) return;
  $('#distance').textContent = measurement.payload.value.toFixed(4) + ' Å';
  viewer = createViewer($('#view'), {
    read: source => asset(source.sha256),
    emit(event) {
      if (event.type === 'ready') {
        viewer.setGranularity($('#level').value);
        document.body.dataset.ready = 'true';
        $('main').inert = false;
        $('#toggle').disabled = false;
        clear();
      } else if (event.type === 'selection') pick(event, true);
      else if (event.type === 'error') message(new Error(event.code));
    },
  });
  await viewer.load({
    ...refs[0], sha256: instance.sha256, format: 'mmCIF', parserVersion,
    modelId: instance.modelId, assemblyId: instance.assemblyId, copies: structures,
  });
  await editor?.refresh();
}

$('#both').onclick = () => {
  const matches = document.querySelectorAll('#copies button');
  if (matches.length === 1) return matches[0].click();
  clear();
  message(new Error(matches.length ? 'AMBIGUOUS_OPERATOR' : 'NOT_FOUND'));
};
for (const button of document.querySelectorAll('.fold')) {
  button.onclick = () => {
    const panel = $('.' + button.dataset.panel);
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
  };
}
$('#clear').onclick = clear;
$('#focus').onclick = () => locate(active, true);
$('#reset').onclick = () => viewer.reset();
$('#level').onchange = () => viewer.setGranularity($('#level').value);
$('#visible').onclick = () => {
  hidden = !hidden;
  viewer.setVisible(!hidden);
  $('#visible').textContent = hidden ? '显示' : '隐藏';
  $('#focus').disabled = hidden || !active;
  if (hidden) { generation++; message(new Error('HIDDEN')); }
  else if (active) locate(active);
  else clear();
};
$('#representation').onchange = $('#color').onchange = async () => {
  const owner = viewer;
  $('#representation').disabled = $('#color').disabled = true;
  try {
    await owner.setStyle($('#representation').value, $('#color').value);
    if (owner === viewer && active && !hidden) await locate(active);
  } catch (error) { if (owner === viewer) message(error); }
  finally { $('#representation').disabled = $('#color').disabled = false; }
};
$('#copy').onclick = async () => {
  const value = JSON.stringify(active);
  $('textarea').value = value;
  try { await navigator.clipboard.writeText(value); status.textContent = '已复制固定引用'; }
  catch { $('textarea').select(); status.textContent = '按 Ctrl+C 复制选中的引用'; }
};
$('#paste').onclick = () => {
  try { locate(JSON.parse($('textarea').value), true); }
  catch { status.textContent = '引用格式无效，请重新粘贴'; }
};
$('#toggle').onclick = () => {
  if (viewer) {
    editor?.dispose();
    clear();
    viewer.dispose();
    viewer = undefined;
    document.body.dataset.ready = 'false';
    $('main').inert = true;
    $('#toggle').textContent = '重新挂载';
    status.textContent = '已卸载';
  } else location.reload();
};
start().catch(error => {
  message(error);
  $('#toggle').textContent = '重新载入';
  $('#toggle').disabled = false;
  $('#toggle').onclick = () => location.reload();
});
