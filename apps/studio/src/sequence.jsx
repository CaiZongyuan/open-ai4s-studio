import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { anchorFor } from './structure';
import './sequence.css';

const reasons = {
  'no-pair': '缺少对应记录', 'unknown-object': '缺少坐标对象', 'duplicate-row': '来源行重复',
  'multiple-pairs': '存在多个对应', 'reverse-collision': '反向对应不唯一',
};
const matches = (ref, doc) => ref.id === doc.id && ref.revision === doc.revision;

function resolveTracks(docs, model) {
  const tracks = [];
  for (const mapping of docs.filter(item => item.kind === 'mapping')) {
    const { from, to, rows } = mapping.payload;
    const index = [...model.indexes.values()].find(item => matches(to, item.instance.structure));
    const sequence = docs.find(item => item.kind === 'sequence' && matches(from, item));
    if (!index || !sequence) continue;
    const links = new Map(rows.map(row => [row.rowId, row]));
    const chains = Map.groupBy(sequence.payload.rows, row => row.chain ?? '—');
    tracks.push({ sequence, index, mapping, links, chains });
  }
  return tracks;
}

function navigate(event) {
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const position = buttons.indexOf(event.target);
  if (position < 0) return;
  const next = { ArrowLeft: position - 1, ArrowRight: position + 1, Home: 0, End: buttons.length - 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  buttons[next]?.focus();
}

function Track({ track, selected, jump }) {
  const { sequence, mapping, index, chains, links } = track;
  const { accession, version, numbering, source } = sequence.payload;
  const [hint, setHint] = useState('');
  return <section className="mapped-track" aria-label={sequence.name} onKeyDown={navigate}>
    <div className="track-source"><b>{accession} · {version}</b><span>{source} · {numbering}</span>
      <span title={mapping.payload.method}>{mapping.payload.coverage.matched} / {mapping.payload.coverage.total} 已定位</span>
      <span role="status">{hint}</span></div>
    {[...chains].map(([chain, rows]) => <div className="sequence" key={chain}>
      <b><i className={'dot ' + chain}/>链 {chain}</b>
      {rows.map((row, i) => {
        const link = links.get(row.rowId);
        const linked = link?.status === 'unique' && index.byId.has(link.objectId);
        const reason = linked ? '' : reasons[link?.reason] ?? '对应不可用';
        const active = linked && selected.has(link.objectId);
        const label = [chain, row.number, row.label, reason].filter(Boolean).join(' · ');
        return <button key={row.rowId + ':' + i} title={label} aria-label={label} aria-pressed={active}
          aria-disabled={!linked} data-row={row.rowId} className={active ? 'selected' : chain}
          onFocus={() => setHint(label)} onMouseEnter={() => setHint(label)}
          onClick={() => {
            setHint(label);
            if (linked) jump(anchorFor(index, [link.objectId], 'atom'), 'sequence');
          }}>
          <span>{row.number}</span>{row.label}
        </button>;
      })}
    </div>)}
  </section>;
}

export function SequenceTracks({ docs, model, selection, jump, projectId }) {
  const tracks = useMemo(() => resolveTracks(docs, model), [docs, model]);
  const selected = new Set(selection?.anchor.objectIds);
  const area = useRef();
  const event = selection?.event;
  useLayoutEffect(() => {
    if (!event || event.projectId !== projectId) return;
    const row = area.current.querySelector('.selected');
    if (row && event.origin !== 'sequence') row.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [event, projectId]);
  return <div ref={area}>
    {tracks.length ? tracks.map(track => <Track key={track.mapping.id} {...{ track, selected, jump }}/>) :
      model.chains.map(chain => <div className="sequence" key={chain.name}>
        <b><i className={'dot ' + chain.name}/>链 {chain.name}</b>
        {chain.residues.map(r => <button key={r.key} title={r.name + ' ' + r.number}
          className={r.ids.some(id => selected.has(id)) ? 'selected' : chain.name}
          onClick={() => jump(anchorFor(model.current, r.ids, 'residue'), 'sequence')}>{r.letter}</button>)}
      </div>)}
  </div>;
}
