import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowUpRight,
  ArrowLeft,
  Box,
  Bookmark,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Database,
  Download,
  Expand,
  Eye,
  EyeOff,
  FileJson,
  Focus,
  History,
  Info,
  Layers,
  Link2,
  Maximize,
  MessageSquare,
  Minimize,
  MousePointer2,
  PanelLeft,
  PanelRight,
  Plus,
  Ruler,
  Save,
  Search,
  Send,
  Sparkles,
  SquareDashed,
  X,
  Dna,
  Hexagon,
  Orbit,
  NotebookPen,
  Clock3,
  ScanLine,
  Columns2,
  ClipboardList,
  Pencil,
  Folder,
} from 'lucide-react';
import { Brand, useStudio, IconButton as IB, Menu } from './shared';
import { Model, Thumbnails, HemeSketch } from './viewer';
import { label, heme, hues, chains, defaultPose } from './molecule';
import data from './1hho.json';

const match = (a, b) => a.id === b.id && a.n === b.n;
const family = (s) => (s.n === heme(s.id) ? 'H' : s.id);
function Dot({ id }) {
  return <i className="dot" style={{ background: hues[id] }} />;
}
function Anchor({ s }) {
  return (
    <span className="anchor">
      <Dot id={family(s)} />
      {s.id} · {label(s)}
    </span>
  );
}
function Head() {
  const a = useStudio();
  return (
    <header className="bar">
      <Brand />
      <span className="divider" />
      <div className="crumbs">
        <button onClick={() => a.open('project')}>
          <Folder size={16} /> 血红蛋白研究
        </button>
        <ChevronRight size={14} />
        <Menu
          compact
          label={a.scenes[a.scene].title}
          items={a.scenes.map((s, i) => [s.title, () => a.loadScene(i), a.scene === i])}
        />
      </div>
      <div className="spacer" />
      <div className="barActions">
        <IB name="历史记录" icon={History} onClick={() => a.open('history')} />
        <span className="divider" />
        <button className="outline" onClick={() => a.open('export')}>
          <Download size={15} />
          导出
        </button>
        <button className="primary" onClick={() => a.open('scene')}>
          <Save size={15} />
          保存场景
        </button>
        <button className="avatar" aria-label="关于工作台" onClick={() => a.open('project')}>
          林
        </button>
      </div>
    </header>
  );
}
function Footer() {
  const a = useStudio();
  return (
    <footer>
      <span>
        <i className="online" />
        本地原型
      </span>
      <span>仅本次会话</span>
      <div className="spacer" />
      <span className="footState">
        <MousePointer2 size={13} />
        {a.selection.id} · {label(a.selection)}
      </span>
      <button onClick={() => a.open('reference')}>
        <Link2 size={14} />
        1HHO · Rev 3
      </button>
      <button onClick={() => a.open('project')} aria-label="原型说明">
        <Info size={14} />
      </button>
    </footer>
  );
}
function TreeGroup({ title, action, children }) {
  const [show, set] = useState(true);
  return (
    <section className="treeGroup">
      <div className="treeLabel">
        <button onClick={() => set(!show)}>
          {show ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {title}
        </button>
        {action}
      </div>
      {show && children}
    </section>
  );
}
function Tree() {
  const a = useStudio();
  const s = a.selection;
  const [expanded, set] = useState(true);
  return (
    <aside className="resources sheet">
      <div className="sideHeader">
        <b>项目资源</b>
        <IB name="收起资源" icon={PanelLeft} onClick={() => a.setLeft(false)} />
      </div>
      <button className="searchBox" onClick={() => a.open('find')}>
        <Search size={15} />
        搜索项目<kbd>Ctrl K</kbd>
      </button>
      <div className="treeScroll">
        <TreeGroup title="结构">
          <button className="row parent" onClick={() => set(!expanded)}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <Box size={17} />
            1HHO.pdb <small>v3</small>
          </button>
          {expanded && (
            <div className="nested">
              {['A', 'B', 'H'].map((id) => (
                <div className={'layerRow ' + (family(s) === id ? 'on' : '')} key={id}>
                  <button
                    onClick={() =>
                      a.choose(id === 'H' ? { id: s.id, n: heme(s.id) } : { id, n: id === 'A' ? 87 : 92 })
                    }
                  >
                    <Dot id={id} />
                    {id === 'H' ? '血红素 HEM' : '链 ' + id}
                    <small>{id === 'H' ? '× 2' : data[id].sequence.length + ' aa'}</small>
                  </button>
                  <IB
                    name={(a.shown[id] ? '隐藏' : '显示') + (id === 'H' ? '血红素' : '链 ' + id)}
                    icon={a.shown[id] ? Eye : EyeOff}
                    onClick={() => a.setShown({ ...a.shown, [id]: !a.shown[id] })}
                  />
                </div>
              ))}
            </div>
          )}
        </TreeGroup>
        <TreeGroup
          title="已保存选区"
          action={<IB name="保存当前选区" icon={Plus} onClick={() => a.open('selection')} />}
        >
          {a.saved.map((entry, i) => (
            <button key={i} className="row indent" onClick={() => a.choose(entry.s)}>
              <SquareDashed size={15} />
              <span>{entry.title}</span>
            </button>
          ))}
        </TreeGroup>
        <TreeGroup title="场景" action={<IB name="新建场景" icon={Plus} onClick={() => a.open('scene')} />}>
          <div className="sceneList">
            {a.scenes.map((v, i) => (
              <button
                key={i}
                onClick={() => a.loadScene(i)}
                className={'sceneRow ' + (a.scene === i ? 'chosen' : '')}
              >
                <Thumbnails view={i} />
                <span>{v.title}</span>
                {a.scene === i && <Check size={15} />}
              </button>
            ))}
          </div>
        </TreeGroup>
      </div>
      <button className="sourceLink" onClick={() => a.open('project')}>
        <Database size={17} />
        数据与来源 <ArrowUpRight size={14} />
      </button>
    </aside>
  );
}
function Modes() {
  const a = useStudio();
  return (
    <Menu
      label={a.mode}
      icon={Layers}
      items={['丝带', '骨架', '空间填充'].map((mode) => [mode, () => a.setMode(mode), mode === a.mode])}
    />
  );
}
function ModelHeader() {
  const a = useStudio();
  return (
    <div className="modelHead">
      {!a.left && <IB name="展开项目资源" icon={PanelLeft} onClick={() => a.setLeft(true)} />}
      <button className={'viewTab ' + (!a.compare ? 'sel' : '')} onClick={() => a.setCompare(false)}>
        <Box size={16} />
        三维结构
      </button>
      <button className={'viewTab ' + (a.compare ? 'sel' : '')} onClick={() => a.setCompare(true)}>
        <Columns2 size={16} />
        视角对比
      </button>
      <div className="spacer" />
      <Modes />
      <IB
        name={a.zen ? '退出专注' : '专注模式'}
        icon={a.zen ? Minimize : Maximize}
        onClick={() => a.setZen(!a.zen)}
      />
      {!a.right && <IB name="展开检查器" icon={PanelRight} onClick={() => a.setRight(true)} />}
    </div>
  );
}
function Tracks() {
  const a = useStudio();
  const [collapsed, set] = useState(false);
  const scroller = useRef();
  useEffect(() => {
    if (!scroller.current) return;
    const s = a.selection;
    const n = family(s) === 'H' ? (s.id === 'A' ? 87 : 92) : s.n;
    scroller.current.scrollLeft = Math.max(0, Math.floor((n - scroller.current.clientWidth / 40) / 5) * 100);
  }, [a.selection, a.track, collapsed]);
  const rows = a.track === '测量' ? a.measurements : a.notes;
  return (
    <div className={'tracks ' + (collapsed ? 'collapsed' : '')}>
      <div className="trackTabs">
        {['序列', '标注', '测量'].map((key, i) => {
          const Icon = [Dna, NotebookPen, Ruler][i];
          return (
            <button
              className={a.track === key ? 'sel' : ''}
              key={key}
              onClick={() => {
                a.setTrack(key);
                set(false);
              }}
            >
              <Icon size={15} />
              {key}
              {i !== 0 && <small>{i === 1 ? a.notes.length : a.measurements.length}</small>}
            </button>
          );
        })}
        <div className="spacer" />
        {a.track === '序列' && !collapsed && (
          <>
            <IB
              name="向前浏览序列"
              icon={ChevronLeft}
              onClick={() => scroller.current.scrollBy({ left: -300, behavior: 'smooth' })}
            />
            <IB
              name="向后浏览序列"
              icon={ChevronRight}
              onClick={() => scroller.current.scrollBy({ left: 300, behavior: 'smooth' })}
            />
          </>
        )}
        <IB name="切换底栏" icon={collapsed ? ChevronUp : ChevronDown} onClick={() => set(!collapsed)} />
      </div>
      {!collapsed &&
        (a.track === '序列' ? (
          <div className="seq">
            <div className="seqNames">
              {chains.map((id) => (
                <div key={id}>
                  <Dot id={id} />链 {id}
                </div>
              ))}
            </div>
            <div ref={scroller} className="seqScroll">
              <div className="seqPositions">
                {Array.from({ length: 146 }, (_, i) => (
                  <span key={i}>{(i + 1) % 5 === 0 ? i + 1 : ''}</span>
                ))}
              </div>
              {chains.map((id) => (
                <div key={id} className={'letters seq' + id}>
                  {data[id].sequence.split('').map((letter, i) => {
                    const s = { id, n: i + 1 };
                    return (
                      <button
                        key={i}
                        className={
                          match(a.selection, s)
                            ? 'picked'
                            : data[id].helix.some(([x, y]) => i + 1 >= x && i + 1 <= y)
                              ? 'helix'
                              : ''
                        }
                        onClick={() => a.choose(s)}
                        title={id + ' · ' + label(s)}
                      >
                        {letter}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="trackList">
            {rows.length === 0 ? (
              <button
                onClick={() => {
                  a.setTool('测量');
                  a.notify('请在结构上依次选择两个对象');
                }}
              >
                <Ruler size={16} />
                选择两个对象，创建距离测量
              </button>
            ) : (
              rows.map(({ s, title }, i) => (
                <button key={i} onClick={() => a.choose(s)}>
                  <Anchor s={s} />
                  {title}
                </button>
              ))
            )}
          </div>
        ))}
    </div>
  );
}
function Viewport() {
  const a = useStudio();
  return (
    <main className="viewport">
      <ModelHeader />
      <div className="canvasArea">
        <Model mini={a.compare} />
        {a.compare && <Model mini comparison />}
        {!a.compare && (
          <div className="canvasInfo">
            <strong>1HHO</strong>
            <span>人氧合血红蛋白</span>
          </div>
        )}
        {!a.compare && <div className="magnification">{Math.round(a.pose.zoom * 100)}%</div>}
      </div>
      <Tracks />
    </main>
  );
}
function Inspect() {
  const a = useStudio();
  const s = a.selection,
    ligand = family(s) === 'H';
  const items = ligand
    ? [
        ['名称', 'Heme B'],
        ['所属链', '链 ' + s.id],
        ['分子式', 'C₃₄H₃₂FeN₄O₄'],
        ['重原子数', '43'],
      ]
    : [
        ['名称', label(s).split(' ')[0]],
        ['所属链', '链 ' + s.id],
        ['序列位置', s.n + ' / ' + data[s.id].sequence.length],
        ['二级结构', data[s.id].helix.some(([x, y]) => s.n >= x && s.n <= y) ? 'α-螺旋' : '环区'],
      ];
  const rows = a.notes.filter((n) => match(n.s, s));
  return (
    <>
      <div className="objectIntro">
        <div className="objectName">
          <span className={'entityIcon ' + (ligand ? 'gold' : '')}>
            <Hexagon size={20} />
          </span>
          <div>
            <h2>{label(s)}</h2>
            <span>
              {ligand ? '血红素 · 配体' : '氨基酸残基'} · 链 {s.id}
            </span>
          </div>
          <div className="spacer" />
          <IB name="复制固定引用" icon={Copy} onClick={() => a.open('reference', s)} />
        </div>
        {ligand ? (
          <div className="diagram">
            <HemeSketch />
            <span>2D</span>
            <IB name="放大二维结构" icon={Expand} onClick={() => a.open('diagram')} />
          </div>
        ) : (
          <div className="residueGlyph" style={{ color: hues[s.id] }}>
            {data[s.id].sequence[s.n - 1]}
            <small>{s.n}</small>
          </div>
        )}
        <div className="objectActions">
          <button className="primary" onClick={() => a.open('ask')}>
            <Sparkles size={16} />
            询问 Agent
          </button>
          <button className="outline" onClick={() => a.open('note')}>
            <Pencil size={15} />
            标注
          </button>
        </div>
      </div>
      <div className="insSection">
        <h4>对象属性</h4>
        <dl>
          {items.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                {k === '所属链' && <Dot id={s.id} />}
                {v}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="insSection">
        <h4>
          标注 <small>{rows.length}</small>
          <span className="spacer" />
          <IB icon={Plus} name="新增标注" onClick={() => a.open('note')} />
        </h4>
        {rows.length === 0 ? (
          <button className="emptyLink" onClick={() => a.open('note')}>
            为当前选区添加标注
          </button>
        ) : (
          rows.map(({ title, time }, i) => (
            <div key={i} className="note">
              <Bookmark size={15} />
              <span>{title}</span>
              <small>{time}</small>
            </div>
          ))
        )}
      </div>
      <div className="insSection source">
        <h4>数据来源</h4>
        <button onClick={() => a.open('project')}>
          <Database size={15} />
          RCSB PDB · 1HHO
          <ChevronRight size={15} />
        </button>
      </div>
    </>
  );
}
function ReviewCard({ showHeader = true }) {
  const a = useStudio(),
    item = a.review;
  return (
    <div className="reviewCard">
      {showHeader && (
        <div className="person">
          <span className="bot">
            <Sparkles size={17} />
          </span>
          <b>Studio Agent</b>
          <small>模拟</small>
          <span className="spacer" />
          {item.time}
        </div>
      )}
      <h3>{item.title}</h3>
      <button onClick={() => a.focus(item.s)} className="refLink">
        <Anchor s={item.s} />
        <Focus size={14} />
      </button>
      <p>{item.question}</p>
      <div className="diff">
        <div>
          <span>−</span>
          {item.before}
        </div>
        <div>
          <span>＋</span>
          {item.after}
        </div>
      </div>
      {item.status === '待审阅' ? (
        <div className="decisions">
          <button className="outline" onClick={() => a.decide('已拒绝')}>
            <X size={15} />
            拒绝
          </button>
          <button className="primary" onClick={() => a.decide('已采纳')}>
            <Check size={16} />
            采纳标注
          </button>
        </div>
      ) : (
        <div className="decided">
          <CheckCheck size={16} />
          {item.status} · 已记入本次历史
        </div>
      )}
    </div>
  );
}
function Inspector() {
  const a = useStudio();
  return (
    <aside className="inspector sheet">
      <div className="sideTabs">
        {['检查器', '评论', '审阅'].map((t) => (
          <button key={t} onClick={() => a.setTab(t)} className={a.tab === t ? 'sel' : ''}>
            {t}
            {t === '审阅' && a.pending > 0 && <span>{a.pending}</span>}
          </button>
        ))}
        <div className="spacer" />
        <IB name="收起检查器" icon={PanelRight} onClick={() => a.setRight(false)} />
      </div>
      <div className="insScroll">
        {a.tab === '检查器' ? (
          <Inspect />
        ) : a.tab === '评论' ? (
          <div className="padded">
            <button className="outline wide" onClick={() => a.open('comment')}>
              <MessageSquare size={15} />
              评论当前选区
            </button>
            {a.messages.map((m, i) => (
              <div className="comment" key={i}>
                <div className="person">
                  <span className="avatar">{m.author[0]}</span>
                  <b>{m.author}</b>
                  <span className="spacer" />
                  {m.time}
                </div>
                <p>{m.text}</p>
                <button onClick={() => a.focus(m.s)}>
                  <Anchor s={m.s} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="padded">
            <ReviewCard />
            <div className="otherReviews">
              <h4>其他候选</h4>
              {a.reviews
                .filter((r) => r.id !== a.reviewId)
                .map((r) => (
                  <button key={r.id} onClick={() => a.inspectReview(r)}>
                    {r.title}
                    <small>{r.status}</small>
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
export function VariantA() {
  const a = useStudio();
  return (
    <div className="classic">
      <Head />
      <div className="columns">
        {a.left && <Tree />}
        <Viewport />
        {a.right ? (
          <Inspector />
        ) : (
          <IB
            className="showInspector float"
            name="打开检查器"
            icon={PanelRight}
            onClick={() => a.setRight(true)}
          />
        )}
      </div>
      <Footer />
    </div>
  );
}

export function VariantB() {
  const a = useStudio();
  const [panel, setPanel] = useState('info');
  const [sequence, show] = useState(false);
  const [opened, setOpened] = useState(false);
  const s = a.selection;
  useEffect(() => {
    if (a.tab === '审阅') {
      setPanel('review');
      setOpened(true);
    }
  }, [a.tab, a.reviewId]);
  const tools = [
    ['scenes', Layers, '场景'],
    ['info', ScanLine, '对象'],
    ['review', MessageSquare, '审阅'],
    ['history', History, '历史'],
  ];
  return (
    <div className="darkStage">
      <Head />
      <div className="darkMain">
        <div className="stageIntro">
          <b>1HHO</b>
          <span>人氧合血红蛋白</span>
          <Modes />
        </div>
        <div className="stageModel">
          <Model />
        </div>
        <div className="stageLayers">
          {['A', 'B', 'H'].map((id) => (
            <button
              key={id}
              className={a.shown[id] ? '' : 'off'}
              onClick={() => a.setShown({ ...a.shown, [id]: !a.shown[id] })}
            >
              <Dot id={id} />
              {id === 'H' ? 'HEM' : '链 ' + id}
              {a.shown[id] ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
          ))}
        </div>
        <div className="stageNav">
          {tools.map(([key, Icon, name]) => (
            <button
              key={key}
              className={panel === key ? 'sel' : ''}
              onClick={() => {
                if (key === 'history') {
                  a.open('history');
                  return;
                }
                setOpened(panel !== key || !opened);
                setPanel(key);
              }}
            >
              <Icon size={19} />
              {name}
            </button>
          ))}
          <button className={sequence ? 'sel' : ''} onClick={() => show(!sequence)}>
            <Dna size={19} />
            序列
          </button>
        </div>
        {opened ? (
          <div className="stagePop">
            <div className="sideHeader">
              <b>{tools.find((t) => t[0] === panel)[2]}</b>
              <IB icon={X} name="关闭面板" onClick={() => setOpened(false)} />
            </div>
            {panel === 'info' ? (
              <Inspect />
            ) : panel === 'review' ? (
              <div className="padded">
                <ReviewCard />
                <div className="otherReviews">
                  {a.reviews
                    .filter((r) => r.id !== a.reviewId)
                    .map((r) => (
                      <button key={r.id} onClick={() => a.inspectReview(r)}>
                        {r.title} <small>{r.status}</small>
                      </button>
                    ))}
                </div>
              </div>
            ) : (
              a.scenes.map((v, i) => (
                <button key={i} className="sceneRow" onClick={() => a.loadScene(i)}>
                  <Thumbnails view={i} />
                  {v.title}
                </button>
              ))
            )}
          </div>
        ) : (
          <div className="objectFloat">
            <div className="floatTop">
              <Dot id={family(s)} />
              <span>
                链 {s.id} / {family(s) === 'H' ? '配体' : '残基'}
              </span>
              <span className="spacer" />
              <IB
                icon={ArrowUpRight}
                name="查看属性"
                onClick={() => {
                  setPanel('info');
                  setOpened(true);
                }}
              />
            </div>
            <h2>{label(s)}</h2>
            <button className="primary" onClick={() => a.open('ask')}>
              <Sparkles size={16} />
              询问 Agent
            </button>
          </div>
        )}
      </div>
      {sequence && <Tracks />}
      <div className="filmStrip">
        {a.scenes.map((v, i) => (
          <button key={i} className={a.scene === i ? 'sel' : ''} onClick={() => a.loadScene(i)}>
            <Thumbnails view={i} />
            {v.title}
          </button>
        ))}
        <IB name="创建场景" icon={Plus} onClick={() => a.open('scene')} />
      </div>
      <Footer />
    </div>
  );
}

export function VariantC() {
  const a = useStudio();
  const [filter, setFilter] = useState('全部');
  const [search, setSearch] = useState('');
  const items = a.reviews.filter(
    (r) =>
      (filter === '全部' || r.status === filter) &&
      (r.title + label(r.s)).toLowerCase().includes(search.toLowerCase()),
  );
  const current = a.review;
  useEffect(() => {
    if (!match(a.selection, current.s)) a.select(current.s);
  }, [current.id]);
  return (
    <div className="reviewSpace">
      <nav className="rail">
        <button onClick={() => a.switchVariant('A')} title="结构工作台">
          <Brand symbol />
        </button>
        <span className="railLine" />
        <IB name="三维结构" icon={Box} onClick={() => a.switchVariant('A')} />
        <IB name="沉浸画布" icon={Orbit} onClick={() => a.switchVariant('B')} />
        <IB
          name="审阅队列"
          icon={ClipboardList}
          active
          onClick={() => {
            setFilter('全部');
            setSearch('');
          }}
        />
        <IB name="历史记录" icon={History} onClick={() => a.open('history')} />
        <div className="spacer" />
        <IB name="数据来源" icon={Database} onClick={() => a.open('project')} />
        <button className="avatar" onClick={() => a.open('project')}>
          林
        </button>
      </nav>
      <div className="reviewBody">
        <div className="reviewHeader">
          <button onClick={() => a.switchVariant('A')}>
            <ArrowLeft size={16} />
            血红蛋白研究
          </button>
          <ChevronRight size={14} />
          协作审阅
          <div className="spacer" />
          <button className="outline" onClick={() => a.open('export')}>
            <Download size={15} />
            导出记录
          </button>
        </div>
        <div className="reviewWorkspace">
          <section className="queue">
            <div className="queueTitle">
              <div>
                <small>1HHO　/　REV 3</small>
                <h1>标注审阅</h1>
              </div>
              <button className="primary" onClick={() => a.open('ask')}>
                <Sparkles size={16} />
                发起询问
              </button>
            </div>
            <div className="progressLabel">
              <span>审阅进度</span>
              <b>
                {a.reviews.length - a.pending} / {a.reviews.length}
              </b>
            </div>
            <div className="progress">
              <div style={{ width: (1 - a.pending / a.reviews.length) * 100 + '%' }} />
            </div>
            <div className="filterBar">
              {['全部', '待审阅', '已采纳', '已拒绝'].map((k) => (
                <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>
                  {k}
                </button>
              ))}
              <div className="spacer" />
              <label>
                <Search size={14} />
                <input
                  type="search"
                  placeholder="筛选"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
            <div className="queueList">
              <div className="queueRow heading">
                <span>候选修改</span>
                <span>对象</span>
                <span>状态</span>
              </div>
              {items.map((item) => (
                <button
                  key={item.id}
                  className={'queueRow ' + (item.id === current.id ? 'current' : '')}
                  onClick={() => a.inspectReview(item)}
                >
                  <span>
                    {item.title}
                    <small>Studio Agent　·　{item.time}</small>
                  </span>
                  <Anchor s={item.s} />
                  <span
                    className={
                      'status ' +
                      (item.status === '已采纳' ? 'done' : item.status === '已拒绝' ? 'cancel' : '')
                    }
                  >
                    {item.status}
                  </span>
                </button>
              ))}
              {!items.length && <p className="muted">没有符合条件的候选修改</p>}
            </div>
          </section>
          <aside className="reader">
            <div className="readerTitle">
              <Sparkles size={17} />
              <b>候选详情</b>
              <div className="spacer" />
              <button
                onClick={() => {
                  a.inspectReview(current);
                  a.focus(current.s);
                  a.switchVariant('A');
                }}
              >
                在工作台中打开 <ArrowUpRight size={15} />
              </button>
            </div>
            <div className="readerCanvas">
              <Model mini />
              <button className="readerFocus" onClick={() => a.focus(current.s)}>
                <Focus size={15} />
                定位提议对象
              </button>
            </div>
            <ReviewCard />
          </aside>
        </div>
        <Footer />
      </div>
    </div>
  );
}

export function Dialog() {
  const a = useStudio();
  const { type, s } = a.dialog;
  const [text, setText] = useState(
    type === 'scene' ? '场景 ' + (a.scenes.length + 1) : type === 'selection' ? s.id + ' · ' + label(s) : '',
  );
  const [kind, setKind] = useState('full');
  const [done, setDone] = useState(false);
  const info = {
    scene: ['保存场景', '场景名称', '保存'],
    selection: ['保存选区', '选区名称', '保存'],
    note: ['添加标注', '为此对象留下标注…', '添加标注'],
    ask: ['询问 Agent', '围绕此选区提出问题…', '发送提问'],
    comment: ['添加评论', '输入评论…', '发布评论'],
    project: ['数据与来源'],
    diagram: ['Heme B · 结构示意'],
    find: ['搜索项目'],
    history: ['本次会话历史'],
    reference: ['固定引用'],
    export: ['导出原型记录'],
  }[type];
  const ref = JSON.stringify(
    { projectId: 'hemoglobin', artifactId: '1HHO', revision: 3, chain: s.id, residue: s.n },
    null,
    2,
  );
  function download() {
    const result = {
      prototype: true,
      source: data.source,
      selection: a.selection,
      notes: a.notes,
      measurements: a.measurements,
      scenes: a.scenes,
    };
    if (kind === 'full')
      Object.assign(result, { saved: a.saved, history: a.history, comments: a.messages, reviews: a.reviews });
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = '1HHO-' + kind + '.json';
    anchor.click();
    URL.revokeObjectURL(url);
    a.close();
    a.notify('已导出 JSON 记录');
  }
  const list = [
    ...a.saved,
    ...a.notes,
    ...a.scenes.map((v, scene) => ({ ...v, scene })),
    ...chains.flatMap((id) =>
      Array.from({ length: data[id].sequence.length }, (_, i) => {
        const s = { id, n: i + 1 };
        return { s, title: label(s) };
      }),
    ),
  ].filter((v) => (v.title + ' ' + v.s.id + ' ' + label(v.s)).toLowerCase().includes(text.toLowerCase()));
  return (
    <div
      className="shade"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) a.close();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label={info[0]} className="dialog">
        <div className="dialogTitle">
          <h3>{info[0]}</h3>
          <IB icon={X} name="关闭窗口" onClick={a.close} />
        </div>
        {info[1] && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) a.save(type, text.trim());
            }}
          >
            <div className="dialogMeta">
              <Anchor s={s} />
              <span>1HHO · Rev 3</span>
            </div>
            {['scene', 'selection'].includes(type) ? (
              <label>
                {info[1]}
                <input
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  value={text}
                  maxLength={48}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
            ) : (
              <textarea
                autoFocus
                rows={4}
                placeholder={info[1]}
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={500}
              />
            )}
            {type === 'ask' && (
              <>
                <button
                  type="button"
                  className="suggest"
                  onClick={() => setText('请为当前选区补充来源标注。')}
                >
                  <Sparkles size={14} />
                  为当前选区补充来源标注
                </button>
                <p className="muted">发送时固定选区。此处用本地模拟的标注提议演示审阅流程。</p>
              </>
            )}
            <div className="submit">
              <button type="button" className="outline" onClick={a.close}>
                取消
              </button>
              <button type="submit" disabled={!text.trim()} className="primary">
                {type === 'ask' && <Send size={14} />}
                {info[2]}
              </button>
            </div>
          </form>
        )}
        {type === 'project' && (
          <>
            <h2>1HHO · 人氧合血红蛋白</h2>
            <p>Structure of human oxyhaemoglobin at 2.1 Å resolution. B. Shaanan, 1983.</p>
            <a href={data.source} target="_blank" rel="noreferrer">
              RCSB PDB · 1HHO　↗
            </a>
            <p>本地展示使用公开结构的简化轨迹与血红素坐标。测量使用残基 Cα 或示意中心，二维图为示意图。</p>
            <p className="muted">原型使用内存数据，刷新后重置。人物、版本、评论和 Agent 提议均为演示内容。</p>
          </>
        )}
        {type === 'diagram' && (
          <div className="bigSketch">
            <HemeSketch />
          </div>
        )}
        {type === 'find' && (
          <>
            <input
              autoFocus
              placeholder="搜索场景、标注或残基编号"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="results">
              {list.slice(0, 30).map((v, i) => (
                <button
                  key={i}
                  onClick={() => {
                    if (v.scene !== undefined) a.loadScene(v.scene);
                    else {
                      a.choose(v.s);
                      a.focus(v.s);
                    }
                    a.close();
                  }}
                >
                  <Anchor s={v.s} />
                  {v.title}
                </button>
              ))}
              {list.length === 0 && <p>未找到匹配项</p>}
            </div>
          </>
        )}
        {type === 'reference' && (
          <>
            <pre>{ref}</pre>
            <button
              className="primary"
              onClick={async () => {
                await navigator.clipboard.writeText(ref);
                setDone(true);
              }}
            >
              {done ? <Check size={15} /> : <Copy size={15} />}
              {done ? '已复制' : '复制引用'}
            </button>
          </>
        )}
        {type === 'history' && (
          <div className="results">
            {a.history.map((t, i) => (
              <div className="event" key={i}>
                <Clock3 size={15} />
                {t}
              </div>
            ))}
          </div>
        )}
        {type === 'export' && (
          <>
            <p>下载本次原型中使用的场景、选区、测量与标注记录（JSON）。</p>
            {[
              ['full', '全部记录', '含保存的选区、评论、候选和审阅历史'],
              ['share', '成果分享', '仅含当前选区、场景、测量和正式标注'],
            ].map(([k, name, sub]) => (
              <button
                className={'exportChoice ' + (kind === k ? 'chosen' : '')}
                key={k}
                onClick={() => setKind(k)}
              >
                <FileJson size={20} />
                <div>
                  {name}
                  <small>{sub}</small>
                </div>
                {kind === k && <Check size={16} />}
              </button>
            ))}
            <div className="submit">
              <button className="primary" onClick={download}>
                <Download size={16} />
                下载 JSON
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
