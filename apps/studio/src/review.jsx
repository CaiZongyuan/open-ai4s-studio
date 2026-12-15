import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { labels, read, refOf, write } from './api';
import './review.css';

const states = { pending: '等待原会话接收', delivered: '宿主已接收', acknowledged: '原会话已确认',
  cancelled: '已取消', expired: '已过期，请重新发起', failed: '投递失败，请核对授权与目标' };
const errors = { ...labels, CANDIDATE_ALREADY_DECIDED: '已有决定，已重新读取结果',
  REVISION_CONFLICT: '版本冲突，原提议保留。请核对最新版本后重新发起。',
  SERVICE_OFFLINE: '连接中断，原内容已保留。恢复后请刷新。' };
const text = value => typeof value === 'string' ? value : JSON.stringify(value);
const describe = anchor => anchor.instance.instanceId + ' · v' + anchor.instance.structure.revision + ' · ' + anchor.objectIds.length + ' 个位置';

function Proposal({ item, current, can, act, busy, locate, archive }) {
  const [reason, setReason] = useState('');
  const { decision, candidateId, digest, change, baseline, anchor } = item;
  const input = { candidateId, digest };
  const before = item.before === null ? '新建' : text(item.before);
  const latest = current?.payload.text ?? current?.payload.display;
  return <article className="proposal" data-candidate={candidateId}>
    <h3>{change.action === 'create' ? '新建' : '更新'}{change.kind === 'scene' ? '场景' : '标注'} · v{baseline.revision}</h3>
    <button className="locate" onClick={() => locate(anchor)}>{describe(anchor)}</button>
    <p className="before">原内容 · {before}</p>
    <p className="after">提议 · {text(change.text ?? change.display)}</p>
    {current && <p>当前 v{current.revision}{latest !== undefined && ' · ' + text(latest)}</p>}
    <div>提交者 · {item.authorId}</div>
    <small>候选 SHA-256</small><code>{digest}</code>
    <details><summary>固定基线与范围</summary>
      <code>{baseline.id} · v{baseline.revision}</code>
      {item.references.map((ref, i) => <code key={i}>{ref.id} · v{ref.revision}</code>)}
      <p>目标 {item.validation.baseline} · 锚点 {item.validation.anchor} · 范围 {item.validation.scope}</p>
    </details>
    {decision ? <>
      <p className="decision">{decision.status === 'accepted' ? '已采纳' : '已拒绝'} · {decision.reviewerId}
        {decision.reason && ' · ' + decision.reason}<br/>{decision.decidedAt}</p>
      {decision.resultRef && <code>{decision.resultRef.id} · v{decision.resultRef.revision}</code>}
      {can('record.archive') && can('observation.bundle') && <button disabled={busy} onClick={() => archive(item)}>归档审阅记录</button>}
    </> : <div className="decision-actions">
      {can('candidate.accept') && <button className="primary accept" disabled={busy}
        onClick={() => act('candidate.accept', input)}>采纳</button>}
      {can('candidate.reject') && <><input aria-label="拒绝理由" className="reason" value={reason} placeholder="填写拒绝理由"
        onChange={e => setReason(e.target.value)}/>
        <button className="reject" disabled={busy || !reason.trim()} onClick={() => act('candidate.reject', { ...input, reason })}>拒绝</button></>}
    </div>}
  </article>;
}

export function Review({ session, projectId, selection, docs, commit, refresh, jump, closePanel, children }) {
  const [tab, setTab] = useState('inspect');
  const [permissions, setPermissions] = useState(new Set());
  const [threads, setThreads] = useState([]);
  const [notes, setNotes] = useState([]);
  const [composer, setComposer] = useState();
  const [intent, setIntent] = useState('ask');
  const [target, setTarget] = useState(0);
  const [scope, setScope] = useState('');
  const [question, setQuestion] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastReceipt, setReceipt] = useState();
  const latest = useRef(0);
  const attempt = useRef();
  const can = name => !session.readOnly && permissions.has(name);
  const candidates = threads.flatMap(t => t.candidates ?? []);
  const pending = candidates.filter(item => item.status === 'submitted').length;
  const targetList = session.targets ?? [];
  const reason = error => errors[error.message] ?? error.message;
  async function sync(reload = true) {
    const token = ++latest.current;
    const catalog = await read('operation.list', { projectId });
    const available = new Set(catalog.operations.map(op => op.id));
    if (token !== latest.current) return;
    setPermissions(available);
    if (!available.has('comment.list')) { setThreads([]); setNotes([]); return; }
    const { deliveries, comments } = await read('comment.list', { projectId });
    const updated = await Promise.all(deliveries.map(async delivery => {
      const messages = comments.filter(comment => comment.commentId === delivery.commentId || comment.deliveryId === delivery.deliveryId);
      const entry = { delivery, messages };
      if (!available.has('delivery.get')) return entry;
      try { return { ...entry, ...await read('delivery.get', { projectId, deliveryId: delivery.deliveryId }) }; }
      catch (error) { if (error.message === 'PERMISSION_DENIED') return entry; throw error; }
    }));
    if (token !== latest.current) return;
    setThreads(updated.reverse());
    const sent = new Set(deliveries.map(d => d.commentId));
    setNotes(comments.filter(c => !c.deliveryId && !sent.has(c.commentId)));
    if (reload) await refresh();
  }
  useEffect(() => {
    sync(false).catch(e => setNotice(reason(e)));
    return () => { latest.current++; };
  }, [projectId]);
  async function update() {
    setNotice('');
    try { await sync(); } catch (error) { setNotice(reason(error)); }
  }
  async function act(id, input) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    const body = { projectId, ...input };
    const serialized = JSON.stringify([id, body]);
    if (attempt.current?.serialized !== serialized) attempt.current = { serialized, key: crypto.randomUUID() };
    try {
      const result = await write(id, body, attempt.current.key);
      attempt.current = undefined;
      setReceipt(result.receipt);
      if (id === 'comment.send') { setComposer(undefined); setQuestion(''); setTab('comments'); }
      await commit(result);
      await sync(false);
    } catch (error) {
      setNotice(reason(error));
      if (['CANDIDATE_ALREADY_DECIDED', 'REVISION_CONFLICT', 'PERMISSION_DENIED'].includes(error.message)) {
        await sync().catch(e => setNotice(reason(e)));
      }
    } finally { setBusy(false); }
  }
  function send(event) {
    event.preventDefault();
    const ref = composer.instance.structure;
    const extra = docs.find(doc => doc.id === scope);
    const refs = [ref];
    if (extra) refs.push(refOf(extra));
    const comment = { target: ref, anchor: composer, message: question.trim() };
    if (extra?.kind === 'scene') comment.scene = refOf(extra);
    const editScope = intent === 'edit' ? { refs, kinds: [extra?.kind ?? 'annotation'] } : undefined;
    act('comment.send', { ...targetList[target], intent, editScope, comment });
  }
  async function archive(item) {
    try {
      const { observationId } = await read('observation.bundle', { projectId, refs: item.references });
      await act('record.archive', { name: '审阅 · ' + item.candidateId.slice(0, 8), candidateId: item.candidateId, observationId });
    } catch (error) { setNotice(reason(error)); }
  }
  const locate = anchor => jump(anchor, 'review');
  const switchTab = name => { setTab(name); if (name !== 'inspect') update(); };
  const targets = docs.filter(doc => composer && (doc.kind === 'annotation' &&
    JSON.stringify(doc.payload.anchor.objectIds) === JSON.stringify(composer.objectIds) || doc.kind === 'scene' &&
    doc.payload.structure.id === composer.instance.structure.id && doc.payload.structure.revision === composer.instance.structure.revision));
  return <>
    <div className="side-title review-tabs">
      <button id="inspect-tab" aria-pressed={tab === 'inspect'} onClick={() => switchTab('inspect')}>检查器</button>
      <button id="comments-tab" aria-pressed={tab === 'comments'} onClick={() => switchTab('comments')}>评论 {threads.length + notes.length}</button>
      <button id="review-tab" aria-pressed={tab === 'review'} onClick={() => switchTab('review')}>审阅 {pending}</button>
      <button className="close mobile" aria-label="关闭检查器" onClick={closePanel}><X/></button>
    </div>
    <div hidden={tab !== 'inspect'}>
      {selection && targetList.length > 0 && can('comment.send') && <button id="ask-agent" className="primary" onClick={() => {
        setComposer(selection.anchor); setScope(''); switchTab('comments');
      }}><Sparkles/>询问 Agent</button>}
      {children}
    </div>
    <div hidden={tab === 'inspect'} className="review-body">
      <button id="review-refresh" onClick={update} disabled={busy}><RefreshCw/>刷新状态</button>
      {notice && <p className="review-warning" role="alert">{notice}</p>}
      {lastReceipt && <div role="status" className="review-receipt">{lastReceipt.operationId} · 回执<code>{lastReceipt.receiptId}</code></div>}
      {tab === 'comments' && <>
        {composer && can('comment.send') && <form className="compose" onSubmit={send}>
          <label>目标会话<select value={target} onChange={e => setTarget(Number(e.target.value))}>
            {targetList.map((t, i) => <option key={i} value={i}>{t.targetHostId} / {t.targetSessionId}</option>)}</select></label>
          <p>{describe(composer)}</p>
          <label>请求类型<select id="intent" value={intent} onChange={e => { setIntent(e.target.value); setScope(''); }}>
            <option value="ask">只读询问</option><option value="edit">允许提出修改</option></select></label>
          {intent === 'edit' && <label>授权范围<select id="edit-scope" value={scope} onChange={e => setScope(e.target.value)}>
            <option value="">为原选区新建标注</option>{targets.map(item => <option key={item.id} value={item.id}>{item.name} · v{item.revision}</option>)}
          </select></label>}
          <textarea id="question" aria-label="问题" required placeholder="输入问题" value={question} onChange={e => setQuestion(e.target.value)}/>
          <button id="send-agent" className="primary" disabled={busy || !question.trim()}>发送</button>
          <button type="button" onClick={() => { setQuestion(''); setComposer(undefined); }}>取消</button>
        </form>}
        {threads.map(({ delivery: d, messages }) => <article className="delivery" key={d.deliveryId} data-delivery={d.deliveryId}>
          <h3>{d.targetHostId} / {d.targetSessionId}</h3>
          <button onClick={() => locate(d.selectionSnapshot.anchor)}>{describe(d.selectionSnapshot.anchor)}</button>
          <p>{states[d.status]} {d.statusReason}</p>
          {d.receivedAt && <small>接收 · {d.receivedAt}</small>}
          {d.acknowledgedAt && <small>确认 · {d.acknowledgedAt}</small>}
          {messages.map(m => <p key={m.commentId}><b>{m.authorId}　</b>{m.message}</p>)}
          {d.status === 'pending' && can('delivery.cancel') && <button onClick={() => act('delivery.cancel', { deliveryId: d.deliveryId })}>取消投递</button>}
        </article>)}
        {notes.map(note => <article className="delivery" key={note.commentId}>
          <button onClick={() => locate(note.anchor)}>{describe(note.anchor)}</button>
          <p><b>{note.authorId}　</b>{note.message}</p>
        </article>)}
        {!composer && !threads.length && !notes.length && <p>暂无评论</p>}
      </>}
      {tab === 'review' && <>
        {candidates.map(item => <Proposal key={item.candidateId} {...{ item, can, act, busy, locate, archive }}
          current={docs.find(doc => doc.id === item.baseline.id)}/>)}
        {!candidates.length && <p>暂无可查看的候选</p>}
      </>}
    </div>
  </>;
}
