import React, { createContext, useContext, useState, useEffect } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Check } from 'lucide-react';
export const Context = createContext();
export const useStudio = () => useContext(Context);
export function IconButton({ name, icon: Icon, active, className = '', ...props }) {
  return (
    <button
      type="button"
      className={'ib ' + (active ? 'active ' : '') + className}
      title={name}
      aria-label={name}
      {...props}
    >
      <Icon size={17} />
    </button>
  );
}
export function Brand({ symbol = false }) {
  return (
    <span className="brand">
      <span className="logomark">
        <i />
        <i />
        <i />
      </span>
      {!symbol && (
        <span>
          Open AI4S <strong>Studio</strong>
        </span>
      )}
    </span>
  );
}
export function Menu({ label, items, icon: Icon, compact = false }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!show) return;
    function close(e) {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      setShow(false);
    }
    window.addEventListener('click', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', close);
    };
  }, [show]);
  return (
    <span className="menu">
      <button className={compact ? 'plain' : 'outline'} aria-expanded={show} onClick={() => setShow(!show)}>
        {Icon && <Icon size={16} />}
        {label}
        <ChevronDown size={13} />
      </button>
      {show && (
        <div className="menuList">
          {items.map(([text, fn, checked]) => (
            <button
              key={text}
              onClick={() => {
                fn();
                setShow(false);
              }}
            >
              {text}
              {checked && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
export const variantNames = { A: '结构工作台', B: '沉浸画布', C: '协作审阅' };
export function PrototypeSwitcher() {
  const { variant, switchVariant } = useStudio();
  const keys = Object.keys(variantNames);
  const cycle = (d) => switchVariant(keys[(keys.indexOf(variant) + d + keys.length) % keys.length]);
  useEffect(() => {
    function handle(e) {
      if (
        e.target.closest('input,select,textarea,[contenteditable],dialog,[role="dialog"]') ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        document.querySelector('[role="dialog"]')
      )
        return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        cycle(e.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
  return (
    <div className="switcher" role="navigation" aria-label="原型方案切换">
      <IconButton name="上一个方案 (←)" icon={ChevronLeft} onClick={() => cycle(-1)} />
      <div className="variants">
        {keys.map((v) => (
          <button
            key={v}
            onClick={() => switchVariant(v)}
            className={variant === v ? 'now' : ''}
            aria-label={v + ' ' + variantNames[v]}
            title={variantNames[v]}
          >
            <span>{v}</span>
            {variant === v && variantNames[v]}
          </button>
        ))}
      </div>
      <IconButton name="下一个方案 (→)" icon={ChevronRight} onClick={() => cycle(1)} />
    </div>
  );
}
