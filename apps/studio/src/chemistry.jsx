import React, { useEffect, useMemo, useState } from 'react';
import { asset } from './api';
import { anchorFor } from './structure';
import './chemistry.css';

const reasons = {
  'no-pair': '未提供对应', 'unknown-object': '对象不存在', 'duplicate-row': '来源行重复',
  'multiple-pairs': '对应有歧义', 'reverse-collision': '反向对应不唯一',
};
const matches = (ref, item) => ref.id === item.id && ref.revision === item.revision;

// Keep source coordinates and proportions. Only fit the supplied points to the viewport.
function positions(rows) {
  const points = rows.filter(row => row.position).map(row => row.position);
  if (!points.length) return [];
  const xs = points.map(point => point[0]);
  const ys = points.map(point => point[1]);
  const left = Math.min(...xs), top = Math.min(...ys);
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top;
  const scale = Math.min(224 / (width || 1), 148 / (height || 1));
  return rows.map(row => row.position && ({
    x: 132 + (row.position[0] - left - width / 2) * scale,
    y: 94 + (row.position[1] - top - height / 2) * scale,
  }));
}

function Drawing({ data, index, mapping, selection, jump }) {
  const [hint, setHint] = useState('');
  const points = useMemo(() => positions(data.rows), [data]);
  const links = new Map(mapping?.payload.rows.map(row => [row.rowId, row]));
  const byId = new Map();
  data.rows.forEach((row, i) => byId.set(row.rowId, byId.has(row.rowId) ? undefined : points[i]));
  const selected = new Set(selection?.anchor.objectIds);
  const missing = data.rows.filter(row => !row.position).length;
  const independent = !mapping || !index || !mapping.payload.coverage.matched;
  const reason = !mapping ? '缺少唯一映射' : !index ? '结构修订不匹配' : '没有可用的唯一对应';
  return <>
    {points.length > 0 && <div className="chem-drawing" aria-label="二维显示记录">
      <svg viewBox="0 0 264 188" aria-hidden="true">
        {data.edges?.map(({ from, to, label }, i) => {
          const a = byId.get(from), b = byId.get(to);
          if (!a || !b) return null;
          return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}><title>{label}</title></line>;
        })}
      </svg>
      {data.rows.map((row, i) => {
        const point = points[i];
        if (!point) return null;
        const link = links.get(row.rowId);
        const valid = link?.status === 'unique' && index?.byId.has(link.objectId);
        const detail = [row.label, row.number, row.conformer, row.stereo,
          !valid && (reasons[link?.reason] ?? reason)].filter(Boolean).join(' · ');
        return <button type="button" key={row.rowId + ':' + i} aria-label={detail} title={detail}
          style={{ left: point.x / 264 * 100 + '%', top: point.y / 188 * 100 + '%' }}
          data-chem={row.rowId} aria-pressed={Boolean(valid && selected.has(link.objectId))} aria-disabled={!valid}
          onMouseEnter={() => setHint(detail)} onFocus={() => setHint(detail)}
          onClick={() => {
            setHint(detail);
            if (valid) jump(anchorFor(index, [link.objectId], 'atom'), 'chemical');
          }}>{row.label}</button>;
      })}
    </div>}
    <div role="status" className="chem-hint">
      {independent ? reason + ' · 仅显示二维记录' : '唯一对应 ' + mapping.payload.coverage.matched + ' / ' + data.rows.length}
      {missing > 0 && <div>{missing} 行缺少二维坐标</div>}
      {hint && <div>{hint}</div>}
    </div>
  </>;
}

function Record({ item, projectId, docs, model, selection, jump, readAsset = asset }) {
  const [data, setData] = useState();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const mappings = docs.filter(doc => doc.kind === 'mapping' && matches(doc.payload.from, item));
  const mapping = mappings.length === 1 ? mappings[0] : undefined;
  const index = mapping && [...model.indexes.values()].find(entry => matches(mapping.payload.to, entry.instance.structure));
  const original = item.assets[0];
  useEffect(() => {
    let active = true;
    async function load() {
      const bytes = await readAsset(projectId, original.assetId);
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
      if (digest !== original.sha256) throw Error('DIGEST_MISMATCH');
      const record = JSON.parse(new TextDecoder().decode(bytes));
      if (active) setData(record);
    }
    load().catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [projectId, original?.assetId, original?.sha256, attempt, readAsset]);
  if (error) return <p role="alert">二维资源不可用，三维选区已保留。<button onClick={() => {
    setError(false); setAttempt(attempt + 1);
  }}>重试读取</button></p>;
  if (!data) return <p>核对二维记录…</p>;
  return <>
    <Drawing {...{ data, index, mapping, selection, jump }}/>
    <div className="chem-source">{data.accession} · {data.version} · {data.numbering}<br/>{data.source}</div>
    <details><summary>固定来源</summary><code>资源 v{item.revision} · {item.id}<br/>{original.sha256}
      {mapping && <><br/>映射 v{mapping.revision} · {mapping.id}<br/>结构 v{mapping.payload.to.revision} · {mapping.payload.to.id}</>}
    </code></details>
  </>;
}

export function Chemistry(props) {
  const resources = props.docs.filter(item => item.kind === 'chemical');
  const [local, setLocal] = useState({});
  const { ref, open } = props.view ?? local;
  const update = props.update ?? setLocal;
  const item = ref ? resources.find(doc => matches(ref, doc)) : resources[0];
  if (ref && !item) return <p>固定二维记录不可用</p>;
  if (!item) return null;
  return <section className="chemistry">
    <button type="button" aria-expanded={!!open} onClick={() => update({ open: !open, ref: { id: item.id, revision: item.revision } })}>二维成分 · {open ? '收起' : '展开'}</button>
    {open && <>
      <select aria-label="二维记录" value={item.id} onChange={e => {
        const { id, revision } = resources.find(doc => doc.id === e.target.value);
        update({ open: true, ref: { id, revision } });
      }}>
        {resources.map(doc => <option key={doc.id} value={doc.id}>{doc.name} · v{doc.revision}</option>)}
      </select>
      <Record key={item.id + ':' + item.revision} {...props} item={item}/>
    </>}
  </section>;
}
