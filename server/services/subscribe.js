/* =========================================================================
   Assinatura do TODAI pelo site, no cartão ou no Pix.
   -------------------------------------------------------------------------
   O visitante informa empresa, ciclo, dia de vencimento e a forma de pagar;
   este servidor valida de novo e repassa à API de licenciamento (que fala com
   o Asaas) com a credencial de serviço. O navegador nunca fala com a API.
   No Pix, a resposta traz o código para pagar e a tela pergunta a situação
   (`pixStatus`) até a API dizer que caiu ou venceu.
   `installPrice` (a instalação que a pessoa viu) vai SEMPRE: a API só cobra a
   instalação quando o campo vem e recusa valor diferente do dela.

   DADOS DE CARTÃO: passam por aqui só em memória, a caminho da API. Nunca são
   gravados, registrados em log, auditados nem devolvidos (nem em mensagem de
   erro). Todo `console.*` deste arquivo é escrito sem o corpo da requisição.
   ========================================================================= */

import { isIP } from 'node:net';
import { config, LIMITS } from '../config.js';
import { AppError, badRequest, notFound, tooManyRequests } from '../http/errors.js';
import { createValidator } from '../http/validation.js';
import { createRateLimiter } from '../http/rateLimit.js';
import { safeFieldErrors } from '../http/fieldErrors.js';
import { CARD_DECLINED, CARD_FIELDS, licensingClient, readCard, safeCard, scrubCard } from './licensingCard.js';
import { isValidTaxId, onlyDigits } from '../../shared/taxId.js';
import { PLAN } from '../../shared/plan.js';
import { BILLING_DAYS } from '../../shared/billing.js';
import { choiceParams, isInstallOffer, readChoice } from '../../shared/subscription.js';

const FIELDS = [
  'companyName', 'contactName', 'taxId', 'email', 'phone', 'devices', 'billingDay', 'acceptTerms',
  'cycle', 'method', 'addons', ...CARD_FIELDS,
];

/* Por visitante. A API ainda limita por CPF/CNPJ; 3 bloqueava quem só estava trocando de cartão. */
const RATE_LIMIT_MAX = 8;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
/* A tela do Pix pergunta a cada poucos segundos; sobra para duas abas abertas. */
const PIX_LIMIT_MAX = 40;
const PIX_LIMIT_WINDOW_MS = 60 * 1000;

const UNAVAILABLE =
  'A assinatura online está indisponível agora. Fale com a gente pelo WhatsApp e resolvemos por lá.';
const NEUTRAL_409 =
  'Não foi possível concluir a assinatura com estes dados. Se este CPF ou CNPJ já tiver cadastro, enviamos o link da área Minha licença para o e-mail do cadastro. Se você acabou de assinar, confira o e-mail antes de tentar de novo: a assinatura pode já estar feita.';
const INSTALL_CHANGED = 'O valor da instalação mudou. Confira o resumo e confirme de novo.';
const OFFER_EXPIRED = 'O link com o valor combinado venceu. Confira o resumo com o preço normal e confirme de novo.';
const TOO_MANY =
  'Você já tentou assinar várias vezes agora há pouco. Aguarde alguns minutos ou fale com a gente pelo WhatsApp.';

const PIX_STATUS = ['awaiting_pix', 'paid', 'expired'];
const PURCHASE_ID = /^[A-Za-z0-9_-]{8,100}$/;
const DATE = /^\d{4}-\d{2}-\d{2}/;
const QR_MAX_CHARS = 200_000;

const amountOf = (value) => (value !== null && value !== undefined && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null);

export function subscribeService({ fetchImpl = fetch, licensing = config.licensing, now = () => Date.now() } = {}) {
  const limiter = createRateLimiter({ max: RATE_LIMIT_MAX, windowMs: RATE_LIMIT_WINDOW_MS });
  const pixLimiter = createRateLimiter({ max: PIX_LIMIT_MAX, windowMs: PIX_LIMIT_WINDOW_MS });
  const api = licensingClient({ fetchImpl, licensing, tag: 'assinatura', code: 'ASSINATURA_INDISPONIVEL', unavailable: UNAVAILABLE });

  async function create(input, { clientKey = 'desconhecido' } = {}) {
    const payload = validate(input);
    enforceRateLimit(clientKey);

    if (isIP(clientKey)) payload.remoteIp = clientKey;
    return readResponse(await api.call('POST', 'api/v1/site/subscription', payload), payload);
  }

  /** Situação de uma compra no Pix. O código da compra é aleatório e não revela nada além disso. */
  async function pixStatus(purchaseId, { clientKey = 'desconhecido' } = {}) {
    if (!PURCHASE_ID.test(String(purchaseId))) throw notFound('Compra não encontrada.');
    if (!pixLimiter.hit(clientKey)) throw tooManyRequests('Muitas consultas seguidas. Aguarde um instante.', 30);

    const response = await api.call('GET', `api/v1/site/subscription/pix/${purchaseId}`);
    if (response.status === 404) throw notFound('Compra não encontrada.');
    if (response.status === 429) throw tooManyRequests('Muitas consultas seguidas. Aguarde um instante.', 30);
    if (!response.ok) throw api.unexpected(response);
    if (!PIX_STATUS.includes(response.body.status)) throw api.malformed();
    return { status: response.body.status };
  }

  function enforceRateLimit(clientKey) {
    if (!limiter.hit(clientKey)) {
      throw tooManyRequests(TOO_MANY);
    }
  }

  function validate(input) {
    const validator = createValidator();

    validator.text('companyName', input.companyName, { min: 2, max: LIMITS.COMPANY_MAX, label: 'o nome da empresa' });
    validator.text('contactName', input.contactName, { min: 2, max: LIMITS.NAME_MAX, label: 'seu nome' });
    if (!isValidTaxId(input.taxId)) validator.fail('taxId', 'Confira o CPF ou o CNPJ.');
    validator.email('email', input.email);
    validator.text('phone', input.phone, { min: 8, max: LIMITS.PHONE_MAX, label: 'o telefone' });

    const devices = Number(input.devices);
    if (!Number.isInteger(devices) || devices < 1 || devices > PLAN.maxDevices) {
      validator.fail('devices', `Escolha de 1 a ${PLAN.maxDevices} computadores.`);
    }
    const billingDay = Number(input.billingDay);
    if (!BILLING_DAYS.includes(billingDay)) {
      validator.fail('billingDay', 'Escolha o dia 15, 20 ou 30 para o vencimento.');
    }
    if (input.acceptTerms !== true) validator.fail('acceptTerms', 'Aceite os termos de uso para continuar.');

    const { choice, errors } = readChoice(input);
    for (const [field, message] of Object.entries(errors)) validator.fail(field, message);
    /* No Pix não há cartão: o que vier é ignorado e não segue para a API. */
    const payment = choice.method === 'pix' ? {} : readCard(validator, input);
    validator.assert();
    if (input.installOffer && !isInstallOffer(input.installOffer)) throw new AppError(409, 'OFERTA_VENCIDA', OFFER_EXPIRED);

    return {
      companyName: input.companyName.trim(),
      contactName: input.contactName.trim(),
      taxId: onlyDigits(input.taxId),
      email: input.email.trim(),
      phone: input.phone.trim(),
      devices,
      billingDay,
      ...choiceParams(choice),
      installPrice: amountOf(input.installPrice) ?? 0,
      ...(input.installOffer ? { installOffer: input.installOffer } : {}),
      ...payment,
    };
  }

  function readResponse(response, { card, method = 'card' }) {
    const { status, ok, body } = response;
    if (ok) return method === 'pix' ? safePixResult(body) : safeResult(body);

    if (status === 400) {
      /* O preço da instalação mudou entre a tela e o envio: a pessoa confere antes de pagar. */
      if (safeFieldErrors(body.errors, ['installOffer'])) throw new AppError(409, 'OFERTA_VENCIDA', OFFER_EXPIRED);
      if (safeFieldErrors(body.errors, ['installPrice'])) throw new AppError(409, 'INSTALACAO_MUDOU', INSTALL_CHANGED);
      throw badRequest('Confira os campos destacados.', scrubCard(safeFieldErrors(body.errors, FIELDS), card));
    }
    if (status === 402) throw new AppError(402, 'CARTAO_RECUSADO', CARD_DECLINED);
    if (status === 409) throw new AppError(409, 'CONFIRA_O_EMAIL', NEUTRAL_409);
    if (status === 429) throw tooManyRequests(TOO_MANY);
    throw api.unexpected(response);
  }

  /** Só o que a tela precisa, conferido; qualquer outra coisa da API fica de fora. */
  function safeResult(body) {
    const ok =
      ['active', 'pending'].includes(body.status) &&
      BILLING_DAYS.includes(Number(body.billingDay)) &&
      /^\d{4}-\d{2}-\d{2}$/.test(String(body.nextDueDate)) &&
      Number.isFinite(Number(body.amount));
    if (!ok) throw api.malformed();
    return {
      status: body.status,
      ...safeCard(body),
      billingDay: Number(body.billingDay),
      nextDueDate: body.nextDueDate,
      amount: Number(body.amount),
      ...optional(body),
    };
  }

  /** Compra no Pix: o código para pagar e até quando ele vale. */
  function safePixResult(body) {
    const pix = body.pix ?? {};
    const amount = amountOf(pix.amount);
    const expiresAt = expiry(pix.expiresAt);
    const payload = typeof pix.payload === 'string' ? pix.payload.trim() : '';
    if (
      body.status !== 'awaiting_pix' || amount === null || expiresAt === null ||
      !PURCHASE_ID.test(String(pix.purchaseId)) || !/^[^\s\u0000-\u001f][^\u0000-\u001f]{19,1199}$/.test(payload)
    ) {
      throw api.malformed();
    }
    const qr = String(pix.qrCodeImage ?? '').replace(/^data:image\/png;base64,/, '');
    return {
      status: 'awaiting_pix',
      ...(BILLING_DAYS.includes(Number(body.billingDay)) ? { billingDay: Number(body.billingDay) } : {}),
      ...(DATE.test(String(body.nextDueDate)) ? { nextDueDate: String(body.nextDueDate).slice(0, 10) } : {}),
      ...(amountOf(body.amount) !== null ? { amount: Number(body.amount) } : {}),
      ...optional(body),
      pix: {
        purchaseId: String(pix.purchaseId),
        payload,
        /* Sem imagem válida a tela mostra só o copia e cola. */
        qrCodeImage: qr.length <= QR_MAX_CHARS && /^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(qr) ? qr : null,
        expiresAt: new Date(expiresAt).toISOString(),
        /* O relógio do visitante pode estar errado: a contagem parte do nosso. */
        expiresInSeconds: Math.max(0, Math.round((expiresAt - now()) / 1000)),
        amount,
      },
    };
  }

  /** Instante em ms, ou null. Data sem fuso é lida como UTC. */
  function expiry(value) {
    if (typeof value !== 'string') return null;
    const ms = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`);
    return Number.isNaN(ms) ? null : ms;
  }

  /** Campos que a API antiga não manda: só passam se vierem no tipo certo. */
  function optional(body) {
    const result = {};
    if (typeof body.chargedToday === 'boolean') result.chargedToday = body.chargedToday;
    for (const field of ['firstChargeAmount', 'installAmount']) {
      if (amountOf(body[field]) !== null) result[field] = Number(body[field]);
    }
    if (DATE.test(String(body.firstChargeDate))) result.firstChargeDate = String(body.firstChargeDate).slice(0, 10);
    const { choice, errors } = readChoice({ cycle: body.cycle, method: body.method });
    if (body.cycle && !errors.cycle) result.cycle = choice.cycle;
    if (body.method && !errors.method) result.method = choice.method;
    return result;
  }

  return { create, pixStatus };
}
