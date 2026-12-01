import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import { EmptyState, Notice, PIcon, PageTitle, Spinner, StatusBadge, SuccessOverlay, menosMovimento, usePolling, useLoad } from './ui.jsx';
import {
  ESTADOS_FINAIS,
  ETAPAS,
  FORMAS,
  PAGAMENTOS,
  brl,
  enderecoEmLinha,
  estadoInfo,
  formatDate,
  formatDateTime,
  kmTexto,
  podeCancelarPedido,
  qty,
  rotuloEtapa,
  snapQty,
} from './format.js';

const POLL_MS = 20_000;

/** Repete um pedido: junta no carrinho o que ainda está à venda e leva para o carrinho, avisando o que ficou de fora. */
export function useRepeat() {
  const { loadCatalog, replaceCart, path } = usePortal();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const repeat = async (pedido) => {
    setBusy(pedido.id);
    setError(null);
    const catalogo = await loadCatalog({ force: true });
    setBusy(null);
    if (!catalogo) return setError('Não foi possível conferir o cardápio agora. Tente de novo.');
    const items = [];
    const skipped = [];
    for (const item of pedido.itens) {
      const produto = catalogo.produtos.find((p) => p.id === item.produtoId);
      /* A loja pode ter mudado o múltiplo de venda desde o pedido: a quantidade segue o passo de agora. */
      const qtd = produto?.disponivel ? snapQty(Number(item.quantidade) || 0, produto.multiplo || 1) : 0;
      if (qtd > 0) items.push({ id: produto.id, qty: qtd });
      else skipped.push(item.nome);
    }
    if (!items.length) return setError('Nenhum item deste pedido está disponível agora.');
    replaceCart(items);
    navigate(path('carrinho'), { state: { skipped } });
  };
  return { repeat, busy, error };
}

const horaDe = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
};

/** Progresso de 0 a 1 do pedido (barra pequena da lista). */
const progresso = (estado) => Math.max(0, ETAPAS.indexOf(estado)) / (ETAPAS.length - 1);

/* ------------------------------------------------------------ lista */
export function PortalOrders() {
  const { api, path } = usePortal();
  const [state, reload] = useLoad(() => api.pedidos().then((r) => r.pedidos), [api]);
  const { repeat, busy, error } = useRepeat();
  const [announce, setAnnounce] = useState('');
  const known = useRef(new Map());

  const pedidos = state.data ?? [];
  const andamento = pedidos.filter((p) => !ESTADOS_FINAIS.has(p.estado));
  const anteriores = pedidos.filter((p) => ESTADOS_FINAIS.has(p.estado));
  usePolling(() => reload(true), POLL_MS, andamento.length > 0);

  useEffect(() => {
    if (!state.data) return;
    const changes = [];
    for (const p of state.data) {
      const before = known.current.get(p.id);
      if (before && before !== p.estado) changes.push(`Pedido ${p.referencia}: ${estadoInfo(p.estado, p.estadoNome).label}.`);
      known.current.set(p.id, p.estado);
    }
    if (changes.length) setAnnounce(changes.join(' '));
  }, [state.data]);

  return (
    <div className="pv-narrow">
      <PageTitle sub={andamento.length ? 'Os pedidos em andamento atualizam sozinhos.' : undefined}>Meus pedidos</PageTitle>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      {error ? <Notice tone="danger">{error}</Notice> : null}

      {state.status === 'loading' ? <Spinner label="Carregando os pedidos" /> : null}
      {state.status === 'error' ? (
        <EmptyState
          icon="alert"
          title="Não foi possível carregar os pedidos"
          action={
            <button type="button" className="p-btn p-btn--primary" onClick={() => reload()}>
              Tentar de novo
            </button>
          }
        >
          {state.error?.message}
        </EmptyState>
      ) : null}
      {state.status === 'ready' && pedidos.length === 0 ? (
        <EmptyState
          icon="receipt"
          title="Você ainda não fez pedidos"
          action={
            <Link className="p-btn p-btn--primary" to={path()}>
              Ver o cardápio
            </Link>
          }
        >
          Quando você enviar um pedido, ele aparece aqui com o andamento.
        </EmptyState>
      ) : null}

      {andamento.length ? (
        <section aria-labelledby="o-and">
          <h2 className="pv-h2" id="o-and">
            Em andamento
          </h2>
          <ul className="pv-orders">
            {andamento.map((p) => (
              <li key={p.id}>
                <Link className="pv-order pv-order--live" to={path(`pedidos/${p.id}`)}>
                  <span className="pv-order__top">
                    <strong>Pedido {p.referencia}</strong>
                    <StatusBadge estado={p.estado} nome={p.estado === 'pronto' && !p.estadoNome ? rotuloEtapa('pronto', p.entrega?.tipo) : p.estadoNome} />
                  </span>
                  <span className="pv-progress" aria-hidden="true">
                    <ProgressBar valor={progresso(p.estado)} />
                  </span>
                  <span className="pv-order__bottom">
                    <span className="p-muted p-small">
                      {formatDateTime(p.criadoEm)} · {p.itens.length} {p.itens.length === 1 ? 'item' : 'itens'}
                    </span>
                    <strong>{brl(p.total)}</strong>
                  </span>
                  <span className="pv-order__cta">
                    Acompanhar <PIcon name="chevron" size={16} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {anteriores.length ? (
        <section aria-labelledby="o-ant">
          <h2 className="pv-h2" id="o-ant">
            Anteriores
          </h2>
          <ul className="pv-orders">
            {anteriores.map((p) => (
              <li key={p.id} className="pv-order">
                <Link className="pv-order__link" to={path(`pedidos/${p.id}`)}>
                  <span className="pv-order__top">
                    <strong>Pedido {p.referencia}</strong>
                    <StatusBadge estado={p.estado} nome={p.estadoNome} />
                  </span>
                  <span className="p-muted p-small pv-order__items">{p.itens.map((i) => `${qty(i.quantidade)}× ${i.nome}`).join(', ')}</span>
                  <span className="pv-order__bottom">
                    <span className="p-muted p-small">{formatDateTime(p.criadoEm)}</span>
                    <strong>{brl(p.total)}</strong>
                  </span>
                </Link>
                <button type="button" className="p-btn p-btn--ghost p-btn--sm pv-order__again" onClick={() => repeat(p)} disabled={Boolean(busy)}>
                  <PIcon name="repeat" size={16} /> {busy === p.id ? 'Conferindo…' : 'Pedir de novo'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Barra de progresso (largura pelo CSSOM: sem style inline no HTML). */
function ProgressBar({ valor }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.style.setProperty('--v', String(valor));
  }, [valor]);
  return <span className="pv-progress__bar" ref={ref} />;
}

/* ---------------------------------------------------------- detalhe */

/**
 * Mapa ilustrado (SVG, sem serviço de mapas): a loja, a casa e a rota. Quando o pedido sai para entrega o
 * entregador anda pela rota; entregue, ele chega. É ilustração: não é a posição real do entregador.
 */
function MapaEntrega({ estado }) {
  const rota = useRef(null);
  const moto = useRef(null);
  const indo = estado === 'pronto';
  const fim = estado === 'entregue' ? 1 : 0;
  useEffect(() => {
    const path = rota.current;
    const g = moto.current;
    if (!path || !g) return undefined;
    const total = path.getTotalLength();
    const por = (t) => {
      const pt = path.getPointAtLength(total * t);
      g.setAttribute('transform', `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
    };
    if (!indo || menosMovimento()) {
      por(indo ? 0.6 : fim);
      return undefined;
    }
    let raf = 0;
    let t0 = null;
    const DUR = 9000;
    const passo = (ts) => {
      t0 ??= ts;
      /* Vai até perto da casa e recomeça devagar (é uma ilustração de "a caminho"). */
      const p = ((ts - t0) % (DUR + 1500)) / DUR;
      por(Math.min(p, 1) * 0.88);
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [indo, fim]);

  return (
    <div className={`pv-map${indo ? ' pv-map--go' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 320 170" preserveAspectRatio="xMidYMid slice">
        <rect className="pv-map__ground" width="320" height="170" />
        <g className="pv-map__blocks">
          <rect x="96" y="70" width="128" height="36" rx="6" />
          <rect x="250" y="12" width="62" height="36" rx="6" />
          <rect x="8" y="12" width="62" height="36" rx="6" />
          <rect x="250" y="122" width="62" height="40" rx="6" />
          <rect x="96" y="122" width="128" height="40" rx="6" />
        </g>
        <circle className="pv-map__tree" cx="120" cy="88" r="9" />
        <circle className="pv-map__tree" cx="140" cy="94" r="6" />
        <circle className="pv-map__tree" cx="280" cy="30" r="8" />
        <g className="pv-map__streets">
          <path d="M-10 58 H330" />
          <path d="M-10 114 H330" />
          <path d="M84 -10 V180" />
          <path d="M238 -10 V180" />
        </g>
        <path ref={rota} className="pv-map__route" d="M40 114 H84 V58 H238 V96" />
        <g className="pv-map__store">
          <circle cx="40" cy="114" r="13" className="pv-map__halo" />
          <circle cx="40" cy="114" r="9" />
          <path d="M35 112 h10 v6 h-10z M34 112 l2 -4 h8 l2 4" className="pv-map__glyph" />
        </g>
        <g className="pv-map__home">
          <circle cx="238" cy="100" r="11" />
          <path d="M232 101 l6 -5 l6 5 v6 h-12z" className="pv-map__glyph" />
        </g>
        <g ref={moto} className="pv-map__moto" transform="translate(40 114)">
          <circle r="12" />
          <path d="M-6 3 h12 M-3 -3 l6 0 M5 -3 l2 6" className="pv-map__glyph" />
        </g>
      </svg>
    </div>
  );
}

/** Linha do tempo dos status: os feitos com check, o atual pulsando, os próximos apagados. */
function Timeline({ pedido }) {
  if (pedido.estado === 'recusado' || pedido.estado === 'cancelado') return null;
  const atual = ETAPAS.indexOf(pedido.estado);
  const tipo = pedido.entrega?.tipo;
  return (
    <ol className="pv-steps" aria-label="Andamento do pedido">
      {ETAPAS.map((etapa, index) => {
        const feito = index < atual;
        const agora = index === atual;
        const hora = index === 0 ? horaDe(pedido.criadoEm) : agora ? horaDe(pedido.atualizadoEm) : '';
        return (
          <li key={etapa} className={`pv-step${feito ? ' pv-step--done' : ''}${agora ? ' pv-step--now' : ''}`} aria-current={agora ? 'step' : undefined}>
            <span className="pv-step__dot" aria-hidden="true">
              {feito || (agora && etapa === 'entregue') ? <PIcon name="check" size={13} /> : null}
            </span>
            <span className="pv-step__label">
              {index === atual && pedido.estadoNome ? pedido.estadoNome : rotuloEtapa(etapa, tipo)}
              {feito ? <span className="sr-only"> (concluído)</span> : null}
            </span>
            <span className="pv-step__time">{hora}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function PortalOrder() {
  const { id } = useParams();
  const { api, loja, path } = usePortal();
  const location = useLocation();
  const navigate = useNavigate();
  const [state, reload] = useLoad(() => api.pedido(id).then((r) => r.pedido), [api, id]);
  const { repeat, busy, error: repeatError } = useRepeat();
  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);
  const [announce, setAnnounce] = useState('');
  const [sucesso, setSucesso] = useState(Boolean(location.state?.novo));
  const before = useRef(null);

  const pedido = state.data;
  usePolling(() => reload(true), POLL_MS, Boolean(pedido) && !ESTADOS_FINAIS.has(pedido.estado));

  useEffect(() => {
    if (!pedido) return;
    if (before.current && before.current !== pedido.estado) setAnnounce(`O pedido agora está: ${estadoInfo(pedido.estado, pedido.estadoNome).label}.`);
    before.current = pedido.estado;
  }, [pedido]);

  const prazo = loja.data.prazoCancelarMin;
  const podeCancelar = useMemo(() => podeCancelarPedido(pedido, prazo), [pedido, prazo]);

  const fecharSucesso = () => {
    setSucesso(false);
    navigate(location.pathname, { replace: true, state: {} });
  };

  const cancel = async () => {
    setCancelling(true);
    setCancelError(null);
    try {
      await api.cancelar(id);
      setConfirming(false);
      await reload(true);
    } catch (e) {
      setCancelError(e.message);
      setConfirming(false);
    } finally {
      setCancelling(false);
    }
  };

  const overlay = sucesso ? (
    <SuccessOverlay title="Pedido enviado!" onClose={fecharSucesso}>
      <p>
        {loja.data.nomePublico} recebeu o pedido {location.state?.referencia ?? pedido?.referencia ?? ''}. Você acompanha tudo por aqui
        {' '}neste aparelho.
      </p>
    </SuccessOverlay>
  ) : null;

  if (state.status === 'loading') {
    return (
      <>
        {overlay}
        <Spinner label="Carregando o pedido" />
      </>
    );
  }
  if (state.status === 'error' && !pedido) {
    return (
      <EmptyState
        icon="alert"
        title={state.error?.status === 404 ? 'Pedido não encontrado' : 'Não foi possível carregar o pedido'}
        action={
          <Link className="p-btn p-btn--primary" to={path('pedidos')}>
            Voltar para meus pedidos
          </Link>
        }
      >
        {state.error?.status === 404 ? 'Ele não existe ou não é da sua conta.' : state.error?.message}
      </EmptyState>
    );
  }

  const info = estadoInfo(pedido.estado, pedido.estadoNome);
  const entrega = pedido.entrega?.tipo === 'entrega';
  const titulo =
    pedido.estado === 'pronto' && !pedido.estadoNome ? rotuloEtapa('pronto', pedido.entrega?.tipo) : info.label;
  const subtotal = pedido.itens.reduce((s, i) => s + (i.quantidade ?? 0) * (i.precoUnitario ?? 0), 0);

  return (
    <div className="pv-narrow pv-track">
      {overlay}
      <p className="p-back">
        <Link className="p-link" to={path('pedidos')}>
          <PIcon name="back" size={16} /> Meus pedidos
        </Link>
      </p>
      <PageTitle sub={`Feito em ${formatDateTime(pedido.criadoEm)}`}>Pedido {pedido.referencia}</PageTitle>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      <section className="pv-trackcard" aria-label="Situação do pedido">
        {entrega && !['recusado', 'cancelado'].includes(pedido.estado) ? <MapaEntrega estado={pedido.estado} /> : null}
        <div className="pv-trackcard__body">
          <div className="pv-trackcard__head">
            <strong className="pv-trackcard__status">{titulo}</strong>
            {pedido.previsao ? <span className="p-muted p-small">Previsão: {pedido.previsao}</span> : null}
          </div>
          <p className="p-muted p-small">{pedido.estado === 'pronto' && entrega ? 'O pedido está a caminho do seu endereço.' : info.hint}</p>
          {pedido.estado === 'recusado' && pedido.motivoRecusa ? (
            <Notice tone="danger" title="Motivo informado pela loja">
              {pedido.motivoRecusa}
            </Notice>
          ) : null}
          {pedido.estado === 'cancelado' ? <Notice tone="warn">Este pedido foi cancelado.</Notice> : null}
          <Timeline pedido={pedido} />
        </div>
      </section>

      <section className="pv-sec" aria-labelledby="o-itens">
        <h2 className="pv-h3" id="o-itens">
          Itens
        </h2>
        <ul className="pv-lines pv-lines--plain">
          {pedido.itens.map((i) => (
            <li key={`${i.produtoId}-${i.nome}`} className="pv-line pv-line--plain">
              <span className="pv-line__qty">{qty(i.quantidade)}×</span>
              <div className="pv-line__body">
                <p className="pv-line__name">{i.nome}</p>
                <p className="p-muted p-small">
                  {brl(i.precoUnitario)}
                  {i.unidade && i.unidade !== 'un' ? ` / ${i.unidade}` : ''}
                </p>
              </div>
              <strong>{brl(i.quantidade * i.precoUnitario)}</strong>
            </li>
          ))}
        </ul>
        <dl className="pv-summary pv-summary--flat">
          <div>
            <dt>Produtos</dt>
            <dd>{brl(subtotal)}</dd>
          </div>
          {entrega ? (
            <div>
              <dt>
                Entrega{Number.isFinite(pedido.entrega?.distanciaKm) ? <small> · {kmTexto(pedido.entrega.distanciaKm)}</small> : null}
              </dt>
              <dd>{pedido.entrega?.taxa > 0 ? brl(pedido.entrega.taxa) : 'Grátis'}</dd>
            </div>
          ) : null}
          <div className="pv-summary__total">
            <dt>Total</dt>
            <dd>{brl(pedido.total)}</dd>
          </div>
        </dl>
      </section>

      <section className="pv-sec" aria-labelledby="o-ent">
        <h2 className="pv-h3" id="o-ent">
          {entrega ? 'Entrega' : 'Retirada'} e pagamento
        </h2>
        <dl className="pv-facts">
          <div>
            <dt>
              <PIcon name={entrega ? 'bike' : 'bag'} size={18} /> {entrega ? 'Entrega' : 'Retirada'}
            </dt>
            <dd>
              {formatDate(pedido.entrega?.data)}
              {pedido.entrega?.faixa ? `, ${pedido.entrega.faixa}` : ''}
            </dd>
          </div>
          {pedido.entrega?.endereco ? (
            <div>
              <dt>
                <PIcon name="pin" size={18} /> Endereço
              </dt>
              <dd>{enderecoEmLinha(pedido.entrega.endereco)}</dd>
            </div>
          ) : null}
          <div>
            <dt>
              <PIcon name={FORMAS[pedido.formaPagamento]?.icon ?? 'cash'} size={18} /> Pagamento
            </dt>
            <dd>
              {pedido.formaPagamento ? `${FORMAS[pedido.formaPagamento].label} ${entrega ? 'na entrega' : 'na retirada'}` : PAGAMENTOS[pedido.pagamento] ?? pedido.pagamento}
              {pedido.formaPagamento === 'dinheiro' && pedido.trocoPara ? ` · troco para ${brl(pedido.trocoPara)}` : ''}
            </dd>
          </div>
          {pedido.observacao ? (
            <div>
              <dt>
                <PIcon name="edit" size={18} /> Observação
              </dt>
              <dd className="pv-pre">{pedido.observacao}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      {cancelError ? <Notice tone="danger">{cancelError}</Notice> : null}
      {repeatError ? <Notice tone="danger">{repeatError}</Notice> : null}

      <div className="p-actions p-actions--stack">
        <button type="button" className="p-btn p-btn--primary p-btn--block" onClick={() => repeat(pedido)} disabled={Boolean(busy)}>
          <PIcon name="repeat" size={18} /> {busy ? 'Conferindo o cardápio…' : 'Pedir de novo'}
        </button>
        {podeCancelar && !confirming ? (
          <button type="button" className="p-btn p-btn--danger p-btn--block" onClick={() => setConfirming(true)}>
            Cancelar pedido
          </button>
        ) : null}
        {podeCancelar && confirming ? (
          <div className="p-confirm" role="group" aria-label="Confirmar cancelamento">
            <p>Cancelar o pedido {pedido.referencia}? Isso não pode ser desfeito.</p>
            <div className="p-actions">
              <button type="button" className="p-btn p-btn--danger" onClick={cancel} disabled={cancelling}>
                {cancelling ? 'Cancelando…' : 'Sim, cancelar'}
              </button>
              <button type="button" className="p-btn p-btn--ghost" onClick={() => setConfirming(false)}>
                Voltar
              </button>
            </div>
          </div>
        ) : null}
        {pedido.estado === 'recebido' && !podeCancelar ? (
          <p className="p-muted p-small">
            {prazo === 0 ? 'Esta loja não permite cancelar pelo portal. Fale com a loja se precisar.' : 'O prazo para cancelar já passou. Fale com a loja se precisar.'}
          </p>
        ) : null}
      </div>
    </div>
  );
}
