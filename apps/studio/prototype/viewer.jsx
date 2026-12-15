import React, { useEffect, useRef, useState, useLayoutEffect } from 'react';
import {
  MousePointer2,
  Hand,
  Ruler,
  Camera,
  Minus,
  Plus,
  Scan,
  Tags,
  MessageSquarePlus,
  Focus,
} from 'lucide-react';
import overview from './overview.png';
import { mountMolecule, defaultPose, point, heme, label, hues } from './molecule';
import { useStudio, IconButton as Tool } from './shared';

const colorOf = (s) => (s.n === heme(s.id) ? hues.H : hues[s.id]);
const same = (a, b) => a?.id === b.id && a?.n === b.n;
export function Model({ mini = false, comparison }) {
  const app = useStudio();
  const { pose, setPose, shown, mode, selection, choose, tool, setTool, labels, notify, measuring, variant } =
    app;
  const canvas = useRef(null),
    model = useRef(null),
    drag = useRef(null);
  const [markers, setMarkers] = useState([]),
    [hover, setHover] = useState(null);
  const [fallback, setFallback] = useState(false);
  const ref = useRef();
  ref.current = () => {
    const view = model.current;
    if (!view) return;
    let orientation = pose;
    if (comparison) orientation = { ...pose, x: pose.x + 1.24 };
    view.paint(orientation, { shown, mode, selection, mini });
    const w = canvas.current.clientWidth,
      h = canvas.current.clientHeight;
    const pins =
      !mini && !comparison && labels && w > 480
        ? [
            { id: 'A', n: 64 },
            { id: 'B', n: 92 },
          ]
        : [];
    const positions = [];
    for (const s of [selection, ...pins]) {
      if (!shown[s.id] || (s.n === heme(s.id) && !shown.H)) continue;
      const { x, y } = view.project(point(s));
      if (!Number.isFinite(x) || x < 0 || y < 0 || x > w || y > h - 25) continue;
      const left = x < w / 2;
      const dx = (left ? -1 : 1) * Math.min(98, Math.max(28, w * 0.122));
      const dy = (y > h * 0.48 ? 1 : -1) * (mini ? 32 : 60);
      const tx = Math.max(49, Math.min(w - 49, x + dx));
      const ty = Math.min(h - (mini ? 29 : 83), Math.max(54, y + dy));
      if (positions.some((p) => same(p.s, s) || (Math.abs(p.tx - tx) < 110 && Math.abs(p.ty - ty) < 45)))
        continue;
      positions.push({ s, x, y, tx, ty });
    }
    setMarkers(positions);
  };
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true })) {
      setFallback(true);
      return;
    }
    model.current = mountMolecule(el);
    const resize = new ResizeObserver(() => ref.current());
    resize.observe(el);
    const scroll = (e) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 0.91 : 1.1);
    };
    el.addEventListener('wheel', scroll, { passive: false });
    return () => {
      resize.disconnect();
      el.removeEventListener('wheel', scroll);
      model.current?.dispose();
      model.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    ref.current();
  }, [pose, mode, labels, shown, selection, comparison, mini]);
  function zoom(f) {
    setPose((p) => ({ ...p, zoom: Math.max(0.48, Math.min(3.6, p.zoom * f)) }));
  }
  function move(e) {
    const d = drag.current;
    if (!d) {
      if (e.pointerType === 'mouse') {
        const { offsetX: x, offsetY: y } = e.nativeEvent;
        const s = model.current?.pick(x, y);
        setHover(s ? { s, x, y } : null);
      }
      return;
    }
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) < 3 && !d.moved) return;
    d.moved = true;
    const start = d.pose;
    if (d.pan) setPose({ ...start, dx: start.dx + dx, dy: start.dy + dy });
    else setPose({ ...start, x: start.x + dy * 0.009, y: start.y + dx * 0.009 });
  }
  function snap() {
    const a = document.createElement('a');
    a.href = canvas.current.toDataURL();
    a.download = '1HHO-view.png';
    a.click();
    notify('已导出当前结构的透明背景 PNG');
  }
  return (
    <div className={'model ' + (mini ? 'mini' : '') + (comparison ? ' compare' : '')}>
      <canvas
        ref={canvas}
        aria-label="可拖动旋转的 1HHO 三维结构"
        className={tool === '平移' ? 'pan' : tool === '测量' ? 'measure' : ''}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setHover(null);
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            pose,
            pan: tool === '平移' || e.button !== 0 || e.shiftKey,
          };
        }}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          if (drag.current && !drag.current.moved) {
            const s = model.current?.pick(e.nativeEvent.offsetX, e.nativeEvent.offsetY);
            if (s) choose(s);
          }
          drag.current = null;
        }}
      />
      {fallback && (
        <div className="fallback">
          <img src={overview} alt="血红蛋白结构预览" />
          静态预览 · 启用 WebGL 2 后可旋转模型
        </div>
      )}
      {!shown.A && !shown.B && (
        <button className="restore" onClick={() => app.setShown({ A: true, B: true, H: true })}>
          所有链已隐藏 · 点击显示
        </button>
      )}
      {markers.map(({ s, x, y, tx, ty }) => {
        const active = same(s, selection);
        const hue = colorOf(s);
        const length = Math.hypot(tx - x, ty - y);
        return (
          <div className={'pin ' + (active ? 'selected' : '')} key={s.id + s.n} style={{ '--pin': hue }}>
            <i
              style={{
                left: x,
                top: y,
                width: length,
                transform: 'rotate(' + Math.atan2(ty - y, tx - x) + 'rad)',
              }}
            />
            <b style={{ left: x, top: y }} />
            <button onClick={() => choose(s)} style={{ left: tx, top: ty }}>
              <em />
              {label(s)}
            </button>
          </div>
        );
      })}
      {hover && (
        <span
          className="hoverTag"
          style={{ left: Math.min(hover.x + 12, canvas.current.clientWidth - 125), top: hover.y + 14 }}
        >
          {hover.s.id} · {label(hover.s)}
        </span>
      )}
      {!mini && !comparison && !fallback && (
        <>
          <div className="axis" aria-label="坐标指示器">
            <i>X</i>
            <i>Y</i>
            <i>Z</i>
          </div>
          <div className="float tools">
            {[
              ['选择', MousePointer2, '单击选择 · 拖动旋转'],
              ['平移', Hand, '平移视图'],
              ['测量', Ruler, '点选两处测量距离'],
            ].map(([key, Icon, title]) => (
              <Tool
                key={key}
                name={title}
                icon={Icon}
                active={tool === key}
                onClick={() => {
                  setTool(key);
                  app.setMeasuring(null);
                }}
              />
            ))}
            <span className="divider" />
            <Tool icon={Tags} name="显示残基标签" active={labels} onClick={() => app.setLabels(!labels)} />
            <Tool icon={Focus} name="聚焦选中对象" onClick={() => app.focus(selection)} />
            <Tool icon={MessageSquarePlus} name="添加标注" onClick={() => app.open('note')} />
            <span className="divider" />
            <Tool icon={Camera} name="下载结构图片" onClick={snap} />
          </div>
          {tool === '测量' && (
            <button
              className="measureHint"
              onClick={() => {
                setTool('选择');
                app.setMeasuring(null);
              }}
            >
              {measuring ? label(measuring) + ' → 选择第二个对象' : '选择两个对象以测量间距'}　×
            </button>
          )}
        </>
      )}
      {!comparison && !fallback && (
        <div className="float zoom">
          <Tool name="放大" icon={Plus} onClick={() => zoom(1.16)} />
          <Tool name="缩小" icon={Minus} onClick={() => zoom(1 / 1.16)} />
          <span />
          <Tool name="重置视角" icon={Scan} onClick={() => setPose(defaultPose)} />
        </div>
      )}
      {app.compare && variant === 'A' && !mini && (
        <span className="compareLabel">{comparison ? '侧视 · 旋转 71°' : '主视角'}</span>
      )}
    </div>
  );
}

let thumbnails;
export function Thumbnails({ view }) {
  const [images, setImages] = useState(thumbnails);
  useEffect(() => {
    if (!thumbnails) {
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'width:134px;height:88px;position:fixed;left:-500px';
      document.body.append(canvas);
      if (canvas.getContext('webgl2', { alpha: true, antialias: true, preserveDrawingBuffer: true })) {
        const m = mountMolecule(canvas);
        thumbnails = [
          defaultPose,
          { ...defaultPose, zoom: 2, focus: { id: 'A', n: 143 } },
          { ...defaultPose, x: 1.35 },
        ].map((pose) => {
          m.paint(pose, {
            shown: { A: true, B: true, H: true },
            mode: '丝带',
            selection: { id: 'A', n: 143 },
            mini: true,
          });
          return canvas.toDataURL();
        });
        m.dispose();
      } else thumbnails = [overview];
      canvas.remove();
    }
    setImages(thumbnails);
  }, []);
  return <div className="thumbnail">{images && <img alt="" src={images[view] || images[0]} />}</div>;
}

// 2D heme sketch for the component inspector, separate from the viewport.
export function HemeSketch() {
  const ref = useRef(null);
  useEffect(() => {
    const g = ref.current.getContext('2d');
    g.clearRect(0, 0, 600, 330);
    g.save();
    g.translate(300, 166);
    g.scale(1.75, 1.75);
    g.scale(0.81, 0.81);
    g.strokeStyle = getComputedStyle(ref.current).color;
    g.lineWidth = 1.85;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    function bond(...xy) {
      g.beginPath();
      for (let n = 0; n < xy.length; n += 2) g.lineTo(xy[n], xy[n + 1]);
      g.stroke();
    }
    function text(label, color, x, y) {
      g.fillStyle = color;
      g.font = 'bold 12px Inter, sans-serif';
      g.textAlign = 'center';
      g.fillText(label, x, y + 4);
    }
    for (let i = 0; i < 4; i++) {
      bond(-5, -22, -19, -33, -12, -54, 12, -54, 19, -33, 5, -22);
      bond(-10, -50, 10, -50);
      bond(15, -35, 6, -28);
      bond(-19, -33, -33, -33, -33, -19);
      bond(0, -10, 0, -14);
      text('N', '#4f75eb', 0, -20);
      bond(-12, -54, -21, -69);
      bond(12, -54, 22, -69);
      if (i === 1 || i === 3) {
        bond(-21, -69, -40, -69);
        bond(-23, -65, -39, -65);
      }
      if (i === 2 || i === 3) {
        bond(22, -69, 38, -69, 48, -84, 66, -84);
        bond(49, -84, 42, -96);
        bond(46, -82, 39, -94);
        text('O', '#ef554a', 38, -101);
        text('OH', '#ef554a', 76, -84);
      }
      g.rotate(Math.PI / 2);
    }
    text('Fe', '#db8118', 0, 0);
    g.restore();
  }, []);
  return <canvas ref={ref} width="600" height="330" className="sketch" aria-label="血红素二维结构示意" />;
}
