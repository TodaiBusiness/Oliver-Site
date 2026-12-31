/* Produto com variações (cor, tamanho, sabor...). Para a loja cada combinação é um produto, com preço, estoque e foto próprios: é o id dela que vai
   para o carrinho e para o pedido. Aqui só se juntam as da mesma grade num item do cardápio e se descobre qual combinação o cliente montou. */

const igual = (a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'accent' }) === 0;
const valorDe = (produto, atributo) => produto.variacao.valores.find((v) => igual(v.atributo, atributo))?.valor ?? null;

/** Os atributos da grade com os valores que existem nela, na ordem que a loja definiu (P, M, G e não alfabética). */
export function atributosDaGrade(opcoes) {
  return opcoes[0].variacao.valores.map(({ atributo }) => {
    const ordem = new Map();
    for (const o of opcoes) {
      const v = o.variacao.valores.find((x) => igual(x.atributo, atributo));
      if (v && !ordem.has(v.valor)) ordem.set(v.valor, v.ordem);
    }
    return { nome: atributo, valores: [...ordem.keys()].sort((a, b) => ordem.get(a) - ordem.get(b)) };
  });
}

/** Produto → todas as combinações da grade dele. Só entra grade com duas ou mais: sozinha no cardápio, a combinação é um produto comum. */
export function gradesPorProduto(produtos) {
  const grupos = new Map();
  for (const p of produtos) {
    if (!p.variacao) continue;
    const chave = `${p.variacao.grupoId}|${p.variacao.valores.map((v) => v.atributo.toLowerCase()).join('|')}`;
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(p);
  }
  const porProduto = new Map();
  for (const opcoes of grupos.values()) if (opcoes.length > 1) for (const p of opcoes) porProduto.set(p.id, opcoes);
  return porProduto;
}

/** O item do cardápio que representa a grade inteira. `escolhido`: a combinação que a busca já apontou, se foi uma só. */
function itemDaGrade(opcoes, escolhido) {
  const precos = opcoes.filter((o) => o.disponivel).map((o) => o.preco);
  const base = precos.length ? precos : opcoes.map((o) => o.preco);
  const primeira = opcoes[0];
  return {
    id: `grade:${primeira.variacao.grupoId}`,
    opcoes,
    escolhido,
    atributos: atributosDaGrade(opcoes),
    nome: primeira.variacao.grupo,
    categoria: primeira.categoria,
    descricao: opcoes.find((o) => o.descricao)?.descricao ?? null,
    unidade: primeira.unidade,
    multiplo: 1,
    preco: Math.min(...base),
    precoVaria: new Set(base).size > 1,
    disponivel: opcoes.some((o) => o.disponivel),
    sobEncomenda: false,
    economia: null,
    imagemUrl: opcoes.find((o) => o.imagemUrl)?.imagemUrl ?? null,
  };
}

/** A lista com as combinações da mesma grade juntas, no lugar da primeira que aparece. Uma combinação achada traz a grade inteira. */
export function juntarVariacoes(produtos, grades) {
  if (grades.size === 0) return produtos;
  const achadas = new Map();
  for (const p of produtos) {
    const opcoes = grades.get(p.id);
    if (opcoes) achadas.set(opcoes, [...(achadas.get(opcoes) ?? []), p]);
  }
  const vistas = new Set();
  const lista = [];
  for (const p of produtos) {
    const opcoes = grades.get(p.id);
    if (!opcoes) lista.push(p);
    else if (!vistas.has(opcoes)) {
      vistas.add(opcoes);
      const minhas = achadas.get(opcoes);
      lista.push(itemDaGrade(opcoes, minhas.length === 1 ? p : null));
    }
  }
  return lista;
}

const combina = (produto, escolha) => Object.entries(escolha).every(([atributo, valor]) => valorDe(produto, atributo) === valor);

/** A escolha de partida: a do produto aberto ou, sem ele, só os atributos que têm um valor (não há o que escolher). */
export function escolhaInicial(atributos, produto) {
  return Object.fromEntries(
    atributos.filter((a) => produto || a.valores.length === 1).map((a) => [a.nome, produto ? valorDe(produto, a.nome) : a.valores[0]])
  );
}

/** A combinação montada, ou nulo enquanto falta escolher algum atributo. */
export function produtoDaEscolha(opcoes, atributos, escolha) {
  return atributos.every((a) => escolha[a.nome]) ? (opcoes.find((o) => combina(o, escolha)) ?? null) : null;
}

/** Marca um valor. O que já estava marcado e não existe junto com ele sai, para o cliente escolher de novo. */
export function escolher(opcoes, atributos, escolha, atributo, valor) {
  const nova = { [atributo]: valor };
  for (const a of atributos) {
    if (a.nome === atributo || !escolha[a.nome]) continue;
    const tentativa = { ...nova, [a.nome]: escolha[a.nome] };
    if (opcoes.some((o) => combina(o, tentativa))) nova[a.nome] = escolha[a.nome];
  }
  return nova;
}

/** O valor tem estoque junto com o que já foi escolhido nos outros atributos? */
export function valorDisponivel(opcoes, escolha, atributo, valor) {
  const tentativa = { ...escolha, [atributo]: valor };
  return opcoes.some((o) => o.disponivel && combina(o, tentativa));
}

/** A foto de alguma combinação com exatamente este valor. */
export const fotoDoValor = (opcoes, atributo, valor) => opcoes.find((o) => o.imagemUrl && combina(o, { [atributo]: valor }))?.imagemUrl ?? null;

const SEM_APARENCIA = /tamanho|n[uú]mer|volume|peso|medida|voltagem/i;

/**
 * A foto da escolha: a da combinação; sem ela, a de outra igual no que muda a aparência (a loja costuma fotografar uma por cor), ou a única da grade.
 * Nunca a de outra cor: antes sem foto do que mostrar a errada.
 */
export function fotoDaEscolha(opcoes, atributos, escolha) {
  const comFoto = opcoes.filter((o) => o.imagemUrl);
  const exata = comFoto.find((o) => combina(o, escolha));
  if (exata) return exata.imagemUrl;
  if (comFoto.length === 1) return comFoto[0].imagemUrl;
  const aparencia = Object.fromEntries(atributos.filter((a) => escolha[a.nome] && !SEM_APARENCIA.test(a.nome)).map((a) => [a.nome, escolha[a.nome]]));
  return comFoto.find((o) => combina(o, aparencia))?.imagemUrl ?? null;
}

/** "2 cores, 3 tamanhos" para a linha do cardápio; atributo de um valor só não é escolha e fica de fora. */
export function resumoDaGrade(atributos) {
  return atributos
    .filter((a) => a.valores.length > 1)
    .map((a) => `${a.valores.length} ${plural(a.nome.toLowerCase())}`)
    .join(', ');
}

function plural(nome) {
  if (/\s/.test(nome) || /s$/.test(nome)) return nome;
  if (/[rz]$/.test(nome)) return `${nome}es`;
  if (/m$/.test(nome)) return `${nome.slice(0, -1)}ns`;
  if (/ão$/.test(nome)) return `${nome.slice(0, -2)}ões`;
  if (/[aeou]l$/.test(nome)) return `${nome.slice(0, -1)}is`;
  return `${nome}s`;
}
