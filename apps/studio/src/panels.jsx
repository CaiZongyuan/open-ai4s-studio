import React, { useState } from 'react';
import { Bookmark, Box, Check, ChevronDown, Copy, Database, Dna, Eye, EyeOff, Hexagon, Layers, Pencil, Plus, Ruler, Search, SquareDashed, X } from 'lucide-react';
import { anchorFor } from './structure';
import { Review } from './review';
import { SequenceTracks } from './sequence';
import { Chemistry } from './chemistry';
import { Evidence } from './evidence';

function SideTitle({ children, closePanel }) {
  return <div className="side-title"><b>{children}</b><button className="close mobile" aria-label={'关闭' + children} onClick={closePanel}><X/></button></div>;
}
export function Tree({ docs, model, selection, scene, writable, open, jump, closePanel, visible, toggle, create, ready }) {
  const [query, setQuery] = useState('');
  const items = kind => docs.filter(item => item.kind === kind && item.name.toLowerCase().includes(query.toLowerCase()));
  const choose = anchor => { closePanel(); jump(anchor); };
  const load = doc => { closePanel(); open(doc); };
  return <aside className="left"><SideTitle closePanel={closePanel}>项目资源</SideTitle>
    <label className="search"><Search/><input placeholder="搜索项目" value={query} onChange={e => setQuery(e.target.value)}/></label>
    <div className="group"><h3><ChevronDown/>结构</h3>
      {items('structure').map(item => <div key={item.id}>
        <div className="line"><button onClick={() => load(item)}><Box/>{item.name}{item.payload.instance.operatorId && ' · ' + item.payload.instance.operatorId}</button>
          <small>v{item.revision}</small>{model?.structure.id === item.id && <button aria-label={visible ? '隐藏结构' : '显示结构'} onClick={toggle}>{visible ? <Eye/> : <EyeOff/>}</button>}</div>
        {model?.structure.id === item.id && <div className="branches">
          {model.chains.map(chain => <button key={chain.name} onClick={() => choose(anchorFor(model.current,
            chain.residues.flatMap(r => r.ids), 'chain'))}><i className={'dot ' + chain.name}/>链 {chain.name}<small>{chain.residues.length} aa</small></button>)}
          {model.ligands.map(ligand => <button key={ligand.key} className={selection?.anchor.objectIds.includes(ligand.ids[0]) ? 'chosen' : ''}
            onClick={() => choose(anchorFor(model.current, ligand.ids, 'residue'))}><i className="dot ligand"/>配体 {ligand.name} {ligand.number}{ligand.insertionCode ?? ''}<small>{ligand.chain}</small></button>)}
        </div>}
      </div>)}
    </div>
    <div className="group"><h3><ChevronDown/>已保存选区</h3>{items('selection').map(item =>
      <button key={item.id} className="row" onClick={() => choose(item.payload.anchor)}><SquareDashed/>{item.name}</button>)}</div>
    <div className="group"><h3><ChevronDown/>场景{writable && ready && <button aria-label="另存场景" onClick={create}><Plus/></button>}</h3>
      {items('scene').map(item => <button key={item.id} className={'row ' + (scene?.id === item.id ? 'chosen' : '')}
        onClick={() => load(item)}><Layers/>{item.name}<small>v{item.revision}</small>{scene?.id === item.id && <Check/>}</button>)}
    </div>
  </aside>;
}

export function Inspector(props) {
  const { docs, selection, model, projectId, workspaceId, jump, writable, fail } = props;
  const { atom, anchor } = selection ?? {};
  const source = anchor?.instance ?? model?.current.instance;
  const [copied, setCopied] = useState(false);
  const notes = docs.filter(doc => doc.kind === 'annotation' && anchor && doc.payload.anchor.objectIds.some(id => anchor.objectIds.includes(id)));
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify({ workspaceId, projectId, anchor }));
      setCopied(true); setTimeout(() => setCopied(false), 1300);
    } catch { fail(Error('无法访问剪贴板')); }
  }
  return <aside className="right"><Review {...props}>
    {atom ? <div className="object"><div className="symbol"><Hexagon/></div>
      <div><strong>{anchor.granularity === 'chain' ? '链 ' + atom.authAsymId : atom.authCompId + ' ' + atom.authSeqId + (atom.insertionCode ?? '')}</strong>
      <div>{atom.group === 'HETATM' ? '配体 · ' + atom.authAtomId : atom.authAtomId} · 链 {atom.authAsymId}</div></div>
      <button aria-label="复制固定引用" onClick={copy}>{copied ? <Check/> : <Copy/>}</button></div> : <p>选择结构中的对象查看属性</p>}
    {model && <Chemistry key={model.structure.id} {...{ docs, model, selection, jump, projectId }}
      view={props.resources.chemical} update={value => props.updateResource('chemical', value)}/>}
    <div hidden={!writable} className="actions">
      <div id="editActions" hidden><button id="saveSelection" className="primary"><Bookmark/>保存选区</button><button id="annotate"><Pencil/>标注</button></div>
      <button id="measure" hidden><Ruler/>测量</button>
      <form id="draft" hidden><fieldset><legend></legend><label>名称<input id="title" required/></label>
        <label id="noteLabel">标注内容<input id="note"/></label><p id="inputs"></p><button id="repick" type="button">重选端点</button>
        <button id="commit" className="primary">提交</button><button id="cancel" type="button">取消</button></fieldset></form>
      <div id="feedback" role="status"></div>
    </div>
    {atom && <div className="group"><h3>对象属性</h3><dl>
      <dt>作者编号</dt><dd>{atom.authSeqId}{atom.insertionCode ?? ''}</dd><dt>链</dt><dd><i className={'dot ' + atom.authAsymId}/>{atom.authAsymId}</dd>
      <dt>原子位置</dt><dd>{anchor.objectIds.length}</dd><dt>结构实例</dt><dd>{source.instanceId}</dd>
    </dl><details><summary>对象 ID</summary><code>{anchor.objectIds.join(' ')}</code></details></div>}
    <div className="group"><h3>标注 <small>{notes.length}</small></h3>{notes.map(doc => <button key={doc.id} className="row" onClick={() => jump(doc.payload.anchor)}><Bookmark/>{doc.payload.text}</button>)}</div>
    {source && <div className="group"><h3>数据来源</h3><p><Database/> {model.structure.payload.source ?? '结构档案'} · {model.structure.name} · v{source.structure.revision}{model.structure.payload.license && ' · ' + model.structure.payload.license}</p>
      <details><summary>固定来源与摘要</summary><code>{source.structure.id}<br/>{source.sha256}<br/>{model.structure.payload.parserVersion} · model {source.modelId}</code></details></div>}
  </Review></aside>;
}

export function Tracks({ docs, model, selection, tab, setTab, jump, projectId, ready, resources, updateResource }) {
  const notes = docs.filter(d => d.kind === 'annotation');
  const distances = docs.filter(d => d.kind === 'measurement');
  const tabs = [['序列', Dna], ['标注', Bookmark, notes.length], ['测量', Ruler, distances.length]];
  if (docs.some(d => d.kind === 'result')) tabs.push(['证据', Database]);
  return <div className="tracks"><nav>{tabs.map(([name, Icon, count]) =>
    <button key={name} className={tab === name ? 'active' : ''} onClick={() => setTab(name)}><Icon/>{name} {count}</button>)}</nav>
    {tab === '证据' && ready && model && <Evidence {...{ docs, model, selection, jump }}
      state={resources.evidence ?? {}} update={value => updateResource('evidence', value)}/>}
    <div className="strip" hidden={tab === '证据'}>{tab === '序列' && ready && model &&
      <SequenceTracks {...{ docs, model, selection, jump, projectId }}/>}
      {tab === '标注' && notes.map(d => <button key={d.id} onClick={() => jump(d.payload.anchor)}>{d.name} · {d.payload.text}</button>)}
      {tab === '测量' && distances.map(d => <div key={d.id}>{d.name} · {d.payload.value.toFixed(4)} Å
        <button onClick={() => jump(d.payload.from)}>起点</button><button onClick={() => jump(d.payload.to)}>终点</button></div>)}
    </div></div>;
}
