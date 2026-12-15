// Throwaway UI prototype: which layout makes selection and review easiest? /prototype/studio?variant=A|B|C
import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter/wght.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import { CheckCircle2 } from 'lucide-react';
import { Context, PrototypeSwitcher, variantNames } from './shared';
import { VariantA, VariantB, VariantC, Dialog } from './studio';
import { defaultPose, heme, label, point } from './molecule';
import './studio.css';

const start = { id: 'A', n: 143 };
const other = { id: 'B', n: 147 };
const views = [
  { title: '复合物全景', pose: defaultPose, s: start },
  { title: '血红素局部', pose: { ...defaultPose, focus: start, zoom: 2.3 }, s: start },
  { title: '双链侧视图', pose: { ...defaultPose, x: 1.35 }, s: other },
];
const initialReviews = [
  {
    id: 1,
    s: start,
    title: '统一血红素标注',
    question: '核对选区的来源，补充一个清晰的标注。',
    before: '血红素',
    after: 'Heme B · 链 A · HEM 143',
    status: '待审阅',
    time: '10:42',
  },
  {
    id: 2,
    s: { id: 'A', n: 87 },
    title: '补充残基编号',
    question: '请把链编号也写进标注。',
    before: '组氨酸',
    after: '组氨酸 · 链 A · HIS 87',
    status: '待审阅',
    time: '10:31',
  },
  {
    id: 3,
    s: other,
    title: '记录链 B 的配体',
    question: '请标记另一条链上的配体。',
    before: 'HEM',
    after: 'Heme B · 链 B · HEM 147',
    status: '已采纳',
    time: '09:54',
  },
  {
    id: 4,
    s: { id: 'B', n: 92 },
    title: '简化标注名称',
    question: '给这个选区起个短名称。',
    before: '链 B · HIS 92',
    after: 'HIS',
    status: '已拒绝',
    time: '09:26',
  },
];
const currentTime = () => new Date().toTimeString().slice(0, 5);
function App() {
  const query =
    new URLSearchParams(location.hash.slice(1)).get('variant') ||
    new URL(location.href).searchParams.get('variant');
  const [variant, setVariant] = useState(Object.hasOwn(variantNames, query) ? query : 'A');
  const [selection, setSelection] = useState(start),
    [pose, setPose] = useState(defaultPose);
  const [mode, setMode] = useState('丝带'),
    [shown, setShown] = useState({ A: true, B: true, H: true });
  const [scenes, setScenes] = useState(views),
    [scene, setScene] = useState(0);
  const [saved, setSaved] = useState([
    { s: start, title: '链 A 血红素' },
    { s: other, title: '链 B 血红素' },
  ]);
  const [notes, setNotes] = useState([
    { s: start, title: '血红素', time: '10:25' },
    { s: other, title: 'Heme B · 链 B · HEM 147', time: '09:54' },
  ]);
  const [reviews, setReviews] = useState(initialReviews),
    [reviewId, setReviewId] = useState(1);
  const [messages, setMessages] = useState([
    { s: start, text: '请确认两条链中的血红素标识。', time: '10:41', author: '陈妍' },
  ]);
  const [history, setHistory] = useState(['保存场景 · 复合物全景', '标注 · 血红素', '导入 1HHO.pdb']);
  const [tool, setTool] = useState('选择'),
    [labels, setLabels] = useState(true),
    [measuring, setMeasuring] = useState(null);
  const [measurements, setMeasurements] = useState([]),
    [track, setTrack] = useState('序列');
  const [tab, setTab] = useState('检查器'),
    [dialog, setDialog] = useState(null),
    [toast, setToast] = useState('');
  const [compare, setCompare] = useState(false),
    [zen, setZen] = useState(false);
  const [left, setLeft] = useState(innerWidth > 960),
    [right, setRight] = useState(innerWidth > 760);
  const timer = useRef();
  const pending = reviews.filter((r) => r.status === '待审阅').length;
  const review = reviews.find((r) => r.id === reviewId);
  function notify(text) {
    setToast(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(''), 2350);
  }
  function log(text) {
    setHistory((prev) => [text, ...prev]);
    notify(text);
  }
  function open(type, s = selection) {
    setDialog({ type, s: { ...s } });
  }
  const close = () => setDialog(null);
  function switchVariant(next) {
    const url = new URL(location.href);
    url.searchParams.set('variant', next);
    try {
      window.history.replaceState(null, '', url);
    } catch {
      location.hash = 'variant=' + next;
    }
    setVariant(next);
    setCompare(false);
    setZen(false);
    setTool('选择');
    setMeasuring(null);
    setTrack('序列');
    setToast('');
    close();
  }
  useEffect(() => {
    function resize() {
      if (innerWidth <= 960) setLeft(false);
      if (innerWidth <= 760) setRight(false);
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useEffect(() => {
    function keys(e) {
      if (e.key === 'Escape') {
        close();
        setZen(false);
        setTool('选择');
        setMeasuring(null);
      }
      if (e.key === 's' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        open('scene');
      }
      if (e.key === 'k' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        open('find');
      }
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });
  function select(s) {
    setSelection(s);
    setShown((old) => ({ ...old, [s.id]: true, ...(s.n === heme(s.id) ? { H: true } : {}) }));
  }
  function choose(s) {
    select(s);
    if (tool === '测量') {
      if (!measuring) {
        setMeasuring(s);
        return;
      }
      const dist = point(s).distanceTo(point(measuring));
      if (dist < 0.01) {
        notify('请选择另一个对象');
        return;
      }
      const title = label(measuring) + ' ↔ ' + label(s) + '   ' + dist.toFixed(1) + ' Å';
      setMeasurements((old) => [{ s, title }, ...old]);
      setMeasuring(null);
      setTool('选择');
      setTrack('测量');
      notify(title);
    } else {
      setTab('检查器');
      if (variant === 'A' && innerWidth > 900) setRight(true);
    }
  }
  function focus(s) {
    select(s);
    setPose({ ...pose, focus: s, dx: 0, dy: 0, zoom: 2.2 });
  }
  function loadScene(i) {
    const item = scenes[i];
    setScene(i);
    setSelection(item.s);
    setPose(item.pose);
    setMode(item.mode || '丝带');
    setShown(item.shown || { A: true, B: true, H: true });
    setTab('检查器');
    if (innerWidth <= 960) setLeft(false);
    notify('已打开 · ' + item.title);
  }
  function save(type, text) {
    const s = dialog.s;
    if (type === 'scene') {
      setScenes([...scenes, { title: text, s, pose, shown, mode }]);
      setScene(scenes.length);
      log('已保存场景 · ' + text);
    } else if (type === 'selection') {
      setSaved((old) => [{ title: text, s }, ...old]);
      log('已保存选区 · ' + text);
    } else if (type === 'note') {
      setNotes((old) => [{ title: text, s, time: currentTime() }, ...old]);
      log('已添加标注 · ' + label(s));
      setTrack('标注');
    } else if (type === 'ask') {
      const id = reviews.length + 1;
      const item = {
        id,
        s,
        title: '补充 ' + label(s) + ' 的来源标注',
        question: text,
        before: label(s),
        after: label(s) + ' · 链 ' + s.id + ' · 1HHO 第 3 版',
        status: '待审阅',
        time: currentTime(),
      };
      setReviews([item, ...reviews]);
      setReviewId(id);
      setTab('审阅');
      setRight(true);
      log('已固定 ' + label(s) + ' · 模拟候选待审阅');
      if (zen) setZen(false);
    } else if (type === 'comment') {
      setMessages((old) => [{ s, text, author: '我', time: currentTime() }, ...old]);
      setTab('评论');
      setRight(true);
      log('已添加评论 · ' + label(s));
    }
    close();
  }
  function inspectReview(item) {
    setReviewId(item.id);
    select(item.s);
    setTab('审阅');
    setPose(defaultPose);
  }
  function decide(status) {
    if (review.status !== '待审阅') return;
    setReviews(reviews.map((r) => (r.id === review.id ? { ...r, status } : r)));
    if (status === '已采纳')
      setNotes((old) => [
        { s: review.s, title: review.after, time: currentTime() },
        ...old.filter((n) => n.title !== review.before || n.s.id !== review.s.id || n.s.n !== review.s.n),
      ]);
    log(status + ' · ' + review.title);
  }
  const value = {
    variant,
    switchVariant,
    selection,
    pose,
    setPose,
    shown,
    setShown,
    mode,
    setMode,
    scenes,
    scene,
    loadScene,
    saved,
    notes,
    history,
    log,
    notify,
    reviews,
    review,
    reviewId,
    pending,
    inspectReview,
    decide,
    messages,
    measuring,
    setMeasuring,
    measurements,
    track,
    setTrack,
    labels,
    setLabels,
    tool,
    setTool,
    tab,
    setTab,
    dialog,
    open,
    close,
    save,
    compare,
    setCompare,
    zen,
    setZen,
    left,
    setLeft,
    right,
    setRight,
    focus,
    choose,
    select,
  };
  return (
    <Context.Provider value={value}>
      <div className={'prototype v' + variant + (zen ? ' zen' : '')}>
        {variant === 'A' ? <VariantA /> : variant === 'B' ? <VariantB /> : <VariantC />}
        {(import.meta.env.DEV || import.meta.env.MODE === 'prototype') && <PrototypeSwitcher />}
        {dialog && <Dialog key={dialog.type} />}
        {toast && (
          <div className="toast" role="status">
            <CheckCircle2 size={16} />
            {toast}
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
createRoot(document.getElementById('root')).render(<App />);
