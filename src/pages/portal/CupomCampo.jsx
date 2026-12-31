import { useEffect, useRef, useState } from 'react';
import { readCoupon, writeCoupon } from './cartStorage.js';
import { brl } from './format.js';

/**
 * O cupom do carrinho. A API diz quanto ele tira; quando o carrinho muda, pergunta de novo. Cupom que não vale (ou deixou de valer) mostra o motivo e
 * não vai no pedido. Sem resposta do servidor, vai no pedido e a loja confere lá: o desconto só aparece aqui quando está confirmado.
 */
export function useCupom(api, slug, ativo, subtotal) {
  const [codigo, setCodigo] = useState(() => (ativo ? readCoupon(slug) : ''));
  const [estado, setEstado] = useState({ status: 'idle' });
  const recusado = useRef(false);
  const compra = Math.round(subtotal * 100) / 100;

  useEffect(() => {
    if (!ativo || !codigo || compra <= 0) {
      setEstado({ status: 'idle' });
      return undefined;
    }
    /* O pedido foi recusado por causa do cupom (só com o cliente identificado dá para saber): o motivo fica até trocar de cupom. */
    if (recusado.current) return undefined;
    setEstado({ status: 'loading' });
    let vivo = true;
    const timer = setTimeout(() => {
      api
        .cupom(codigo, compra)
        .then((r) => vivo && setEstado(r.motivo ? { status: 'recusado', motivo: r.motivo } : { status: 'ok', desconto: r.desconto }))
        .catch((e) => vivo && setEstado(e.status === 400 ? { status: 'recusado', motivo: e.message } : { status: 'semresposta' }));
    }, 350);
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [api, ativo, codigo, compra]);

  const usar = (novo) => {
    recusado.current = false;
    writeCoupon(slug, novo);
    setCodigo(novo);
  };
  return {
    ...estado,
    codigo,
    desconto: estado.status === 'ok' ? Math.min(estado.desconto, compra) : 0,
    enviar: Boolean(codigo) && (estado.status === 'ok' || estado.status === 'semresposta'),
    usar,
    tirar: () => usar(''),
    recusar: (motivo) => {
      recusado.current = true;
      setEstado({ status: 'recusado', motivo });
    },
  };
}

/** A linha do cupom no resumo: um link enquanto não há cupom, o campo ao tocar, o desconto depois de aplicado. */
export default function CupomCampo({ cupom }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState('');
  const aplicar = () => {
    const novo = texto.trim();
    if (!novo) return;
    setTexto('');
    setAberto(false);
    cupom.usar(novo);
  };

  if (cupom.codigo) {
    const nome = cupom.codigo.toUpperCase();
    return (
      <div className="pv-cupom" role="status">
        <dt>
          Cupom <strong>{nome}</strong>{' '}
          <button type="button" className="p-link p-small" onClick={cupom.tirar} aria-label={`Tirar o cupom ${nome}`}>
            Tirar
          </button>
          {cupom.status === 'recusado' ? <small className="pv-cupom__aviso">{cupom.motivo}</small> : null}
          {cupom.status === 'semresposta' ? <small className="pv-cupom__aviso">Não deu para conferir agora. A loja confere quando você enviar o pedido.</small> : null}
        </dt>
        <dd>{cupom.status === 'ok' ? `- ${brl(cupom.desconto)}` : cupom.status === 'loading' ? 'Conferindo…' : ''}</dd>
      </div>
    );
  }

  return (
    <div className="pv-cupom">
      <dt>
        {aberto ? (
          <span className="pv-cupom__form">
            <input
              className="p-input"
              value={texto}
              maxLength={40}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.preventDefault(), aplicar());
                if (e.key === 'Escape') setAberto(false);
              }}
              placeholder="Código do cupom"
              aria-label="Código do cupom"
              autoCapitalize="characters"
              autoComplete="off"
              autoFocus
            />
            <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={aplicar} disabled={!texto.trim()}>
              Aplicar
            </button>
          </span>
        ) : (
          <button type="button" className="p-link" onClick={() => setAberto(true)}>
            Tem cupom?
          </button>
        )}
      </dt>
    </div>
  );
}
