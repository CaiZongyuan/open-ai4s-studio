import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '@ui-sdk/react/button';
import { Box, Columns2, Download, Focus, FolderOpen, Layers, Maximize,
  Minimize, MousePointer2, PanelLeft, PanelRight, RotateCcw, Save, Upload, X } from 'lucide-react';
import { createViewer, encodeMVS, decodeMVS, isSafeLocalAssetUrl, toMvsInstanceId } from '@open-ai4s/molecular-viewer';
import { createEditor } from '../inspector/editor';
import { request, invoke, read, write, asset, list, importFile, labels, refOf } from './api';
import { hydrate, anchorFor, pickOf } from './structure';
import { Tree, Inspector, Tracks } from './panels';
import { HistoryPanel } from './history';
import { Comparison } from './comparison';
import { notify } from './frame';
import './studio.css';

function App() {
  const [session, setSession] = useState();
  const [project, setProject] = useState();
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef();
  const projectId = project?.projectId;
  function fail(cause) {
    setError(labels[cause.message] ?? cause.message);
    if (['SERVICE_OFFLINE','UNREACHABLE','PERMISSION_DENIED'].includes(cause.message)) setOffline(true);
  }
  async function connect(retry = false) {
    try {
      const info = await request(retry ? '/reconnect' : '/session');
      setSession(info);
      const preferred = info.embedded ? info.projects[0].projectId : localStorage.getItem('project');
      setProject(info.projects.find(item => item.projectId === preferred) ?? info.projects[0]);
      setOffline(false);
      setError('');
    } catch (error) { fail(error); }
  }
  useEffect(() => { connect(); }, []);
  async function load(fileData) {
    setBusy(true);
    try {
      const chosen = project ?? (await write('project.create', { name: '血红蛋白研究' }, 'studio.default')).output;
      const ref = await importFile(chosen.projectId, fileData);
      localStorage.setItem('project', chosen.projectId);
      localStorage.setItem(chosen.projectId, ref.id);
      location.reload();
    } catch (error) { fail(error); setBusy(false); }
  }
  async function sample() {
    const response = await fetch('/1HHO.cif');
    await load(new File([await response.blob()], '1HHO.cif'));
  }
  const imports = session && !session.embedded && !session.readOnly && <>
    <Button disabled={busy} onClick={() => file.current.click()}><Upload/>导入</Button>
    <input ref={file} hidden id="file" type="file" accept=".cif,.mmcif,.pdb" onChange={event => {
      const fileData = event.target.files[0];
      event.target.value = '';
      if (fileData) load(fileData);
    }}/>
  </>;
  const projectMenu = <><span className="brand"><span className="logo"><i/><i/><i/></span><b>Open AI4S <span>Studio</span></b></span>
    {project && <label className="project"><FolderOpen/><select aria-label="项目" value={projectId} onChange={event => {
      localStorage.setItem('project', event.target.value); location.reload();
    }}>{session.projects.map(item => <option key={item.projectId} value={item.projectId}>{item.name}</option>)}</select></label>}</>;
  const empty = <div className="empty"><Box size={36}/><h1>{offline ? '服务离线' : session ? '项目中还没有结构' : '正在连接 Core…'}</h1>
    {session && !session.embedded && !session.readOnly && <Button className="primary" disabled={busy} onClick={sample}>载入 1HHO 示例</Button>}
    {session?.readOnly && <p>当前项目为只读</p>}</div>;
  return <>
    {error && <div className="notice" role="alert">{error}
      {offline && <Button onClick={() => connect(true)}>重新连接</Button>}
      <button aria-label="关闭提示" onClick={() => setError('')}><X/></button></div>}
    {busy && <div className="notice">正在导入并核对原始字节…</div>}
    {project ? <Workbench key={projectId} {...{session, projectId, projectMenu, imports, empty, fail, offline}}/>
      : <><header>{projectMenu}<div className="spacer"/>{imports}</header>{empty}</>}
  </>;
}

function Workbench({ session, projectId, projectMenu, imports, empty, fail, offline }) {
  const [docs, setDocs] = useState([]);
  const [model, setModel] = useState();
  const [selection, setSelection] = useState();
  const [scene, setScene] = useState();
  const [display, setDisplay] = useState('cartoon');
  const [visible, setVisible] = useState(true);
  const [compare, setCompare] = useState(false);
  const [pair, setPair] = useState();
  const pairView = useRef();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [writable, setWritable] = useState(false);
  const [panel, setPanel] = useState('');
  const [focusMode, setFocusMode] = useState(false);
  const [tab, setTab] = useState('序列');
  const [resources, setResources] = useState({});
  const [color, setColor] = useState('chain-id');
  const viewport = useRef();
  const second = useRef();
  const viewer = useRef();
  const editor = useRef();
  const loadId = useRef(0);
  const pickId = useRef(0);
  const delivered = useRef();
  const announced = useRef(false);
  useEffect(() => {
    if (!session.embedded || !ready || !model || announced.current) return;
    announced.current = true;
    notify('ready', { structure: refOf(model.structure), scene: scene && refOf(scene) });
  }, [ready, model, scene, session]);
  useEffect(() => {
    const event = selection?.event;
    if (!ready || !event || event.projectId !== projectId || delivered.current === event.eventId) return;
    delivered.current = event.eventId;
    window.dispatchEvent(new CustomEvent('studio-selection', { detail: structuredClone(event) }));
    notify('selection.changed', { ...event, anchor: selection.anchor });
  }, [selection, projectId, ready]);
  const trigger = useRef();
  const project = input => ({ ...input, projectId });
  const refresh = async () => {
    const items = await list(projectId);
    setDocs(items);
    return items;
  };
  const commit = async result => {
    setReceipt(result.receipt.receiptId);
    await refresh();
  };
  function closePanel() {
    setPanel('');
    trigger.current?.focus();
  }
  function openPanel(side, target) {
    trigger.current = target;
    setPanel(side);
    requestAnimationFrame(() => document.querySelector('.' + side + ' .close')?.focus());
  }
  function mark() { if (ready && writable) setDirty(true); }
  function clear() {
    pickId.current++;
    viewer.current.clearSelection();
    setSelection(undefined);
    editor.current?.select();
    mark();
  }
  async function locate(anchor, focus = false, fromCanvas = false, source = model, origin = 'studio') {
    const token = ++pickId.current;
    try {
      const { anchor: resolved } = await read('selection.resolve', project({ anchor }));
      if (token !== pickId.current) return;
      const index = source.indexes.get(resolved.instance.instanceId);
      if (!index || index.instance.structure.id !== resolved.instance.structure.id ||
          index.instance.structure.revision !== resolved.instance.structure.revision) throw Error('UNRESOLVED_SELECTION');
      const ids = viewer.current.select(pickOf(resolved), focus);
      if (ids.length !== resolved.objectIds.length || ids.some((id, i) => id !== resolved.objectIds[i])) throw Error('UNRESOLVED_SELECTION');
      const event = { eventId: crypto.randomUUID(), origin: fromCanvas ? 'viewer' : origin,
        viewId: 'primary', projectId, artifactRef: resolved.instance.structure, objectIds: ids };
      setSelection({ anchor: resolved, atom: index.byId.get(ids[0]), event });
      editor.current?.select(resolved, fromCanvas);
      if (fromCanvas || focus) mark();
    } catch (error) { if (token === pickId.current) fail(error); }
  }
  function cancel() {
    loadId.current++; pickId.current++;
    viewer.current?.cancel();
    editor.current?.select();
    setModel(undefined); setSelection(undefined); setScene(undefined);
    setReady(false); setLoading(false); setCompare(false); setPair(undefined);
  }
  async function open(item, items = docs, fixedAnchor) {
    if (draft) return fail(Error('请先提交或取消检查器中的草稿'));
    if (dirty && !confirm('离开当前场景并放弃未保存的视角与选区？')) return;
    cancel();
    const token = loadId.current;
    setLoading(true);
    try {
      const saved = item.kind === 'scene' ? item : undefined;
      const state = saved?.payload;
      const structure = saved ? await read('artifact.get', project({ ref: state.structure })) : item;
      const source = await hydrate(projectId, items, structure);
      if (token !== loadId.current) return;
      setModel(source);
      await viewer.current.load(source.source);
      if (token !== loadId.current) return;
      viewer.current.setGranularity('residue');
      const mvs = state?.mvs && decodeMVS(JSON.stringify(state.mvs));
      const style = state?.display.representation ?? mvs?.representation ?? 'cartoon';
      const tint = state?.display.color ?? (mvs ? parseInt(mvs.color.slice(1), 16) : 'chain-id');
      if (style !== 'cartoon' || tint !== 'chain-id') await viewer.current.setStyle(style, tint);
      if (token !== loadId.current) return;
      const camera = state?.display.camera ?? mvs?.camera;
      if (camera) viewer.current.setCamera(camera);
      const shown = state?.display.visible ?? true;
      viewer.current.setVisible(shown);
      setDisplay(style); setColor(tint); setVisible(shown); setScene(saved);
      const anchor = fixedAnchor ?? state?.display.anchor ?? (state?.selection &&
        (await read('selection.get', project({ ref: state.selection }))).anchor);
      if (token !== loadId.current) return;
      if (anchor) await locate(anchor, false, false, source);
      else if (!saved && source.ligands.length) await locate(anchorFor(source.current, source.ligands[0].ids, 'residue'), false, false, source);
      if (token !== loadId.current) return;
      if (state?.comparison) setPair({ ...state.display.comparison, ref: state.comparison });
      setResources(state?.display.resources ?? {});
      setTab(state?.display.track ?? '序列');
      setDirty(false); setReady(true);
      if (!session.embedded) localStorage.setItem(projectId, item.id);
    } catch (error) { if (token === loadId.current) fail(error); }
    finally { if (token === loadId.current) setLoading(false); }
  }

  useEffect(() => {
    let live = true;
    viewer.current = createViewer(viewport.current, {
      read: source => asset(projectId, source.sha256),
      emit: event => {
        if (event.type === 'selection') handlePick.current?.(event);
        if (event.type === 'error') fail(Error(event.code));
      },
    });
    async function boot() {
      const { operations } = await read('operation.list', { projectId });
      const items = await refresh();
      if (!live) return;
      const canWrite = !session.readOnly && operations.some(entry => entry.id === 'annotation.create');
      setWritable(canWrite);
      const preferred = session.embedded ? undefined : localStorage.getItem(projectId);
      const start = session.scene ? await read('artifact.get', { projectId, ref: session.scene })
        : items.find(item => item.id === preferred) ?? items.find(item => item.kind === 'structure');
      if (!live) return;
      if (start) await open(start, items);
      else setLoading(false);
    }
    boot().catch(error => { setLoading(false); fail(error); });
    return () => { live = false; loadId.current++; pickId.current++; viewer.current.dispose(); };
  }, [projectId]);
  const handlePick = useRef();
  useEffect(() => {
    if (!session.embedded || !ready) return;
    let active = true;
    const locateSaved = async event => {
      const token = ++pickId.current;
      try {
        const { anchor } = await read('selection.get', { projectId, ref: event.detail });
        if (active && token === pickId.current) jump(anchor, 'host');
      } catch (error) { if (active && token === pickId.current) fail(error); }
    };
    window.addEventListener('studio-locate', locateSaved);
    return () => { active = false; window.removeEventListener('studio-locate', locateSaved); };
  }, [session, ready, projectId, model, visible]);
  handlePick.current = event => {
    if (!ready || !visible) return;
    const target = model?.indexes.get(event.instanceId);
    if (!target) return fail(Error('INSTANCE_MISMATCH'));
    locate(anchorFor(target, event.objectIds, event.granularity), false, true);
  };
  useEffect(() => {
    if (!writable) return;
    editor.current = createEditor({ projectId, read, invoke, onSaved: commit, onDraft: setDraft,
      setLevel(level) { window.document.querySelector('#level').value = level; viewer.current.setGranularity(level); } });
    if (selection) editor.current.select(selection.anchor);
    return () => editor.current.dispose();
  }, [writable]);
  useEffect(() => {
    const before = event => { event.preventDefault(); event.returnValue = true; };
    if (dirty || draft) window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [dirty, draft]);
  useEffect(() => {
    const escape = event => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) { closePanel(); setFocusMode(false); }
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, []);
  useEffect(() => {
    if (!compare || !model) return;
    const instance = createViewer(second.current, { read: source => asset(projectId, source.sha256), emit() {} });
    instance.load(model.source).catch(fail);
    return () => instance.dispose();
  }, [compare, model]);

  async function changeStyle(type) {
    try {
      await viewer.current.setStyle(type, color);
      if (selection) viewer.current.select(pickOf(selection.anchor));
      setDisplay(type); mark();
    } catch (error) { fail(error); }
  }
  async function save(copy) {
    const name = copy || !scene ? prompt('场景名称', '复合物全景')?.trim() : scene.name;
    if (!name) return;
    const anchor = selection?.anchor;
    const index = anchor ? model.indexes.get(anchor.instance.instanceId) : model.current;
    const { structure, assemblyId, operatorId, modelId } = index.instance;
    const linked = docs.filter(item => item.sources.some(ref => ref.id === structure.id && ref.revision === structure.revision));
    const matching = linked.find(doc => doc.kind === 'selection' && anchor &&
      JSON.stringify(doc.payload.anchor.objectIds) === JSON.stringify(anchor.objectIds));
    const camera = viewer.current.camera();
    const payload = { structure, selection: matching && refOf(matching),
      annotations: linked.filter(item => item.kind === 'annotation').map(refOf),
      measurements: linked.filter(item => item.kind === 'measurement').map(refOf),
      display: { camera, visible, anchor, representation: display, color, renderer: 'Mol* 5.14.0', track: tab, resources } };
    if (pair) {
      if (!pairView.current) return fail(Error('请等待对照视图就绪'));
      payload.comparison = pair.ref;
      payload.display.comparison = pairView.current.snapshot();
    }
    const mvsFormat = index.format === 'PDB' ? 'pdb' : 'mmcif';
    const rawName = model.structure.name;
    const mvsUrl = isSafeLocalAssetUrl(rawName) ? rawName : structure.id + (mvsFormat === 'pdb' ? '.pdb' : '.cif');
    const availableModels = index.availableModels;
    const modelIndex = availableModels?.length > 1 ? Math.max(0, availableModels.indexOf(modelId)) : undefined;
    const pickedAtom = anchor && index.byId.get(anchor.objectIds[0]);
    const chainSelector = pickedAtom?.labelAsymId ? { label_asym_id: pickedAtom.labelAsymId }
      : pickedAtom?.authAsymId ? { auth_asym_id: pickedAtom.authAsymId } : undefined;
    const mvsSelector = assemblyId && operatorId
      ? { instance_id: toMvsInstanceId(operatorId), ...(chainSelector ?? {}) }
      : (chainSelector ?? 'all');
    payload.mvs = JSON.parse(encodeMVS({
      url: mvsUrl,
      format: mvsFormat,
      ...(assemblyId ? { assemblyId } : {}),
      ...(operatorId ? { operator: operatorId } : {}),
      ...(modelIndex !== undefined ? { modelIndex } : {}),
      selector: mvsSelector,
      label: name,
      camera,
      representation: display,
      color: typeof color === 'number' ? '#' + color.toString(16).padStart(6, '0') : '#00b8ae',
    }));
    const result = scene && !copy
      ? await write('scene.save', project({ id: scene.id, expectedRevision: scene.revision, scene: payload }))
      : await write('scene.create', project({ name, scene: payload }));
    await commit(result);
    const saved = await read('artifact.get', project({ ref: result.output.ref }));
    setScene(saved); setDirty(false);
    if (!session.embedded) localStorage.setItem(projectId, saved.id);
  }
  async function exportMvs() {
    const { mvsj } = await read('scene.exportMVS', project({ ref: refOf(scene) }));
    const a = document.createElement('a');
    a.download = scene.name + '.mvsj';
    a.href = URL.createObjectURL(new Blob([mvsj], { type: 'application/json' }));
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function jump(anchor, origin = 'studio') {
    const ref = anchor.instance.structure;
    if (!model || ![...model.indexes.values()].some(({ instance }) =>
      instance.structure.id === ref.id && instance.structure.revision === ref.revision)) {
      const token = ++pickId.current;
      try {
        const source = await read('artifact.get', project({ ref }));
        if (token === pickId.current) await open(source, docs, anchor);
      } catch (error) { if (token === pickId.current) fail(error); }
      return;
    }
    if (!visible) { setVisible(true); viewer.current.setVisible(true); }
    locate(anchor, true, false, model, origin);
  }
  function toggle() {
    if (!ready) return;
    viewer.current.setVisible(!visible); setVisible(!visible); mark();
  }
  const selected = selection?.anchor;
  const comparisons = docs.filter(item => item.kind === 'comparison' && item.payload.from.id === model?.structure.id);
  function changePair(next) {
    setCompare(false);
    setPair(next);
    mark();
  }
  const side = { docs, model, scene, selection, writable, open, jump, closePanel, visible, toggle, tab, setTab, fail,
    projectId, workspaceId: session.workspaceId, ready, session, commit, refresh, resources,
    updateResource: (key, value) => { setResources(previous => ({ ...previous, [key]: value })); mark(); } };
  return <div className={'studio ' + (focusMode ? 'focus ' : '') + (panel ? 'show-' + panel : '')}>
    <header>{projectMenu}<span className="scene-title">/　{scene?.name ?? '复合物全景'} {scene && ' · v' + scene.revision}</span>
      <div className="spacer"/><HistoryPanel {...side} commit={commit}/>{imports}
      {scene?.payload.mvs && <Button onClick={() => exportMvs().catch(fail)}><Download/>导出</Button>}
      {writable && <Button className="primary" disabled={!ready || draft} onClick={() => save(false).catch(fail)}><Save/>保存场景</Button>}
    </header>
    <div className="shell">
      <Tree {...side} create={() => save(true).catch(fail)}/>
      <main>
        <nav><button className="mobile" aria-label="打开项目资源" onClick={e => openPanel('left', e.currentTarget)}><PanelLeft/></button>
          <button className={!compare && !pair ? 'active' : ''} onClick={() => { setCompare(false); if (pair) changePair(); }}><Box/>三维结构</button>
          <button className={compare ? 'active' : ''} disabled={!ready} onClick={() => { if (pair) changePair(); setCompare(!compare); }}><Columns2/>视角对比</button>
          {comparisons.length > 0 && <select aria-label="跨资源对照" disabled={!ready} value={pair?.ref.id ?? ''}
            onChange={e => {
              const record = comparisons.find(item => item.id === e.target.value);
              changePair(record && { ref: refOf(record), layout: 'side-by-side', enabled: true });
            }}>
            <option value="">跨资源对照</option>
            {comparisons.map(item => <option key={item.id} value={item.id}>{item.name} · v{item.revision}</option>)}
          </select>}
          <div className="spacer"/><Layers/><select aria-label="表示" value={display} disabled={!ready} onChange={e => changeStyle(e.target.value)}>
            <option value="cartoon">丝带</option><option value="spacefill">空间填充</option></select>
          <button aria-label="专注模式" onClick={() => setFocusMode(!focusMode)}>{focusMode ? <Minimize/> : <Maximize/>}</button>
          <button className="mobile" aria-label="打开检查器" onClick={e => openPanel('right', e.currentTarget)}><PanelRight/></button>
        </nav>
        <div className="stage" data-ready={ready} onWheel={mark} onPointerUp={mark} onKeyDown={mark}>
          <div className="view" ref={viewport}/>{compare && <div className="view other" ref={second}/>}
          {pair && ready && <Comparison key={pair.ref.id} {...side} pair={pair} primary={viewer.current}
            view={pairView} onChange={changePair}/>}
          {loading && <div className="empty">正在核对结构与来源…<button onClick={cancel}>取消</button></div>}
          {!loading && !ready && empty}
          {ready && <><span className="caption">{model.structure.name}　v{model.structure.revision}　{compare && '同一来源 · 独立视角'}</span>
            <div className="tools"><MousePointer2/><select id="level" aria-label="拾取粒度" defaultValue="residue" onChange={e => viewer.current.setGranularity(e.target.value)}>
              <option value="atom">原子</option><option value="residue">残基</option><option value="chain">链</option></select>
              <button aria-label="聚焦选区" disabled={!selected} onClick={() => jump(selected)}><Focus/></button>
              <button aria-label="清除选区" onClick={clear}><X/></button>
              <button onClick={() => { viewer.current.reset(); mark(); }} aria-label="复位"><RotateCcw/></button>
            </div></>}
        </div>
        <Tracks {...side}/>
      </main>
      <Inspector {...side}/>
    </div>
    <footer><span className={offline ? 'offline' : 'online'}>{offline ? '服务离线' : '本地服务'}</span>
      <span id="access">{writable ? '可编辑' : '只读'}</span><span>{dirty || draft ? '未保存' : '已同步'}</span>
      {receipt && <span title={receipt}>回执 {receipt}</span>}<div className="spacer"/>
      {selected && <span>{selected.instance.instanceId}　·　{selected.objectIds.length} 个位置</span>}
    </footer>
  </div>;
}

const root = createRoot(document.getElementById('root'));
window.addEventListener('studio-ended', () => root.render(<div className="empty">编辑会话已结束</div>), { once: true });
root.render(<App/>);
