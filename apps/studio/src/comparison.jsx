import React, { useEffect, useRef, useState } from 'react';
import { createViewer } from '@open-ai4s/molecular-viewer';
import { asset, read, refOf } from './api';
import { anchorFor, hydrate } from './structure';
import './comparison.css';

const reasons = {
  'missing-correspondence': '对应缺失', 'ambiguous-correspondence': '对应有歧义',
  'from-changed': '左侧修订已变', 'to-changed': '右侧修订已变',
  'missing-transform': '缺少显示变换', 'frame-mismatch': '坐标系不符', 'unit-mismatch': '单位不符',
  'unknown-direction': '方向不明', 'invalid-matrix': '显示变换无效',
};

export function Comparison({ projectId, docs, pair, model, view, primary, selection, jump, onChange, fail }) {
  const [session, setSession] = useState();
  const host = useRef();
  const choose = useRef();
  choose.current = ids => jump(anchorFor(model.current, ids, 'atom'), 'comparison');
  const item = docs.find(doc => doc.id === pair.ref.id && doc.revision === pair.ref.revision);
  const right = docs.find(doc => doc.kind === 'structure' && doc.id === item?.payload.to.id);
  const left = model.structure;
  useEffect(() => {
    let live = true;
    let animation;
    let renderer;
    setSession(undefined);
    async function start() {
      if (!item || !right) throw Error('缺少固定对照或右侧结构，请重新选择');
      const record = await read('comparison.inspect', { projectId, ref: pair.ref, from: refOf(left), to: refOf(right) });
      const source = await hydrate(projectId, docs, right);
      if (!live) return;
      const linked = pair.enabled && record.mode === 'overlay';
      const overlay = linked && pair.layout === 'overlay';
      const forward = new Map();
      const reverse = new Map();
      if (linked) {
        for (const row of record.rows) {
          if (row.status !== 'unique') continue;
          forward.set(row.rowId, row.objectId);
          reverse.set(row.objectId, row.rowId);
        }
      }
      function backToSource(ids) {
        const targets = ids.map(id => reverse.get(id)).filter(Boolean);
        if (targets.length) choose.current(targets);
      }
      renderer = createViewer(host.current, {
        read: input => asset(projectId, input.sha256),
        emit(event) {
          if (!live || event.type !== 'selection') return;
          backToSource(event.objectIds);
        },
      });
      const input = { ...source.source };
      if (overlay) input.primaryToSource = record.transform.matrix;
      await renderer.load(input);
      if (!live) return;
      renderer.setGranularity('residue');
      await renderer.setStyle('cartoon', 0xe57b30);
      if (!live) return;
      if (overlay) {
        let previous;
        const sync = () => {
          const next = primary.camera();
          const serialized = JSON.stringify(next);
          if (previous !== serialized) renderer.setCamera(next);
          previous = serialized;
          animation = requestAnimationFrame(sync);
        };
        sync();
      } else if (pair.camera) renderer.setCamera(pair.camera);
      view.current = { snapshot: () => ({
        layout: overlay ? 'overlay' : 'side-by-side', enabled: pair.enabled, camera: renderer.camera(),
        from: record.from, to: record.to, reasons: record.reasons,
      }) };
      setSession({ renderer, record, forward, backToSource, overlay, linked, index: source.current });
    }
    start().catch(error => { if (live) fail(error); });
    return () => {
      live = false;
      cancelAnimationFrame(animation);
      renderer?.dispose();
      view.current = undefined;
    };
  // Refreshing the artifact list after saving a note creates fresh JS objects
  // for the same immutable revisions. Keep the attached renderer in that case.
  }, [projectId, pair, item?.id, item?.revision, left.id, left.revision, right?.id, right?.revision]);

  const selected = selection?.anchor.objectIds ?? [];
  const targets = selected.map(id => session?.forward.get(id)).filter(Boolean);
  useEffect(() => {
    if (!session) return;
    if (!targets.length) return session.renderer.clearSelection();
    session.renderer.select({ instanceId: session.index.instance.instanceId, granularity: 'atom', objectIds: targets });
  }, [selection, session]);

  const record = session?.record;
  const links = record?.rows.filter(row => row.status === 'unique') ?? [];
  const current = links.findIndex(row => selected.includes(row.rowId));
  function step(amount) {
    const index = current < 0 ? 0 : (current + amount + links.length) % links.length;
    const picked = session.renderer.select({ instanceId: session.index.instance.instanceId,
      granularity: 'atom', objectIds: [links[index].objectId] });
    session.backToSource(picked);
  }
  return <>
    <div ref={host} className={'view peer' + (session?.overlay ? ' overlay' : '')} data-loaded={!!session}
      aria-label="对照结构" inert={session?.overlay || undefined}/>
    {record && <div className="comparison" data-mode={session.overlay ? 'overlay' : 'side-by-side'}>
      <div><b>{left.name} v{record.from.revision} → {right.name} v{record.to.revision}</b>
        <span>{record.coverage.matched}/{record.coverage.total} 对应</span>
        <button aria-pressed={!session.overlay} onClick={() => onChange({ ...pair, layout: 'side-by-side' })}>并列</button>
        <button disabled={!session.linked} aria-pressed={session.overlay}
          onClick={() => onChange({ ...pair, layout: 'overlay' })}>声明叠合</button>
        <button onClick={() => onChange({ ...pair, enabled: !pair.enabled, layout: 'side-by-side' })}>
          {pair.enabled ? '停用映射' : '启用映射'}</button>
      </div>
      <div role="status">
        {session.linked ? <>
          <button aria-label="上一个对应" onClick={() => step(-1)}>‹</button>
          <span data-pair={current}>{current < 0 ? '选择对应项' : '对应 ' + (current + 1)}</span>
          <button aria-label="下一个对应" onClick={() => step(1)}>›</button>
          <span>{record.method} · {record.version} · Å</span>
        </> : <span>仅并列 · {pair.enabled ? record.reasons.map(reason => reasons[reason] ?? reason).join('，') : '映射已停用'}</span>}
      </div>
    </div>}
  </>;
}
