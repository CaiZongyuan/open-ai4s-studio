import React from 'react';
import { anchorFor } from './structure';
import { refOf } from './api';
import './evidence.css';

const matches = (a, b) => a?.id === b.id && a.revision === b.revision;
const sourceLabels = { database: '数据库', experimental: '实验', computational: '计算', literature: '文献',
  'human-annotation': '人工解释', unknown: '未知来源' };

export function Evidence({ docs, model, selection, jump, state, update }) {
  const citations = docs.filter(doc => doc.kind === 'evidence');
  const entries = docs.filter(doc => doc.kind === 'result').flatMap(result => {
    const { manifest, rows } = result.payload;
    const mapping = docs.find(d => d.kind === 'mapping' && matches(manifest.mapping, d));
    const index = mapping && [...model.indexes.values()].find(item => matches(mapping.payload.to, item.instance.structure));
    return rows.map(row => {
      const sources = citations.filter(({ payload }) => matches(payload.result, result) && payload.rowId === row.rowId);
      const valid = row.link.status === 'unique' && index?.byId.has(row.link.objectId);
      return { result, row, sources, valid, index };
    });
  });
  const sourceTypes = [...new Set(citations.map(c => c.payload.sourceKind))];
  const shown = entries.filter(({ sources }) => !state.filter || sources.some(c => c.payload.sourceKind === state.filter));
  shown.sort((a,b) => (state.desc ? -1 : 1) * a.row.rowId.localeCompare(b.row.rowId));
  const active = entries.find(item => matches(state.ref, item.result) && item.row.rowId === state.rowId);
  const selected = new Set(selection?.anchor.objectIds);
  function choose({ result, row, valid, index }) {
    update({ ...state, ref: refOf(result), rowId: row.rowId });
    if (valid) jump(anchorFor(index, [row.link.objectId], 'atom'), 'evidence');
  }
  return <div className="evidence">
    <div className="filters">
      <select aria-label="证据来源" value={state.filter ?? ''} onChange={e => update({ ...state, filter: e.target.value })}>
        <option value="">全部证据</option>{sourceTypes.map(kind => <option key={kind} value={kind}>{sourceLabels[kind]}</option>)}
      </select>
      <button onClick={() => update({ ...state, desc: !state.desc })}>行 ID {state.desc ? '↓' : '↑'}</button>
      {active && !shown.includes(active) && <button onClick={() => update({ ...state, filter: '' })}>原行被过滤，显示原行</button>}
      {state.ref && !active && <span>原固定行不可用</span>}
    </div>
    <div className="table-scroll"><table><thead><tr><th>结果行</th><th>结果来源</th><th>值与单位</th><th>对应</th></tr></thead>
    <tbody>{shown.map(item => {
      const { result, row, valid } = item;
      const { manifest, fields } = result.payload;
      const linked = valid && selected.has(row.link.objectId);
      return <tr key={JSON.stringify([result.id, result.revision, row.rowId])} data-linked={Boolean(linked)}>
        <td><button data-result-row={row.rowId} aria-pressed={item === active} onClick={() => choose(item)}>{row.rowId}</button></td>
        <td>{sourceLabels[manifest.sourceKind]} · v{result.revision}</td>
        <td>{Object.entries(row.values).map(([key, value]) => {
          const metric = manifest.metrics.find(m => m.key === key);
          const semantics = fields.find(field => field.key === key)?.semantics;
          return <div key={key}>{metric?.label ?? key}　{String(value)} {metric?.unit} {semantics === 'unknown' && '· 未知'}</div>;
        })}</td>
        <td>{valid ? '唯一' : row.link.reason ?? '目标不在当前视图'}</td>
      </tr>;
    })}</tbody></table></div>
    <div className="citation">{active ? <>
      <b>{active.result.name} · {active.row.rowId}</b>
      {!active.valid && <div>仅并列查看 · {active.row.link.reason ?? '当前结构不可用'}</div>}
      <div>{active.result.payload.manifest.limitations?.join(' · ')}</div>
      {active.sources.map(({ id, payload }) => <p key={id}>{sourceLabels[payload.sourceKind]} · {payload.source} {payload.sourceVersion ?? payload.retrievedAt}<br/>
        {payload.interpretation} · {payload.limitations.join(' · ')}</p>)}
      {!active.sources.length && <p>此行未附证据</p>}
      <details><summary>固定来源与字段定义</summary><code>{active.result.id} · v{active.result.revision}<br/>{active.row.assetId}</code>
        {active.result.payload.manifest.metrics.map(m => <p key={m.key}>{m.label} · {m.definition} · {m.unit} · {m.direction} · {m.uncertainty}</p>)}</details>
    </> : '选择结果行查看证据与局限'}</div>
  </div>;
}
