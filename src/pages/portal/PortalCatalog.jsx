import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import { ArteDoProduto, EmptyState, Notice, PIcon, Spinner, voarAteCarrinho } from './ui.jsx';
import {
  brl,
  formatDateTime,
  kmTexto,
  mascaraTelefone,
  parseQtd,
  produtosMaisVendidos,
  produtosParaPedirDeNovo,
  qty,
  snapQty,
  statusDaLoja,
  telefoneValido,
} from './format.js';
import { OBS_ITEM_MAX } from './cartStorage.js';

const norm = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Tom do desenho de quem não tem foto: o mesmo para a categoria inteira (fica organizado na lista). */
export function tomDoProduto(produto) {
  const base = norm(produto.categoria || produto.nome || '');
  let h = 0;
  for (const ch of base) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 6;
}

/** Miniatura (carrinho, pedido): foto do produto ou o desenho com a inicial. */
export function ProductImage({ produto }) {
  const [failed, setFailed] = useState(false);
  if (!produto.imagemUrl || failed) return <ArteDoProduto nome={produto.nome} tom={tomDoProduto(produto)} className="p-thumb" />;
  return <img className="p-thumb" src={produto.imagemUrl} alt="" width="96" height="96" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

/** Foto grande (lista e janela do produto); sem foto, o desenho com a inicial no tom da categoria. */
export function ProductPhoto({ produto, big = false }) {
  const [failed, setFailed] = useState(false);
  const cls = `pv-photo${big ? ' pv-photo--big' : ''}`;
  if (!produto.imagemUrl || failed) return <ArteDoProduto nome={produto.nome} tom={tomDoProduto(produto)} className={cls} />;
  return <img className={cls} src={produto.imagemUrl} alt="" loading={big ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)} />;
}

/** Controle de quantidade no passo do múltiplo; digitar também vale (ajusta ao múltiplo ao sair do campo). */
export function Stepper({ produto, value, onChange, compact = false, big = false }) {
  const step = produto.multiplo || 1;
  const [text, setText] = useState(qty(value));
  useEffect(() => setText(qty(value)), [value]);
  const commit = () => {
    const parsed = parseQtd(text, step);
    if (!Number.isFinite(parsed)) return setText(qty(value));
    onChange(Math.max(0, snapQty(parsed, step)));
  };
  return (
    <div className={`p-stepper${compact ? ' p-stepper--compact' : ''}${big ? ' p-stepper--big' : ''}`} role="group" aria-label={`Quantidade de ${produto.nome}`}>
      <button type="button" className="p-stepper__btn" onClick={() => onChange(Math.max(0, snapQty(value - step, step)))} aria-label={value - step <= 0 ? `Tirar ${produto.nome}` : `Diminuir ${produto.nome}`}>
        <PIcon name={value - step <= 0 ? 'trash' : 'minus'} size={big ? 24 : 18} />
      </button>
      <input
        className="p-stepper__input"
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit())}
        aria-label={`Quantidade, em ${produto.unidade}`}
      />
      <button type="button" className="p-stepper__btn" onClick={() => onChange(snapQty(value + step, step))} aria-label={`Aumentar ${produto.nome}`}>
        <PIcon name="plus" size={big ? 24 : 18} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ capa */

/** Capa da loja na cor dela: logo, nome, "Aberto agora" pulsando e o essencial (entrega, mínimo). */
export function StoreHero({ loja, children }) {
  const [logoFailed, setLogoFailed] = useState(false);
  const status = statusDaLoja(loja);
  const nome = loja.nomePublico ?? 'Loja';
  const fatos = [];
  if (loja.aceitaPedidos) {
    if (loja.entrega) {
      if (loja.entregaModo === 'km' && loja.entregaKm) fatos.push(['bike', `Entrega a partir de ${brl(loja.entregaKm.base)}`]);
      else fatos.push(['bike', loja.taxaEntrega > 0 ? `Entrega ${brl(loja.taxaEntrega)}` : 'Entrega grátis']);
    }
    if (loja.retirada) fatos.push(['bag', 'Retirada na loja']);
    if (loja.pedidoMinimo > 0) fatos.push(['receipt', `Mínimo ${brl(loja.pedidoMinimo)}`]);
  }
  return (
    <section className="pv-hero" aria-labelledby="pv-hero-t">
      <div className="pv-hero__in">
        <div className="pv-hero__top">
          {loja.logoUrl && !logoFailed ? (
            <img className="pv-hero__logo" src={loja.logoUrl} alt="" width="56" height="56" onError={() => setLogoFailed(true)} />
          ) : (
            <span className="pv-hero__logo pv-hero__logo--mono" aria-hidden="true">
              {nome.trim().charAt(0).toUpperCase()}
            </span>
          )}
          <div className="pv-hero__id">
            <h1 className="pv-hero__title" id="pv-hero-t" tabIndex={-1}>
              {nome}
            </h1>
            {status ? (
              <span className={`pv-live${status.aberto ? ' pv-live--on' : ''}`}>
                <i aria-hidden="true" />
                {status.texto}
              </span>
            ) : null}
          </div>
        </div>
        {loja.mensagemAviso ? <p className="pv-hero__msg">{loja.mensagemAviso}</p> : null}
        {fatos.length ? (
          <ul className="pv-hero__facts" aria-label="Como a loja atende">
            {fatos.map(([icone, texto]) => (
              <li key={texto}>
                <PIcon name={icone} size={16} />
                {texto}
              </li>
            ))}
          </ul>
        ) : null}
        {children}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- item da lista */

/* memo: marcar a categoria na barra ou mexer em um item não redesenha os outros (a rolagem fica leve). */
const MenuItem = memo(function MenuItem({ produto, inCart, onOpen, onQuickAdd, semPreco }) {
  const step = produto.multiplo || 1;
  const off = !produto.disponivel;
  const sobEncomenda = !off && produto.sobEncomenda === true;
  return (
    <li className={`pv-item${off ? ' pv-item--off' : ''}${inCart > 0 ? ' pv-item--in' : ''}`}>
      <button
        type="button"
        className="pv-item__open"
        onClick={() => onOpen(produto)}
        aria-label={`${produto.nome}${semPreco ? '' : `, ${brl(produto.preco)} por ${produto.unidade}`}${off ? ', indisponível' : sobEncomenda ? ', sob encomenda' : ''}${inCart > 0 ? `, ${qty(inCart)} no carrinho` : ''}. Ver detalhes`}
      >
        <span className="pv-item__media">
          <ProductPhoto produto={produto} />
          {off ? <span className="pv-item__flag">Esgotado</span> : sobEncomenda ? <span className="pv-item__flag pv-item__flag--encomenda">Sob encomenda</span> : null}
          {inCart > 0 ? (
            <span className="pv-item__qty" aria-hidden="true">
              {qty(inCart)}
            </span>
          ) : null}
        </span>
        <span className="pv-item__body">
          <span className="pv-item__name">{produto.nome}</span>
          {produto.descricao ? <span className="pv-item__desc">{produto.descricao}</span> : null}
          {semPreco ? null : (
            <span className="pv-item__price">
              <strong>{brl(produto.preco)}</strong>
              {produto.unidade && produto.unidade !== 'un' ? <span className="p-muted"> / {produto.unidade}</span> : null}
            </span>
          )}
          {produto.economia ? <span className="p-save">{brl(produto.economia)} a menos que no varejo</span> : null}
          {step !== 1 ? <span className="pv-item__meta">De {qty(step)} em {qty(step)}</span> : null}
        </span>
      </button>
      {!off && !semPreco ? (
        <button
          type="button"
          className="pv-add"
          onClick={(e) => onQuickAdd(produto, e.currentTarget)}
          aria-label={inCart > 0 ? `Mais ${qty(step)} de ${produto.nome} (tem ${qty(inCart)} no carrinho)` : `Adicionar ${produto.nome} ao carrinho`}
        >
          <PIcon name="plus" size={22} />
        </button>
      ) : null}
    </li>
  );
});

/** Janela do produto: foto grande, descrição, quantidade e observação do item. */
function ProductSheet({ produto, inCart, note, onClose, onSave, accepting }) {
  const ref = useRef(null);
  const step = produto.multiplo || 1;
  const [value, setValue] = useState(inCart > 0 ? inCart : step);
  const [obs, setObs] = useState(note ?? '');
  const off = !produto.disponivel;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
    const html = document.documentElement;
    html.classList.add('p-noscroll');
    return () => html.classList.remove('p-noscroll');
  }, []);

  const total = produto.preco * value;
  const remover = inCart > 0 && value === 0;
  const label = off ? 'Esgotado agora' : remover ? 'Tirar do carrinho' : `${inCart > 0 ? 'Atualizar' : 'Adicionar'} · ${brl(total)}`;

  return (
    <dialog ref={ref} className="p-sheet" aria-labelledby="p-sheet-title" onCancel={(e) => (e.preventDefault(), onClose())} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="p-sheet__in">
        <button type="button" className="p-sheet__close" onClick={onClose} aria-label="Fechar">
          <PIcon name="x" size={22} />
        </button>
        <ProductPhoto produto={produto} big />
        <div className="p-sheet__body">
          <h2 className="p-sheet__title" id="p-sheet-title">
            {produto.nome}
          </h2>
          {produto.descricao ? <p className="p-sheet__desc">{produto.descricao}</p> : null}
          <p className="p-sheet__price">
            <strong>{brl(produto.preco)}</strong> <span className="p-muted">/ {produto.unidade}</span>
          </p>
          {produto.economia ? (
            <p className="p-save p-save--big">
              {value > 1 ? `Você economiza ${brl(produto.economia * value)} nesta quantidade em relação ao varejo.` : `Você paga ${brl(produto.economia)} a menos que no varejo.`}
            </p>
          ) : null}
          {step !== 1 || produto.caixaQtd ? (
            <p className="p-sheet__meta p-muted">
              {step !== 1 ? <span>Vendido de {qty(step)} em {qty(step)}</span> : null}
              {produto.caixaQtd ? <span>Caixa com {qty(produto.caixaQtd)}</span> : null}
            </p>
          ) : null}
          {off ? (
            <Notice tone="warn">Este produto está esgotado agora.</Notice>
          ) : (
            <>
              {produto.sobEncomenda ? <Notice tone="info" title="Sob encomenda">Está sem estoque agora, mas você pode pedir.</Notice> : null}
              <div className="p-sheet__qty">
                <span className="p-sheet__label">Quantidade</span>
                <Stepper produto={produto} value={value} onChange={setValue} big />
                {produto.caixaQtd && produto.caixaQtd !== step ? (
                  <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={() => setValue(snapQty(value + produto.caixaQtd, step))}>
                    + 1 caixa ({qty(produto.caixaQtd)})
                  </button>
                ) : null}
              </div>
              <label className="p-sheet__obs">
                <span className="p-sheet__label">
                  Observação <span className="p-muted">(opcional)</span>
                </span>
                <textarea className="p-input p-textarea" rows={2} maxLength={OBS_ITEM_MAX} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: sem cebola, bem gelado, cortar em fatias" />
                <span className="p-muted p-small">
                  {obs.length} de {OBS_ITEM_MAX}
                </span>
              </label>
            </>
          )}
          {!accepting && !off ? <p className="p-muted p-small">A loja não está recebendo pedidos agora, mas você pode montar o carrinho.</p> : null}
        </div>
        <div className="p-sheet__foot">
          <button
            type="button"
            className={`p-btn ${remover ? 'p-btn--ghost' : 'p-btn--primary'} p-btn--lg p-btn--block`}
            disabled={off || (value === 0 && inCart === 0)}
            onClick={(e) => onSave(produto, value, obs, e.currentTarget)}
          >
            {label}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Faixa que rola para o lado ("Pedir de novo", "Mais pedidos"): um toque no + põe no carrinho. */
function FaixaProdutos({ id, titulo, produtos, itemOf, onOpen, onQuickAdd }) {
  if (produtos.length === 0) return null;
  return (
    <section className="pv-strip" id={id} aria-labelledby={`${id}-t`}>
      <h2 className="pv-h2" id={`${id}-t`}>
        {titulo}
      </h2>
      <ul className="pv-strip__list">
        {produtos.map((p) => {
          const inCart = itemOf.get(p.id)?.qty ?? 0;
          return (
            <li key={p.id} className={`pv-card${inCart > 0 ? ' pv-card--in' : ''}`}>
              <button type="button" className="pv-card__open" onClick={() => onOpen(p)} aria-label={`${p.nome}, ${brl(p.preco)}. Ver detalhes`}>
                <span className="pv-card__media">
                  <ProductPhoto produto={p} />
                </span>
                <span className="pv-card__name">{p.nome}</span>
                <strong className="pv-card__price">{brl(p.preco)}</strong>
              </button>
              <button
                type="button"
                className="pv-add pv-add--sm"
                onClick={(e) => onQuickAdd(p, e.currentTarget)}
                aria-label={inCart > 0 ? `Mais ${qty(p.multiplo || 1)} de ${p.nome} (tem ${qty(inCart)} no carrinho)` : `Adicionar ${p.nome} ao carrinho`}
              >
                <PIcon name="plus" size={18} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ------------------------------------------------ sem preço: entrar ou convidado */

/** Antes dos preços: pedir só com nome e WhatsApp (loja que aceita) ou entrar / criar conta. */
export function GuestGate({ titulo = 'Veja os preços e faça o seu pedido' }) {
  const { aceitaConvidado, startGuest, path } = usePortal();
  const [nome, setNome] = useState('');
  const [tel, setTel] = useState('');
  const [erro, setErro] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErro(null);
    if (nome.trim().length < 2) return setErro('Diga o seu nome.');
    if (!telefoneValido(tel)) return setErro('Informe o WhatsApp com DDD.');
    setEnviando(true);
    try {
      await startGuest({ nome: nome.trim(), telefone: tel });
    } catch (error) {
      setErro(error.message);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <section className="pv-gate" aria-labelledby="pv-gate-t">
      <h2 className="pv-h2" id="pv-gate-t">
        {titulo}
      </h2>
      {aceitaConvidado ? (
        <form className="pv-gate__form" onSubmit={submit} noValidate>
          <p className="p-muted">Sem senha e sem cadastro: só o seu nome e o WhatsApp, para a loja falar com você.</p>
          {erro ? (
            <p className="p-field__error" role="alert">
              {erro}
            </p>
          ) : null}
          <label className="pv-float">
            <span>Seu nome</span>
            <input className="p-input" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" maxLength={120} required />
          </label>
          <label className="pv-float">
            <span>WhatsApp com DDD</span>
            <input className="p-input" type="tel" inputMode="tel" value={tel} onChange={(e) => setTel(mascaraTelefone(e.target.value))} autoComplete="tel" placeholder="(11) 98888-7777" required />
          </label>
          <button type="submit" className="p-btn p-btn--primary p-btn--lg p-btn--block" disabled={enviando}>
            {enviando ? 'Abrindo o cardápio…' : 'Ver o cardápio com preços'}
          </button>
          <p className="p-muted p-small">
            Ao continuar, você aceita a{' '}
            <a className="p-link" href="/privacidade" target="_blank" rel="noopener noreferrer">
              política de privacidade
            </a>
            . Este aparelho fica lembrado para você acompanhar os pedidos.
          </p>
        </form>
      ) : (
        <p className="p-muted">Os preços aparecem depois que você entra na sua conta desta loja.</p>
      )}
      <div className="pv-gate__alt">
        <Link className={`p-btn ${aceitaConvidado ? 'p-btn--ghost' : 'p-btn--primary'} p-btn--lg`} to={path('entrar')}>
          Já tenho conta
        </Link>
        <Link className="p-btn p-btn--ghost p-btn--lg" to={path('cadastro')}>
          Criar conta
        </Link>
      </div>
    </section>
  );
}

const idDoGrupo = (name) => `g-${norm(name).replace(/\W+/g, '-')}`;
const ID_MAIS = 'g--mais-pedidos';

/* ===================================================================== cardápio */

export default function PortalCatalog() {
  const { loja, session, catalog, loadCatalog, cart, setQty, setNote, path, api, signedIn } = usePortal();
  const d = loja.data;
  const [pedidos, setPedidos] = useState([]);
  const [search, setSearch] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [open, setOpen] = useState(null);
  const [active, setActive] = useState('');
  const [anuncio, setAnuncio] = useState('');
  const [pulo, setPulo] = useState(0);

  /* Carrega quando a sessão se resolve (e de novo quando ela muda: entrar troca a tabela de preço). */
  useEffect(() => {
    if (session.status !== 'loading' && catalog.status === 'idle') loadCatalog();
  }, [session.status, catalog.status, loadCatalog]);

  /* Pedidos anteriores só para a faixa "Pedir de novo"; se falhar, a faixa simplesmente não aparece. */
  useEffect(() => {
    if (!signedIn) return undefined;
    let vivo = true;
    api
      .pedidos()
      .then((r) => vivo && setPedidos(Array.isArray(r?.pedidos) ? r.pedidos : []))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [api, signedIn]);

  const produtos = catalog.data?.produtos ?? [];
  const itemOf = useMemo(() => new Map(cart.map((i) => [i.id, i])), [cart]);
  const deNovo = useMemo(() => produtosParaPedirDeNovo(pedidos, produtos), [pedidos, produtos]);
  const maisVarejo = useMemo(() => produtosMaisVendidos(produtos, 'maisVendido'), [produtos]);
  const maisRevenda = useMemo(() => produtosMaisVendidos(produtos, 'maisVendidoRevenda'), [produtos]);
  const revende = maisRevenda.length > 0;
  const mais = revende ? maisRevenda : maisVarejo;

  const filtered = useMemo(() => {
    const term = norm(search.trim());
    return produtos.filter((p) => !term || norm(p.nome).includes(term) || norm(p.descricao).includes(term) || norm(p.categoria).includes(term));
  }, [produtos, search]);

  /* Grupos por categoria; dentro de cada um, os disponíveis primeiro. */
  const groups = useMemo(() => {
    const map = new Map();
    for (const p of filtered) {
      const key = p.categoria || 'Outros';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    }
    /* Categorias na ordem do cardápio da loja (a primeira que aparece primeiro). */
    return [...map.entries()].map(([name, list]) => [name, [...list].sort((a, b) => Number(b.disponivel) - Number(a.disponivel))]);
  }, [filtered]);

  const chips = useMemo(() => {
    const lista = groups.map(([name, list]) => ({ id: idDoGrupo(name), nome: name, n: list.length }));
    if (!search.trim() && mais.length) lista.push({ id: ID_MAIS, nome: 'Mais pedidos', n: null });
    return lista;
  }, [groups, mais.length, search]);

  /* Enquanto a página rola sozinha até a categoria tocada, a marcação não acompanha as do meio do caminho. */
  const rolandoAte = useRef(0);
  useEffect(() => {
    if (chips.length < 2 || typeof IntersectionObserver === 'undefined') return undefined;
    const seen = new Map();
    const barra = Math.round(document.querySelector('.pv-chipsbar')?.getBoundingClientRect().height ?? 60) + 64;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        if (Date.now() < rolandoAte.current) return;
        const first = chips.map((c) => c.id).find((id) => seen.get(id));
        if (first) setActive((atual) => (atual === first ? atual : first));
      },
      { rootMargin: `-${barra}px 0px -55% 0px` }
    );
    for (const c of chips) {
      const el = document.getElementById(c.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [chips]);

  /* Mantém o chip ativo visível: rola só a barra (para o lado), nunca a página. */
  useEffect(() => {
    if (!active) return;
    const barra = document.querySelector('.pv-chips');
    const chip = barra?.querySelector(`[data-group="${active}"]`);
    if (!barra || !chip) return;
    const esquerda = chip.offsetLeft - barra.offsetLeft;
    const fora = esquerda < barra.scrollLeft || esquerda + chip.offsetWidth > barra.scrollLeft + barra.clientWidth;
    if (fora) barra.scrollTo({ left: Math.max(0, esquerda - 16), behavior: 'smooth' });
  }, [active]);

  const priceOf = (id) => produtos.find((p) => p.id === id)?.preco ?? 0;
  const total = cart.reduce((sum, i) => sum + priceOf(i.id) * i.qty, 0);
  const unidades = cart.length;
  const pendente = session.conta?.estado === 'pendente';
  const bloqueada = session.conta?.estado === 'bloqueada';
  const updated = catalog.data?.atualizadoEm ?? d.catalogoAtualizadoEm;

  const avisar = (texto) => {
    setAnuncio(texto);
    setPulo((n) => n + 1);
  };

  const quickAddAtual = useRef(null);
  const quickAdd = (produto, origem) => {
    const step = produto.multiplo || 1;
    const next = snapQty((itemOf.get(produto.id)?.qty ?? 0) + step, step);
    voarAteCarrinho(origem);
    setQty(produto.id, next, step);
    avisar(`${produto.nome} no carrinho (${qty(next)}).`);
  };

  const save = (produto, value, obs, origem) => {
    const step = produto.multiplo || 1;
    const had = itemOf.get(produto.id)?.qty ?? 0;
    if (value > had) voarAteCarrinho(origem);
    setQty(produto.id, value, step);
    if (value > 0) setNote(produto.id, obs);
    setOpen(null);
    avisar(value === 0 ? `${produto.nome} saiu do carrinho.` : `${produto.nome}: ${qty(value)} no carrinho.`);
  };

  quickAddAtual.current = quickAdd;
  const onQuickAdd = useCallback((produto, origem) => quickAddAtual.current(produto, origem), []);
  const onOpen = useCallback((produto) => setOpen(produto), []);

  const irPara = (id) => {
    const secao = document.getElementById(id);
    if (!secao) return;
    setActive(id);
    const topo = (document.querySelector('.p-header')?.offsetHeight ?? 0) + (document.querySelector('.pv-chipsbar')?.offsetHeight ?? 0);
    const alvo = Math.max(0, secao.getBoundingClientRect().top + window.scrollY - topo - 8);
    const suave = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    rolandoAte.current = Date.now() + (suave ? 1200 : 100);
    window.addEventListener('scrollend', () => (rolandoAte.current = 0), { once: true });
    window.scrollTo({ top: alvo, behavior: suave ? 'smooth' : 'auto' });
  };

  const openItem = open ? itemOf.get(open.id) : null;
  const travado = catalog.status === 'locked';
  const carregando = (catalog.status === 'loading' || catalog.status === 'idle' || session.status === 'loading') && !catalog.data && !travado;

  return (
    <div className={`pv-menu${unidades > 0 ? ' pv-withbar' : ''}`}>
      <StoreHero loja={d} />

      <div className="pv-menu__notes">
        {pendente ? (
          <Notice tone="warn" title="Cadastro em análise">
            Preços de atacado após aprovação da loja. Por enquanto, você vê os preços de varejo.
          </Notice>
        ) : null}
        {bloqueada ? (
          <Notice tone="danger" title="Conta com restrição">
            A loja não liberou esta conta para pedidos. Fale diretamente com a loja.
          </Notice>
        ) : null}
        {!d.aceitaPedidos ? (
          <Notice tone="warn" title="A loja não está recebendo pedidos agora">
            Você pode olhar o cardápio, mas o envio do pedido só funciona quando a loja voltar a aceitar.
          </Notice>
        ) : null}
      </div>

      {travado ? <GuestGate /> : null}
      {carregando ? <Spinner label="Abrindo o cardápio" /> : null}
      {catalog.status === 'error' && !catalog.data ? (
        <EmptyState
          icon="alert"
          title="Não foi possível carregar o cardápio"
          action={
            <button type="button" className="p-btn p-btn--primary" onClick={() => loadCatalog({ force: true })}>
              Tentar de novo
            </button>
          }
        >
          {catalog.error?.message}
        </EmptyState>
      ) : null}
      {catalog.data && produtos.length === 0 ? (
        <EmptyState icon="store" title="A loja ainda não publicou produtos">
          Volte mais tarde ou fale com a loja.
        </EmptyState>
      ) : null}

      {catalog.data && produtos.length > 0 ? (
        <>
          <div className="pv-chipsbar">
            <div className="pv-chipsbar__in">
              {buscando ? (
                <label className="pv-search">
                  <span className="sr-only">Buscar no cardápio</span>
                  <PIcon name="search" size={18} />
                  <input
                    className="pv-search__input"
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar no cardápio"
                    autoComplete="off"
                    enterKeyHint="search"
                    autoFocus
                    onKeyDown={(e) => e.key === 'Escape' && (setSearch(''), setBuscando(false))}
                  />
                  <button type="button" className="pv-search__x" onClick={() => (setSearch(''), setBuscando(false))} aria-label="Fechar a busca">
                    <PIcon name="x" size={18} />
                  </button>
                </label>
              ) : (
                <>
                  <button type="button" className="pv-chip pv-chip--icon" onClick={() => setBuscando(true)} aria-label="Buscar no cardápio">
                    <PIcon name="search" size={18} />
                  </button>
                  <nav className="pv-chips" aria-label="Categorias do cardápio">
                    {chips.map((c) => (
                      <button key={c.id} type="button" className="pv-chip" data-group={c.id} aria-current={active === c.id ? 'true' : undefined} onClick={() => irPara(c.id)}>
                        {c.nome}
                      </button>
                    ))}
                  </nav>
                </>
              )}
            </div>
          </div>

          <p className="sr-only" role="status" aria-live="polite">
            {search.trim() ? `${filtered.length} produtos encontrados` : anuncio}
          </p>

          {!search.trim() ? <FaixaProdutos id="p-again" titulo="Pedir de novo" produtos={deNovo} itemOf={itemOf} onOpen={onOpen} onQuickAdd={onQuickAdd} /> : null}

          {search.trim() && filtered.length === 0 ? (
            <EmptyState
              icon="search"
              title="Nada encontrado"
              action={
                <button type="button" className="p-btn p-btn--ghost" onClick={() => setSearch('')}>
                  Limpar a busca
                </button>
              }
            >
              Tente outra palavra.
            </EmptyState>
          ) : null}

          {groups.map(([name, list]) => (
            <section key={name} className="pv-group" id={idDoGrupo(name)} aria-labelledby={`${idDoGrupo(name)}-t`}>
              <h2 className="pv-h2" id={`${idDoGrupo(name)}-t`}>
                {name}
              </h2>
              <ul className="pv-items">
                {list.map((p) => (
                  <MenuItem key={p.id} produto={p} inCart={itemOf.get(p.id)?.qty ?? 0} onOpen={onOpen} onQuickAdd={onQuickAdd} />
                ))}
              </ul>
            </section>
          ))}

          {!search.trim() && mais.length ? (
            <FaixaProdutos id={ID_MAIS} titulo={revende ? 'Mais pedidos por revendedores' : 'Mais pedidos'} produtos={mais} itemOf={itemOf} onOpen={onOpen} onQuickAdd={onQuickAdd} />
          ) : null}

          {updated ? <p className="p-muted p-small pv-stamp">Cardápio atualizado em {formatDateTime(updated)}. A loja confere preço e disponibilidade ao receber o pedido.</p> : null}
        </>
      ) : null}

      {open ? (
        <ProductSheet key={open.id} produto={open} inCart={openItem?.qty ?? 0} note={openItem?.obs ?? ''} accepting={d.aceitaPedidos} onClose={() => setOpen(null)} onSave={save} />
      ) : null}

      <CartBar count={unidades} total={total} pulo={pulo} to={path('carrinho')} taxaKm={d.entregaModo === 'km' ? d.entregaKm : null} />
    </div>
  );
}

/** Barra do carrinho: sobe quando entra o primeiro item e dá um pulo a cada item novo. */
export function CartBar({ count, total, pulo = 0, to, taxaKm = null }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !pulo) return;
    el.classList.remove('pv-cartbar--bump');
    void el.offsetWidth;
    el.classList.add('pv-cartbar--bump');
  }, [pulo]);
  return (
    <div className={`pv-cartbar${count > 0 ? ' pv-cartbar--on' : ''}`} ref={ref} aria-hidden={count > 0 ? undefined : 'true'}>
      <Link className="pv-cartbar__btn" to={to} tabIndex={count > 0 ? undefined : -1}>
        <span className="pv-cartbar__count">{count}</span>
        <span className="pv-cartbar__label">
          Ver carrinho
          {taxaKm ? <small>Entrega por distância{taxaKm.maxKm ? ` · até ${kmTexto(taxaKm.maxKm)}` : ''}</small> : null}
        </span>
        <strong className="pv-cartbar__total">{brl(total)}</strong>
        <span className="sr-only">
          , {count} {count === 1 ? 'item' : 'itens'}
        </span>
      </Link>
    </div>
  );
}
