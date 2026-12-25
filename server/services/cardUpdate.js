/* =========================================================================
   Troca do cartão da assinatura (/trocar-cartao/<código>).
   -------------------------------------------------------------------------
   O link chega pelo WhatsApp ou pela "Minha licença", vale 7 dias e serve uma
   vez. O navegador manda o código no CORPO (nunca no endereço das chamadas) e
   este servidor o repassa à API de licenciamento.

   O código do link vale como senha e o cartão não pode vazar: nenhum dos dois
   vai para log, auditoria, analytics ou mensagem de erro (ver licensingCard.js).
   ========================================================================= */

import { isIP } from 'node:net';
import { config } from '../config.js';
import { AppError, badRequest, tooManyRequests } from '../http/errors.js';
import { createValidator } from '../http/validation.js';
import { createRateLimiter } from '../http/rateLimit.js';
import { safeFieldErrors } from '../http/fieldErrors.js';
import { CARD_FIELDS, declinedMessage, licensingClient, readCard, safeCard, scrubCard } from './licensingCard.js';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,200}$/;

/* Por visitante: abrir a página é barato, tentar cartões não. */
const SUMMARY_LIMIT = { max: 20, windowMs: 60 * 1000 };
const UPDATE_LIMIT = { max: 8, windowMs: 10 * 60 * 1000 };

const UNAVAILABLE =
  'A troca do cartão está indisponível agora. Tente de novo em alguns minutos ou fale com a gente pelo WhatsApp.';
const BAD_LINK =
  'Este link não vale mais: ele já foi usado, venceu ou está incompleto. Peça um novo pela Minha licença ou pelo WhatsApp.';
const TOO_MANY =
  'Você já tentou várias vezes agora há pouco. Aguarde alguns minutos ou fale com a gente pelo WhatsApp.';

const IN_PROGRESS =
  'Já há uma troca deste cartão em andamento. Espere alguns segundos e confira de novo.';

const badLink = () => new AppError(404, 'LINK_INVALIDO', BAD_LINK);
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

export function cardUpdateService({ fetchImpl = fetch, licensing = config.licensing } = {}) {
  const summaryLimiter = createRateLimiter(SUMMARY_LIMIT);
  const updateLimiter = createRateLimiter(UPDATE_LIMIT);
  const api = licensingClient({ fetchImpl, licensing, tag: 'troca-cartao', code: 'TROCA_INDISPONIVEL', unavailable: UNAVAILABLE });

  function pathFor(token) {
    if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) throw badLink();
    return `api/v1/site/card-update/${token}`;
  }

  async function summary({ token }, { clientKey = 'desconhecido' } = {}) {
    const path = pathFor(token);
    if (!summaryLimiter.hit(clientKey)) throw tooManyRequests(TOO_MANY, 60);

    const response = await api.call('GET', path);
    if (response.status === 404) throw badLink();
    if (response.status === 429) throw tooManyRequests(TOO_MANY, 60);
    if (!response.ok) throw api.unexpected(response);

    const { body } = response;
    const amount = Number(body.amount);
    if (!text(body.storeName, 120) || !Number.isFinite(amount) || amount < 0) throw api.malformed();
    return {
      storeName: text(body.storeName, 120),
      ...safeCard(body),
      overdue: body.overdue === true,
      amount,
      expiresAt: Number.isNaN(Date.parse(body.expiresAt)) ? null : String(body.expiresAt),
    };
  }

  async function update(input, { clientKey = 'desconhecido' } = {}) {
    const path = pathFor(input.token);
    const validator = createValidator();
    const payload = readCard(validator, input);
    validator.assert();
    if (!updateLimiter.hit(clientKey)) throw tooManyRequests(TOO_MANY);

    if (isIP(clientKey)) payload.remoteIp = clientKey;
    const response = await api.call('POST', path, payload);
    const { status, ok, body } = response;
    if (ok) {
      if (!['active', 'pending'].includes(body.status)) throw api.malformed();
      /* `pending`: o cartão foi trocado e o pagamento da vencida ainda está sendo confirmado. */
      return { ...safeCard(body), charged: body.charged === true, status: body.status };
    }
    if (status === 400) {
      throw badRequest('Confira os campos destacados.', scrubCard(safeFieldErrors(body.errors, CARD_FIELDS), payload.card));
    }
    /* A mensagem diz se o cartão chegou a ser salvo (recusa só na cobrança vencida). */
    if (status === 402) throw new AppError(402, 'CARTAO_RECUSADO', declinedMessage(body, payload.card));
    if (status === 409) throw new AppError(409, 'TROCA_EM_ANDAMENTO', IN_PROGRESS);
    if (status === 404) throw badLink();
    if (status === 429) throw tooManyRequests(TOO_MANY);
    throw api.unexpected(response);
  }

  return { summary, update };
}
