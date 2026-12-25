/* =========================================================================
   Partes comuns de quem leva cartão à API de licenciamento: a assinatura
   (subscribe.js) e a troca do cartão (cardUpdate.js).
   -------------------------------------------------------------------------
   DADOS DE CARTÃO: passam por aqui só em memória, a caminho da API. Nunca são
   gravados, registrados em log, auditados nem devolvidos (nem em mensagem de
   erro). Todo `console.*` deste arquivo é escrito sem o corpo da requisição
   e sem o endereço chamado, que pode trazer o código do link.
   ========================================================================= */

import { AppError } from '../http/errors.js';
import { DEFAULT_TIMEOUT_MS } from '../config.js';
import { onlyDigits } from '../../shared/taxId.js';
import { cardBrand, cardNumberProblem, ccvProblem, expiryProblem, postalCodeProblem } from '../../shared/billing.js';

export const CARD_FIELDS = [
  'card', 'holder', 'number', 'holderName', 'expiryMonth', 'expiryYear', 'ccv', 'postalCode', 'addressNumber',
  'card.number', 'card.holderName', 'card.expiryMonth', 'card.expiryYear', 'card.ccv',
  'holder.postalCode', 'holder.addressNumber',
];

export const CARD_DECLINED = 'O cartão foi recusado. Confira os dados ou tente com outro cartão.';

const str = (value) => (typeof value === 'string' ? value : '');
const obj = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

/**
 * Confere cartão e endereço de cobrança, marcando os erros no validador, e
 * devolve `{ card, holder }` prontos para a API (use só depois do `assert`).
 * As mensagens são fixas: nunca ecoam o que foi digitado.
 */
export function readCard(validator, input) {
  const card = obj(input.card);
  const holder = obj(input.holder);

  const number = onlyDigits(str(card.number));
  const problem = cardNumberProblem(number);
  if (problem) validator.fail('card.number', problem);

  validator.text('card.holderName', card.holderName, { min: 2, max: 60, label: 'o nome impresso no cartão' });

  const expiryMonth = str(card.expiryMonth).padStart(2, '0');
  const expiryYear = str(card.expiryYear);
  const expiry = expiryProblem(expiryMonth, expiryYear);
  if (expiry) validator.fail('card.expiryMonth', expiry);

  const ccv = str(card.ccv);
  const ccvIssue = ccvProblem(ccv, cardBrand(number));
  if (ccvIssue) validator.fail('card.ccv', ccvIssue);

  const postalCode = onlyDigits(str(holder.postalCode));
  const cepIssue = postalCodeProblem(postalCode);
  if (cepIssue) validator.fail('holder.postalCode', cepIssue);

  const addressNumber = str(holder.addressNumber).trim();
  if (!addressNumber || addressNumber.length > 10) {
    validator.fail('holder.addressNumber', 'Informe o número do endereço (ou S/N).');
  }

  return {
    card: { holderName: str(card.holderName).trim(), number, expiryMonth, expiryYear, ccv },
    holder: { postalCode, addressNumber },
  };
}

/** Descarta mensagem da API que traga o número do cartão (ou algo parecido com um). */
export function scrubCard(errors, card) {
  if (!errors) return null;
  const clean = {};
  for (const [key, value] of Object.entries(errors)) {
    const messages = (Array.isArray(value) ? value : [value]).filter(
      (m) => !(card && m.includes(card.number)) && !/\d{12,}/.test(m)
    );
    if (messages.length) clean[key] = Array.isArray(value) ? messages : messages[0];
  }
  return Object.keys(clean).length ? clean : null;
}

/**
 * Bandeira e final do cartão devolvidos pela API; o que faltar ou vier fora do
 * formato fica nulo. A API pode não saber a bandeira: isso não desfaz uma compra
 * ou troca que já deu certo.
 */
export function safeCard(body) {
  return {
    cardBrand: typeof body?.cardBrand === 'string' && !/\d{4,}/.test(body.cardBrand) ? body.cardBrand.slice(0, 20) || null : null,
    cardLast4: /^\d{4}$/.test(String(body?.cardLast4)) ? String(body.cardLast4) : null,
  };
}

/** Motivo da recusa escrito pela API, se for um texto curto e sem nada parecido com número de cartão; senão, o nosso. */
export function declinedMessage(body, card) {
  const [message] = scrubCard({ message: [typeof body?.message === 'string' ? body.message.trim() : ''] }, card)?.message ?? [];
  const digits = onlyDigits(message ?? '');
  return message && message.length <= 400 && !(card?.number && digits.includes(card.number)) ? message : CARD_DECLINED;
}

/**
 * Chama a API de licenciamento e devolve `{ status, ok, body }`, com `body`
 * sempre objeto. Rede fora, demora ou API não configurada viram o 503 do serviço.
 */
export function licensingClient({ fetchImpl, licensing, tag, code, unavailable }) {
  const configured = Boolean(licensing.baseUrl && licensing.serviceKey);
  const down = () => new AppError(503, code, unavailable);

  async function call(method, path, payload) {
    if (!configured) throw down();
    const base = licensing.baseUrl.endsWith('/') ? licensing.baseUrl : `${licensing.baseUrl}/`;
    const timeoutMs = Number.isFinite(licensing.timeoutMs) && licensing.timeoutMs > 0 ? licensing.timeoutMs : DEFAULT_TIMEOUT_MS;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    let text;
    try {
      response = await fetchImpl(new URL(path, base), {
        method,
        headers: { ...(payload ? { 'Content-Type': 'application/json' } : {}), 'X-Service-Key': licensing.serviceKey },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: controller.signal,
      });
      text = await response.text();
    } catch (cause) {
      /* Só o tipo do erro: a mensagem de uma falha de rede não deve ser confiada. */
      console.error(`[${tag}] falha ao chamar a API de licenciamento:`, cause?.name ?? 'erro');
      throw down();
    } finally {
      clearTimeout(timeout);
    }

    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      /* Corpo vazio ou que não é JSON: segue como objeto vazio. */
    }
    if (body === null || typeof body !== 'object') body = {};
    return { status: response.status, ok: response.ok, body };
  }

  /** Resposta que ninguém esperava: registra só o status e devolve o 503 do serviço. */
  function unexpected({ status, body }) {
    console.error(
      `[${tag}] API de licenciamento respondeu ${status}`,
      typeof body.correlationId === 'string' ? `correlationId=${body.correlationId.slice(0, 64)}` : ''
    );
    return down();
  }

  function malformed() {
    console.error(`[${tag}] a API respondeu sem os dados esperados`);
    return down();
  }

  return { call, unexpected, malformed, down, configured };
}
