import React, { useEffect, useRef, useState } from 'react';
import { Copy, History, Search, X } from 'lucide-react';
import { labels, read, refOf, write } from './api';

const kinds = { structure: '结构', selection: '选区', annotation: '标注', measurement: '测量', scene: '场景' };
function summary(item) {
  const { payload } = item;
  if (item.kind === 'annotation') return payload.text;
  if (item.kind === 'selection') return payload.anchor.objectIds.length + ' 个位置';
  if (item.kind === 'measurement') return payload.value.toFixed(4) + ' Å';
  if (item.kind === 'structure') return payload.instance.instanceId + ' · ' + payload.atomCount + ' 个位置';
  if (item.kind !== 'scene') return payload.source ?? payload.manifest?.title ?? item.kind;
  return [payload.display.representation, payload.display.visible === false ? '隐藏' : '显示',
    payload.display.camera?.position?.map(value => value.toFixed(2)).join(', ')].filter(Boolean).join(' · ');
}

export function HistoryPanel({ docs, projectId, workspaceId, writable, open, jump, commit }) {
  const dialog = useRef();
  const search = useRef();
  const button = useRef();
  const [query, setQuery] = useState('');
  const [head, setHead] = useState();
  const [old, setOld] = useState();
  const [paths, setPaths] = useState([]);
  const [draft, setDraft] = useState('');
  const [conflict, setConflict] = useState();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [original, setOriginal] = useState();
  const results = docs.map(item => head?.id === item.id && head.revision > item.revision ? head : item)
    .filter(item => [item.name, item.id, kinds[item.kind], item.payload.text]
    .some(value => value?.toLowerCase().includes(query.toLowerCase().trim())));
  const fixed = ref => read('artifact.get', { projectId, ref });
  const mutable = head && ['scene', 'annotation'].includes(head.kind);
  function show() {
    dialog.current.showModal();
    search.current.focus();
  }
  useEffect(() => {
    const shortcut = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        show();
      }
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);
  async function run(action) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setOriginal(undefined);
    try { await action(); }
    catch (error) {
      if (error.conflict) setConflict(error.conflict.currentRef);
      setMessage(labels[error.message] ?? error.message);
    } finally { setBusy(false); }
  }
  async function compare(previous, current, preserve = false) {
    const { changedPaths } = await read('history.diff', { projectId, from: refOf(previous), to: refOf(current) });
    setHead(current);
    setOld(previous);
    setPaths(changedPaths);
    setConflict(undefined);
    if (!preserve) setDraft(current.payload.text ?? '');
  }
  async function inspect(ref) {
    const item = await fixed(ref);
    const latest = docs.find(doc => doc.id === item.id);
    const current = latest && latest.revision > item.revision ? await fixed(refOf(latest)) : item;
    await compare(item, current);
  }
  async function paste() {
    let pin;
    try { pin = JSON.parse(query); } catch { throw Error('请粘贴完整的固定引用'); }
    if (pin?.projectId !== projectId || pin.workspaceId !== workspaceId) throw Error('工作区或项目不匹配');
    const item = docs.find(doc => doc.id === pin.ref?.id);
    try { await inspect(pin.ref); }
    catch (error) {
      if (item && error.message === 'NOT_FOUND') setOriginal(item);
      throw error;
    }
  }
  async function copy(item) {
    await navigator.clipboard.writeText(JSON.stringify({ workspaceId, projectId, ref: refOf(item) }));
    setMessage('已复制 ' + item.name + ' · v' + item.revision);
  }
  async function locate(item) {
    if (item.kind === 'scene' || item.kind === 'structure') {
      dialog.current.close();
      return open(item);
    }
    const anchor = item.payload.anchor ?? item.payload.from;
    try { await read('selection.resolve', { projectId, anchor }); }
    catch (error) {
      setOriginal({ ...anchor.instance.structure, name: '原始结构' });
      throw error;
    }
    dialog.current.close();
    jump(anchor);
  }
  async function publish(restore) {
    if (restore && !confirm('将 v' + old.revision + ' 的内容恢复为新修订？')) return;
    const expectedRevision = head.revision;
    const result = restore
      ? await write('history.restore', { projectId, ref: refOf(old), expectedRevision })
      : await write('annotation.update', { projectId, id: head.id, expectedRevision, text: draft });
    await commit(result);
    const saved = await fixed(result.output.ref);
    await compare(head, saved);
    setMessage('已提交 v' + saved.revision + ' · 回执 ' + result.receipt.receiptId);
  }
  function clear() {
    setQuery(''); setHead(undefined); setOld(undefined); setConflict(undefined); setOriginal(undefined); setMessage('');
    search.current.focus();
  }
  return <>
    <button ref={button} aria-label="搜索与历史" title="搜索与历史 (Ctrl+K)" onClick={show}><History/></button>
    <dialog ref={dialog} className="history" aria-label="搜索与历史" onClose={() => button.current.focus()}>
      <div className="history-header"><Search/><input ref={search} aria-label="搜索名称或固定引用" placeholder="搜索名称或粘贴固定引用" value={query}
        onChange={e => setQuery(e.target.value)} onKeyDown={e => {
          if (e.key === 'Enter') run(() => query.trim().startsWith('{') ? paste() : results[0] && inspect(refOf(results[0])));
        }}/><button disabled={busy} onClick={clear}>清空</button><button aria-label="关闭历史" onClick={() => dialog.current.close()}><X/></button></div>
      <div className="history-body">
        <div className="matches">{results.map(item => <button key={item.id} className={head?.id === item.id ? 'chosen' : ''}
          onClick={() => run(() => inspect(refOf(item)))}>{item.name}<small>{kinds[item.kind]} v{item.revision}</small></button>)}
          {!results.length && !query.trim().startsWith('{') && <p>没有匹配的产物</p>}
          {query.trim().startsWith('{') && <button onClick={() => run(paste)}>打开固定引用</button>}
        </div>
        <div className="revision">
          {message && <p role="status">{message}</p>}
          {original && <button onClick={() => run(() => inspect(refOf(original)))}>查看原产物 · v{original.revision}</button>}
          {conflict && <button onClick={() => run(async () => compare(head, await fixed(conflict), true))}>重新加载差异</button>}
          {head && <>
            <h2>{head.name} · v{head.revision}</h2>
            {head.restoredFrom && <p>恢复来源 · v{head.restoredFrom.revision}</p>}
            <p>{summary(head)}</p>
            <p>来源 · {head.provenance.operationId} · {head.provenance.actorId}</p>
            <code>{head.id}</code>
            <button onClick={() => run(() => locate(head))}>定位当前版本</button>
            <button onClick={() => run(() => copy(head))}><Copy/>复制产物引用</button>
            {mutable && head.revision > 1 && <div className="versions">
              <label>比较版本 <select value={old.revision} onChange={e => {
                const ref = { id: head.id, revision: Number(e.target.value) };
                run(async () => compare(await fixed(ref), head, true));
              }}>{Array.from({ length: head.revision }, (_, i) => <option value={i+1} key={i}>v{i+1}</option>)}</select> 与 v{head.revision}</label>
              <p>v{old.revision} · {summary(old)}</p><code>{paths.join(' · ') || '内容一致'}</code>
              <button onClick={() => run(() => locate(old))}>定位所选版本</button>
              <button onClick={() => run(() => copy(old))}>复制所选版本</button>
              {writable && <button disabled={busy || !!conflict || old.revision === head.revision} onClick={() => run(() => publish(true))}>恢复所选版本</button>}
            </div>}
            {writable && head.kind === 'annotation' && <div className="versions">
              <label>编辑标注<textarea value={draft} onChange={e => setDraft(e.target.value)} /></label>
              <button className="primary" disabled={busy || !!conflict || !draft.trim() || draft === head.payload.text} onClick={() => run(() => publish(false))}>提交修改</button>
            </div>}
          </>}
          {!head && !message && <p>选择产物，查看固定来源与版本。</p>}
        </div>
      </div>
    </dialog>
  </>;
}
