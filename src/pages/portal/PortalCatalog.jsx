import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePortal } from './PortalContext.jsx';
import { EmptyState, Notice, PIcon, ProductPhoto, Spinner, voarAteCarrinho } from './ui.jsx';
import {
  brl,
  buscarProdutos,
  formatDateTime,
  fraseDoStatus,
  kmTexto,
  mascaraTelefone,
  observacaoComPreparo,
  observacaoPorValor,
  parseQtd,
  pesoPorValor,
  pesosRapidos,
  pesoTexto,
  preparoDaObservacao,
  produtosMaisVendidos,
  produtosParaPedirDeNovo,
  qty,
  snapQty,
  statusDaLoja,
  telefoneValido,
  vendidoPorPeso,
} from './format.js';
import { Folha, Galeria } from './folha.jsx';
import MontagemSheet from './MontagemSheet.jsx';
import LeveTambem from './LeveTambem.jsx';
import { amostraDe } from './cores.js';
import { levarComProduto } from './relacionados.js';
import { conferirLinha } from './montagem.js';
import { alternarFavorito, lerFavoritos, produtosFavoritos } from './favoritos.js';
import { OBS_ITEM_MAX } from './cartStorage.js';
import {
  atributosDaGrade,
  escolhaInicial,
  escolher,
  fotoDaEscolha,
  fotoDoValor,
  gradesPorProduto,
  juntarVariacoes,
  produtoDaEscolha,
  resumoDaGrade,
  valorDisponivel,
} from './variacoes.js';

const norm = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Miniatura (carrinho): a foto do produto; sem foto, nada (a linha fica só com o texto). */
export function ProductImage({ produto }) {
  const [failed, setFailed] = useState(false);
  if (!produto.imagemUrl || failed) return null;
  return <img className="p-thumb" src={produto.imagemUrl} alt="" width="64" height="64" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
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

/** Abertura da página: logo e nome da loja, se está aberta e o essencial (entrega, retirada, mínimo) em frases curtas. */
export function StoreHero({ loja, children }) {
  const [logoFailed, setLogoFailed] = useState(false);
  const [capaFailed, setCapaFailed] = useState(false);
  const capa = loja.pagina?.capa;
  const status = statusDaLoja(loja);
  const nome = loja.nomePublico ?? 'Loja';
  const fatos = [];
  if (loja.aceitaPedidos) {
    if (loja.entrega) {
      if (loja.entregaModo === 'km' && loja.entregaKm) {
        fatos.push(['bike', `Entrega a partir de ${brl(loja.entregaKm.base)}${loja.entregaKm.maxKm ? `, até ${kmTexto(loja.entregaKm.maxKm)}` : ''}`]);
      } else fatos.push(['bike', loja.taxaEntrega > 0 ? `Entrega por ${brl(loja.taxaEntrega)}` : 'Entrega grátis']);
    }
    if (loja.retirada) fatos.push(['bag', 'Retirada na loja']);
    if (loja.pedidoMinimo > 0) fatos.push(['receipt', `Pedido mínimo de ${brl(loja.pedidoMinimo)}`]);
  }
  return (
    <section className="pv-hero" aria-labelledby="pv-hero-t">
      {capa && !capaFailed ? <img className="pv-hero__capa" src={capa} alt="" width="1200" height="400" fetchPriority="high" onError={() => setCapaFailed(true)} /> : null}
      <div className="pv-hero__top">
        {loja.logoUrl && !logoFailed ? (
          <img className="pv-hero__logo" src={loja.logoUrl} alt="" width="64" height="64" onError={() => setLogoFailed(true)} />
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
            <p className={`pv-live${status.aberto ? ' pv-live--on' : ''}`}>
              <i aria-hidden="true" />
              {fraseDoStatus(status)}
            </p>
          ) : null}
        </div>
      </div>
      {loja.mensagemAviso ? <p className="pv-hero__msg">{loja.mensagemAviso}</p> : null}
      {fatos.length ? (
        <ul className="pv-hero__facts" aria-label="Como a loja atende">
          {fatos.map(([icone, texto]) => (
            <li key={texto}>
              <PIcon name={icone} size={18} />
              {texto}
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </section>
  );
}

/** Banners da loja. `aoTocar(categoria)` devolve a ação do banner, ou nada quando a categoria não está na página: aí ele é só imagem. */
export function Banners({ banners, aoTocar = () => null }) {
  const [falhas, setFalhas] = useState([]);
  const lista = (banners ?? []).filter((b) => !falhas.includes(b.imagem));
  if (!lista.length) return null;
  return (
    <ul className="pv-banners" aria-label="Destaques da loja">
      {lista.map((b, i) => {
        const acao = b.categoria ? aoTocar(b.categoria) : null;
        const alt = b.texto ?? (acao ? `Ver ${b.categoria}` : 'Destaque da loja');
        const imagem = <img src={b.imagem} alt={alt} width="1200" height="600" loading={i ? 'lazy' : undefined} onError={() => setFalhas((f) => [...f, b.imagem])} />;
        return (
          <li key={`${b.imagem}-${i}`}>
            {acao ? (
              <button type="button" onClick={acao}>
                {imagem}
              </button>
            ) : (
              imagem
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------- item da lista */

/* memo: marcar a categoria na barra ou mexer em um item não redesenha os outros (a rolagem fica leve). */
const MenuItem = memo(function MenuItem({ produto, inCart, onOpen, onQuickAdd, semPreco }) {
  const step = produto.multiplo || 1;
  const off = !produto.disponivel;
  const peso = vendidoPorPeso(produto.unidade);
  const quanto = (n) => (peso ? pesoTexto(n) : qty(n));
  // Sem estoque, mas atacado e revenda podem pedir (opção do PDV): a API manda disponível e "sob encomenda".
  const sobEncomenda = !off && produto.sobEncomenda === true;
  const unidade = produto.unidade && produto.unidade !== 'un' ? produto.unidade : null;
  /* Grade de variações: um item só, e o + abre a escolha de cor, tamanho etc. */
  const opcoes = produto.opcoes ? resumoDaGrade(produto.atributos) : '';
  const abre = produto.opcoes || produto.montagem;
  const temNota = opcoes || off || sobEncomenda || inCart > 0 || produto.economia || step !== 1;
  return (
    <li className={`pv-item${off ? ' pv-item--off' : ''}`}>
      <button
        type="button"
        className="pv-item__open"
        onClick={() => onOpen(produto)}
        aria-label={`${produto.nome}${semPreco ? '' : `, ${produto.precoVaria ? 'a partir de ' : ''}${brl(produto.preco)} por ${produto.unidade}`}${opcoes ? `, ${opcoes}` : ''}${off ? ', indisponível' : sobEncomenda ? ', sob encomenda' : ''}${inCart > 0 ? `, ${quanto(inCart)} no carrinho` : ''}. Ver detalhes`}
      >
        <span className="pv-item__body">
          <span className="pv-item__line">
            <span className="pv-item__name">{produto.nome}</span>
            {semPreco ? null : (
              <span className="pv-item__price">
                {produto.precoVaria ? <span className="pv-item__unit">a partir de </span> : null}
                {brl(produto.preco)}
                {unidade ? <span className="pv-item__unit"> /{unidade}</span> : null}
              </span>
            )}
          </span>
          {produto.descricao ? <span className="pv-item__desc">{produto.descricao}</span> : null}
          {temNota ? (
            <span className="pv-item__notes">
              {opcoes ? <span>{opcoes}</span> : null}
              {off ? <span className="pv-item__off">Esgotado agora</span> : null}
              {sobEncomenda ? <span className="pv-item__encomenda">Sob encomenda</span> : null}
              {inCart > 0 ? <span className="pv-item__in">{quanto(inCart)} no carrinho</span> : null}
              {produto.economia ? <span className="p-save">{brl(produto.economia)} a menos que no varejo</span> : null}
              {step !== 1 ? <span>{peso ? 'Vendido por peso' : `Vendido de ${qty(step)} em ${qty(step)}`}</span> : null}
            </span>
          ) : null}
        </span>
        <ProductPhoto produto={produto} />
      </button>
      {!off && !semPreco ? (
        <button
          type="button"
          className="pv-add"
          onClick={(e) => (abre ? onOpen(produto) : onQuickAdd(produto, e.currentTarget))}
          aria-label={abre ? `Escolher ${produto.nome}` : inCart > 0 ? `Mais ${quanto(step)} de ${produto.nome} (tem ${quanto(inCart)} no carrinho)` : `Adicionar ${produto.nome} ao carrinho`}
        >
          <PIcon name="plus" size={20} />
        </button>
      ) : null}
    </li>
  );
});

/** "Quero gastar R$ 30": vira o peso que cabe no valor. */
function PorValor({ produto, step, onPick }) {
  const [text, setText] = useState('');
  const valor = parseQtd(text, 0.01);
  const peso = pesoPorValor(valor, produto.preco, step);
  const invalido = text.trim() !== '' && peso === 0;
  const aplicar = () => peso > 0 && onPick(peso, valor);
  return (
    <div className="pv-porvalor">
      <label className="pv-porvalor__campo">
        <span>Ou diga quanto quer gastar</span>
        <span className="pv-porvalor__caixa">
          <span aria-hidden="true">R$</span>
          <input
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, '').slice(0, 9))}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), aplicar())}
            placeholder="30,00"
            aria-describedby="pv-porvalor-dica"
          />
        </span>
      </label>
      <button type="button" className="p-btn p-btn--ghost" onClick={aplicar} disabled={peso === 0}>
        Usar valor
      </button>
      <p className="p-muted p-small" id="pv-porvalor-dica" role="status">
        {invalido ? `O mínimo é ${pesoTexto(step)}, ${brl(produto.preco * step)}.` : peso > 0 ? `Dá cerca de ${pesoTexto(peso)}.` : ''}
      </p>
    </div>
  );
}

/** Um atributo da grade (cor, tamanho...) como botões. O esgotado continua tocável: o cliente vê que existe e troca o outro atributo. */
function Atributo({ atributo, opcoes, escolha, onEscolher }) {
  const id = `pv-var-${norm(atributo.nome).replace(/\W+/g, '-')}`;
  return (
    <div className="pv-var" role="group" aria-labelledby={id}>
      <span className="p-sheet__label" id={id}>
        {atributo.nome}
      </span>
      <div className="pv-pesos">
        {atributo.valores.map((valor) => {
          const tem = valorDisponivel(opcoes, escolha, atributo.nome, valor);
          const amostra = amostraDe(atributo.nome, valor, () => fotoDoValor(opcoes, atributo.nome, valor));
          return (
            <button
              key={valor}
              type="button"
              className={`pv-peso${tem ? '' : ' pv-peso--off'}`}
              aria-pressed={escolha[atributo.nome] === valor}
              aria-label={tem ? undefined : `${valor}, esgotado`}
              onClick={() => onEscolher(atributo.nome, valor)}
            >
              {amostra ? (
                <span className="pv-amostra" style={amostra.cor ? { background: amostra.cor } : undefined} aria-hidden="true">
                  {amostra.foto ? <img src={amostra.foto} alt="" loading="lazy" /> : null}
                </span>
              ) : null}
              {valor}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Janela do produto: foto grande, descrição, quantidade e observação do item. Produto de grade abre com a escolha dos atributos; a quantidade e o botão
 * valem para a combinação montada, que é o produto de verdade.
 */
function ProductSheet({ item, opcoes, itemOf, onClose, onSave, accepting, favoritos, onFavorito, juntos = null }) {
  const tituloId = useId();
  const atributos = useMemo(() => (opcoes ? atributosDaGrade(opcoes) : []), [opcoes]);
  const [escolha, setEscolha] = useState(() => (opcoes ? escolhaInicial(atributos, item.opcoes ? item.escolhido : item) : {}));
  const escolhido = opcoes ? produtoDaEscolha(opcoes, atributos, escolha) : item;
  const falta = escolhido ? null : atributos.find((a) => !escolha[a.nome]);
  const produto = opcoes ? { ...(escolhido ?? item), imagemUrl: fotoDaEscolha(opcoes, atributos, escolha) } : item;
  const inCart = escolhido ? (itemOf.get(escolhido.id)?.qty ?? 0) : 0;
  const favorito = escolhido ? favoritos.includes(escolhido.id) : false;
  const step = produto.multiplo || 1;
  const [value, setValue] = useState(inCart > 0 ? inCart : step);
  const [obs, setObs] = useState((escolhido && itemOf.get(escolhido.id)?.obs) ?? '');
  const off = !produto.disponivel;
  /* Outra combinação: se já está no carrinho, mostra o que está lá; se não, recomeça do mínimo dela. */
  const trocar = (atributo, valor) => {
    const nova = escolher(opcoes, atributos, escolha, atributo, valor);
    setEscolha(nova);
    const novo = produtoDaEscolha(opcoes, atributos, nova);
    if (!novo || novo.id === escolhido?.id) return;
    const noCarrinho = itemOf.get(novo.id);
    setValue(noCarrinho?.qty ?? (novo.multiplo || 1));
    setObs(noCarrinho?.obs ?? '');
  };
  const peso = vendidoPorPeso(produto.unidade);
  const preparo = preparoDaObservacao(obs, produto.preparos);
  /* Mudou a quantidade à mão: o aviso "Quero R$ 30" deixa de valer e sai da observação. */
  const mudar = (n) => {
    setValue(n);
    setObs((o) => observacaoPorValor(o, null));
  };

  const total = produto.preco * value;
  const remover = inCart > 0 && value === 0;
  const label = falta ? `Escolha: ${falta.nome.toLowerCase()}` : off ? 'Esgotado agora' : remover ? 'Tirar do carrinho' : inCart > 0 ? 'Atualizar o carrinho' : 'Adicionar ao carrinho';

  return (
    <Folha
      titleId={tituloId}
      className={peso ? ' p-sheet__in--peso' : ''}
      onClose={onClose}
      foto={<Galeria key={produto.imagemUrl} nome={produto.nome} fotos={[produto.imagemUrl, ...(produto.fotosUrls ?? [])]} />}
      foot={
        <>
          {!off && !falta && !remover && value > 0 ? (
            <p className="pv-sheet__total">
              <span>{peso ? 'Total estimado' : 'Total'}</span>
              <strong>{brl(total)}</strong>
            </p>
          ) : null}
          <button
            type="button"
            className={`p-btn ${remover ? 'p-btn--ghost' : 'p-btn--primary'} p-btn--lg p-btn--block`}
            disabled={off || Boolean(falta) || (value === 0 && inCart === 0)}
            onClick={(e) => onSave(produto, value, obs, e.currentTarget)}
          >
            {label}
          </button>
        </>
      }
    >
      <div className="pv-sheet__head">
        <h2 className="p-sheet__title" id={tituloId}>
          {produto.nome}
        </h2>
        {escolhido ? (
          <button
            type="button"
            className={`pv-fav${favorito ? ' pv-fav--on' : ''}`}
            onClick={() => onFavorito(produto.id)}
            aria-pressed={favorito}
            aria-label={favorito ? `Tirar ${produto.nome} dos favoritos` : `Guardar ${produto.nome} nos favoritos`}
          >
            <PIcon name="heart" size={22} />
          </button>
        ) : null}
      </div>
      {produto.descricao ? <p className="p-sheet__desc">{produto.descricao}</p> : null}
      <p className="p-sheet__price">
        {falta && item.precoVaria ? <span className="p-muted">a partir de </span> : null}
        <strong>{brl(produto.preco)}</strong> <span className="p-muted">/ {produto.unidade}</span>
      </p>
      {produto.economia ? (
        <p className="p-save p-save--big">
          {value > 1 ? `Você economiza ${brl(produto.economia * value)} nesta quantidade em relação ao varejo.` : `Você paga ${brl(produto.economia)} a menos que no varejo.`}
        </p>
      ) : null}
      {step !== 1 || produto.caixaQtd ? (
        <p className="p-sheet__meta p-muted">
          {step !== 1 ? <span>{peso ? `A partir de ${pesoTexto(step)}` : `Vendido de ${qty(step)} em ${qty(step)}`}</span> : null}
          {produto.caixaQtd ? <span>Caixa com {qty(produto.caixaQtd)}</span> : null}
        </p>
      ) : null}
      {atributos.map((a) => (
        <Atributo key={a.nome} atributo={a} opcoes={opcoes} escolha={escolha} onEscolher={trocar} />
      ))}
      {off ? (
        <Notice tone="warn">{opcoes && opcoes.some((o) => o.disponivel) ? 'Esta combinação está esgotada agora. Veja outra opção acima.' : 'Este produto está esgotado agora.'}</Notice>
      ) : falta ? null : (
        <>
          {produto.sobEncomenda ? <Notice title="Sob encomenda">Está sem estoque agora, mas você pode pedir.</Notice> : null}
          <div className="p-sheet__qty">
            <span className="p-sheet__label">{peso ? 'Quanto você quer, em kg' : 'Quantidade'}</span>
            {peso ? (
              <div className="pv-pesos" role="group" aria-label="Pesos mais pedidos">
                {pesosRapidos(step).map((kg) => (
                  <button key={kg} type="button" className="pv-peso" aria-pressed={value === kg} onClick={() => mudar(kg)}>
                    {pesoTexto(kg)}
                  </button>
                ))}
              </div>
            ) : null}
            <Stepper produto={produto} value={value} onChange={mudar} big />
            {produto.caixaQtd && produto.caixaQtd !== step ? (
              <button type="button" className="p-btn p-btn--ghost p-btn--sm" onClick={() => mudar(snapQty(value + produto.caixaQtd, step))}>
                Mais 1 caixa ({qty(produto.caixaQtd)})
              </button>
            ) : null}
            {peso ? (
              <PorValor
                produto={produto}
                step={step}
                onPick={(kg, valor) => {
                  setValue(kg);
                  setObs((o) => observacaoPorValor(o, valor).slice(0, OBS_ITEM_MAX));
                }}
              />
            ) : null}
          </div>
          {peso && produto.preparos?.length ? (
            <div className="p-sheet__qty">
              <span className="p-sheet__label">
                Preparo <span className="p-muted">(opcional)</span>
              </span>
              <div className="pv-pesos" role="group" aria-label="Preparo">
                {produto.preparos.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="pv-peso"
                    aria-pressed={preparo === p}
                    onClick={() => setObs((o) => observacaoComPreparo(o, preparo === p ? null : p).slice(0, OBS_ITEM_MAX))}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <label className="p-sheet__obs">
            <span className="p-sheet__label">
              Observação <span className="p-muted">(opcional)</span>
            </span>
            <textarea className="p-input p-textarea" rows={2} maxLength={OBS_ITEM_MAX} value={obs} onChange={(e) => setObs(e.target.value)} placeholder={peso ? 'Ex.: em bifes finos, moída duas vezes, sem gordura' : 'Ex.: sem cebola, bem gelado, cortar em fatias'} />
            <span className="p-muted p-small">
              {obs.length} de {OBS_ITEM_MAX}
            </span>
          </label>
        </>
      )}
      {peso && !off ? <p className="p-muted p-small">Valor estimado: a loja pesa ao separar e o total pode mudar um pouco.</p> : null}
      {!accepting && !off ? <p className="p-muted p-small">A loja não está recebendo pedidos agora, mas você pode montar o carrinho.</p> : null}
      {juntos}
    </Folha>
  );
}

/** Seção de destaque ("Pedir de novo", "Mais pedidos"): a mesma lista do cardápio, com o + de um toque. */
function FaixaProdutos({ id, titulo, produtos, itemOf, onOpen, onQuickAdd }) {
  if (produtos.length === 0) return null;
  return (
    <section className="pv-extra" id={id} aria-labelledby={`${id}-t`}>
      <h2 className="pv-h2" id={`${id}-t`}>
        {titulo}
      </h2>
      <ul className="pv-items">
        {produtos.map((p) => (
          <MenuItem key={p.id} produto={p} inCart={itemOf.get(p.id)?.qty ?? 0} onOpen={onOpen} onQuickAdd={onQuickAdd} />
        ))}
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
            {enviando ? 'Abrindo…' : 'Ver os produtos com preços'}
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
/** Cardápio menor que isto cabe na tela: o campo de busca só ocuparia lugar. */
const PRODUTOS_PARA_BUSCAR = 8;

/* ===================================================================== cardápio */

export default function PortalCatalog() {
  const { loja, session, catalog, loadCatalog, cart, setQty, saveMontagem, setNote, path, api, signedIn, slug } = usePortal();
  const d = loja.data;
  const [pedidos, setPedidos] = useState([]);
  const [search, setSearch] = useState('');
  const [favoritos, setFavoritos] = useState(() => lerFavoritos(slug));
  const campoBusca = useRef(null);
  const [buscaVisivel, setBuscaVisivel] = useState(true);
  const [open, setOpen] = useState(null); // o item tocado: produto ou grade de variações
  const [sugerido, setSugerido] = useState(null); // aberto por cima, a partir do "Leve também": fechar volta à janela de baixo com as escolhas dela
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
  /* O produto montado pode estar em várias linhas do carrinho: no cardápio vale a soma. */
  const itemOf = useMemo(() => {
    const porId = new Map();
    for (const i of cart) porId.set(i.id, porId.has(i.id) ? { ...i, qty: i.qty + porId.get(i.id).qty } : i);
    return porId;
  }, [cart]);
  const deNovo = useMemo(() => produtosParaPedirDeNovo(pedidos, produtos), [pedidos, produtos]);
  const maisVarejo = useMemo(() => produtosMaisVendidos(produtos, 'maisVendido'), [produtos]);
  const maisRevenda = useMemo(() => produtosMaisVendidos(produtos, 'maisVendidoRevenda'), [produtos]);
  const revende = maisRevenda.length > 0;
  const mais = revende ? maisRevenda : maisVarejo;

  const filtered = useMemo(() => buscarProdutos(produtos, search), [produtos, search]);
  const preferidos = useMemo(() => produtosFavoritos(favoritos, produtos), [favoritos, produtos]);
  /* As combinações da mesma grade viram um item; "Pedir de novo", favoritos e mais pedidos seguem com a combinação exata. */
  const grades = useMemo(() => gradesPorProduto(produtos), [produtos]);
  const itens = useMemo(() => juntarVariacoes(filtered, grades), [filtered, grades]);
  const noCarrinho = (p) => (p.opcoes ? p.opcoes.reduce((n, o) => n + (itemOf.get(o.id)?.qty ?? 0), 0) : (itemOf.get(p.id)?.qty ?? 0));
  const temBusca = produtos.length >= PRODUTOS_PARA_BUSCAR;

  /* Grupos por categoria; dentro de cada um, os disponíveis primeiro. */
  const groups = useMemo(() => {
    const map = new Map();
    for (const p of itens) {
      const key = p.categoria || 'Outros';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    }
    /* Categorias na ordem do cardápio da loja (a primeira que aparece primeiro). */
    return [...map.entries()].map(([name, list]) => [name, [...list].sort((a, b) => Number(b.disponivel) - Number(a.disponivel))]);
  }, [itens]);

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

  const total = useMemo(() => {
    const porId = new Map(produtos.map((p) => [p.id, p]));
    return cart.reduce((soma, i) => soma + conferirLinha(porId.get(i.id), i).preco * i.qty, 0);
  }, [cart, produtos]);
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
    avisar(`${produto.nome} no carrinho (${vendidoPorPeso(produto.unidade) ? pesoTexto(next) : qty(next)}).`);
  };

  const fechar = () => (sugerido ? setSugerido(null) : setOpen(null));

  const save = (produto, value, obs, origem) => {
    const step = produto.multiplo || 1;
    const had = itemOf.get(produto.id)?.qty ?? 0;
    if (value > had) voarAteCarrinho(origem);
    setQty(produto.id, value, step);
    if (value > 0) setNote(produto.id, obs);
    fechar();
    avisar(value === 0 ? `${produto.nome} saiu do carrinho.` : `${produto.nome}: ${qty(value)} no carrinho.`);
  };

  const saveMontado = (montado, origem) => {
    voarAteCarrinho(origem);
    saveMontagem(montado);
    fechar();
    avisar(`${(sugerido ?? open).nome} no carrinho.`);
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

  const irParaCategoria = (categoria) => {
    const nome = groups.find(([name]) => name.localeCompare(categoria, 'pt-BR', { sensitivity: 'base' }) === 0)?.[0];
    return nome ? () => irPara(idDoGrupo(nome)) : null;
  };

  /* Campo de busca à vista: a lupa da barra seria a segunda na mesma tela. */
  useEffect(() => {
    const campo = campoBusca.current;
    if (!campo || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([e]) => setBuscaVisivel(e.isIntersecting), { rootMargin: '-60px 0px 0px 0px' });
    observer.observe(campo);
    return () => observer.disconnect();
  }, [temBusca]);

  /* A lupa da barra fixa leva de volta ao campo, no alto da página. */
  const irParaBusca = () => {
    campoBusca.current?.focus({ preventScroll: true });
    campoBusca.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  /* As sugestões ficam as mesmas enquanto a janela está aberta: a que acabou de entrar no carrinho mostra isso, em vez de sumir debaixo do dedo. */
  const juntos = useMemo(
    () => (open ? levarComProduto(open, { produtos, grades, noCarrinho: new Set(cart.map((i) => i.id)) }) : []),
    [open]
  );
  const janela = (item, extra) => {
    const props = { accepting: d.aceitaPedidos, onClose: fechar, onFavorito: (id) => setFavoritos(alternarFavorito(slug, id)), juntos: extra };
    return item.montagem ? (
      <MontagemSheet key={item.id} {...props} produto={item} onSave={saveMontado} favorito={favoritos.includes(item.id)} />
    ) : (
      <ProductSheet key={item.id} {...props} item={item} opcoes={item.opcoes ?? grades.get(item.id)} itemOf={itemOf} onSave={save} favoritos={favoritos} />
    );
  };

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
            Você pode olhar os produtos, mas o envio do pedido só funciona quando a loja voltar a aceitar.
          </Notice>
        ) : null}
      </div>

      {travado ? <Banners banners={d.pagina?.banners} /> : null}
      {travado ? <GuestGate /> : null}
      {carregando ? <Spinner label="Abrindo os produtos" /> : null}
      {catalog.status === 'error' && !catalog.data ? (
        <EmptyState
          icon="alert"
          title="Não foi possível carregar os produtos"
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
          {temBusca ? (
            <label className="pv-search pv-search--topo">
              <span className="sr-only">Buscar produtos</span>
              <PIcon name="search" size={18} />
              <input
                ref={campoBusca}
                className="pv-search__input"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="O que você procura?"
                autoComplete="off"
                enterKeyHint="search"
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearch('');
                  if (e.key === 'Enter') e.currentTarget.blur(); // fecha o teclado do celular e mostra o resultado
                }}
              />
              {search ? (
                <button type="button" className="pv-search__x" onClick={() => (setSearch(''), campoBusca.current?.focus())} aria-label="Limpar a busca">
                  <PIcon name="x" size={18} />
                </button>
              ) : null}
            </label>
          ) : null}
          <div className="pv-chipsbar">
            <div className="pv-chipsbar__in">
              {temBusca && !buscaVisivel ? (
                <button type="button" className="pv-chip pv-chip--icon" onClick={irParaBusca} aria-label="Buscar produtos">
                  <PIcon name="search" size={18} />
                </button>
              ) : null}
              <nav className="pv-chips" aria-label="Categorias">
                {chips.map((c) => (
                  <button key={c.id} type="button" className="pv-chip" data-group={c.id} aria-current={active === c.id ? 'true' : undefined} onClick={() => irPara(c.id)}>
                    {c.nome}
                  </button>
                ))}
              </nav>
            </div>
          </div>

          <p className="sr-only" role="status" aria-live="polite">
            {search.trim() ? `${itens.length} ${itens.length === 1 ? 'produto encontrado' : 'produtos encontrados'}` : anuncio}
          </p>

          {!search.trim() ? <Banners banners={d.pagina?.banners} aoTocar={irParaCategoria} /> : null}
          {!search.trim() ? <FaixaProdutos id="p-again" titulo="Pedir de novo" produtos={deNovo} itemOf={itemOf} onOpen={onOpen} onQuickAdd={onQuickAdd} /> : null}
          {!search.trim() ? <FaixaProdutos id="p-favoritos" titulo="Seus favoritos" produtos={preferidos} itemOf={itemOf} onOpen={onOpen} onQuickAdd={onQuickAdd} /> : null}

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
                  <MenuItem key={p.id} produto={p} inCart={noCarrinho(p)} onOpen={onOpen} onQuickAdd={onQuickAdd} />
                ))}
              </ul>
            </section>
          ))}

          {!search.trim() && mais.length ? (
            <FaixaProdutos id={ID_MAIS} titulo={revende ? 'Mais pedidos por revendedores' : 'Mais pedidos'} produtos={mais} itemOf={itemOf} onOpen={onOpen} onQuickAdd={onQuickAdd} />
          ) : null}

          {updated ? <p className="p-muted p-small pv-stamp">Atualizado em {formatDateTime(updated)}. A loja confere preço e disponibilidade ao receber o pedido.</p> : null}
        </>
      ) : null}

      {open ? janela(open, <LeveTambem id="pv-leve-t" produtos={juntos} quantos={noCarrinho} onAdd={(p, origem) => (p.opcoes || p.montagem ? setSugerido(p) : quickAdd(p, origem))} />) : null}
      {sugerido ? janela(sugerido, null) : null}

      <CartBar count={unidades} total={total} pulo={pulo} to={path('carrinho')} taxaKm={d.entregaModo === 'km' ? d.entregaKm : null} />
    </div>
  );
}

/** Barra do carrinho: sobe quando entra o primeiro item e dá um pulo a cada item novo (resposta ao toque). */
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
          {taxaKm ? <small>{taxaKm.maxKm ? `Entrega até ${kmTexto(taxaKm.maxKm)}` : 'Taxa de entrega pela distância'}</small> : null}
        </span>
        <strong className="pv-cartbar__total">{brl(total)}</strong>
        <span className="sr-only">
          , {count} {count === 1 ? 'item' : 'itens'}
        </span>
      </Link>
    </div>
  );
}
