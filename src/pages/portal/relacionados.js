/* "Leve também": o que costuma sair na mesma venda. Quem conta é o PDV, das vendas da loja; sem vendas, a API não manda nada e a página não sugere. */
import { juntarVariacoes } from './variacoes.js';

/** Fora do catálogo, esgotado ou já no carrinho não é sugestão; na grade, basta uma combinação no carrinho para a grade inteira sair. */
function sugestoes(ids, { produtos, grades, noCarrinho }) {
  const porId = new Map(produtos.map((p) => [p.id, p]));
  const achados = ids.map((id) => porId.get(id)).filter(Boolean);
  return juntarVariacoes(achados, grades)
    .map((p) => (p.opcoes ? { ...p, escolhido: null } : p)) // o PDV manda uma combinação qualquer: quem escolhe a cor é o cliente
    .filter((p) => p.disponivel && !(p.opcoes ?? [p]).some((o) => noCarrinho.has(o.id)));
}

/** As sugestões da janela de um produto (ou grade). */
export function levarComProduto(item, catalogo, max = 3) {
  const ids = item.relacionados ?? item.opcoes?.find((o) => o.relacionados)?.relacionados ?? [];
  const meus = new Set((item.opcoes ?? catalogo.grades.get(item.id) ?? [item]).map((o) => o.id));
  return sugestoes(ids.filter((id) => !meus.has(id)), catalogo).slice(0, max);
}

/** As do carrinho: ganha o que combina com mais itens e, entre eles, mais. Só o que entra com um toque, sem nada a escolher. */
export function levarComCarrinho(catalogo, max = 3) {
  const pontos = new Map();
  for (const p of catalogo.produtos) {
    if (!catalogo.noCarrinho.has(p.id)) continue;
    (p.relacionados ?? []).forEach((id, i) => pontos.set(id, (pontos.get(id) ?? 0) + 10 - i));
  }
  const ids = [...pontos.keys()].sort((a, b) => pontos.get(b) - pontos.get(a));
  return sugestoes(ids, catalogo)
    .filter((p) => !p.opcoes && !p.montagem)
    .slice(0, max);
}
