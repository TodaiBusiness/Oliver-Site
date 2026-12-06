import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import { Stepper, ProductImage } from './PortalCatalog.jsx';
import { EmptyState, Field, Notice, PIcon, PageTitle, Spinner, describedBy } from './ui.jsx';
import { OBS_ITEM_MAX, OBS_PEDIDO_MAX, juntarObservacao } from './cartStorage.js';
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

const VAZIO = { rua: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cep: '' };
const doEndereco = (e) => ({ ...VAZIO, ...Object.fromEntries(Object.entries(e ?? {}).filter(([k]) => k in VAZIO).map(([k, v]) => [k, String(v ?? '')])) });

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
      {value ? <span className="p-note__text">“{value}”</span> : <span>+ Observação</span>}
    </button>
  );
}

/** Cartão de opção (como receber, pagamento): rádio de verdade por baixo, cartão grande por cima. */
function Opcao({ name, checked, onChange, icon, title, hint, aside, children }) {
  return (
    <label className={`pv-opt${checked ? ' pv-opt--on' : ''}`}>
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      {icon ? (
        <span className="pv-opt__icon" aria-hidden="true">
          <PIcon name={icon} size={20} />
        </span>
      ) : null}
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
  const chave = enderecoCompleto(endereco) ? chaveEndereco(endereco) : null;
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
  const { loja, session, catalog, loadCatalog, cart, setQty, setNote, removeItem, signedIn, isGuest, aceitaConvidado, startGuest, api, clearCart, path } = usePortal();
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

  /* Endereços: o do cadastro e os salvos (sem repetir); um deles já vem escolhido. */
  const salvos = useMemo(() => {
    const lista = [];
    const vistos = new Set();
    for (const e of [session.account?.endereco, ...(session.account?.enderecos ?? [])]) {
      if (!enderecoCompleto(e) || vistos.has(chaveEndereco(e))) continue;
      vistos.add(chaveEndereco(e));
      lista.push(doEndereco(e));
      if (e.apelido) lista[lista.length - 1].apelido = e.apelido;
    }
    return lista;
  }, [session.account]);
  const [escolhido, setEscolhido] = useState(salvos.length ? 0 : 'novo');
  const [novo, setNovo] = useState(VAZIO);
  useEffect(() => {
    if (escolhido !== 'novo' && !salvos[escolhido]) setEscolhido(salvos.length ? 0 : 'novo');
  }, [salvos, escolhido]);
  const endereco = escolhido === 'novo' ? novo : salvos[escolhido];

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
  }, [cart, tipo, data, faixa, forma, troco, observacao, endereco]);

  const quote = useFrete(api, porKm && tipo === 'entrega', endereco);

  const lines = cart.map((item) => {
    const produto = catalog.data?.produtos.find((p) => p.id === item.id) ?? null;
    return { ...item, produto, ok: Boolean(produto?.disponivel) };
  });
  const obsItens = juntarObservacao(lines.map((l) => ({ nome: l.produto?.nome, obs: l.obs })), '');
  const obsMax = Math.max(0, OBS_PEDIDO_MAX - obsItens.length - (obsItens ? 2 : 0));
  const carregando = (catalog.status === 'loading' || catalog.status === 'idle') && !catalog.data;
  const semCatalogo = (catalog.status === 'error' || catalog.status === 'locked') && !catalog.data;
  const subtotal = lines.reduce((s, l) => s + (l.ok ? l.produto.preco * l.qty : 0), 0);
  const taxa = tipo !== 'entrega' ? 0 : porKm ? (quote.status === 'ok' && !quote.foraDaArea ? quote.taxa : null) : d.taxaEntrega;
  const total = subtotal + (taxa ?? 0);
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
    if (temProblema) return fail({ message: 'Remova os itens indisponíveis do carrinho para continuar.' });
    if (falta > 0) return fail({ message: `Faltam ${brl(falta)} para o pedido mínimo de ${brl(minimo)}.` });
    if (tipo === 'entrega' && !enderecoCompleto(endereco)) {
      return fail({ message: 'Complete o endereço de entrega: rua, número, bairro e cidade.', details: { 'endereco.rua': endereco.rua ? undefined : 'Informe a rua.' } });
    }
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
      if (pedeDados) await startGuest({ nome: guestNome.trim(), telefone: guestTel, ...(tipo === 'entrega' ? { endereco } : {}) });
      const { pedido } = await api.criarPedido({
        itens: lines.map((l) => ({ produtoId: l.id, quantidade: l.qty })),
        entrega: { tipo, data, faixa, ...(tipo === 'entrega' ? { endereco } : {}) },
        pagamento: forma === 'fiado' ? 'fiado' : pagamentoPadrao(tipo),
        ...(forma && forma !== 'fiado' ? { formaPagamento: forma } : {}),
        ...(forma === 'dinheiro' && Number.isFinite(trocoValor) && trocoValor > 0 ? { trocoPara: trocoValor } : {}),
        observacao: juntarObservacao(lines.map((l) => ({ nome: l.produto?.nome, obs: l.obs })), observacao),
        idempotencyKey: keyRef.current,
      });
      clearCart();
      navigate(path(`pedidos/${pedido.pedidoId}`), { state: { novo: true, referencia: pedido.referencia }, replace: true });
    } catch (e) {
      fail(e);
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
              Ver o cardápio
            </Link>
          }
        >
          Toque no + dos produtos e eles aparecem aqui.
        </EmptyState>
      </div>
    );
  }

  const fe = (name) => fields[name];
  const setEnd = (name) => (e) => setNovo((v) => ({ ...v, [name]: e.target.value }));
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
        : `Fazer pedido · ${brl(total)}`;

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
                + Adicionar mais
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
                <li key={l.id} className={`pv-line${l.ok ? '' : ' pv-line--off'}`}>
                  {l.produto ? <ProductImage produto={l.produto} /> : <span className="p-thumb pv-art pv-art--0" aria-hidden="true" />}
                  <div className="pv-line__body">
                    <p className="pv-line__name">{l.produto?.nome ?? 'Produto que saiu do cardápio'}</p>
                    {l.ok ? (
                      <>
                        <p className="p-muted p-small">
                          {brl(l.produto.preco)} / {l.produto.unidade}
                          {l.produto.sobEncomenda ? ' · Sob encomenda' : null}
                        </p>
                        <NotaDoItem nome={l.produto.nome} value={l.obs} onChange={(v) => setNote(l.id, v)} />
                      </>
                    ) : (
                      <p className="p-line__warn">{carregando || semCatalogo ? 'Conferindo…' : 'Indisponível agora. Remova para continuar.'}</p>
                    )}
                  </div>
                  <div className="pv-line__act">
                    {l.ok ? (
                      <>
                        <strong className="pv-line__total">{brl(l.produto.preco * l.qty)}</strong>
                        <Stepper produto={l.produto} value={l.qty} onChange={(v) => setQty(l.id, v, l.produto.multiplo || 1)} compact />
                      </>
                    ) : null}
                    {!l.ok && !carregando && !semCatalogo ? (
                      <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={() => removeItem(l.id)}>
                        <PIcon name="trash" size={16} /> Remover
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* ------------------------------------------------ como receber */}
          <section className="pv-sec" aria-labelledby="c-receber">
            <h2 className="pv-h3" id="c-receber">
              Como receber
            </h2>
            <div className="pv-opts" role="radiogroup" aria-labelledby="c-receber">
              {d.entrega ? (
                <Opcao name="tipo" checked={tipo === 'entrega'} onChange={() => trocarTipo('entrega')} icon="bike" title="Entrega" hint={porKm && d.entregaKm ? `${brl(d.entregaKm.base)} + ${brl(d.entregaKm.porKm)}/km${d.entregaKm.maxKm ? ` · até ${kmTexto(d.entregaKm.maxKm)}` : ''}` : 'No seu endereço'} aside={tipo === 'entrega' ? taxaTexto : porKm ? 'por km' : d.taxaEntrega > 0 ? brl(d.taxaEntrega) : 'grátis'} />
              ) : null}
              {d.retirada ? <Opcao name="tipo" checked={tipo === 'retirada'} onChange={() => trocarTipo('retirada')} icon="bag" title="Retirar na loja" hint="Você busca quando estiver pronto" aside="grátis" /> : null}
              {!d.retirada && !d.entrega ? <Notice tone="warn">A loja não configurou retirada nem entrega. Fale com a loja.</Notice> : null}
            </div>

            {tipo === 'entrega' ? (
              <div className="pv-address">
                {salvos.length ? (
                  <div className="pv-opts pv-opts--compact" role="radiogroup" aria-label="Endereço de entrega">
                    {salvos.map((e, i) => (
                      <Opcao key={chaveEndereco(e)} name="endereco" checked={escolhido === i} onChange={() => setEscolhido(i)} icon={i === 0 ? 'home' : 'pin'} title={e.apelido || [e.rua, e.numero].join(', ')} hint={e.apelido ? enderecoEmLinha(e) : [e.complemento, e.bairro, e.cidade].filter(Boolean).join(' · ')} />
                    ))}
                    <Opcao name="endereco" checked={escolhido === 'novo'} onChange={() => setEscolhido('novo')} icon="plus" title="Outro endereço" />
                  </div>
                ) : null}
                {escolhido === 'novo' ? (
                  <fieldset className="p-fieldset pv-fieldset">
                    <legend className="sr-only">Endereço de entrega</legend>
                    <div className="pv-grid-rua">
                      <Field id="c-rua" label="Rua" error={fe('endereco.rua')}>
                        <input id="c-rua" className="p-input" value={novo.rua} onChange={setEnd('rua')} autoComplete="address-line1" required maxLength={120} />
                      </Field>
                      <Field id="c-num" label="Número" error={fe('endereco.numero')}>
                        <input id="c-num" className="p-input" value={novo.numero} onChange={setEnd('numero')} required maxLength={20} inputMode="numeric" />
                      </Field>
                    </div>
                    <Field id="c-comp" label="Complemento" optional>
                      <input id="c-comp" className="p-input" value={novo.complemento} onChange={setEnd('complemento')} autoComplete="address-line2" maxLength={80} />
                    </Field>
                    <div className="p-grid2">
                      <Field id="c-bairro" label="Bairro" error={fe('endereco.bairro')}>
                        <input id="c-bairro" className="p-input" value={novo.bairro} onChange={setEnd('bairro')} required maxLength={80} />
                      </Field>
                      <Field id="c-cidade" label="Cidade" error={fe('endereco.cidade')}>
                        <input id="c-cidade" className="p-input" value={novo.cidade} onChange={setEnd('cidade')} autoComplete="address-level2" required maxLength={80} />
                      </Field>
                    </div>
                    <div className="p-grid2">
                      <Field id="c-uf" label="UF" optional>
                        <input id="c-uf" className="p-input" value={novo.uf} onChange={setEnd('uf')} maxLength={2} autoCapitalize="characters" autoComplete="address-level1" />
                      </Field>
                      <Field id="c-cep" label="CEP" optional error={fe('endereco.cep')}>
                        <input id="c-cep" className="p-input" value={novo.cep} onChange={setEnd('cep')} inputMode="numeric" autoComplete="postal-code" maxLength={9} />
                      </Field>
                    </div>
                  </fieldset>
                ) : null}

                {porKm ? (
                  <div className={`pv-fee pv-fee--${quote.status}${quote.foraDaArea ? ' pv-fee--fora' : ''}`} role="status" aria-live="polite">
                    <PIcon name={quote.status === 'naoachado' || quote.foraDaArea ? 'alert' : 'pin'} size={18} />
                    {quote.status === 'idle' ? <span>Complete o endereço para calcular a taxa de entrega.</span> : null}
                    {quote.status === 'loading' ? <span>Calculando a distância…</span> : null}
                    {quote.status === 'ok' && !quote.foraDaArea ? (
                      <span>
                        {quote.distanciaKm !== null ? (
                          <>
                            <strong>{kmTexto(quote.distanciaKm)}</strong> da loja ·{' '}
                          </>
                        ) : null}
                        taxa de <strong>{brl(quote.taxa)}</strong>
                      </span>
                    ) : null}
                    {quote.status === 'ok' && quote.foraDaArea ? (
                      <span>
                        <strong>Fora da área de entrega</strong>
                        {quote.distanciaKm !== null ? ` (${kmTexto(quote.distanciaKm)}; a loja entrega até ${kmTexto(d.entregaKm?.maxKm)})` : ''}. Escolha retirar na loja ou outro endereço.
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
                formas.map((f) => <Opcao key={f} name="forma" checked={forma === f} onChange={() => setForma(f)} icon={FORMAS[f].icon} title={FORMAS[f].label} hint={FORMAS[f].hint} />)
              ) : (
                <Opcao name="forma" checked={forma !== 'fiado'} onChange={() => setForma(null)} icon="cash" title={tipo === 'entrega' ? 'Pagar na entrega' : 'Pagar na retirada'} hint="Não há pagamento online. Você paga à loja quando receber." />
              )}
              {d.fiadoAtivo ? <Opcao name="forma" checked={forma === 'fiado'} onChange={() => setForma('fiado')} icon="wallet" title="Fiado" hint="Só para quem a loja autorizou." /> : null}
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
                    <PIcon name="lock" size={16} /> Pedido sem cadastro: sem senha. A loja usa o WhatsApp para falar sobre o pedido.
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
                    {porKm && quote.status === 'ok' && quote.distanciaKm !== null && !quote.foraDaArea ? <small> · {kmTexto(quote.distanciaKm)}</small> : null}
                  </dt>
                  <dd>{taxaTexto}</dd>
                </div>
              ) : null}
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
    </div>
  );
}
