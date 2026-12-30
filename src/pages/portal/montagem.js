/* Produto montável (tamanho, sabores, adicionais): as contas da tela. A regra é a mesma do PDV e da API, que refaz tudo ao receber o pedido:
   as primeiras unidades de cada etapa saem grátis, na ordem em que foram escolhidas; depois vale o preço extra da etapa ou o da opção, e a opção pode
   ter um preço para cada tamanho (`precoPor`: vale o da primeira escolha que tiver preço próprio nela).
   `escolhas`: [{ id: opcaoId, n: quantidade }], na ordem do toque. */

const opcoesPorId = (montagem) => new Map(montagem.grupos.flatMap((grupo) => grupo.opcoes.map((opcao) => [opcao.id, { grupo, opcao }])));

const centavos = (valor) => Math.round(valor * 100) / 100;

/** O preço da opção com o que já está escolhido (a borda da pizza grande custa mais que a da pequena). */
export function precoDaOpcao(montagem, opcao, escolhas) {
  if (!opcao.precoPor) return opcao.preco;
  const porId = opcoesPorId(montagem);
  for (const e of escolhas) {
    const preco = opcao.precoPor[porId.get(e.id)?.opcao.produtoId];
    if (preco !== undefined) return preco;
  }
  return opcao.preco;
}

export const unidadesDoGrupo = (grupo, escolhas) => escolhas.reduce((n, e) => n + (grupo.opcoes.some((o) => o.id === e.id) ? e.n : 0), 0);

/**
 * O preço de uma unidade montada, quanto cada opção marcada somou (`custos`) e a primeira pendência.
 * `falta`: a etapa em que ainda falta escolher; `invalida`: escolha que não existe mais, acabou ou passou do limite (a loja mudou o cadastro).
 */
export function calcularMontagem(produto, escolhas = []) {
  const { montagem } = produto;
  const porId = opcoesPorId(montagem);
  const invalida = escolhas.some((e) => !porId.get(e.id)?.opcao.disponivel || e.n > (porId.get(e.id).opcao.max ?? Infinity));
  let preco = produto.precoBase;
  let falta = null;
  let excesso = false;
  const custos = new Map();
  for (const grupo of montagem.grupos) {
    let gratis = grupo.gratis;
    let unidades = 0;
    for (const e of escolhas) {
      const achada = porId.get(e.id);
      if (achada?.grupo !== grupo) continue;
      const livre = Math.min(gratis, e.n);
      gratis -= livre;
      unidades += e.n;
      const custo = (e.n - livre) * (grupo.gratis > 0 && grupo.precoExtra !== null ? grupo.precoExtra : precoDaOpcao(montagem, achada.opcao, escolhas));
      custos.set(e.id, custo);
      preco += custo;
    }
    if (unidades < grupo.minimo) falta ??= grupo;
    if (grupo.maximo !== null && unidades > grupo.maximo) excesso = true;
  }
  return { preco: centavos(preco), custos, falta, invalida: invalida || excesso, ok: !falta && !invalida && !excesso };
}

/** Muda a quantidade de uma opção. Na etapa de uma escolha só, tocar em outra troca (no mesmo lugar da ordem, que decide o preço). */
export function mudarEscolha(grupo, escolhas, opcao, n) {
  const existe = escolhas.some((e) => e.id === opcao.id);
  if (n <= 0) return escolhas.filter((e) => e.id !== opcao.id);
  if (existe) return escolhas.map((e) => (e.id === opcao.id ? { ...e, n } : e));
  const anterior = grupo.maximo === 1 ? escolhas.findIndex((e) => grupo.opcoes.some((o) => o.id === e.id)) : -1;
  return anterior >= 0 ? escolhas.map((e, i) => (i === anterior ? { id: opcao.id, n } : e)) : [...escolhas, { id: opcao.id, n }];
}

/** Cabe mais uma unidade desta opção? */
export function cabeMais(grupo, escolhas, opcao) {
  const n = escolhas.find((e) => e.id === opcao.id)?.n ?? 0;
  return opcao.disponivel && n < (opcao.max ?? Infinity) && (grupo.maximo === null || unidadesDoGrupo(grupo, escolhas) < grupo.maximo);
}

/** A regra da etapa em uma frase: "Escolha 1", "Escolha até 5. As 2 primeiras são grátis". */
export function regraDaEtapa(grupo, brl) {
  const { minimo, maximo, gratis, precoExtra } = grupo;
  const quanto =
    minimo > 0
      ? maximo === minimo
        ? `Escolha ${minimo}`
        : maximo === null
          ? `Escolha pelo menos ${minimo}`
          : `Escolha de ${minimo} a ${maximo}`
      : maximo === null
        ? 'Escolha quantos quiser'
        : `Escolha até ${maximo}`;
  if (gratis <= 0) return quanto;
  if (maximo !== null && gratis >= maximo) return `${quanto}, sem custo`;
  const livres = gratis === 1 ? 'O primeiro é grátis' : `Os ${gratis} primeiros são grátis`;
  return `${quanto}. ${livres}${precoExtra !== null && precoExtra > 0 ? `; depois, ${brl(precoExtra)} cada` : ''}`;
}

/** O menor preço possível do produto pronto: a base mais o mais barato de cada etapa obrigatória. */
function precoMinimo(produto) {
  return centavos(
    produto.montagem.grupos.reduce((total, grupo) => {
      let pagos = Math.max(0, grupo.minimo - grupo.gratis);
      if (pagos === 0) return total;
      if (grupo.gratis > 0 && grupo.precoExtra !== null) return total + pagos * grupo.precoExtra;
      const opcoes = grupo.opcoes.filter((o) => o.disponivel);
      const baratas = (opcoes.length ? opcoes : grupo.opcoes)
        .map((o) => ({ preco: Math.min(o.preco, ...Object.values(o.precoPor ?? {})), max: o.max ?? Infinity }))
        .sort((a, b) => a.preco - b.preco);
      for (const o of baratas) {
        const n = Math.min(pagos, o.max);
        total += n * o.preco;
        pagos -= n;
      }
      return total;
    }, produto.precoBase)
  );
}

/** O produto do catálogo pronto para a tela: no montável, `preco` passa a ser o "a partir de" e o da loja fica em `precoBase`. */
export function prepararProduto(produto) {
  if (!produto.montagem) return produto;
  const base = { ...produto, precoBase: produto.preco ?? 0 };
  const cobra = produto.montagem.grupos.some((g) => (g.precoExtra ?? 0) > 0 || g.opcoes.some((o) => o.preco > 0 || Object.values(o.precoPor ?? {}).some((p) => p > 0)));
  return { ...base, preco: precoMinimo(base), precoVaria: cobra };
}

/** Os nomes das escolhas para o carrinho: "500 ml, 2x Granola". */
export function textoDasEscolhas(montagem, escolhas) {
  const porId = opcoesPorId(montagem);
  return montagem.grupos
    .flatMap((grupo) => escolhas.filter((e) => porId.get(e.id)?.grupo === grupo))
    .map((e) => `${e.n > 1 ? `${e.n}x ` : ''}${porId.get(e.id).opcao.nome}`)
    .join(', ');
}

/** A linha do carrinho pode ir para a loja? E quanto custa uma unidade dela. */
export function conferirLinha(produto, item) {
  if (!produto?.disponivel) return { ok: false, preco: 0, motivo: 'indisponivel' };
  if (!produto.montagem) return item.escolhas ? { ok: false, preco: 0, motivo: 'indisponivel' } : { ok: true, preco: produto.preco };
  const conta = calcularMontagem(produto, item.escolhas ?? []);
  return conta.ok ? { ok: true, preco: conta.preco } : { ok: false, preco: 0, motivo: 'escolher' };
}

/** Os itens de um pedido antigo como linhas do carrinho: a parte grátis e a paga da mesma opção voltam a ser uma escolha só. */
export function escolhasDoPedido(item) {
  const escolhas = new Map();
  for (const e of item.escolhas ?? []) escolhas.set(e.opcaoId, (escolhas.get(e.opcaoId) ?? 0) + e.quantidade);
  return [...escolhas].map(([id, n]) => ({ id, n }));
}

/** As escolhas gravadas no pedido, com os nomes daquele momento: "500 ml, 2x Granola". */
export function textoDoPedido(item) {
  const nomes = new Map((item.escolhas ?? []).map((e) => [e.opcaoId, e.nome]));
  return escolhasDoPedido(item)
    .map((e) => `${e.n > 1 ? `${e.n}x ` : ''}${nomes.get(e.id)}`)
    .join(', ');
}
