/* Favoritos do portal: só os ids, por loja, neste aparelho (não exige conta). Tudo em try/catch: o armazenamento pode
   estar bloqueado (aba anônima) e o portal segue funcionando sem a lista. */

const MAX = 60;
const chave = (slug) => `todai-portal-favoritos:${slug}`;

export function lerFavoritos(slug) {
  try {
    const raw = JSON.parse(localStorage.getItem(chave(slug)) ?? '[]');
    return Array.isArray(raw) ? [...new Set(raw.filter((id) => typeof id === 'string' && id))].slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** Marca ou desmarca e devolve a lista nova (o mais recente primeiro). */
export function alternarFavorito(slug, id) {
  const atual = lerFavoritos(slug);
  const nova = atual.includes(id) ? atual.filter((x) => x !== id) : [id, ...atual].slice(0, MAX);
  try {
    if (nova.length) localStorage.setItem(chave(slug), JSON.stringify(nova));
    else localStorage.removeItem(chave(slug));
  } catch {
    /* sem armazenamento: vale só enquanto a página está aberta */
  }
  return nova;
}

/** Os produtos favoritos que ainda estão no cardápio, na ordem em que foram marcados. */
export function produtosFavoritos(ids, produtos) {
  const porId = new Map(produtos.map((p) => [p.id, p]));
  return ids.map((id) => porId.get(id)).filter(Boolean);
}
