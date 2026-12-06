/* =========================================================================
   Consulta de CEP para o formulário de endereço do portal (GET /api/cep/:cep).
   -------------------------------------------------------------------------
   · O navegador nunca fala com ViaCEP ou BrasilAPI: a CSP do site continua
     só com a própria origem, e quem consulta é este servidor.
   · ViaCEP primeiro (4 s); se cair, demorar ou responder estranho, BrasilAPI.
     Um "não existe" de qualquer um dos dois vale como resposta.
   · Cache em memória por processo: 7 dias para CEP achado, 1 h para não
     achado. Falha dos dois provedores não entra no cache.
   · Só sai o que a tela usa ({cep, rua, bairro, cidade, uf}), com teto de
     tamanho: o texto de terceiros nunca vira HTML nem campo arbitrário.
   ========================================================================= */

import { ufValida } from '../../shared/endereco.js';

const HOUR = 60 * 60 * 1000;
export const CEP_FOUND_TTL_MS = 7 * 24 * HOUR;
export const CEP_MISSING_TTL_MS = HOUR;
const CEP_PATTERN = /^\d{8}$/;

const text = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '');

/** Resposta de um provedor → endereço limpo, ou null se não der para usar. */
function clean(cep, raw) {
  const uf = ufValida(raw.uf ?? raw.state);
  const cidade = text(raw.localidade ?? raw.city, 80);
  if (!uf || !cidade) return null;
  return {
    cep,
    rua: text(raw.logradouro ?? raw.street, 120),
    bairro: text(raw.bairro ?? raw.neighborhood, 80),
    cidade,
    uf,
  };
}

const NOT_FOUND = Symbol('cep-not-found');

export function cepService({
  fetchImpl = (...args) => fetch(...args),
  timeoutMs = 4000,
  now = () => Date.now(),
  maxEntries = 5000,
} = {}) {
  /** cep -> { value: endereço | null (não existe), expiresAt } */
  const cache = new Map();

  async function getJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, { signal: controller.signal, headers: { accept: 'application/json' } });
      if (response.status === 404) return { status: 404, body: null };
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return { status: response.status, body: await response.json() };
    } finally {
      clearTimeout(timer);
    }
  }

  async function viaCep(cep) {
    const { status, body } = await getJson(`https://viacep.com.br/ws/${cep}/json/`);
    /* ViaCEP responde 200 com {"erro": true} (às vezes "true") para CEP que não existe. */
    if (status === 404 || body?.erro === true || body?.erro === 'true') return NOT_FOUND;
    const value = body && typeof body === 'object' ? clean(cep, body) : null;
    if (!value) throw new Error('resposta inesperada');
    return value;
  }

  async function brasilApi(cep) {
    const { status, body } = await getJson(`https://brasilapi.com.br/api/cep/v1/${cep}`);
    if (status === 404) return NOT_FOUND;
    const value = body && typeof body === 'object' ? clean(cep, body) : null;
    if (!value) throw new Error('resposta inesperada');
    return value;
  }

  function remember(cep, value) {
    if (!cache.has(cep)) {
      while (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
    }
    cache.delete(cep);
    cache.set(cep, { value, expiresAt: now() + (value ? CEP_FOUND_TTL_MS : CEP_MISSING_TTL_MS) });
  }

  /**
   * Endereço do CEP, `null` se o CEP não existe, ou erro (`unavailable`) se nenhum provedor respondeu.
   * O CEP precisa vir com 8 dígitos (a rota valida antes).
   */
  async function lookup(cep) {
    if (!CEP_PATTERN.test(cep)) throw new TypeError('CEP inválido');
    const hit = cache.get(cep);
    if (hit && hit.expiresAt > now()) return hit.value;
    if (hit) cache.delete(cep);

    let result;
    for (const provider of [viaCep, brasilApi]) {
      try {
        result = await provider(cep);
        break;
      } catch {
        /* Próximo provedor. */
      }
    }
    if (result === undefined) {
      const error = new Error('Nenhum provedor de CEP respondeu.');
      error.unavailable = true;
      throw error;
    }
    const value = result === NOT_FOUND ? null : result;
    remember(cep, value);
    return value;
  }

  return { lookup, cacheSize: () => cache.size };
}

export const isCep = (value) => typeof value === 'string' && CEP_PATTERN.test(value);
