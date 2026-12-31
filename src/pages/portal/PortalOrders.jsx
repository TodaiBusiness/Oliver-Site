import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import { EmptyState, Notice, PIcon, PageTitle, Spinner, StatusBadge, SuccessOverlay, usePolling, useLoad } from './ui.jsx';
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
  pesagemDoPedido,
  pesoTexto,
  podeCancelarPedido,
  quantidadeTexto,
  rotuloEtapa,
  snapQty,
} from './format.js';

import { novaChave } from './cartStorage.js';
import { escolhasDoPedido, textoDoPedido } from './montagem.js';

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
    if (!catalogo) return setError('Não foi possível conferir os produtos agora. Tente de novo.');
    const items = [];
    const skipped = [];
    for (const item of pedido.itens) {
      const produto = catalogo.produtos.find((p) => p.id === item.produtoId);
      /* A loja pode ter mudado o múltiplo de venda desde o pedido: a quantidade segue o passo de agora. */
      const qtd = produto?.disponivel ? snapQty(Number(item.quantidade) || 0, produto.multiplo || 1) : 0;
      /* Montável volta com as mesmas escolhas; se alguma saiu do cadastro, o carrinho pede para escolher de novo. */
      if (qtd > 0) items.push({ id: produto.id, qty: qtd, ...(produto.montagem ? { k: novaChave(), escolhas: escolhasDoPedido(item), ...(item.observacao ? { obs: item.observacao } : {}) } : {}) });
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

/** Progresso de 0 a 1 do pedido (barra da lista e do acompanhamento). */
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
              Ver os produtos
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
                      Feito em {formatDateTime(p.criadoEm)}, {p.itens.length} {p.itens.length === 1 ? 'item' : 'itens'}
                    </span>
                    <strong>{brl(p.totalPesado ?? p.total)}</strong>
                  </span>
                  <span className="pv-order__cta">Acompanhar pedido</span>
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
                  <span className="p-muted p-small pv-order__items">{p.itens.map((i) => `${quantidadeTexto(i.quantidade, i.unidade)} ${i.nome}`).join(', ')}</span>
                  <span className="pv-order__bottom">
                    <span className="p-muted p-small">{formatDateTime(p.criadoEm)}</span>
                    <strong>{brl(p.totalPesado ?? p.total)}</strong>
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
 * Barra grande do andamento (largura pelo CSSOM: sem style inline). Só em "saiu para entrega" a moto anda
 * pela barra; nos outros estados a barra só preenche. É ilustração: não é a posição real do entregador.
 */
function BarraDoPedido({ estado, entrega }) {
  const ref = useRef(null);
  const valor = progresso(estado);
  useEffect(() => {
    ref.current?.style.setProperty('--v', String(valor));
  }, [valor]);
  const indo = entrega && estado === 'pronto';
  return (
    <div className={`pv-ride${indo ? ' pv-ride--go' : ''}${valor >= 1 ? ' pv-ride--end' : ''}`} ref={ref} aria-hidden="true">
      <span className="pv-ride__track">
        <span className="pv-ride__fill" />
      </span>
      {indo ? (
        <span className="pv-ride__moto">
          <PIcon name="bike" size={18} />
        </span>
      ) : null}
    </div>
  );
}

/** Linha do tempo dos status: os feitos com check, o atual marcado, os próximos apagados. */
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
  const encerrado = pedido.estado === 'recusado' || pedido.estado === 'cancelado';
  const explicacao =
    pedido.estado === 'pronto' ? (entrega ? 'O pedido está a caminho do seu endereço.' : 'O pedido está pronto. Pode buscar na loja.') : info.hint;
  const pesagem = pesagemDoPedido(pedido);
  const subtotal = pedido.itens.reduce((s, i) => s + (i.pesoReal > 0 ? i.valorReal : (i.quantidade ?? 0) * (i.precoUnitario ?? 0)), 0);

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

      <section className="pv-status" aria-label="Situação do pedido">
        <p className="pv-status__now">{titulo}</p>
        <p className="pv-status__hint">{explicacao}</p>
        {encerrado ? null : <BarraDoPedido estado={pedido.estado} entrega={entrega} />}
        {pedido.previsao && !encerrado && pedido.estado !== 'entregue' ? (
          <p className="pv-status__eta">
            Previsão de {entrega ? 'entrega' : 'retirada'}: <strong>{pedido.previsao}</strong>
          </p>
        ) : null}
        {pedido.estado === 'recusado' && pedido.motivoRecusa ? (
          <Notice tone="danger" title="Motivo informado pela loja">
            {pedido.motivoRecusa}
          </Notice>
        ) : null}
        {pedido.estado === 'cancelado' ? <Notice tone="warn">Este pedido foi cancelado.</Notice> : null}
        <Timeline pedido={pedido} />
      </section>

      <section className="pv-sec" aria-labelledby="o-itens">
        <h2 className="pv-h3" id="o-itens">
          Itens
        </h2>
        <ul className="pv-lines pv-lines--plain">
          {pedido.itens.map((i, n) => (
            <li key={`${i.produtoId}-${n}`} className="pv-line pv-line--plain">
              <span className="pv-line__qty">{quantidadeTexto(i.quantidade, i.unidade)}</span>
              <div className="pv-line__body">
                <p className="pv-line__name">{i.nome}</p>
                {i.escolhas?.length ? <p className="p-small">{textoDoPedido(i)}</p> : null}
                {i.observacao ? <p className="p-note__text p-small">“{i.observacao}”</p> : null}
                <p className="p-muted p-small">
                  {brl(i.precoUnitario)}
                  {i.unidade && i.unidade !== 'un' ? ` / ${i.unidade}` : ''}
                </p>
                {i.pesoReal > 0 ? (
                  <p className="p-small">
                    Pesou <strong>{pesoTexto(i.pesoReal)}</strong>
                  </p>
                ) : null}
              </div>
              <strong>{brl(i.pesoReal > 0 ? i.valorReal : i.quantidade * i.precoUnitario)}</strong>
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
                Entrega{Number.isFinite(pedido.entrega?.distanciaKm) ? <small> ({kmTexto(pedido.entrega.distanciaKm)})</small> : null}
              </dt>
              <dd>{pedido.entrega?.taxa > 0 ? brl(pedido.entrega.taxa) : 'Grátis'}</dd>
            </div>
          ) : null}
          {pedido.desconto > 0 ? (
            <div>
              <dt>Cupom {pedido.cupom}</dt>
              <dd>- {brl(pedido.desconto)}</dd>
            </div>
          ) : null}
          <div className="pv-summary__total">
            <dt>{pesagem.estimado && !encerrado ? 'Total estimado' : pesagem.total !== null ? 'Total depois de pesar' : 'Total'}</dt>
            <dd>{brl(pesagem.total ?? pedido.total)}</dd>
          </div>
        </dl>
        {pesagem.total !== null && pesagem.diferenca !== 0 ? (
          <p className="p-muted p-small">
            Na hora do pedido o valor estimado era {brl(pedido.total)}.
          </p>
        ) : null}
        {pesagem.estimado && !encerrado && pedido.estado !== 'entregue' ? (
          <p className="p-muted p-small">A loja pesa ao separar, então o total pode mudar um pouco.</p>
        ) : null}
        {pesagem.subiu && !encerrado && pedido.estado !== 'entregue' ? (
          <Notice tone="warn" title={`Ficou ${brl(pesagem.diferenca)} acima do estimado`}>
            Se não quiser esse peso, fale com a loja antes de pagar.
          </Notice>
        ) : null}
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
              {pedido.formaPagamento === 'dinheiro' && pedido.trocoPara ? `. Troco para ${brl(pedido.trocoPara)}.` : ''}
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
          <PIcon name="repeat" size={18} /> {busy ? 'Conferindo os produtos…' : 'Pedir de novo'}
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
