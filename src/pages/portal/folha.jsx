import { useEffect, useRef, useState } from 'react';
import { PIcon, menosMovimento } from './ui.jsx';

/** Trava a rolagem da página enquanto há uma janela aberta (a de cima pode fechar antes da de baixo). */
let abertas = 0;
function useDialogo() {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
    abertas += 1;
    document.documentElement.classList.add('p-noscroll');
    return () => {
      abertas -= 1;
      if (abertas === 0) document.documentElement.classList.remove('p-noscroll');
    };
  }, []);
  return ref;
}

/** A janela que sobe de baixo: foto, conteúdo que rola e rodapé sempre à vista. `barra`: título fixo no topo, para a janela em que a foto rola junto. */
export function Folha({ titleId, className = '', barra = null, foto = null, foot, onClose, children }) {
  const ref = useDialogo();
  const fechar = (
    <button type="button" className="p-sheet__close" onClick={onClose} aria-label="Fechar">
      <PIcon name="x" size={22} />
    </button>
  );
  return (
    <dialog ref={ref} className="p-sheet" aria-labelledby={titleId} onCancel={(e) => e.target === ref.current && (e.preventDefault(), onClose())} onClick={(e) => e.target === ref.current && onClose()}>
      <div className={`p-sheet__in${className}`}>
        {barra ? (
          <header className="p-sheet__barra">
            <h2 id={titleId}>{barra}</h2>
            {fechar}
          </header>
        ) : (
          fechar
        )}
        {foto}
        <div className="p-sheet__body">{children}</div>
        <div className="p-sheet__foot">{foot}</div>
      </div>
    </dialog>
  );
}

/** As fotos do produto: uma só ou várias para passar com o dedo; tocar amplia. Foto que não carrega sai da fila. */
export function Galeria({ nome, fotos }) {
  const [falhas, setFalhas] = useState([]);
  const [atual, setAtual] = useState(0);
  const [ampliada, setAmpliada] = useState(null);
  const trilho = useRef(null);
  const lista = fotos.filter((f) => f && !falhas.includes(f));
  if (lista.length === 0) return null;
  const mostrada = Math.min(atual, lista.length - 1);
  const ir = (i) => {
    const el = trilho.current;
    el?.scrollTo({ left: i * el.clientWidth, behavior: menosMovimento() ? 'auto' : 'smooth' });
  };
  return (
    <div className="pv-gal">
      <div className="pv-gal__trilho" ref={trilho} onScroll={(e) => setAtual(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {lista.map((foto, i) => (
          <button key={foto} type="button" className="pv-gal__foto" onClick={() => setAmpliada(foto)} aria-label={lista.length > 1 ? `Ampliar a foto ${i + 1} de ${lista.length} de ${nome}` : `Ampliar a foto de ${nome}`}>
            <img className="pv-photo pv-photo--big" src={foto} alt="" loading={i === 0 ? 'eager' : 'lazy'} decoding="async" onError={() => setFalhas((f) => [...f, foto])} />
          </button>
        ))}
      </div>
      {lista.length > 1 ? (
        <>
          <button type="button" className="pv-gal__seta" onClick={() => ir(mostrada - 1)} disabled={mostrada === 0} aria-label="Foto anterior">
            <PIcon name="back" size={22} />
          </button>
          <button type="button" className="pv-gal__seta pv-gal__seta--prox" onClick={() => ir(mostrada + 1)} disabled={mostrada === lista.length - 1} aria-label="Próxima foto">
            <PIcon name="chevron" size={22} />
          </button>
          <p className="pv-gal__conta" aria-live="polite">
            <span className="sr-only">Foto </span>
            {mostrada + 1}
            <span aria-hidden="true">/</span>
            <span className="sr-only"> de </span>
            {lista.length}
          </p>
        </>
      ) : null}
      {ampliada ? <FotoAmpliada nome={nome} foto={ampliada} onClose={() => setAmpliada(null)} /> : null}
    </div>
  );
}

/** A foto na tela inteira; tocar nela aproxima e tocar de novo volta. */
function FotoAmpliada({ nome, foto, onClose }) {
  const ref = useDialogo();
  const [perto, setPerto] = useState(false);
  return (
    <dialog ref={ref} className="pv-zoom" aria-label={`Foto de ${nome}`} onCancel={(e) => (e.preventDefault(), e.stopPropagation(), onClose())} onClick={(e) => (e.stopPropagation(), e.target === ref.current && onClose())}>
      <button type="button" className="p-sheet__close" onClick={onClose} aria-label="Fechar a foto">
        <PIcon name="x" size={22} />
      </button>
      <button type="button" className={`pv-zoom__foto${perto ? ' pv-zoom__foto--perto' : ''}`} onClick={() => setPerto((p) => !p)} aria-label={perto ? 'Afastar' : 'Aproximar'}>
        <img src={foto} alt={nome} />
      </button>
    </dialog>
  );
}
