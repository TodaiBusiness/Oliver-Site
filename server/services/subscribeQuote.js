/* =========================================================================
   Cotação da assinatura (GET /api/subscribe/quote).
   -------------------------------------------------------------------------
   Pergunta à API de licenciamento quanto será cobrado hoje e qual o próximo
   vencimento para N computadores e o dia escolhido. Se a API falhar, estiver
   desligada ou responder algo estranho, devolve a ESTIMATIVA local
   ({estimated:true}), nunca um erro: a tela precisa sempre mostrar um valor.
   A estimativa só sabe a escolha de sempre (mensal, cartão, sem adicional) e
   não leva `cycle`, `addons` nem `options`: a tela percebe que não é a resposta
   da escolha feita e pede para tentar de novo, em vez de mostrar valor errado.
   `installOffer` é o código do link com a instalação negociada: inválido ou
   vencido, sai a cotação com o preço normal e `offerExpired: true`.
   Não recebe nem devolve dado de cartão.
   ========================================================================= */

import { config } from '../config.js';
import { badRequest, tooManyRequests } from '../http/errors.js';
import { safeFieldErrors } from '../http/fieldErrors.js';
import { createRateLimiter } from '../http/rateLimit.js';
import { monthlyPrice, PLAN } from '../../shared/plan.js';
import { BILLING_DAYS, nextDueDate } from '../../shared/billing.js';
import {
  choiceParams, CYCLES, isAddonKind, isInstallOffer, MAX_ADDONS, METHODS, readChoice,
} from '../../shared/subscription.js';

const RATE_LIMIT_MAX = 60;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const TIMEOUT_MS = 4000;
const CACHE_OK_MS = 30 * 1000;
/* Falha também fica em cache (curto), para a API fora do ar não segurar cada pedido por 4 s. */
const CACHE_FALLBACK_MS = 10 * 1000;
const CACHE_MAX_ENTRIES = 500;

const pad = (n) => String(n).padStart(2, '0');
const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const DATE = /^\d{4}-\d{2}-\d{2}/;
const money = (value) => (value !== null && value !== undefined && Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null);
const whole = (value, max) => (Number.isInteger(value) && value >= 0 && value <= max ? value : 0);

/**
 * O que a API nova diz além do valor: ciclo, forma, adicionais e o que está à
 * venda. Conferido campo a campo; API antiga devolve objeto vazio.
 */
function offerOf(body) {
  if (!CYCLES.includes(body.cycle) || !METHODS.includes(body.method) || !body.options || typeof body.options !== 'object') return {};
  const { options } = body;
  const paidMonths = whole(options.yearlyPaidMonths, 12);
  return {
    cycle: body.cycle,
    method: body.method,
    monthlyAmount: money(body.monthlyAmount) ?? undefined,
    yearlySavings: money(body.yearlySavings) ?? 0,
    addons: (Array.isArray(body.addons) ? body.addons : [])
      .filter((addon) => isAddonKind(addon?.kind) && typeof addon.name === 'string' && addon.name.trim() && money(addon.monthlyPrice) !== null)
      .slice(0, MAX_ADDONS)
      .map((addon) => ({
        kind: addon.kind,
        name: addon.name.trim().slice(0, 60),
        monthlyPrice: Number(addon.monthlyPrice),
        selected: addon.selected === true,
      })),
    options: {
      yearly: options.yearly === true && paidMonths > 0,
      yearlyPaidMonths: paidMonths,
      pixMonthly: options.pixMonthly === true,
      pixYearly: options.pixYearly === true,
      installPrice: money(options.installPrice) ?? undefined,
      /* API antiga não manda `available`: considera disponível. */
      available: options.available !== false,
    },
  };
}

export function subscribeQuoteService({
  fetchImpl = fetch,
  licensing = config.licensing,
  now = () => new Date(),
} = {}) {
  const limiter = createRateLimiter({ max: RATE_LIMIT_MAX, windowMs: RATE_LIMIT_WINDOW_MS });
  const configured = Boolean(licensing.baseUrl && licensing.serviceKey);
  const cache = new Map();

  function estimate(devices, billingDay) {
    const today = now();
    const amount = monthlyPrice(devices);
    return {
      estimated: true,
      amount,
      firstChargeAmount: amount + PLAN.installPrice,
      installAmount: PLAN.installPrice,
      firstChargeDate: isoDay(today),
      nextDueDate: nextDueDate(billingDay, today),
      billingDay,
      /* Sem a API não há como cobrar: a tela não pede o cartão e oferece o WhatsApp. */
      ...(configured ? {} : { options: { available: false } }),
    };
  }

  async function fetchQuote(devices, billingDay, choice, installOffer) {
    const url = new URL(
      'api/v1/site/subscription/quote',
      licensing.baseUrl.endsWith('/') ? licensing.baseUrl : `${licensing.baseUrl}/`
    );
    url.searchParams.set('devices', String(devices));
    url.searchParams.set('billingDay', String(billingDay));
    for (const [name, value] of Object.entries(choiceParams(choice))) url.searchParams.set(name, String(value));
    if (installOffer) url.searchParams.set('installOffer', installOffer);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetchImpl(url, {
        method: 'GET',
        headers: { 'X-Service-Key': licensing.serviceKey },
        signal: controller.signal,
      });
      if (response.status === 400 && installOffer) {
        const { errors } = JSON.parse((await response.text()) || '{}');
        /* Oferta vencida: cota de novo com o preço normal e avisa a tela. */
        if (safeFieldErrors(errors, ['installOffer'])) {
          const normal = await fetchQuote(devices, billingDay, choice, '');
          return normal && { ...normal, offerExpired: true };
        }
      }
      /* Escolha que saiu de venda no meio do caminho: devolve a de sempre, com o que está à venda agora. */
      if (response.status === 400 && Object.keys(choiceParams(choice)).length) {
        return await fetchQuote(devices, billingDay, readChoice().choice, installOffer);
      }
      if (!response.ok) return null;
      const body = JSON.parse(await response.text());
      const amount = Number(body?.amount);
      const first = Number(body?.firstChargeAmount ?? body?.amount);
      if (
        !Number.isFinite(amount) || amount < 0 ||
        !Number.isFinite(first) || first < 0 ||
        !DATE.test(String(body.nextDueDate)) ||
        !BILLING_DAYS.includes(Number(body.billingDay))
      ) {
        return null;
      }
      return {
        estimated: false,
        amount,
        firstChargeAmount: first,
        firstChargeDate: DATE.test(String(body.firstChargeDate)) ? String(body.firstChargeDate).slice(0, 10) : isoDay(now()),
        nextDueDate: String(body.nextDueDate).slice(0, 10),
        billingDay: Number(body.billingDay),
        ...(money(body.installAmount) !== null
          ? { installAmount: Number(body.installAmount), installNegotiated: body.installNegotiated === true }
          : {}),
        ...offerOf(body),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function quote(input, { clientKey = 'desconhecido' } = {}) {
    const devices = Number(input.devices);
    const billingDay = Number(input.billingDay);
    const { choice, errors } = readChoice(input);
    const rawOffer = input.installOffer ?? '';
    const installOffer = isInstallOffer(rawOffer) ? rawOffer : '';
    /* Código malfeito vale como oferta vencida: preço normal e aviso. */
    const flag = (value) => (rawOffer && !installOffer ? { ...value, offerExpired: true } : value);
    if (!Number.isInteger(devices) || devices < 1 || devices > PLAN.maxDevices) {
      errors.devices = `Escolha de 1 a ${PLAN.maxDevices} computadores.`;
    }
    if (!BILLING_DAYS.includes(billingDay)) errors.billingDay = 'Escolha o dia 15, 20 ou 30.';
    if (Object.keys(errors).length) throw badRequest('Confira os campos.', errors);

    if (!limiter.hit(clientKey)) throw tooManyRequests('Muitas consultas seguidas. Aguarde um instante.', 30);

    const key = `${devices}:${billingDay}:${choice.cycle}:${choice.method}:${choice.addons}:${installOffer}`;
    const hit = cache.get(key);
    if (hit && hit.expiresAt > Date.now()) return flag(hit.value);

    let value = configured ? await fetchQuote(devices, billingDay, choice, installOffer) : null;
    let ttl = CACHE_OK_MS;
    if (!value) {
      value = estimate(devices, billingDay);
      ttl = CACHE_FALLBACK_MS;
    }

    if (cache.size >= CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value);
    cache.set(key, { value, expiresAt: Date.now() + ttl });
    return flag(value);
  }

  /** O preço mudou numa compra: o que está guardado não vale mais. */
  const clear = () => cache.clear();

  return { quote, clear };
}
