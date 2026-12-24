/* =========================================================================
   Código do link de troca do cartão (/trocar-cartao/<código>).
   Vale como senha: a página o tira do endereço assim que abre e o guarda só
   nesta aba, até a troca terminar ou o link deixar de valer.
   ========================================================================= */

const KEY = 'todai-troca-cartao';
const PATTERN = /^[A-Za-z0-9_-]{16,200}$/;

/** Reserva para quando a aba não deixa guardar nada: vale até recarregar a página. */
let memory = null;

export const isCardToken = (value) => typeof value === 'string' && PATTERN.test(value);

export function readCardToken() {
  try {
    const token = sessionStorage.getItem(KEY);
    return isCardToken(token) ? token : memory;
  } catch {
    return memory;
  }
}

export function storeCardToken(token) {
  memory = isCardToken(token) ? token : null;
  try {
    if (token) sessionStorage.setItem(KEY, token);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* Sem armazenamento: fica só na memória. */
  }
}

/** Código de um link completo do site, ou null (link de outro lugar não serve). */
export function tokenFromLink(link) {
  const match = /^(?:https:\/\/[^/?#\s]+)?\/trocar-cartao\/([A-Za-z0-9_-]+)\/?$/.exec(typeof link === 'string' ? link.trim() : '');
  return match && isCardToken(match[1]) ? match[1] : null;
}
