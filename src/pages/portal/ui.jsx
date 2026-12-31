import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { estadoInfo, fraseDoStatus } from './format.js';

/* Peças pequenas e reutilizadas do portal. Sem estilo inline (CSP): só classes. */

const PATHS = {
  store: 'M3 9l1.5-5h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6',
  cart: 'M3 4h2l2.4 11h10.2L20 7H6.2M9 20.2a.8.8 0 100-1.6.8.8 0 000 1.6zm8 0a.8.8 0 100-1.6.8.8 0 000 1.6z',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6',
  wallet: 'M3 7h16a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7zm0 0V6a2 2 0 012-2h11M17 14h2',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-4.3-4.3',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  truck: 'M2 6h11v10H2zM13 9h5l3 3v4h-8M6.5 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zm10 0a1.5 1.5 0 100-3 1.5 1.5 0 000 3z',
  bag: 'M5 8h14l-1 12H6L5 8zM9 8a3 3 0 016 0',
  alert: 'M12 9v4M12 17h.01M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v5M12 8h.01',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 01-3 3H3',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  calendar: 'M4 6a2 2 0 012-2h12a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM4 10h16M8 2v4M16 2v4',
  paw: 'M8.5 10a1.8 2.4 0 100-4.8 1.8 2.4 0 000 4.8zm7 0a1.8 2.4 0 100-4.8 1.8 2.4 0 000 4.8zM4.5 14.5a1.7 2.2 0 100-4.4 1.7 2.2 0 000 4.4zm15 0a1.7 2.2 0 100-4.4 1.7 2.2 0 000 4.4zM12 12c-3 0-5.5 3.6-5.5 6 0 1.6 1.4 2.2 3 2 1-.1 1.6-.5 2.5-.5s1.5.4 2.5.5c1.6.2 3-.4 3-2 0-2.4-2.5-6-5.5-6z',
  people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.3a3.5 3.5 0 010 6.4M18 14.2a6.5 6.5 0 013.5 5.8',
  chat: 'M4 20l1.3-4A8 8 0 1112 20a8 8 0 01-3.8-1L4 20zM9 10.5h6M9 13.5h4',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  /* portal v2 */
  pix: 'M12 3l3.6 3.6a2 2 0 002.8 0L19 6M12 3L8.4 6.6a2 2 0 01-2.8 0L5 6M12 21l3.6-3.6a2 2 0 012.8 0L19 18M12 21l-3.6-3.6a2 2 0 00-2.8 0L5 18M3 12l2-2 2 2-2 2zm14 0l2-2 2 2-2 2z',
  card: 'M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7zM3 10h18M7 15h4',
  cash: 'M3 7h18v10H3zM12 14.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM6 10v.01M18 14v.01',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  home: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
  menu: 'M4 6h16M4 12h16M4 18h10',
  chevron: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3',
  bike: 'M5.5 19a3 3 0 100-6 3 3 0 000 6zm13 0a3 3 0 100-6 3 3 0 000 6zM5.5 16l4-7h5l4 7M9.5 9L8 6H6M14.5 9l1.5-3h2',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z',
  heart: 'M12 20.5S3.5 15.4 3.5 9.3a4.8 4.8 0 018.5-3 4.8 4.8 0 018.5 3c0 6.1-8.5 11.2-8.5 11.2z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  sparkle: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6',
};

export function PIcon({ name, size = 20, className = '' }) {
  return (
    <svg
      className={`p-icon ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name] ?? PATHS.info} />
    </svg>
  );
}

/** Aviso com papel certo: erro anuncia na hora (alert), o resto é informativo (status). */
export function Notice({ tone = 'info', title, children, icon, className = '' }) {
  const icons = { info: 'info', warn: 'alert', danger: 'alert', ok: 'check' };
  return (
    <div className={`p-notice p-notice--${tone} ${className}`.trim()} role={tone === 'danger' ? 'alert' : 'status'}>
      <PIcon name={icon ?? icons[tone]} />
      <div>
        {title ? <strong className="p-notice__title">{title}</strong> : null}
        <div className="p-notice__body">{children}</div>
      </div>
    </div>
  );
}

export function Spinner({ label = 'Carregando' }) {
  return (
    <div className="p-loading" role="status" aria-live="polite">
      <span className="p-spinner" aria-hidden="true" />
      <span>{label}…</span>
    </div>
  );
}

export function EmptyState({ icon = 'bag', title, children, action }) {
  return (
    <div className="p-empty">
      <PIcon name={icon} size={36} />
      <h2 className="p-empty__title">{title}</h2>
      {children ? <p className="p-empty__text">{children}</p> : null}
      {action}
    </div>
  );
}

/** "Aberto agora" ou "Fechado agora. Abre ..." com um ponto de cor parado (fechado é informação, não erro). */
export function StoreStatus({ status, className = '' }) {
  if (!status) return null;
  return (
    <span className={`p-open p-open--${status.aberto ? 'on' : 'off'} ${className}`.trim()}>
      <i className="p-open__dot" aria-hidden="true" />
      <span>{fraseDoStatus(status)}</span>
    </span>
  );
}

export function StatusBadge({ estado, nome = null }) {
  const info = estadoInfo(estado, nome);
  return <span className={`p-badge p-badge--${info.tone}`}>{info.label}</span>;
}

/** Campo de formulário com rótulo, ajuda e erro ligados por aria. */
export function Field({ id, label, error, hint, children, optional = false, className = '' }) {
  return (
    <div className={`p-field${error ? ' p-field--error' : ''}${className ? ` ${className}` : ''}`}>
      <label className="p-field__label" htmlFor={id}>
        {label}
        {optional ? <span className="p-field__optional"> (opcional)</span> : null}
      </label>
      {children}
      {hint && !error ? (
        <p className="p-field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="p-field__error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const describedBy = (id, { error, hint }) =>
  [error ? `${id}-error` : null, hint && !error ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;

/** Título da página: recebe o foco ao trocar de tela (leitor de tela anuncia). */
export function PageTitle({ children, sub }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <header className="p-pagehead">
      <h1 className="p-h1" tabIndex={-1} ref={ref}>
        {children}
      </h1>
      {sub ? <p className="p-pagehead__sub">{sub}</p> : null}
    </header>
  );
}

/** Executa `fn` a cada `ms` enquanto a aba está visível; ao voltar à aba, atualiza na hora. */
export function usePolling(fn, ms, enabled = true) {
  const saved = useRef(fn);
  saved.current = fn;
  useEffect(() => {
    if (!enabled) return undefined;
    let timer = null;
    const tick = () => {
      if (document.visibilityState === 'visible') saved.current();
    };
    const start = () => {
      stop();
      timer = setInterval(tick, ms);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        tick();
        start();
      } else stop();
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ms, enabled]);
}

/** Estado de uma chamada de leitura: carrega ao montar e permite recarregar. */
export function useLoad(load, deps) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const run = useRef(load);
  run.current = load;
  const reload = (silent = false) => {
    if (!silent) setState((s) => ({ ...s, status: s.data ? 'ready' : 'loading' }));
    return run
      .current()
      .then((data) => setState({ status: 'ready', data, error: null }))
      .catch((error) => setState((s) => ({ status: s.data && silent ? 'ready' : 'error', data: s.data, error })));
  };
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return [state, reload];
}


/** A pessoa pediu menos movimento no sistema? (as animações viram cortes secos). */
export const menosMovimento = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * "+" que voa até a barra do carrinho: uma bolinha na cor da loja sai do botão e cai no alvo.
 * Só CSS (keyframes) com o deslocamento em propriedades CSS via CSSOM (compatível com a CSP).
 */
export function voarAteCarrinho(origem, alvoSeletor = '.pv-cartbar') {
  if (!origem || menosMovimento()) return;
  const alvo = document.querySelector(alvoSeletor);
  const a = origem.getBoundingClientRect();
  const b = alvo ? alvo.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight - 40, width: 0, height: 0 };
  const dot = document.createElement('span');
  dot.className = 'pv-fly';
  dot.setAttribute('aria-hidden', 'true');
  dot.style.setProperty('--x0', `${a.left + a.width / 2 - 9}px`);
  dot.style.setProperty('--y0', `${a.top + a.height / 2 - 9}px`);
  dot.style.setProperty('--dx', `${b.left + Math.min(b.width, 80) / 2 - (a.left + a.width / 2)}px`);
  dot.style.setProperty('--dy', `${b.top + b.height / 2 - (a.top + a.height / 2)}px`);
  document.body.appendChild(dot);
  dot.addEventListener('animationend', () => dot.remove(), { once: true });
  setTimeout(() => dot.remove(), 1000);
}

/** Foto da lista (pequena, à direita); sem foto, nada. */
export function ProductPhoto({ produto }) {
  const [failed, setFailed] = useState(false);
  if (!produto.imagemUrl || failed) return null;
  return (
    <img className="pv-photo" src={produto.imagemUrl} alt="" width={72} height={72} loading="lazy" decoding="async" onError={() => setFailed(true)} />
  );
}

/**
 * Tela de sucesso do pedido: círculo e check que se desenham (SVG + stroke-dashoffset) e confete de CSS.
 * Foco no título ao abrir; Esc ou o botão fecham.
 */
export function SuccessOverlay({ title, children, actionLabel = 'Acompanhar pedido', onClose }) {
  const ref = useRef(null);
  const [pecas] = useState(() =>
    Array.from({ length: 26 }, (_, i) => ({
      x: Math.round(Math.cos(i * 1.3) * (90 + (i % 5) * 22)),
      y: Math.round(Math.sin(i * 1.7) * 130 - 70),
      cor: i % 4,
      atraso: (i % 6) * 40,
    }))
  );
  const confete = useRef(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  /* Deslocamento de cada pedaço pelo CSSOM (sem style inline no HTML). */
  useEffect(() => {
    const filhos = confete.current?.children ?? [];
    pecas.forEach((p, i) => {
      const el = filhos[i];
      if (!el) return;
      el.style.setProperty('--x', `${p.x}px`);
      el.style.setProperty('--y', `${p.y}px`);
      el.style.setProperty('--d', `${p.atraso}ms`);
    });
  }, [pecas]);
  /* Fora da página (no <body>): a animação de entrada da página não prende o "fixed" da tela de sucesso. */
  return createPortal(
    <div className="pv-done" role="dialog" aria-modal="true" aria-labelledby="pv-done-t">
      <div className="pv-done__card">
        <div className="pv-done__confetti" ref={confete} aria-hidden="true">
          {pecas.map((p, i) => (
            <i key={i} className={`pv-conf pv-conf--${p.cor}`} />
          ))}
        </div>
        <svg className="pv-done__check" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="45" />
          <path d="M30 52 l14 14 l27 -30" />
        </svg>
        <h2 className="pv-done__title" id="pv-done-t" tabIndex={-1} ref={ref}>
          {title}
        </h2>
        <div className="pv-done__text">{children}</div>
        <button type="button" className="p-btn p-btn--primary p-btn--lg p-btn--block" onClick={onClose}>
          {actionLabel}
        </button>
      </div>
    </div>,
    document.body
  );
}
