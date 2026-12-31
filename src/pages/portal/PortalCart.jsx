import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import { Stepper, ProductImage } from './PortalCatalog.jsx';
import { EmptyState, Field, Notice, PIcon, PageTitle, Spinner, describedBy } from './ui.jsx';
import { OBS_ITEM_MAX, OBS_PEDIDO_MAX, chaveDoItem, juntarObservacao } from './cartStorage.js';
import CupomCampo, { useCupom } from './CupomCampo.jsx';
import MontagemSheet from './MontagemSheet.jsx';
import LeveTambem from './LeveTambem.jsx';
import { levarComCarrinho } from './relacionados.js';
import { gradesPorProduto } from './variacoes.js';
import { conferirLinha, textoDasEscolhas } from './montagem.js';
import EnderecoCampos, { ENDERECO_VAZIO, errosEndereco, partesDe } from './EnderecoCampos.jsx';
import { comporEndereco, enderecoInteiro } from '../../../shared/endereco.js';
import { partesDoEndereco } from '../../api/portal.js';
import {
  FORMAS,
  brl,
  chaveEndereco,
  enderecoCompleto,
  enderecoEmLinha,
  faixasDaLoja,
  isoToday,
  kmTexto,
  mascaraTelefone,
  parseDinheiro,
  qty,
  statusDaLoja,
  telefoneValido,
} from './format.js';

const newKey = () =>
  globalThis.crypto?.randomUUID?.().replace(/-/g, '') ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

const doEndereco = (e) => ({ ...partesDe(e), ...(e?.apelido ? { apelido: e.apelido } : {}) });

/** Observação de um item no carrinho: mostra o texto; tocar abre um campo para mudar. */
function NotaDoItem({ nome, value, onChange }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  const salvar = () => {
    onChange(text);
    setEditing(false);
  };
  if (editing) {
    return (
      <div className="p-note">
        <input
          className="p-input p-note__input"
          value={text}
          maxLength={OBS_ITEM_MAX}
          onChange={(e) => setText(e.target.value)}
          onBlur={salvar}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.preventDefault(), salvar());
            if (e.key === 'Escape') (setText(value ?? ''), setEditing(false));
          }}
          placeholder="Ex.: sem cebola, bem gelado"
          aria-label={`Observação de ${nome}`}
          autoFocus
        />
      </div>
    );
  }
  return (
    <button type="button" className="p-note__btn" onClick={() => setEditing(true)} aria-label={value ? `Mudar a observação de ${nome}` : `Escrever uma observação para ${nome}`}>
      {value ? <span className="p-note__text">“{value}”</span> : <span>Adicionar observação</span>}
    </button>
  );
}

/** Opção em linha (como receber, pagamento, endereço): o rádio à esquerda, a linha inteira é clicável. */
function Opcao({ name, checked, onChange, title, hint, aside, children }) {
  return (
    <label className={`pv-opt${checked ? ' pv-opt--on' : ''}`}>
      <input className="pv-radio" type="radio" name={name} checked={checked} onChange={onChange} />
      <span className="pv-opt__text">
        <strong>{title}</strong>
        {hint ? <small>{hint}</small> : null}
      </span>
      {aside ? <span className="pv-opt__aside">{aside}</span> : null}
      {children}
    </label>
  );
}

const pagamentoPadrao = (tipo) => (tipo === 'entrega' ? 'na_entrega' : 'na_retirada');

/** Cotação da taxa por km: pede ao servidor quando o endereço fica completo (com uma pausa enquanto digita). */
function useFrete(api, ativo, endereco) {
  const [quote, setQuote] = useState({ status: 'idle' });
  const cache = useRef(new Map());
  /* A taxa por km precisa do endereço inteiro (com CEP e UF): a API localiza melhor e não cobra errado. */
  const chave = enderecoInteiro(endereco) ? comporEndereco(endereco) : null;
  useEffect(() => {
    if (!ativo || !chave) {
      setQuote({ status: 'idle' });
      return undefined;
    }
    const guardado = cache.current.get(chave);
    if (guardado) {
      setQuote(guardado);
      return undefined;
    }
    setQuote({ status: 'loading' });
    let vivo = true;
    const timer = setTimeout(() => {
      api
        .frete(endereco)
        .then((r) => {
          const q = { status: 'ok', ...r };
          cache.current.set(chave, q);
          if (vivo) setQuote(q);
        })
        .catch((e) => {
          if (!vivo) return;
          if (e.code === 'ADDRESS_NOT_FOUND' || e.status === 400) {
            const q = { status: 'naoachado', message: e.message };
            cache.current.set(chave, q);
            setQuote(q);
          } else setQuote({ status: 'indisponivel', message: 'Não deu para calcular a taxa agora. A loja confirma o valor ao receber o pedido.' });
        });
    }, 600);
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, ativo, chave]);
  return quote;
}

export default function PortalCart() {
  const { loja, session, catalog, loadCatalog, cart, setQty, saveMontagem, setNote, removeItem, signedIn, isGuest, aceitaConvidado, startGuest, api, clearCart, path, slug } = usePortal();
  const navigate = useNavigate();
  const location = useLocation();
  const d = loja.data;
  const skipped = location.state?.skipped ?? [];
  const formas = d.formasPagamento ?? null;
  const porKm = d.entregaModo === 'km';

  const tipoInicial = d.entrega ? 'entrega' : 'retirada';
  const [tipo, setTipo] = useState(d.retirada && !d.entrega ? 'retirada' : tipoInicial);
  const [data, setData] = useState(isoToday(porKm ? 0 : 1));
  const [faixa, setFaixa] = useState('');
  const [forma, setForma] = useState(formas?.[0] ?? null);
  const [troco, setTroco] = useState('');
  const [observacao, setObservacao] = useState('');
  const [guestNome, setGuestNome] = useState('');
  const [guestTel, setGuestTel] = useState('');

  /* Endereços: o do cadastro e os salvos (sem repetir; entre dois iguais fica o que tem CEP e UF); um deles já vem escolhido. */
  const salvos = useMemo(() => {
    const lista = [];
    const pos = new Map();
    for (const e of [session.account?.endereco, ...(session.account?.enderecos ?? [])]) {
      if (!enderecoCompleto(e)) continue;
      const chave = chaveEndereco(e);
      if (pos.has(chave)) {
        if (enderecoInteiro(e) && !enderecoInteiro(lista[pos.get(chave)])) lista[pos.get(chave)] = doEndereco(e);
        continue;
      }
      pos.set(chave, lista.length);
      lista.push(doEndereco(e));
    }
    return lista;
  }, [session.account]);
  const [escolhido, setEscolhido] = useState(salvos.length ? 0 : 'novo');
  const [novo, setNovo] = useState(ENDERECO_VAZIO);
  /* Endereço salvo antes do CEP (sem CEP ou UF): com taxa por km, a pessoa completa aqui antes de pedir. */
  const [ajuste, setAjuste] = useState(ENDERECO_VAZIO);
  useEffect(() => {
    if (escolhido !== 'novo' && !salvos[escolhido]) setEscolhido(salvos.length ? 0 : 'novo');
  }, [salvos, escolhido]);
  const salvo = escolhido === 'novo' ? null : (salvos[escolhido] ?? null);
  const completarSalvo = Boolean(salvo && porKm && tipo === 'entrega' && !enderecoInteiro(salvo));
  useEffect(() => {
    if (completarSalvo) setAjuste(partesDe(salvo));
  }, [completarSalvo, salvo]);
  const endereco = escolhido === 'novo' ? novo : completarSalvo ? ajuste : (salvo ?? ENDERECO_VAZIO);
  const editandoEndereco = escolhido === 'novo' || completarSalvo;

  const lines = cart.map((item) => {
    const produto = catalog.data?.produtos.find((p) => p.id === item.id) ?? null;
    return { ...item, produto, chave: chaveDoItem(item), ...conferirLinha(produto, item) };
  });
  const subtotal = lines.reduce((s, l) => s + (l.ok ? l.preco * l.qty : 0), 0);
  const cupom = useCupom(api, slug, Boolean(d.aceitaCupom), cart.length ? subtotal : 0);

  const juntos = useMemo(() => {
    const produtos = catalog.data?.produtos ?? [];
    return levarComCarrinho({ produtos, grades: gradesPorProduto(produtos), noCarrinho: new Set(cart.map((i) => i.id)) });
  }, [catalog.data, cart]);

  const [mudando, setMudando] = useState(null); // a linha montada aberta para mudar
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [fields, setFields] = useState({});
  const errorRef = useRef(null);
  const keyRef = useRef(null);

  const faixas = useMemo(() => faixasDaLoja(d.horarios), [d.horarios]);
  useEffect(() => {
    if (!faixa) setFaixa(faixas[0]);
  }, [faixas, faixa]);

  useEffect(() => {
    if (session.status !== 'loading' && catalog.status === 'idle') loadCatalog();
  }, [session.status, catalog.status, loadCatalog]);

  /* Qualquer mudança no pedido pede um identificador novo (reenviar o MESMO pedido reaproveita o mesmo). */
  useEffect(() => {
    keyRef.current = null;
  }, [cart, tipo, data, faixa, forma, troco, observacao, endereco, cupom.codigo]);

  const quote = useFrete(api, porKm && tipo === 'entrega', endereco);

  /* A observação do produto montado vai no próprio item; a dos outros entra na do pedido. */
  const comObs = lines.filter((l) => !l.escolhas).map((l) => ({ nome: l.produto?.nome, obs: l.obs }));
  const obsItens = juntarObservacao(comObs, '');
  const obsMax = Math.max(0, OBS_PEDIDO_MAX - obsItens.length - (obsItens ? 2 : 0));
  const carregando = (catalog.status === 'loading' || catalog.status === 'idle') && !catalog.data;
  const semCatalogo = (catalog.status === 'error' || catalog.status === 'locked') && !catalog.data;
  const taxa = tipo !== 'entrega' ? 0 : porKm ? (quote.status === 'ok' && !quote.foraDaArea ? quote.taxa : null) : d.taxaEntrega;
  const total = subtotal - cupom.desconto + (taxa ?? 0);
  const minimo = Number.isFinite(catalog.data?.pedidoMinimo) ? catalog.data.pedidoMinimo : d.pedidoMinimo;
  const falta = Math.max(0, minimo - subtotal);
  const economia = lines.reduce((s, l) => s + (l.ok && l.produto.economia ? l.produto.economia * l.qty : 0), 0);
  const temProblema = lines.some((l) => !l.ok);
  const bloqueada = session.conta?.estado === 'bloqueada';
  const pendente = session.conta?.estado === 'pendente';
  const pedeDados = !signedIn;
  const freteTrava = porKm && tipo === 'entrega' && (quote.status === 'loading' || quote.status === 'naoachado' || (quote.status === 'ok' && quote.foraDaArea));
  const trocoValor = forma === 'dinheiro' ? parseDinheiro(troco) : null;

  const fail = (e) => {
    setError(e?.message ?? 'Não foi possível enviar o pedido.');
    setFields(e?.details && typeof e.details === 'object' ? e.details : {});
    setTimeout(() => errorRef.current?.focus(), 0);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    setFields({});
    if (!d.aceitaPedidos) return fail({ message: 'A loja não está recebendo pedidos agora.' });
    if (semCatalogo) return fail({ message: 'Não foi possível conferir os produtos agora. Toque em "Tentar de novo".' });
    if (temProblema) return fail({ message: 'Ajuste ou remova os itens marcados no carrinho para continuar.' });
    if (falta > 0) return fail({ message: `Faltam ${brl(falta)} para o pedido mínimo de ${brl(minimo)}.` });
    if (tipo === 'entrega') {
      const erros = editandoEndereco ? errosEndereco(endereco) : enderecoCompleto(endereco) ? {} : { 'endereco.rua': 'Confira o endereço.' };
      if (Object.keys(erros).length) {
        const falta = editandoEndereco ? 'CEP, rua, número, bairro, UF e cidade' : 'rua, número, bairro e cidade';
        return fail({ message: `Complete o endereço de entrega: ${falta}.`, details: erros });
      }
    }
    if (cupom.status === 'loading') return fail({ message: 'Estamos conferindo o seu cupom. Tente de novo em um instante.' });
    if (freteTrava) return fail({ message: quote.foraDaArea ? 'Este endereço fica fora da área de entrega. Escolha retirar na loja ou outro endereço.' : quote.message ?? 'Aguarde o cálculo da taxa de entrega.' });
    if (forma === 'dinheiro' && trocoValor !== null) {
      if (!Number.isFinite(trocoValor)) return fail({ message: 'Confira o valor do troco.', details: { trocoPara: 'Use só números, como 100 ou 100,50.' } });
      if (trocoValor < total) return fail({ message: `O troco precisa ser para ${brl(total)} ou mais.`, details: { trocoPara: `Pelo menos ${brl(total)}.` } });
    }
    if (observacao.trim().length > obsMax) {
      return fail({ message: `A observação ficou com ${observacao.trim().length} caracteres; com as observações dos itens, o limite é ${obsMax}.` });
    }
    if (pedeDados) {
      if (!aceitaConvidado) return navigate(path('entrar'), { state: { from: location.pathname } });
      const erros = {};
      if (guestNome.trim().length < 2) erros.nome = 'Diga o seu nome.';
      if (!telefoneValido(guestTel)) erros.telefone = 'Informe o WhatsApp com DDD.';
      if (Object.keys(erros).length) return fail({ message: 'Faltam os seus dados para a loja falar com você.', details: erros });
    }
    keyRef.current ??= newKey();
    setSending(true);
    try {
      const partes = partesDoEndereco(endereco);
      if (pedeDados) await startGuest({ nome: guestNome.trim(), telefone: guestTel, ...(tipo === 'entrega' ? { endereco: partes } : {}) });
      const { pedido } = await api.criarPedido({
        itens: lines.map((l) => ({
          produtoId: l.id,
          quantidade: l.qty,
          ...(l.escolhas ? { escolhas: l.escolhas.map((e) => ({ opcaoId: e.id, quantidade: e.n })), ...(l.obs ? { observacao: l.obs } : {}) } : {}),
        })),
        /* Texto como a loja lê + as partes (a API antiga ignora `enderecoPartes`). */
        entrega: { tipo, data, faixa, ...(tipo === 'entrega' ? { endereco: comporEndereco(partes), enderecoPartes: partes } : {}) },
        pagamento: forma === 'fiado' ? 'fiado' : pagamentoPadrao(tipo),
        ...(forma && forma !== 'fiado' ? { formaPagamento: forma } : {}),
        ...(forma === 'dinheiro' && Number.isFinite(trocoValor) && trocoValor > 0 ? { trocoPara: trocoValor } : {}),
        observacao: juntarObservacao(comObs, observacao),
        ...(cupom.enviar ? { cupom: cupom.codigo } : {}),
        idempotencyKey: keyRef.current,
      });
      cupom.tirar();
      clearCart();
      navigate(path(`pedidos/${pedido.pedidoId}`), { state: { novo: true, referencia: pedido.referencia }, replace: true });
    } catch (e) {
      fail(e);
      if (e.code === 'COUPON_INVALID') cupom.recusar(e.message);
      if (e.status === 409 || e.status === 400) loadCatalog({ force: true });
    } finally {
      setSending(false);
    }
  };

  if (cart.length === 0) {
    return (
      <div className="pv-narrow">
        <PageTitle>Carrinho</PageTitle>
        <EmptyState
          icon="cart"
          title="Seu carrinho está vazio"
          action={
            <Link className="p-btn p-btn--primary" to={path()}>
              Ver os produtos
            </Link>
          }
        >
          Toque no + dos produtos e eles aparecem aqui.
        </EmptyState>
      </div>
    );
  }

  const fe = (name) => fields[name];
  const trocarTipo = (t) => setTipo(t);

  const taxaTexto =
    tipo !== 'entrega'
      ? 'Grátis'
      : !porKm
        ? d.taxaEntrega > 0
          ? brl(d.taxaEntrega)
          : 'Grátis'
        : quote.status === 'ok'
          ? quote.foraDaArea
            ? 'Fora da área'
            : brl(quote.taxa)
          : quote.status === 'loading'
            ? 'Calculando…'
            : 'A calcular';

  const botao = sending
    ? 'Enviando o pedido…'
    : !d.aceitaPedidos
      ? 'A loja não está recebendo pedidos'
      : freteTrava && quote.status === 'ok' && quote.foraDaArea
        ? 'Fora da área de entrega'
        : 'Fazer pedido';

  return (
    <div className="pv-checkout">
      <PageTitle sub={`${lines.length} ${lines.length === 1 ? 'item' : 'itens'} de ${d.nomePublico}`}>Finalizar pedido</PageTitle>
      <div className="pv-checkout__notes">
        {skipped.length ? (
          <Notice tone="warn" title="Alguns itens ficaram de fora">
            Não estão disponíveis agora: {skipped.join(', ')}.
          </Notice>
        ) : null}
        {d.aceitaPedidos && statusDaLoja(d)?.aberto === false ? (
          <Notice tone="info" icon="clock">
            A loja está fechada agora; seu pedido fica na fila e a loja confirma quando abrir.
          </Notice>
        ) : null}
        {pendente ? (
          <Notice tone="warn" title="Cadastro em análise">
            Preços de atacado após aprovação da loja. Este pedido usa os preços de varejo.
          </Notice>
        ) : null}
        {bloqueada ? (
          <Notice tone="danger" title="Conta com restrição">
            A loja não liberou esta conta para pedidos. Fale diretamente com a loja.
          </Notice>
        ) : null}
      </div>

      <form className="pv-checkout__grid" onSubmit={submit} noValidate>
        <div className="pv-checkout__main">
          {error ? (
            <div className="p-notice p-notice--danger" role="alert" tabIndex={-1} ref={errorRef}>
              <PIcon name="alert" />
              <div className="p-notice__body">{error}</div>
            </div>
          ) : null}

          {/* ------------------------------------------------------ itens */}
          <section className="pv-sec" aria-labelledby="c-itens">
            <div className="pv-sec__head">
              <h2 className="pv-h3" id="c-itens">
                Seu pedido
              </h2>
              <Link className="p-link p-small" to={path()}>
                Adicionar mais itens
              </Link>
            </div>
            {carregando ? <Spinner label="Conferindo os preços" /> : null}
            {semCatalogo ? (
              <Notice tone="warn" title="Não foi possível conferir os produtos">
                <p>Seu carrinho continua salvo. Confira a internet e tente de novo.</p>
                <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={() => loadCatalog({ force: true })}>
                  Tentar de novo
                </button>
              </Notice>
            ) : null}
            <ul className="pv-lines" aria-label="Itens do carrinho">
              {lines.map((l) => (
                <li key={l.chave} className={`pv-line${l.produto?.imagemUrl ? ' pv-line--foto' : ''}${l.ok ? '' : ' pv-line--off'}`}>
                  {l.produto ? <ProductImage produto={l.produto} /> : null}
                  <div className="pv-line__body">
                    <p className="pv-line__name">{l.produto?.nome ?? 'Produto que saiu da loja'}</p>
                    {l.ok ? (
                      <>
                          <p className="p-muted p-small">
                            {l.escolhas ? `${textoDasEscolhas(l.produto.montagem, l.escolhas)}${l.escolhas.length ? ' · ' : ''}` : ''}
                            {brl(l.preco)}{l.escolhas ? ' cada' : ` / ${l.produto.unidade}`}
                            {l.produto.sobEncomenda ? ' · Sob encomenda' : null}
                          </p>
                          {l.escolhas ? (
                            <>
                              {l.obs ? <p className="p-note__text p-small">“{l.obs}”</p> : null}
                              <button type="button" className="p-note__btn" onClick={() => setMudando(l)} aria-label={`Mudar as escolhas de ${l.produto.nome}`}>
                                <span>Mudar escolhas</span>
                              </button>
                            </>
                          ) : (
                            <NotaDoItem nome={l.produto.nome} value={l.obs} onChange={(v) => setNote(l.chave, v)} />
                          )}
                      </>
                    ) : (
                      <p className="p-line__warn">{carregando || semCatalogo ? 'Conferindo…' : l.motivo === 'escolher' ? 'A loja mudou as opções. Escolha de novo.' : 'Indisponível agora. Remova para continuar.'}</p>
                    )}
                  </div>
                  <div className="pv-line__act">
                    {l.ok ? (
                      <>
                        <strong className="pv-line__total">{brl(l.preco * l.qty)}</strong>
                        <Stepper produto={l.produto} value={l.qty} onChange={(v) => setQty(l.chave, v, l.produto.multiplo || 1)} compact />
                      </>
                    ) : null}
                    {l.motivo === 'escolher' ? (
                      <button type="button" className="p-btn p-btn--primary p-btn--sm" onClick={() => setMudando(l)}>
                        Escolher
                      </button>
                    ) : null}
                    {!l.ok && !carregando && !semCatalogo ? (
                      <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={() => removeItem(l.chave)}>
                        <PIcon name="trash" size={16} /> Remover
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
            <LeveTambem id="c-leve" produtos={juntos} onAdd={(p) => setQty(p.id, p.multiplo || 1, p.multiplo || 1)} />
          </section>

          {/* ------------------------------------------------ como receber */}
          <section className="pv-sec" aria-labelledby="c-receber">
            <h2 className="pv-h3" id="c-receber">
              Como receber
            </h2>
            <div className="pv-opts" role="radiogroup" aria-labelledby="c-receber">
              {d.entrega ? (
                <Opcao name="tipo" checked={tipo === 'entrega'} onChange={() => trocarTipo('entrega')} title="Entrega" hint={porKm && d.entregaKm ? `${brl(d.entregaKm.base)} mais ${brl(d.entregaKm.porKm)} por km${d.entregaKm.maxKm ? `, até ${kmTexto(d.entregaKm.maxKm)}` : ''}` : 'No seu endereço'} aside={tipo === 'entrega' ? taxaTexto : porKm ? 'Por km' : d.taxaEntrega > 0 ? brl(d.taxaEntrega) : 'Grátis'} />
              ) : null}
              {d.retirada ? <Opcao name="tipo" checked={tipo === 'retirada'} onChange={() => trocarTipo('retirada')} title="Retirar na loja" hint="Você busca quando estiver pronto" aside="Grátis" /> : null}
              {!d.retirada && !d.entrega ? <Notice tone="warn">A loja não configurou retirada nem entrega. Fale com a loja.</Notice> : null}
            </div>

            {tipo === 'entrega' ? (
              <div className="pv-address">
                {salvos.length ? (
                  <>
                    <p className="pv-sublabel" id="c-end-t">
                      Entregar em
                    </p>
                    <div className="pv-opts pv-opts--compact" role="radiogroup" aria-labelledby="c-end-t">
                      {salvos.map((e, i) => (
                        <Opcao key={chaveEndereco(e)} name="endereco" checked={escolhido === i} onChange={() => setEscolhido(i)} title={e.apelido || [e.rua, e.numero].join(', ')} hint={enderecoEmLinha(e.apelido ? e : { ...e, rua: '', numero: '' })} />
                      ))}
                      <Opcao name="endereco" checked={escolhido === 'novo'} onChange={() => setEscolhido('novo')} title="Outro endereço" />
                    </div>
                  </>
                ) : null}
                {escolhido === 'novo' ? <EnderecoCampos id="c" value={novo} onChange={setNovo} erro={fe} /> : null}
                {completarSalvo ? (
                  <>
                    <p className="pv-end__aviso">Este endereço foi salvo sem CEP. Confira os dados abaixo para calcularmos a taxa.</p>
                    <EnderecoCampos id="c" value={ajuste} onChange={setAjuste} erro={fe} />
                  </>
                ) : null}

                {porKm ? (
                  <div className={`pv-fee pv-fee--${quote.status}${quote.foraDaArea ? ' pv-fee--fora' : ''}`} role="status" aria-live="polite">
                    <PIcon name={quote.status === 'naoachado' || quote.foraDaArea ? 'alert' : 'pin'} size={18} />
                    {quote.status === 'idle' ? <span>Complete o endereço para calcular a taxa de entrega.</span> : null}
                    {quote.status === 'loading' ? <span>Calculando a distância…</span> : null}
                    {quote.status === 'ok' && !quote.foraDaArea ? (
                      <span>
                        {quote.distanciaKm !== null ? `A ${kmTexto(quote.distanciaKm)} da loja. ` : ''}
                        Taxa de entrega de <strong>{brl(quote.taxa)}</strong>.
                        {quote.aproximado ? <small className="pv-fee__nota">Taxa calculada pelo bairro (não achamos o número no mapa).</small> : null}
                      </span>
                    ) : null}
                    {quote.status === 'ok' && quote.foraDaArea ? (
                      <span>
                        <strong>Este endereço fica fora da área de entrega.</strong>{' '}
                        {quote.distanciaKm !== null && d.entregaKm?.maxKm ? `Ele está a ${kmTexto(quote.distanciaKm)} e a loja entrega até ${kmTexto(d.entregaKm.maxKm)}. ` : ''}
                        Escolha retirar na loja ou outro endereço.
                      </span>
                    ) : null}
                    {quote.status === 'naoachado' || quote.status === 'indisponivel' ? <span>{quote.message}</span> : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="p-grid2 pv-when">
              <Field id="c-data" label={tipo === 'entrega' ? 'Dia da entrega' : 'Dia da retirada'} error={fe('entrega.data')}>
                <input id="c-data" className="p-input" type="date" min={isoToday(0)} value={data} onChange={(e) => setData(e.target.value)} required aria-invalid={!!fe('entrega.data') || undefined} aria-describedby={describedBy('c-data', { error: fe('entrega.data') })} />
              </Field>
              <Field id="c-faixa" label="Horário">
                <select id="c-faixa" className="p-input" value={faixa} onChange={(e) => setFaixa(e.target.value)}>
                  {faixas.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </section>

          {/* --------------------------------------------------- pagamento */}
          <section className="pv-sec" aria-labelledby="c-pag">
            <h2 className="pv-h3" id="c-pag">
              Pagamento {tipo === 'entrega' ? 'na entrega' : 'na retirada'}
            </h2>
            <div className="pv-opts" role="radiogroup" aria-labelledby="c-pag">
              {formas ? (
                formas.map((f) => <Opcao key={f} name="forma" checked={forma === f} onChange={() => setForma(f)} title={FORMAS[f].label} hint={FORMAS[f].hint} />)
              ) : (
                <Opcao name="forma" checked={forma !== 'fiado'} onChange={() => setForma(null)} title={tipo === 'entrega' ? 'Pagar na entrega' : 'Pagar na retirada'} hint="Não há pagamento online. Você paga à loja quando receber." />
              )}
              {d.fiadoAtivo ? <Opcao name="forma" checked={forma === 'fiado'} onChange={() => setForma('fiado')} title="Fiado" hint="Só para quem a loja autorizou." /> : null}
            </div>
            {forma === 'dinheiro' ? (
              <Field id="c-troco" label="Troco para quanto?" optional error={fe('trocoPara')} hint={`Deixe vazio se não precisar. O total é ${brl(total)}.`}>
                <input id="c-troco" className="p-input pv-money" inputMode="decimal" value={troco} onChange={(e) => setTroco(e.target.value)} placeholder="Ex.: 100" aria-invalid={!!fe('trocoPara') || undefined} aria-describedby={describedBy('c-troco', { error: fe('trocoPara'), hint: true })} />
              </Field>
            ) : null}
          </section>

          {/* ------------------------------------------- dados (sem cadastro) */}
          {pedeDados ? (
            <section className="pv-sec" aria-labelledby="c-dados">
              <h2 className="pv-h3" id="c-dados">
                Seus dados
              </h2>
              {aceitaConvidado ? (
                <>
                  <p className="p-muted p-small pv-sec__lead">
                    Sem cadastro e sem senha. A loja usa o seu WhatsApp para falar sobre o pedido.
                  </p>
                  <div className="p-grid2">
                    <Field id="c-nome" label="Seu nome" error={fe('nome')}>
                      <input id="c-nome" className="p-input" value={guestNome} onChange={(e) => setGuestNome(e.target.value)} autoComplete="name" maxLength={120} required aria-invalid={!!fe('nome') || undefined} />
                    </Field>
                    <Field id="c-tel" label="WhatsApp com DDD" error={fe('telefone')}>
                      <input id="c-tel" className="p-input" type="tel" inputMode="tel" value={guestTel} onChange={(e) => setGuestTel(mascaraTelefone(e.target.value))} autoComplete="tel" placeholder="(11) 98888-7777" required aria-invalid={!!fe('telefone') || undefined} />
                    </Field>
                  </div>
                  <p className="p-muted p-small">
                    Já tem conta?{' '}
                    <Link className="p-link" to={path('entrar')} state={{ from: location.pathname }}>
                      Entrar
                    </Link>
                    . Ao pedir, você aceita a{' '}
                    <a className="p-link" href="/privacidade" target="_blank" rel="noopener noreferrer">
                      política de privacidade
                    </a>
                    .
                  </p>
                </>
              ) : (
                <div className="p-actions">
                  <Link className="p-btn p-btn--primary" to={path('entrar')} state={{ from: location.pathname }}>
                    Entrar para pedir
                  </Link>
                  <Link className="p-btn p-btn--ghost" to={path('cadastro')}>
                    Criar conta
                  </Link>
                </div>
              )}
            </section>
          ) : null}

          <section className="pv-sec" aria-labelledby="c-obs-t">
            <h2 className="pv-h3" id="c-obs-t">
              Observação <span className="p-muted pv-light">(opcional)</span>
            </h2>
            <Field id="c-obs" label="Recado para a loja" hint={`${observacao.length} de ${obsMax} caracteres.${obsItens ? ' As observações dos itens vão junto.' : ''}`}>
              <textarea id="c-obs" className="p-input p-textarea" rows={2} maxLength={obsMax} value={observacao} onChange={(e) => setObservacao(e.target.value)} aria-describedby="c-obs-hint" placeholder="Ex.: interfone quebrado, ligar ao chegar" />
            </Field>
          </section>
        </div>

        {/* ------------------------------------------------------ resumo */}
        <aside className="pv-checkout__side" aria-label="Resumo do pedido">
          <div className="pv-summary">
            <h2 className="pv-h3">Resumo</h2>
            <dl>
              <div>
                <dt>Produtos</dt>
                <dd>{brl(subtotal)}</dd>
              </div>
              {tipo === 'entrega' ? (
                <div>
                  <dt>
                    Entrega
                    {porKm && quote.status === 'ok' && quote.distanciaKm !== null && !quote.foraDaArea ? <small> ({kmTexto(quote.distanciaKm)})</small> : null}
                  </dt>
                  <dd>{taxaTexto}</dd>
                </div>
              ) : null}
              {d.aceitaCupom ? <CupomCampo cupom={cupom} /> : null}
              {forma === 'dinheiro' && Number.isFinite(trocoValor) && trocoValor > total ? (
                <div>
                  <dt>Troco</dt>
                  <dd>{brl(trocoValor - total)}</dd>
                </div>
              ) : null}
              <div className="pv-summary__total">
                <dt>Total</dt>
                <dd>{brl(total)}</dd>
              </div>
            </dl>
            {economia > 0.004 ? <p className="p-save p-save--big">Você economiza {brl(economia)} em relação ao preço de varejo.</p> : null}
            {minimo > 0 && falta > 0 ? <p className="p-summary__warn">Faltam {brl(falta)} para o pedido mínimo de {brl(minimo)}.</p> : null}
            {isGuest ? <p className="p-muted p-small">Pedindo como {session.account?.nome} (sem cadastro).</p> : null}
            <div className="pv-paybar">
              <button type="submit" className="p-btn p-btn--primary p-btn--lg p-btn--block pv-go" disabled={sending || carregando || bloqueada || !d.aceitaPedidos || (freteTrava && quote.foraDaArea)}>
                {botao}
              </button>
            </div>
            <p className="p-muted p-small">Sem pagamento online: você paga à loja ao receber. A loja confere preços e disponibilidade; o total final pode mudar.</p>
          </div>
        </aside>
      </form>
      {mudando ? (
        <MontagemSheet
          key={mudando.chave}
          produto={mudando.produto}
          item={mudando}
          accepting={d.aceitaPedidos}
          onClose={() => setMudando(null)}
          onSave={(montado) => {
            saveMontagem(montado, mudando.chave);
            setMudando(null);
          }}
        />
      ) : null}
    </div>
  );
}
