/* =========================================================================
   Área do cliente comprador ("Minha licença").
   -------------------------------------------------------------------------
   O comprador não tem senha aqui. Ele informa CPF/CNPJ e e-mail; a API de
   licenciamento, se os dois baterem com o cadastro, manda ao e-mail cadastrado
   um link válido por 30 minutos. O link traz um token depois do "#", que a
   página lê e manda para cá; este servidor só repassa à API, com a credencial
   de serviço, e devolve o resumo da licença.

   O pedido de link sempre responde igual (202), exista ou não o cadastro:
   a tela não pode servir para descobrir quem é cliente.
   ========================================================================= */

import { config, DEFAULT_TIMEOUT_MS } from '../config.js';
import { AppError, badRequest, tooManyRequests, unauthorized } from '../http/errors.js';
import { createValidator } from '../http/validation.js';
import { createRateLimiter } from '../http/rateLimit.js';
import { isValidTaxId, onlyDigits } from '../../shared/taxId.js';

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
/* A API vê o site inteiro como um IP só (30 por minuto para todos): sem este
   limite, um visitante com links falsos esgotava a cota dos outros. */
const SUMMARY_LIMIT_MAX = 10;
const SUMMARY_LIMIT_WINDOW_MS = 60 * 1000;
const TOKEN_PATTERN = /^v1\.[0-9]{1,19}\.[0-9]{1,12}\.[A-Za-z0-9_-]{20,64}$/;

const UNAVAILABLE =
  'A área do cliente está indisponível agora. Tente de novo em alguns minutos ' +
  'ou fale com a gente pelo WhatsApp.';

const NO_CARD =
  'Esta assinatura não tem um cartão que dê para trocar por aqui.';
const LINK_PATH = /^\/trocar-cartao\/[A-Za-z0-9_-]{16,200}$/;

/** `allowedOrigins`: os endereços do próprio site; o link de troca do cartão só é aceito neles. */
export function accountService({ fetchImpl = fetch, licensing = config.licensing, allowedOrigins = [] } = {}) {
  const limiter = createRateLimiter({ max: RATE_LIMIT_MAX, windowMs: RATE_LIMIT_WINDOW_MS });
  /* Por documento: quem troca de IP a cada pedido não deve poder encher a caixa
     de e-mail de um cliente nem testar e-mails contra um CPF. */
  const taxIdLimiter = createRateLimiter({ max: RATE_LIMIT_MAX, windowMs: RATE_LIMIT_WINDOW_MS });
  const summaryLimiter = createRateLimiter({ max: SUMMARY_LIMIT_MAX, windowMs: SUMMARY_LIMIT_WINDOW_MS });
  const cardLinkLimiter = createRateLimiter({ max: RATE_LIMIT_MAX, windowMs: RATE_LIMIT_WINDOW_MS });
  const configured = Boolean(licensing.baseUrl && licensing.serviceKey);

  function enforceRateLimit(clientKey, taxId) {
    const message =
      'Você pediu vários links agora há pouco. Confira o e-mail ou aguarde alguns minutos.';
    if (!limiter.hit(clientKey)) throw tooManyRequests(message);
    if (!taxIdLimiter.hit(taxId)) throw tooManyRequests(message);
  }

  async function callApi(path, payload) {
    if (!configured) throw new AppError(503, 'AREA_INDISPONIVEL', UNAVAILABLE);

    const base = licensing.baseUrl.endsWith('/') ? licensing.baseUrl : `${licensing.baseUrl}/`;
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      Number.isFinite(licensing.timeoutMs) && licensing.timeoutMs > 0
        ? licensing.timeoutMs
        : DEFAULT_TIMEOUT_MS
    );
    try {
      return await fetchImpl(new URL(path, base), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Service-Key': licensing.serviceKey,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (cause) {
      console.error('[conta] falha ao chamar a API de licenciamento:', cause);
      throw new AppError(503, 'AREA_INDISPONIVEL', UNAVAILABLE);
    } finally {
      clearTimeout(timeout);
    }
  }

  async function requestLink(input, { clientKey = 'desconhecido' } = {}) {
    const validator = createValidator();
    if (!isValidTaxId(input.taxId)) validator.fail('taxId', 'Confira o CPF ou o CNPJ.');
    validator.email('email', input.email);
    validator.assert();
    enforceRateLimit(clientKey, onlyDigits(input.taxId));

    const response = await callApi('api/v1/site/account/access-link', {
      taxId: onlyDigits(input.taxId),
      email: input.email.trim(),
    });
    if (response.ok) return { sent: true };
    if (response.status === 400) throw badRequest('Confira o CPF/CNPJ e o e-mail.');
    console.error(`[conta] API respondeu ${response.status} ao pedido de link`);
    throw new AppError(503, 'AREA_INDISPONIVEL', UNAVAILABLE);
  }

  function accessToken(input) {
    const token = typeof input.token === 'string' ? input.token.trim() : '';
    if (!TOKEN_PATTERN.test(token)) {
      throw unauthorized('Link inválido ou vencido. Peça um novo link de acesso.');
    }
    return token;
  }

  /**
   * Link para trocar o cartão, pedido por quem já abriu o resumo. Devolve só o
   * caminho neste site: o código dele vale como senha e nunca vai para log.
   */
  async function cardUpdateLink(input, { clientKey = 'desconhecido' } = {}) {
    const token = accessToken(input);
    if (!cardLinkLimiter.hit(clientKey)) {
      throw tooManyRequests('Você pediu a troca várias vezes agora há pouco. Aguarde alguns minutos.');
    }

    const response = await callApi('api/v1/site/account/card-update-link', { token });
    if (response.ok) {
      try {
        const link = new URL(JSON.parse(await response.text()).url);
        const ours = !allowedOrigins.length || allowedOrigins.includes(link.origin);
        if (ours && LINK_PATH.test(link.pathname) && !link.search && !link.hash) return { url: link.pathname };
      } catch {
        /* Resposta ilegível: cai no erro abaixo. A mensagem do erro pode trazer o código, então não é registrada. */
      }
      console.error('[conta] link de troca do cartão fora do esperado: confira Email__CustomerAreaUrl na API e ALLOWED_ORIGINS no site');
      throw new AppError(503, 'AREA_INDISPONIVEL', UNAVAILABLE);
    }
    if (response.status === 401 || response.status === 400) {
      throw unauthorized('Link inválido ou vencido. Peça um novo link de acesso.');
    }
    if (response.status === 409) throw new AppError(409, 'SEM_CARTAO', NO_CARD);
    if (response.status === 429) throw tooManyRequests('Muitos pedidos agora. Aguarde um minuto e tente de novo.', 60);
    console.error(`[conta] API respondeu ${response.status} ao pedido de troca do cartão`);
    throw new AppError(503, 'AREA_INDISPONIVEL', UNAVAILABLE);
  }

  async function summary(input, { clientKey = 'desconhecido' } = {}) {
    const token = accessToken(input);

    if (!summaryLimiter.hit(clientKey)) {
      throw tooManyRequests('Muitas consultas seguidas. Aguarde um minuto e abra a página de novo.', 60);
    }

    const response = await callApi('api/v1/site/account/summary', { token });
    const text = await response.text();
    if (response.ok) {
      try {
        return JSON.parse(text);
      } catch {
        throw new AppError(503, 'AREA_INDISPONIVEL', UNAVAILABLE);
      }
    }
    if (response.status === 401 || response.status === 400) {
      throw unauthorized('Link inválido ou vencido. Peça um novo link de acesso.');
    }
    console.error(`[conta] API respondeu ${response.status} ao resumo`);
    throw new AppError(503, 'AREA_INDISPONIVEL', UNAVAILABLE);
  }

  return { requestLink, summary, cardUpdateLink };
}
