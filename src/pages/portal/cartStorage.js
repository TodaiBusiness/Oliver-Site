/* Carrinho do portal: só ids, quantidades, as escolhas do produto montável e a observação de cada item, no navegador (conveniência; o preço
   e o total NUNCA vêm daqui — o servidor recalcula). Tudo em try/catch: o
   armazenamento pode estar bloqueado (aba anônima) e o portal segue funcionando. */

/** Tamanho máximo da observação de UM item ("sem cebola"). */
export const OBS_ITEM_MAX = 140;
/** Tamanho máximo da observação do pedido aceito pela API. */
export const OBS_PEDIDO_MAX = 500;

/** A linha do carrinho: o produto comum tem uma só (a chave é o id dele); cada montagem é uma linha própria. */
export const chaveDoItem = (item) => item.k ?? item.id;

let ultima = 0;
/** Chave de uma montagem nova, única neste aparelho. */
export const novaChave = () => `m${Date.now().toString(36)}${(ultima += 1).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const lerEscolhas = (lista) =>
  Array.isArray(lista)
    ? lista
        .filter((e) => e && typeof e.id === 'string' && Number.isInteger(e.n) && e.n > 0)
        .slice(0, 300)
        .map((e) => ({ id: e.id.slice(0, 64), n: e.n }))
    : null;

const key = (slug) => `todai-portal-cart:${slug}`;

/* O código do cupom fica só na aba: recarregar a página não perde, e ele não volta semanas depois. */
const couponKey = (slug) => `todai-portal-cupom:${slug}`;

export function readCoupon(slug) {
  try {
    return (sessionStorage.getItem(couponKey(slug)) ?? '').slice(0, 40);
  } catch {
    return '';
  }
}

export function writeCoupon(slug, codigo) {
  try {
    if (codigo) sessionStorage.setItem(couponKey(slug), codigo);
    else sessionStorage.removeItem(couponKey(slug));
  } catch {
    /* sem armazenamento: vale enquanto a página estiver aberta */
  }
}

export function readCart(slug) {
  try {
    const raw = JSON.parse(localStorage.getItem(key(slug)) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((i) => i && typeof i.id === 'string' && Number.isFinite(i.qty) && i.qty > 0)
      .slice(0, 100)
      .map((i) => {
        const obs = typeof i.obs === 'string' ? i.obs.trim().slice(0, OBS_ITEM_MAX) : '';
        const escolhas = lerEscolhas(i.escolhas);
        return { id: i.id.slice(0, 64), qty: i.qty, ...(obs ? { obs } : {}), ...(escolhas ? { k: typeof i.k === 'string' ? i.k.slice(0, 40) : novaChave(), escolhas } : {}) };
      });
  } catch {
    return [];
  }
}

export function writeCart(slug, items) {
  try {
    if (!items.length) localStorage.removeItem(key(slug));
    else localStorage.setItem(key(slug), JSON.stringify(items));
  } catch {
    /* sem armazenamento: o carrinho vale só nesta aba */
  }
}

/**
 * A API só tem UMA observação por pedido: as observações dos itens entram no começo
 * ("• Açaí 500 ml: sem granola"), depois a observação geral. Nunca passa de 500.
 */
export function juntarObservacao(itens, geral) {
  const linhas = itens
    .filter((i) => i.obs && i.obs.trim())
    .map((i) => `• ${(i.nome ?? 'Item').trim()}: ${i.obs.trim()}`);
  const partes = [...linhas];
  const g = (geral ?? '').trim();
  if (g) partes.push(linhas.length ? `\n${g}` : g);
  return partes.join('\n').slice(0, OBS_PEDIDO_MAX);
}
