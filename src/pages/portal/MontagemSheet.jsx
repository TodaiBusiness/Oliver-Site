import { useId, useState } from 'react';
import { Notice, PIcon, menosMovimento } from './ui.jsx';
import { brl } from './format.js';
import { OBS_ITEM_MAX } from './cartStorage.js';
import { Folha, Galeria } from './folha.jsx';
import { cabeMais, calcularMontagem, mudarEscolha, precoDaOpcao, regraDaEtapa, unidadesDoGrupo } from './montagem.js';

/** Uma opção: a linha inteira marca; a que aceita repetir ganha o − e o +. */
function Opcao({ grupo, opcao, montagem, escolhas, custo, onMudar, base }) {
  const n = escolhas.find((e) => e.id === opcao.id)?.n ?? 0;
  const unica = grupo.maximo === 1;
  const repete = !unica && opcao.max !== 1;
  const mais = cabeMais(grupo, escolhas, opcao);
  const usadas = unidadesDoGrupo(grupo, escolhas);
  const preco = grupo.gratis > 0 && grupo.precoExtra !== null ? grupo.precoExtra : precoDaOpcao(montagem, opcao, escolhas);
  /* A marcada mostra o que ela somou; a outra, o que somaria agora (nada, enquanto houver grátis na etapa). */
  const valor = n > 0 ? custo : usadas < grupo.gratis ? 0 : preco;
  const texto = !opcao.disponivel ? 'Esgotado' : valor > 0 ? `${base > 0 || !grupo.minimo ? '+ ' : ''}${brl(valor)}` : grupo.gratis > 0 ? 'Grátis' : '';
  const id = `pv-op-${opcao.id}`;
  const travada = !opcao.disponivel || (n === 0 && !mais && !unica);
  const tocar = () => onMudar(opcao, n > 0 ? (unica && grupo.minimo > 0 ? n : 0) : 1);
  return (
    <li className={`pv-op${n > 0 ? ' pv-op--on' : ''}${travada && n === 0 ? ' pv-op--off' : ''}`}>
      <label className="pv-op__linha" htmlFor={id}>
        <input id={id} className={unica ? 'pv-radio' : 'pv-check'} type={unica && grupo.minimo > 0 ? 'radio' : 'checkbox'} name={`pv-et-${grupo.id}`} checked={n > 0} disabled={travada && n === 0} onChange={tocar} />
        <span className="pv-op__nome">{opcao.nome}</span>
        <span className="pv-op__preco">{texto}</span>
      </label>
      {repete && n > 0 ? (
        <div className="pv-op__qtd" role="group" aria-label={`Quantidade de ${opcao.nome}`}>
          <button type="button" className="p-stepper__btn" onClick={() => onMudar(opcao, n - 1)} aria-label={n === 1 ? `Tirar ${opcao.nome}` : `Menos ${opcao.nome}`}>
            <PIcon name="minus" size={18} />
          </button>
          <span aria-live="polite">{n}</span>
          <button type="button" className="p-stepper__btn" onClick={() => onMudar(opcao, n + 1)} disabled={!mais} aria-label={`Mais ${opcao.nome}`}>
            <PIcon name="plus" size={18} />
          </button>
        </div>
      ) : null}
    </li>
  );
}

const idDaEtapa = (grupo) => `pv-et-${grupo.id}`;

/**
 * Janela do produto que o cliente monta: as etapas na ordem da loja, o preço que acompanha cada toque e o botão sempre à vista. Falta alguma etapa
 * obrigatória? O botão diz qual e leva até ela. `item`: a linha do carrinho que está sendo mudada.
 */
export default function MontagemSheet({ produto, item = null, onClose, onSave, accepting, favorito, onFavorito, juntos = null }) {
  const { montagem } = produto;
  const tituloId = useId();
  /* Só entra o que ainda existe: a loja pode ter tirado uma opção desde que o item foi para o carrinho. */
  const [escolhas, setEscolhas] = useState(() =>
    (item?.escolhas ?? []).filter((e) => montagem.grupos.some((g) => g.opcoes.some((o) => o.id === e.id && o.disponivel && e.n <= (o.max ?? Infinity))))
  );
  const [qtd, setQtd] = useState(item?.qty ?? 1);
  const [obs, setObs] = useState(item?.obs ?? '');
  const [cobrar, setCobrar] = useState(false);
  const conta = calcularMontagem(produto, escolhas);
  const off = !produto.disponivel;

  const irParaFalta = () => {
    setCobrar(true);
    const etapa = document.getElementById(idDaEtapa(conta.falta));
    etapa?.scrollIntoView({ block: 'start', behavior: menosMovimento() ? 'auto' : 'smooth' });
    etapa?.focus({ preventScroll: true });
  };

  const rotulo = off ? 'Esgotado agora' : conta.falta ? `Escolha: ${conta.falta.nome.toLowerCase()}` : conta.invalida ? 'Confira as escolhas' : item ? 'Salvar mudanças' : 'Adicionar ao carrinho';

  return (
    <Folha
      titleId={tituloId}
      className=" p-sheet__in--montar"
      barra={produto.nome}
      onClose={onClose}
      foto={<Galeria nome={produto.nome} fotos={[produto.imagemUrl, ...(produto.fotosUrls ?? [])]} />}
      foot={
        <>
          {off || conta.preco === 0 ? null : (
            <p className="pv-sheet__total" aria-live="polite">
              <span>Total</span>
              <strong>{brl(conta.preco * qtd)}</strong>
            </p>
          )}
          <button
            type="button"
            className="p-btn p-btn--primary p-btn--lg p-btn--block"
            disabled={off || (conta.invalida && !conta.falta)}
            onClick={(e) => (conta.falta ? irParaFalta() : onSave({ id: produto.id, qty: qtd, escolhas, obs }, e.currentTarget))}
          >
            {rotulo}
          </button>
        </>
      }
    >
      <div className="pv-sheet__head">
        <p className="p-sheet__price">
          {produto.precoVaria ? <span className="p-muted">a partir de </span> : null}
          <strong>{brl(produto.preco)}</strong>
        </p>
        {onFavorito ? (
          <button type="button" className={`pv-fav${favorito ? ' pv-fav--on' : ''}`} onClick={() => onFavorito(produto.id)} aria-pressed={favorito} aria-label={favorito ? `Tirar ${produto.nome} dos favoritos` : `Guardar ${produto.nome} nos favoritos`}>
            <PIcon name="heart" size={22} />
          </button>
        ) : null}
      </div>
      {produto.descricao ? <p className="p-sheet__desc">{produto.descricao}</p> : null}
      {off ? <Notice tone="warn">Este produto está esgotado agora.</Notice> : null}
      {off
        ? null
        : montagem.grupos.map((grupo) => {
            const unidades = unidadesDoGrupo(grupo, escolhas);
            const pendente = unidades < grupo.minimo;
            return (
              <section key={grupo.id} id={idDaEtapa(grupo)} className={`pv-etapa${cobrar && pendente ? ' pv-etapa--falta' : ''}`} aria-labelledby={`${idDaEtapa(grupo)}-t`} tabIndex={-1}>
                <header className="pv-etapa__topo">
                  <div>
                    <h3 className="pv-etapa__nome" id={`${idDaEtapa(grupo)}-t`}>
                      {grupo.nome}
                    </h3>
                    <p className="p-muted p-small">
                      {grupo.descricao ? `${grupo.descricao} ` : ''}
                      {regraDaEtapa(grupo, brl)}
                    </p>
                  </div>
                  {pendente ? <span className="pv-etapa__selo">Obrigatório</span> : unidades > 0 ? <span className="pv-etapa__selo pv-etapa__selo--ok">{grupo.maximo === 1 ? 'Escolhido' : grupo.maximo === null ? unidades : `${unidades} de ${grupo.maximo}`}</span> : null}
                </header>
                <ul className="pv-ops">
                  {grupo.opcoes.map((opcao) => (
                    <Opcao key={opcao.id} grupo={grupo} opcao={opcao} montagem={montagem} escolhas={escolhas} custo={conta.custos.get(opcao.id) ?? 0} base={produto.precoBase} onMudar={(o, n) => setEscolhas((atuais) => mudarEscolha(grupo, atuais, o, n))} />
                  ))}
                </ul>
              </section>
            );
          })}
      {off ? null : (
        <>
          <div className="p-sheet__qty">
            <span className="p-sheet__label">Quantidade</span>
            <div className="p-stepper p-stepper--big" role="group" aria-label={`Quantidade de ${produto.nome}`}>
              <button type="button" className="p-stepper__btn" onClick={() => setQtd((n) => Math.max(1, n - 1))} disabled={qtd <= 1} aria-label={`Diminuir ${produto.nome}`}>
                <PIcon name="minus" size={24} />
              </button>
              <span className="p-stepper__input pv-qtd" aria-live="polite">
                {qtd}
              </span>
              <button type="button" className="p-stepper__btn" onClick={() => setQtd((n) => Math.min(999, n + 1))} aria-label={`Aumentar ${produto.nome}`}>
                <PIcon name="plus" size={24} />
              </button>
            </div>
          </div>
          <label className="p-sheet__obs">
            <span className="p-sheet__label">
              Observação <span className="p-muted">(opcional)</span>
            </span>
            <textarea className="p-input p-textarea" rows={2} maxLength={OBS_ITEM_MAX} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: sem cebola, adicionais à parte" />
            <span className="p-muted p-small">
              {obs.length} de {OBS_ITEM_MAX}
            </span>
          </label>
          {!accepting ? <p className="p-muted p-small">A loja não está recebendo pedidos agora, mas você pode montar o carrinho.</p> : null}
        </>
      )}
      {juntos}
    </Folha>
  );
}
