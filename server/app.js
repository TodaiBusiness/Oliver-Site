/* =========================================================================
   Aplicação HTTP: rotas, autenticação, autorização e tratamento de erro.

   Princípio central: NADA é autorizado no front-end. Toda rota protegida
   declara `auth: true` (exige sessão) e/ou `role: ADMIN`. Esconder um botão
   é cosmético — quem barra é este arquivo.
   ========================================================================= */

import { createHash } from 'node:crypto';
import { AUDIT_ACTIONS, LIMITS, PORTAL, ROLES, SECURITY, config } from './config.js';
import { createContext } from './context.js';
import { createRouter } from './http/router.js';
import {
  parseCookies,
  analyticsConsented,
  serializeClearedPortalCookie,
  serializeClearedSessionCookie,
  serializePortalCookie,
  serializeSessionCookie,
} from './http/cookies.js';
import {
  AppError,
  badRequest,
  forbidden,
  notFound,
  tooManyRequests,
  unauthorized,
} from './http/errors.js';
import { clientAddress } from './http/clientAddress.js';
import { createServiceAuth } from './http/serviceAuth.js';
import { createRateLimiter, createWindowCounter } from './http/rateLimit.js';
import { parsePagination, pick, toId } from './http/validation.js';
import { authService } from './services/auth.js';
import { projectsService } from './services/projects.js';
import { requestsService } from './services/requests.js';
import { clientsService } from './services/clients.js';
import { messagesService } from './services/messages.js';
import { attachmentsService } from './services/attachments.js';
import { panelProjectsService } from './services/panelProjects.js';
import { panelClientsService } from './services/panelClients.js';
import { panelConversationsService, parseServiceId } from './services/panelConversations.js';
import { panelInboxService } from './services/panelInbox.js';
import { quoteRequestsService } from './services/quoteRequests.js';
import { checkoutService } from './services/checkout.js';
import { subscribeService } from './services/subscribe.js';
import { subscribeQuoteService } from './services/subscribeQuote.js';
import { cardUpdateService } from './services/cardUpdate.js';
import { accountService } from './services/account.js';
import { analyticsService, parseDays } from './services/analytics.js';
import { accountSecurityService } from './services/accountSecurity.js';
import { twoFactorService } from './services/twoFactor.js';
import { passwordResetService } from './services/passwordReset.js';
import { maintenanceService } from './services/maintenance.js';
import { portalApiClient } from './services/portalApi.js';
import { portalService } from './services/portal.js';
import { cepService, isCep } from './services/cep.js';
import { createMailer } from './services/mailer.js';
import { registrationAlertService } from './services/registrationAlert.js';
import {
  EVENT_STREAM_HEADERS,
  createMessageEvents,
  createMessageHooks,
  sessionAliveChecker,
} from './services/messageEvents.js';
import { messageNotifyService } from './services/messageNotify.js';
import { healthService } from './services/health.js';
import { runWithRequest } from './http/requestContext.js';
import { clipUserAgent } from './http/userAgent.js';
import { normalizeEmail } from './http/validation.js';

/* Toda resposta JSON da API: nada de cache (há dado de sessão e de conta),
   sem adivinhação de tipo e sem uso por outra origem (CORP). O servidor
   estático acrescenta CSP/HSTS/etc. (server/http/securityHeaders.js). */
const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

/** Partes do endereço que o portal aceita (o resto do corpo é descartado). */
const ADDRESS_FIELDS = ['cep', 'rua', 'numero', 'complemento', 'bairro', 'cidade', 'uf'];

/** Métodos que alteram estado — só eles precisam de checagem de origem. */
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/* Login e cadastro rodam scrypt (caro de propósito): sem teto por IP, poucas
   requisições bastam para travar o processo. O bloqueio por e-mail do login
   continua valendo; este é o teto por endereço. */
const AUTH_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_PER_IP = 20;
const REGISTER_MAX_PER_IP = 5;
const REGISTER_HOUR_MS = 60 * 60 * 1000;
const REGISTER_MAX_PER_IP_HOUR = 15;
/* Operações sensíveis de quem JÁ está logado (trocar senha, 2FA): por usuário. */
const SENSITIVE_MAX_PER_USER = 10;
/* Recuperação de senha: por IP e, mais apertado, por e-mail. */
const FORGOT_MAX_PER_IP = 5;
const FORGOT_MAX_PER_EMAIL = 3;
const FORGOT_EMAIL_WINDOW_MS = 60 * 60 * 1000;
const RESET_MAX_PER_IP = 10;
/* Consulta de CEP do formulário de endereço: quem digita faz poucas por pedido.
   Teto por IP para ninguém usar o site como proxy grátis de ViaCEP/BrasilAPI. */
const CEP_WINDOW_MS = 10 * 60 * 1000;
const CEP_MAX_PER_IP = 60;

/* Coleta de visitas: uma por página aberta. 30 por minuto por IP cobre quem
   navega rápido (uma página a cada 2 s, sustentado); o teto diário de 1500 por
   IP limita um script a isso (antes, ~172 mil por dia). Origin e user agent são
   forjáveis fora do navegador: isto é custo, não prova. */
const COLLECT_WINDOW_MS = 60 * 1000;
const COLLECT_MAX_PER_IP = 30;
const COLLECT_DAY_MS = 24 * 60 * 60 * 1000;
const COLLECT_MAX_PER_IP_DAY = 1500;

/* Endpoints de serviço (Panel → site): poucas chamadas, mas vindas de um único
   IP (a API do Panel). Teto folgado para o uso normal (polling de 30 s) e um
   teto bem menor só para chave errada. */
const SERVICE_WINDOW_MS = 60 * 1000;
const SERVICE_FAIL_WINDOW_MS = 10 * 60 * 1000;
const SERVICE_FAIL_MAX_PER_IP = 20;

/* O corpo legítimo tem poucas dezenas de bytes (a coleta grava numa única
   instrução). Teto próprio, bem abaixo do global (pensado para upload). */
export const COLLECT_MAX_BODY_BYTES = 2048;

/* Os endpoints de serviço que aceitam imagem: resposta do Panel e imagem de projeto. */
const SERVICE_IMAGE_PATH = /^\/api\/service\/(conversations\/[^/]+\/messages|projects\/[^/]+\/image)$/;

/**
 * Teto de corpo por caminho; `null` = vale o teto global do servidor.
 * `serviceAuthorized`: a chave de serviço já foi conferida ANTES de ler o corpo;
 * só então os POSTs com imagem (base64) ganham o teto maior.
 */
export function bodyLimitFor(path, { serviceAuthorized = false } = {}) {
  if (path === '/api/analytics/collect') return COLLECT_MAX_BODY_BYTES;
  if (path === '/api/subscribe' || path === '/api/card-update') return SECURITY.AUTH_MAX_BODY_BYTES;
  if (typeof path === 'string' && path.startsWith('/api/service/')) {
    return serviceAuthorized && SERVICE_IMAGE_PATH.test(path)
      ? LIMITS.SERVICE_IMAGE_MAX_BODY_BYTES
      : LIMITS.SERVICE_MAX_BODY_BYTES;
  }
  /* Login, cadastro, 2FA, troca de senha: poucas dezenas de bytes. O teto
     global (feito para a imagem do chat) não faz sentido aqui. */
  if (typeof path === 'string' && path.startsWith('/api/auth/')) return SECURITY.AUTH_MAX_BODY_BYTES;
  /* Portal da loja: cadastro, login e pedido (até 100 itens) cabem em 32 KB. */
  if (typeof path === 'string' && path.startsWith('/api/portal/')) return PORTAL.MAX_BODY_BYTES;
  return null;
}

/**
 * Defesa de CSRF: quem altera estado precisa provar que veio do próprio site.
 * `Origin` manda; sem ele, `Referer`; sem os dois, `Sec-Fetch-Site`. Navegador
 * nenhum faz POST cross-site sem ao menos um desses (e os que não mandam
 * `Origin` mandam os outros). Sem NENHUM dos três é script/cliente fora do
 * navegador, que não é o vetor de CSRF e é recusado de qualquer forma quando há
 * origens configuradas.
 */
export function isTrustedRequestOrigin(headers, allowedOrigins) {
  if (headers.origin !== undefined) return allowedOrigins.includes(headers.origin);
  if (headers.referer) {
    try {
      return allowedOrigins.includes(new URL(headers.referer).origin);
    } catch {
      return false;
    }
  }
  const site = headers['sec-fetch-site'];
  return site === 'same-origin' || site === 'none';
}

/**
 * `quoteRequests` entra por parâmetro para os testes poderem trocar o `fetch`
 * que fala com a API de licenciamento — sem isso, testar o formulário de
 * orçamento exigiria rede de verdade.
 */
export function createApp(
  db,
  {
    allowedOrigins = [],
    quoteRequests = quoteRequestsService(),
    checkout = checkoutService(),
    subscribe = subscribeService(),
    subscribeQuote = subscribeQuoteService(),
    cardUpdate = cardUpdateService(),
    portalApi = portalApiClient(),
    portalOptions = {},
    cep = cepService(),
    cepMaxPerIp = CEP_MAX_PER_IP,
    account = accountService({ allowedOrigins }),
    mailer = createMailer(),
    registrationAlert = registrationAlertService(),
    forgotMinMs = 1200,
    vault,
    analytics = analyticsService(db, { readKey: config.analytics.readKey, allowedOrigins }),
    adminEnabled = config.siteAdminEnabled,
    serviceKey = config.service.apiKey,
    serviceRatePerMin = config.service.ratePerMin,
    eventsOptions = {},
    notifyOptions = {},
    health = healthService(db),
  } = {}
) {
  const ctx = createContext(db, vault ? { vault } : undefined);
  const auth = authService(ctx, { adminEnabled, registrationAlert });
  const serviceAuth = createServiceAuth(serviceKey);
  const accountSecurity = accountSecurityService(ctx);
  const twoFactor = twoFactorService(ctx);
  const passwordReset = passwordResetService(ctx, { mailer, minDurationMs: forgotMinMs });
  const maintenance = maintenanceService(ctx);
  const portal = portalService(ctx, { api: portalApi, mailer, minDurationMs: forgotMinMs, ...portalOptions });
  const projects = projectsService(ctx);
  const requests = requestsService(ctx);
  const attachments = attachmentsService(ctx, requests);
  /* Tempo real (SSE) e aviso por e-mail: ver services/messageEvents.js e messageNotify.js. */
  const events = createMessageEvents({ isSessionAlive: sessionAliveChecker(ctx), ...eventsOptions });
  const notify = messageNotifyService(ctx, { mailer, allowedOrigins, ...notifyOptions });
  const messageHooks = createMessageHooks({ events, notify });
  const messages = messagesService(ctx, requests, attachments, messageHooks);
  const panelConversations = panelConversationsService(ctx, messageHooks);
  const panelInbox = panelInboxService(ctx);
  const panelProjects = panelProjectsService(ctx, projects);
  const panelClients = panelClientsService(ctx, requests, { mailer });
  const clients = clientsService(ctx);

  const router = createRouter();
  const loginLimiter = createRateLimiter({ max: LOGIN_MAX_PER_IP, windowMs: AUTH_WINDOW_MS });
  const registerLimiter = createRateLimiter({
    max: REGISTER_MAX_PER_IP,
    windowMs: AUTH_WINDOW_MS,
  });

  const registerHourLimiter = createRateLimiter({
    max: REGISTER_MAX_PER_IP_HOUR,
    windowMs: REGISTER_HOUR_MS,
  });
  const twoFactorLimiter = createRateLimiter({ max: LOGIN_MAX_PER_IP, windowMs: AUTH_WINDOW_MS });
  const sensitiveLimiter = createRateLimiter({
    max: SENSITIVE_MAX_PER_USER,
    windowMs: AUTH_WINDOW_MS,
  });
  const forgotIpLimiter = createRateLimiter({ max: FORGOT_MAX_PER_IP, windowMs: AUTH_WINDOW_MS });
  const forgotEmailLimiter = createRateLimiter({
    max: FORGOT_MAX_PER_EMAIL,
    windowMs: FORGOT_EMAIL_WINDOW_MS,
  });
  const resetLimiter = createRateLimiter({ max: RESET_MAX_PER_IP, windowMs: AUTH_WINDOW_MS });

  const serviceLimiter = createRateLimiter({ max: serviceRatePerMin, windowMs: SERVICE_WINDOW_MS });
  const serviceFailLimiter = createRateLimiter({
    max: SERVICE_FAIL_MAX_PER_IP,
    windowMs: SERVICE_FAIL_WINDOW_MS,
  });
  const collectLimiter = createRateLimiter({ max: COLLECT_MAX_PER_IP, windowMs: COLLECT_WINDOW_MS });
  /* Janela diária por IP: só um contador em memória, sem lista de instantes. */
  const collectDaily = createWindowCounter({ max: COLLECT_MAX_PER_IP_DAY, windowMs: COLLECT_DAY_MS });

  const limitByIp = (limiter, headers, remoteAddress, message) => {
    if (!limiter.hit(clientAddress(headers, remoteAddress))) throw tooManyRequests(message);
  };

  /* ------------------------------------------------------------ público */

  router.get('/api/projects', async () => ({
    status: 200,
    body: { projects: await projects.listPublic() },
  }));

  /* Imagem enviada pelo Panel. O endereço leva a versão do conteúdo, por isso o cache longo. */
  router.get('/api/projects/:id/image/:version', async ({ params }) => {
    const image = await projects.publicImage(requireId(params.id), params.version);
    return {
      status: 200,
      raw: { ...image, cacheControl: 'public, max-age=31536000, immutable' },
    };
  });

  /* 503 se o banco não responde ou está atrás do código (server/services/health.js). */
  router.get('/api/health', async () => {
    const saude = await health.check();
    if (saude.ok) return { status: 200, body: { ok: true } };
    return { status: 503, body: { ok: false, error: saude.code, message: saude.message } };
  });

  /* Só o que o front precisa saber para montar a navegação. Nada sensível. */
  router.get('/api/config/public', async () => ({
    status: 200,
    body: { adminEnabled: adminEnabled === true },
  }));

  /* Visitas do site (agregado, sem IP nem cookie — docs/VISITANTES.md; só com consentimento). Não há
     CORS: só a própria origem do site pode chamar; sem `Origin` válido a
     requisição é recusada. Bot, DNT e Sec-GPC respondem 202 sem registrar. */
  router.post('/api/analytics/collect', async ({ body, headers, remoteAddress }) => {
    if (allowedOrigins.length && !allowedOrigins.includes(headers.origin)) {
      throw forbidden('Origem não autorizada.');
    }
    /* Sem o aceite das estatísticas (cookie todai_consent) nada é gravado. */
    if (!analyticsConsented(headers.cookie)) return { status: 204 };
    const collectIp = clientAddress(headers, remoteAddress);
    if (!collectLimiter.hit(collectIp) || !collectDaily.hit(collectIp)) {
      throw tooManyRequests('Muitas requisições.');
    }
    if (Buffer.byteLength(JSON.stringify(body ?? {})) > COLLECT_MAX_BODY_BYTES) {
      throw new AppError(413, 'CORPO_GRANDE_DEMAIS', 'O corpo da requisição passa do tamanho permitido.');
    }
    const input = pick(body, ['path', 'referrer', 'entry', 'utmCampaign', 'utmSource']);
    try {
      await analytics.collect({ headers, remoteAddress, body: input });
    } catch (error) {
      /* Medir visita nunca pode derrubar o site. */
      console.error('[analytics] coleta falhou:', error?.message);
    }
    return { status: 202, body: { ok: true } };
  });

  /* Relatório para a API de licenciamento / Panel Desktop. Sem
     ANALYTICS_READ_KEY (ou curta demais) a rota responde 503 e nunca abre. */
  router.get('/api/analytics/report', async ({ query, headers }) => {
    if (!analytics.enabled) {
      throw new AppError(503, 'ANALYTICS_DESLIGADO', 'O relatório de visitas não está configurado.');
    }
    if (!analytics.authorize(headers['x-analytics-key'])) throw unauthorized('Chave inválida.');
    const days = parseDays(query.days);
    if (days === null) throw badRequest('O parâmetro days deve ser um inteiro de 1 a 400.');
    return { status: 200, body: await analytics.report(days) };
  });

  /* Orçamento pedido por visitante, sem conta. Não grava no banco daqui: vai
     para a API de licenças TODAI, onde o Panel Desktop lê. `pick` mantém a
     mesma regra das outras rotas — mandar `status` ou `customerId` junto não
     tem efeito, e quem chega pelo formulário não escolhe a situação do próprio
     pedido. */
  router.post('/api/quote-requests', async ({ body, headers, remoteAddress }) => {
    const input = pick(body, [
      'requesterName',
      'requesterEmail',
      'requesterPhone',
      'company',
      'subject',
      'description',
    ]);
    const created = await quoteRequests.create(input, {
      clientKey: clientAddress(headers, remoteAddress),
    });
    return { status: 201, body: { quoteRequest: created } };
  });

  /* Compra do sistema. Também sem conta: quem compra ainda não é cliente. O
     pedido vai para a API de licenciamento, que cria o cliente e o link de
     pagamento; a licença só sai depois do pagamento confirmado lá. `pick`
     limita o que entra: `price`, `plan` ou `customerId` no corpo não têm
     efeito, e o preço é calculado do outro lado. */
  router.post('/api/checkout', async ({ body, headers, remoteAddress }) => {
    const input = pick(body, [
      'companyName',
      'contactName',
      'taxId',
      'email',
      'phone',
      'devices',
      'acceptTerms',
    ]);
    const result = await checkout.create(input, {
      clientKey: clientAddress(headers, remoteAddress),
    });
    return { status: 200, body: result };
  });

  /* Cotação antes de confirmar: cobrado hoje e próximo vencimento. Nunca
     falha por causa da API central: cai na estimativa local ({estimated:true}). */
  router.get('/api/subscribe/quote', async ({ query, headers, remoteAddress }) => {
    const input = pick(query, ['devices', 'billingDay', 'cycle', 'method', 'addons', 'installOffer']);
    const result = await subscribeQuote.quote(input, {
      clientKey: clientAddress(headers, remoteAddress),
    });
    return { status: 200, body: result };
  });

  /* Assinatura no cartão ou no Pix (Asaas, pela API de licenciamento). O corpo
     traz dados de cartão: este handler não os registra em lugar nenhum, e o
     serviço só devolve status, bandeira, final do cartão, datas e valores. */
  router.post('/api/subscribe', async ({ body, headers, remoteAddress }) => {
    const input = pick(body, [
      'companyName',
      'contactName',
      'taxId',
      'email',
      'phone',
      'devices',
      'billingDay',
      'cycle',
      'method',
      'addons',
      'installPrice',
      'installOffer',
      'acceptTerms',
      'card',
      'holder',
    ]);
    try {
      const result = await subscribe.create(input, {
        clientKey: clientAddress(headers, remoteAddress),
      });
      return { status: 200, body: result };
    } catch (error) {
      /* A tela vai cotar de novo: não pode receber o preço guardado. */
      if (['INSTALACAO_MUDOU', 'OFERTA_VENCIDA'].includes(error.code)) subscribeQuote.clear();
      throw error;
    }
  });

  /* A tela do Pix pergunta aqui se o pagamento caiu. */
  router.get('/api/subscribe/pix/:purchaseId', async ({ params, headers, remoteAddress }) => ({
    status: 200,
    body: await subscribe.pixStatus(params.purchaseId, { clientKey: clientAddress(headers, remoteAddress) }),
  }));

  /* Troca do cartão. O código do link vem no corpo das duas chamadas, para não
     aparecer em endereço nenhum; o cartão segue a mesma regra da assinatura. */
  router.post('/api/card-update/summary', async ({ body, headers, remoteAddress }) => ({
    status: 200,
    body: await cardUpdate.summary(pick(body, ['token']), { clientKey: clientAddress(headers, remoteAddress) }),
  }));

  router.post('/api/card-update', async ({ body, headers, remoteAddress }) => ({
    status: 200,
    body: await cardUpdate.update(pick(body, ['token', 'card', 'holder']), { clientKey: clientAddress(headers, remoteAddress) }),
  }));

  /* Área do cliente comprador: pedir o link de acesso por e-mail e, com o
     token do link, ler o resumo da licença. Sem sessão do site: a prova de
     identidade é ter recebido o e-mail. */
  router.post('/api/account/access-link', async ({ body, headers, remoteAddress }) => {
    const input = pick(body, ['taxId', 'email']);
    await account.requestLink(input, { clientKey: clientAddress(headers, remoteAddress) });
    return { status: 202, body: { sent: true } };
  });

  router.post('/api/account/summary', async ({ body, headers, remoteAddress }) => {
    const input = pick(body, ['token']);
    return { status: 200, body: await account.summary(input, { clientKey: clientAddress(headers, remoteAddress) }) };
  });

  /* Botão "Trocar cartão" da Minha licença: o acesso do resumo vira o link de troca. */
  router.post('/api/account/card-update-link', async ({ body, headers, remoteAddress }) => ({
    status: 200,
    body: await account.cardUpdateLink(pick(body, ['token']), { clientKey: clientAddress(headers, remoteAddress) }),
  }));

  /* ----------------------------------------------- portal da loja (/l/:slug)

     BFF do portal: contas próprias (portal_*), cookie por loja e a API da loja
     por trás. Nada daqui usa `users`/`oi_session`. Escrita exige o cabeçalho
     X-Portal-Request (e, com origens configuradas, Origin do próprio site). */

  const portalIp = (headers, remoteAddress) => clientAddress(headers, remoteAddress);
  /* Sessão lembrada renovada neste uso: guarda no próprio pedido para a resposta reenviar o cookie (ver `portalRoute`). */
  const portalAccount = async (request) => {
    const account = await portal.requireAccount(request.params.slug, request.headers);
    if (account.renew) request.portalRenew = account.renew;
    return account;
  };
  /* Rotas com sessão: "Continuar conectado" vale 60 dias renovados a cada uso, então o cookie volta com o prazo novo. */
  const portalRoute = (handler) => async (request) => {
    const result = await handler(request);
    if (request.portalRenew) {
      const cookie = serializePortalCookie(request.params.slug, request.portalRenew.token, { maxAgeMs: request.portalRenew.maxAgeMs });
      result.cookies = [...(result.cookies ?? []), cookie];
    }
    return result;
  };
  const sessionCookie = (slug, session) => serializePortalCookie(slug, session.token, { maxAgeMs: session.cookieMaxAgeMs });

  router.get('/api/portal/:slug/vitrine', async ({ params, headers, remoteAddress }) => ({
    status: 200,
    body: await portal.vitrine(params.slug, portalIp(headers, remoteAddress), (storeId) => {
      /* Não espera: contar a visita nunca atrasa nem derruba a loja. */
      analytics
        .collectPortal({ storeId, headers, remoteAddress })
        .catch((error) => console.error('[analytics] visita do portal não contada:', error?.message));
    }),
  }));

  router.get('/api/portal/:slug/logo', async ({ params, headers, remoteAddress }) => {
    const image = await portal.logo(params.slug, portalIp(headers, remoteAddress));
    /* ETag pelo conteúdo: a logo trocada no PDV muda o hash; sem troca, o navegador revalida com 304. */
    const etag = `"${createHash('sha256').update(image.buffer).digest('hex').slice(0, 32)}"`;
    const igual = String(headers?.['if-none-match'] ?? '')
      .split(',')
      .some((tag) => tag.trim().replace(/^W\//, '') === etag);
    return {
      status: igual ? 304 : 200,
      raw: {
        buffer: igual ? Buffer.alloc(0) : image.buffer,
        contentType: image.mime,
        filename: 'logo',
        cacheControl: 'public, max-age=300',
        etag,
      },
    };
  });

  router.get('/api/portal/:slug/pagina/:hash', async ({ params, headers, remoteAddress }) => {
    const image = await portal.pageImage(params.slug, params.hash, portalIp(headers, remoteAddress));
    return {
      status: 200,
      raw: { buffer: image.buffer, contentType: image.mime, filename: 'pagina', cacheControl: 'public, max-age=3600' },
    };
  });

  router.get('/api/portal/:slug/produtos/:id/imagem', async ({ params, headers, remoteAddress }) => {
    const image = await portal.productImage(params.slug, params.id, portalIp(headers, remoteAddress));
    return {
      status: 200,
      raw: { buffer: image.buffer, contentType: image.mime, filename: 'produto', cacheControl: 'public, max-age=3600' },
    };
  });

  router.get('/api/portal/:slug/produtos/:id/fotos/:hash', async ({ params, headers, remoteAddress }) => {
    const image = await portal.productPhoto(params.slug, params.id, params.hash, portalIp(headers, remoteAddress));
    return {
      status: 200,
      raw: { buffer: image.buffer, contentType: image.mime, filename: 'produto', cacheControl: 'public, max-age=3600' },
    };
  });

  router.post('/api/portal/:slug/register', async ({ params, body, headers, remoteAddress }) => {
    const input = pick(body, ['name', 'email', 'phone', 'password', 'type', 'business', 'document', 'address', 'acceptPrivacy']);
    await portal.register(params.slug, input, { ip: portalIp(headers, remoteAddress), headers });
    return {
      status: 202,
      body: { ok: true, message: 'Cadastro recebido. Entre com o seu e-mail e a senha que você criou.' },
    };
  });

  router.post('/api/portal/:slug/login', async ({ params, body, headers, remoteAddress }) => {
    const input = pick(body, ['email', 'password', 'remember']);
    const result = await portal.login(params.slug, input, {
      ip: portalIp(headers, remoteAddress),
      userAgent: clipUserAgent(headers['user-agent']),
      headers,
    });
    return {
      status: 200,
      body: { account: result.account },
      cookies: [sessionCookie(params.slug, result)],
    };
  });

  /* Pedido sem cadastro (contrato v2 §5): cria a conta de convidado e já abre a sessão neste aparelho. */
  router.post('/api/portal/:slug/convidado', async ({ params, body, headers, remoteAddress }) => {
    const input = pick(body, ['nome', 'telefone', 'endereco', 'acceptPrivacy', 'remember']);
    const result = await portal.guest(params.slug, input, {
      ip: portalIp(headers, remoteAddress),
      userAgent: clipUserAgent(headers['user-agent']),
      headers,
    });
    return { status: 201, body: { account: result.account }, cookies: [sessionCookie(params.slug, result)] };
  });

  /* Cotação do frete (contrato v2 §3): pública, com o teto das escritas. `enderecoPartes` vai junto para a API localizar melhor. */
  router.post('/api/portal/:slug/frete', async ({ params, body, headers, remoteAddress }) => {
    const input = pick(body, ['endereco', 'enderecoPartes']);
    if (input.enderecoPartes && typeof input.enderecoPartes === 'object') input.enderecoPartes = pick(input.enderecoPartes, ADDRESS_FIELDS);
    return { status: 200, body: await portal.frete(params.slug, input, { ip: portalIp(headers, remoteAddress), headers }) };
  });

  /* Prévia do cupom no carrinho: pública, com teto próprio; com sessão, a API confere também as regras por cliente. */
  router.post('/api/portal/:slug/cupom', async ({ params, body, headers, remoteAddress }) => {
    const input = pick(body, ['codigo', 'subtotal']);
    return { status: 200, body: await portal.cupom(params.slug, input, { ip: portalIp(headers, remoteAddress), headers }) };
  });

  /* CEP do formulário de endereço: este servidor consulta ViaCEP (e BrasilAPI se cair); o navegador
     nunca fala com terceiros (a CSP continua só com a própria origem). Pública, leitura, teto por IP. */
  const cepLimiter = createRateLimiter({ max: cepMaxPerIp, windowMs: CEP_WINDOW_MS });
  router.get('/api/cep/:cep', async ({ params, headers, remoteAddress }) => {
    if (!isCep(params.cep)) {
      return { status: 400, body: { error: 'cep_invalid', code: 'cep_invalid', message: 'O CEP precisa ter 8 números.' } };
    }
    if (!cepLimiter.hit(portalIp(headers, remoteAddress))) {
      throw tooManyRequests('Muitas consultas de CEP. Aguarde alguns minutos ou preencha o endereço.');
    }
    let found;
    try {
      found = await cep.lookup(params.cep);
    } catch {
      return { status: 503, body: { error: 'cep_unavailable', code: 'cep_unavailable', message: 'Não deu para consultar o CEP agora.' } };
    }
    if (!found) return { status: 404, body: { error: 'cep_not_found', code: 'cep_not_found', message: 'CEP não encontrado.' } };
    return { status: 200, body: found };
  });

  /* Cardápio com preço de varejo sem conta: só loja que aceita pedido sem cadastro (e se a API responder sem contaId). */
  router.get('/api/portal/:slug/cardapio', async ({ params, headers, remoteAddress }) => ({
    status: 200,
    body: await portal.cardapio(params.slug, portalIp(headers, remoteAddress)),
  }));

  router.post('/api/portal/:slug/conta/senha', portalRoute(async (request) => {
    const account = await portalAccount(request);
    const input = pick(request.body, ['email', 'password']);
    return { status: 200, body: await portal.upgradeGuest(request.params.slug, account, input, { headers: request.headers }) };
  }));

  router.post('/api/portal/:slug/enderecos', portalRoute(async (request) => {
    const account = await portalAccount(request);
    const input = pick(request.body, ['enderecos']);
    if (Array.isArray(input.enderecos)) {
      input.enderecos = input.enderecos
        .slice(0, 20)
        .map((e) => pick(e && typeof e === 'object' ? e : {}, ['apelido', ...ADDRESS_FIELDS]));
    }
    return { status: 200, body: await portal.saveAddresses(request.params.slug, account, input, { headers: request.headers }) };
  }));

  router.post('/api/portal/:slug/logout', async ({ params, headers }) => ({
    status: 200,
    body: await portal.logout(params.slug, headers),
    cookies: [serializeClearedPortalCookie(params.slug)],
  }));

  router.post('/api/portal/:slug/forgot', async ({ params, body, headers, remoteAddress }) => {
    const { email } = pick(body, ['email']);
    await portal.requestReset(params.slug, email, { ip: portalIp(headers, remoteAddress), headers });
    return {
      status: 202,
      body: { ok: true, message: 'Se existir uma conta com este e-mail, enviaremos um link para criar uma nova senha.' },
    };
  });

  router.post('/api/portal/:slug/reset', async ({ params, body, headers, remoteAddress }) => {
    const input = pick(body, ['token', 'password']);
    return {
      status: 200,
      body: await portal.resetPassword(params.slug, input, { ip: portalIp(headers, remoteAddress), headers }),
    };
  });

  router.get('/api/portal/:slug/me', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return { status: 200, body: await portal.me(request.params.slug, account) };
  }));

  router.get('/api/portal/:slug/catalogo', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return { status: 200, body: await portal.catalogo(request.params.slug, account) };
  }));

  router.post('/api/portal/:slug/pedidos', portalRoute(async (request) => {
    const account = await portalAccount(request);
    const input = pick(request.body, ['itens', 'entrega', 'pagamento', 'formaPagamento', 'trocoPara', 'observacao', 'cupom', 'idempotencyKey']);
    if (input.entrega && typeof input.entrega === 'object') {
      input.entrega = pick(input.entrega, ['tipo', 'endereco', 'enderecoPartes', 'data', 'faixa']);
      if (input.entrega.enderecoPartes && typeof input.entrega.enderecoPartes === 'object') {
        input.entrega.enderecoPartes = pick(input.entrega.enderecoPartes, ADDRESS_FIELDS);
      }
    }
    if (Array.isArray(input.itens)) input.itens = input.itens.map((item) => pick(item, ['produtoId', 'quantidade', 'escolhas', 'observacao']));
    const pedido = await portal.createOrder(request.params.slug, account, input, { headers: request.headers });
    return { status: 201, body: { pedido } };
  }));

  router.get('/api/portal/:slug/pedidos', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return { status: 200, body: await portal.listOrders(request.params.slug, account) };
  }));

  router.get('/api/portal/:slug/pedidos/:id', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return { status: 200, body: await portal.getOrder(request.params.slug, account, request.params.id) };
  }));

  router.post('/api/portal/:slug/pedidos/:id/cancelar', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return {
      status: 200,
      body: await portal.cancelOrder(request.params.slug, account, request.params.id, { headers: request.headers }),
    };
  }));

  /* Agenda (Parte 5): sessão da conta; `contaId` SEMPRE o da sessão. */
  /* Serviços, preços e horários livres: públicos, para a pessoa escolher antes de se identificar. */
  router.get('/api/portal/:slug/agenda', async ({ params, headers, remoteAddress }) => ({
    status: 200,
    body: await portal.agenda(params.slug, portalIp(headers, remoteAddress)),
  }));

  router.get('/api/portal/:slug/agenda/horarios', async ({ params, query, headers, remoteAddress }) => ({
    status: 200,
    body: await portal.horarios(params.slug, portalIp(headers, remoteAddress), pick(query, ['servicos', 'profissionalId', 'data', 'porte'])),
  }));

  router.get('/api/portal/:slug/agenda/vagas', async ({ params, query, headers, remoteAddress }) => ({
    status: 200,
    body: await portal.vagas(params.slug, portalIp(headers, remoteAddress), pick(query, ['servicos', 'profissionalId', 'de', 'dias', 'porte'])),
  }));

  router.post('/api/portal/:slug/agendamentos', portalRoute(async (request) => {
    const account = await portalAccount(request);
    const input = pick(request.body, ['servicos', 'profissionalId', 'inicio', 'pet', 'porte', 'observacao', 'idempotencyKey', 'emailContato']);
    if (input.pet && typeof input.pet === 'object') input.pet = pick(input.pet, ['nome', 'especie', 'raca', 'porte']);
    const agendamento = await portal.createBooking(request.params.slug, account, input, {
      headers: request.headers,
      ip: portalIp(request.headers, request.remoteAddress),
    });
    return { status: 201, body: { agendamento } };
  }));

  router.get('/api/portal/:slug/agendamentos', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return { status: 200, body: await portal.listBookings(request.params.slug, account) };
  }));

  router.get('/api/portal/:slug/agendamentos/:id', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return { status: 200, body: await portal.getBooking(request.params.slug, account, request.params.id) };
  }));

  router.post('/api/portal/:slug/agendamentos/:id/cancelar', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return {
      status: 200,
      body: await portal.cancelBooking(request.params.slug, account, request.params.id, { headers: request.headers }),
    };
  }));

  router.post('/api/portal/:slug/agendamentos/:id/remarcar', portalRoute(async (request) => {
    const account = await portalAccount(request);
    const input = pick(request.body, ['novoInicio', 'profissionalId']);
    return {
      status: 200,
      body: await portal.rescheduleBooking(request.params.slug, account, request.params.id, input, { headers: request.headers }),
    };
  }));

  router.get('/api/portal/:slug/fiado', portalRoute(async (request) => {
    const account = await portalAccount(request);
    return { status: 200, body: await portal.fiado(request.params.slug, account) };
  }));

  /* --------------------------------------------------------- autenticação */

  router.post('/api/auth/register', async ({ body, headers, remoteAddress }) => {
    limitByIp(
      registerLimiter,
      headers,
      remoteAddress,
      'Muitos cadastros deste endereço agora há pouco. Aguarde alguns minutos.'
    );
    limitByIp(
      registerHourLimiter,
      headers,
      remoteAddress,
      'Muitos cadastros deste endereço. Tente novamente mais tarde.'
    );
    /* Só estes campos são lidos: enviar `role` junto não tem efeito. */
    const input = pick(body, ['name', 'company', 'email', 'phone', 'password']);
    return { status: 201, body: await auth.register(input) };
  });

  const requestMeta = (headers, remoteAddress) => ({
    ip: clientAddress(headers, remoteAddress),
    userAgent: clipUserAgent(headers['user-agent']),
  });

  router.post('/api/auth/login', async ({ body, headers, remoteAddress }) => {
    limitByIp(
      loginLimiter,
      headers,
      remoteAddress,
      'Muitas tentativas de login deste endereço. Aguarde alguns minutos e tente novamente.'
    );
    await maintenance.maybeRun();
    const input = pick(body, ['email', 'password']);
    const result = await auth.login(input, requestMeta(headers, remoteAddress));

    /* Conta com 2FA: ainda NÃO há sessão nem cookie, só o desafio. */
    if (result.twoFactorRequired) {
      return {
        status: 200,
        body: {
          twoFactorRequired: true,
          challenge: result.challenge,
          expiresAt: result.expiresAt,
        },
      };
    }

    return {
      status: 200,
      body: { user: result.user, expiresAt: result.expiresAt },
      cookies: [serializeSessionCookie(result.token, { maxAgeMs: SECURITY.SESSION_TTL_MS })],
    };
  });

  router.post('/api/auth/login/2fa', async ({ body, headers, remoteAddress }) => {
    limitByIp(
      twoFactorLimiter,
      headers,
      remoteAddress,
      'Muitas tentativas deste endereço. Aguarde alguns minutos e tente novamente.'
    );
    const input = pick(body, ['challenge', 'code']);
    const result = await auth.loginWithSecondFactor(input, requestMeta(headers, remoteAddress));

    return {
      status: 200,
      body: { user: result.user, expiresAt: result.expiresAt },
      cookies: [serializeSessionCookie(result.token, { maxAgeMs: SECURITY.SESSION_TTL_MS })],
    };
  });

  /* Recuperação de senha. A resposta é a MESMA para e-mail com conta, sem
     conta, e com limite por e-mail estourado; só o limite por IP (que não
     depende do e-mail) e a falta de provedor de e-mail respondem diferente. */
  router.post('/api/auth/forgot', async ({ body, headers, remoteAddress }) => {
    limitByIp(
      forgotIpLimiter,
      headers,
      remoteAddress,
      'Muitos pedidos deste endereço. Aguarde alguns minutos e tente novamente.'
    );
    if (!passwordReset.available) {
      throw new AppError(
        503,
        'EMAIL_INDISPONIVEL',
        'A recuperação de senha está indisponível no momento. Fale com o suporte.'
      );
    }
    const { email } = pick(body, ['email']);
    const normalized = normalizeEmail(email);
    await passwordReset.requestReset(email, {
      allowed: forgotEmailLimiter.hit(normalized || 'vazio'),
      ip: clientAddress(headers, remoteAddress),
    });
    return {
      status: 202,
      body: {
        ok: true,
        message: 'Se existir uma conta com este e-mail, enviaremos um link para redefinir a senha.',
      },
    };
  });

  router.post('/api/auth/reset', async ({ body, headers, remoteAddress }) => {
    limitByIp(
      resetLimiter,
      headers,
      remoteAddress,
      'Muitas tentativas deste endereço. Aguarde alguns minutos e tente novamente.'
    );
    const input = pick(body, ['token', 'password']);
    return {
      status: 200,
      body: await passwordReset.reset(input, { ip: clientAddress(headers, remoteAddress) }),
    };
  });

  router.post(
    '/api/auth/logout',
    async ({ token, user }) => {
      await auth.logout(token, user?.id);
      events.closeSession(user?.sessionId);
      return { status: 200, body: { ok: true }, cookies: [serializeClearedSessionCookie()] };
    },
    { auth: true }
  );

  /* `sessionId` é uso interno (logout, auditoria) e não deve sair na resposta:
     identificador de sessão não é informação de perfil. */
  router.get(
    '/api/auth/me',
    async ({ user }) => {
      const { sessionId, ...publicUser } = user;
      return { status: 200, body: { user: publicUser } };
    },
    { auth: true }
  );

  /* ------------------------------------------- segurança da própria conta */

  const sensitive = (user) => {
    if (!sensitiveLimiter.hit(String(user.id))) {
      throw tooManyRequests('Muitas tentativas. Aguarde alguns minutos e tente novamente.');
    }
  };

  router.post(
    '/api/auth/password',
    async ({ user, body, headers, remoteAddress }) => {
      sensitive(user);
      const input = pick(body, ['currentPassword', 'newPassword']);
      return {
        status: 200,
        body: await accountSecurity.changePassword(user, input, {
          ip: clientAddress(headers, remoteAddress),
        }),
      };
    },
    { auth: true }
  );

  router.get(
    '/api/auth/sessions',
    async ({ user }) => ({ status: 200, body: { sessions: await accountSecurity.listSessions(user) } }),
    { auth: true }
  );

  router.post(
    '/api/auth/sessions/revoke-all',
    async ({ user }) => ({
      status: 200,
      body: await accountSecurity.revokeAll(user),
      cookies: [serializeClearedSessionCookie()],
    }),
    { auth: true }
  );

  router.delete(
    '/api/auth/sessions/:id',
    async ({ user, params }) => ({
      status: 200,
      body: await accountSecurity.revokeSession(user, params.id),
    }),
    { auth: true }
  );

  /* 2FA: só ADMIN (o serviço também confere). */
  router.get(
    '/api/auth/2fa',
    async ({ user }) => ({ status: 200, body: await twoFactor.status(user) }),
    { auth: true }
  );

  router.post(
    '/api/auth/2fa/setup',
    async ({ user, body, headers, remoteAddress }) => {
      sensitive(user);
      const input = pick(body, ['password']);
      return {
        status: 200,
        body: await twoFactor.setup(user, input, { ip: clientAddress(headers, remoteAddress) }),
      };
    },
    { auth: true }
  );

  router.post(
    '/api/auth/2fa/enable',
    async ({ user, body, headers, remoteAddress }) => {
      sensitive(user);
      const input = pick(body, ['code']);
      return {
        status: 200,
        body: await twoFactor.enable(user, input, { ip: clientAddress(headers, remoteAddress) }),
      };
    },
    { auth: true }
  );

  router.post(
    '/api/auth/2fa/disable',
    async ({ user, body, headers, remoteAddress }) => {
      sensitive(user);
      const input = pick(body, ['password', 'code']);
      return {
        status: 200,
        body: await twoFactor.disable(user, input, { ip: clientAddress(headers, remoteAddress) }),
      };
    },
    { auth: true }
  );

  router.post(
    '/api/auth/2fa/recovery-codes',
    async ({ user, body, headers, remoteAddress }) => {
      sensitive(user);
      const input = pick(body, ['password', 'code']);
      return {
        status: 200,
        body: await twoFactor.regenerateRecoveryCodes(user, input, {
          ip: clientAddress(headers, remoteAddress),
        }),
      };
    },
    { auth: true }
  );

  /* ------------------------------------------------------------ cliente */

  router.get(
    '/api/me/projects',
    async ({ user }) => ({ status: 200, body: { projects: await projects.listForUser(user.id) } }),
    { auth: true }
  );

  router.get(
    '/api/me/requests',
    async ({ user, query }) => ({
      status: 200,
      body: { requests: await requests.listMine(user, parsePagination(query)) },
    }),
    { auth: true }
  );

  router.post(
    '/api/me/requests',
    async ({ user, body }) => {
      const input = pick(body, ['type', 'description', 'budget', 'deadline']);
      return { status: 201, body: { request: await requests.create(user, input) } };
    },
    { auth: true }
  );

  router.get(
    '/api/me/summary',
    async ({ user }) => ({
      status: 200,
      body: {
        summary: {
          projects: (await projects.listForUser(user.id)).length,
          requests: (await requests.listMine(user, { limit: 100, offset: 0 })).length,
          unreadMessages: await ctx.messages.countUnreadForUser(user.id),
        },
      },
    }),
    { auth: true }
  );

  /* Aviso por e-mail quando a equipe responde (liga/desliga na própria conta). */
  router.get(
    '/api/me/notifications',
    async ({ user }) => ({
      status: 200,
      body: { notifyEmail: (await ctx.users.getNotifyEmail(user.id)) !== false },
    }),
    { auth: true }
  );

  router.patch(
    '/api/me/notifications',
    async ({ user, body }) => {
      const keys = Object.keys(body ?? {});
      if (keys.length !== 1 || keys[0] !== 'notifyEmail' || typeof body.notifyEmail !== 'boolean') {
        throw badRequest('Envie apenas notifyEmail (verdadeiro ou falso).');
      }
      await ctx.users.setNotifyEmail(user.id, body.notifyEmail);
      return { status: 200, body: { notifyEmail: body.notifyEmail } };
    },
    { auth: true }
  );

  /* Caixa de mensagens — a mesma rota serve cliente e admin; o serviço
     decide o recorte pelo papel de quem está logado. */
  router.get(
    '/api/conversations',
    async ({ user, query }) => ({
      status: 200,
      body: {
        conversations: await messages.listConversations(user, parsePagination(query)),
      },
    }),
    { auth: true }
  );

  /* Só o número, para o indicador do menu não precisar baixar as conversas. */
  router.get(
    '/api/conversations/unread',
    async ({ user }) => ({
      status: 200,
      body: {
        unread: await ctx.messages.countUnreadForViewer({
          viewerId: user.id,
          isAdmin: user.role === ROLES.ADMIN,
        }),
      },
    }),
    { auth: true }
  );

  /* --------------------- solicitação: cliente dono OU admin (regra única) */

  router.get(
    '/api/requests/:id',
    async ({ user, params }) => {
      const id = requireId(params.id);
      return { status: 200, body: { request: await requests.getForViewer(user, id) } };
    },
    { auth: true }
  );

  router.get(
    '/api/requests/:id/messages',
    async ({ user, params, query }) => {
      const id = requireId(params.id);
      return {
        status: 200,
        body: {
          messages: await messages.listForRequest(user, id, parsePagination(query)),
        },
      };
    },
    { auth: true }
  );

  router.post(
    '/api/requests/:id/messages',
    async ({ user, params, body }) => {
      const id = requireId(params.id);
      const { body: text, image } = pick(body, ['body', 'image']);

      /* Só os campos previstos da imagem são lidos. */
      const imagem = image
        ? pick(image, ['dataBase64', 'filename'])
        : null;

      return {
        status: 201,
        body: { message: await messages.send(user, id, text, imagem) },
      };
    },
    { auth: true }
  );

  /* Download da imagem. Responde bytes, não JSON — e sempre com o tipo
     detectado no servidor, nunca com o que o navegador declarou no envio. */
  router.get(
    '/api/attachments/:id',
    async ({ user, params }) => {
      const id = requireId(params.id);
      const arquivo = await attachments.baixar(user, id);

      return {
        status: 200,
        raw: {
          buffer: arquivo.buffer,
          contentType: arquivo.mime,
          filename: arquivo.filename,
        },
      };
    },
    { auth: true }
  );

  /* -------------------------------------------------------------- admin */

  const adminOnly = { auth: true, role: ROLES.ADMIN };

  router.get(
    '/api/admin/summary',
    async () => ({
      status: 200,
      body: {
        summary: {
          clients: await ctx.users.countClients(),
          projects: await ctx.projects.countAll(),
          requests: await ctx.requests.countAll(),
          pendingRequests: await ctx.requests.countByStatus('NOVO'),
          messages: await ctx.messages.countAll(),
        },
      },
    }),
    adminOnly
  );

  router.get(
    '/api/admin/clients',
    async ({ query }) => ({
      status: 200,
      body: {
        clients: await ctx.users.list({
          search: typeof query.search === 'string' ? query.search.trim() : null,
          ...parsePagination(query),
        }),
      },
    }),
    adminOnly
  );

  /* ---- Ficha do cliente + vínculo com projetos ---- */

  router.get(
    '/api/admin/clients/:id',
    async ({ params, query }) => {
      const id = requireId(params.id);
      return { status: 200, body: await clients.getDetail(id, parsePagination(query)) };
    },
    adminOnly
  );

  router.post(
    '/api/admin/clients/:id/projects',
    async ({ user, params, body }) => {
      const clientId = requireId(params.id);
      const { projectId } = pick(body, ['projectId']);
      return {
        status: 200,
        body: await clients.linkProject(user, clientId, requireId(projectId)),
      };
    },
    adminOnly
  );

  router.delete(
    '/api/admin/clients/:id/projects/:projectId',
    async ({ user, params }) => {
      const clientId = requireId(params.id);
      const projectId = requireId(params.projectId);
      return { status: 200, body: await clients.unlinkProject(user, clientId, projectId) };
    },
    adminOnly
  );

  router.get(
    '/api/admin/requests',
    async ({ query }) => ({
      status: 200,
      body: {
        requests: await requests.listAll(
          parsePagination(query),
          typeof query.status === 'string' ? query.status : null
        ),
      },
    }),
    adminOnly
  );

  router.patch(
    '/api/admin/requests/:id/status',
    async ({ user, params, body }) => {
      const id = requireId(params.id);
      const { status } = pick(body, ['status']);
      return { status: 200, body: { request: await requests.updateStatus(user, id, status) } };
    },
    adminOnly
  );

  router.get(
    '/api/admin/projects',
    async ({ query }) => ({
      status: 200,
      body: { projects: await projects.listAll(parsePagination(query)) },
    }),
    adminOnly
  );

  router.post(
    '/api/admin/projects',
    async ({ user, body }) => ({
      status: 201,
      body: { project: await projects.create(user, body) },
    }),
    adminOnly
  );

  router.put(
    '/api/admin/projects/:id',
    async ({ user, params, body }) => {
      const id = requireId(params.id);
      return { status: 200, body: { project: await projects.update(user, id, body) } };
    },
    adminOnly
  );

  router.delete(
    '/api/admin/projects/:id',
    async ({ user, params }) => {
      const id = requireId(params.id);
      return { status: 200, body: await projects.remove(user, id) };
    },
    adminOnly
  );

  router.get(
    '/api/admin/audit',
    async ({ query }) => ({
      status: 200,
      body: { logs: await ctx.audit.list(parsePagination(query)) },
    }),
    adminOnly
  );

  /* ------------------------------------------------- serviço (API do Panel)

     Chamado de servidor para servidor com X-Service-Key; nunca por navegador de
     cliente (sem a chave, nada abre; cookie de sessão é ignorado). As rotas
     marcadas `service: true` passam por `guardService` no despacho. */

  const svc = { service: true };

  /* Id de solicitação/anexo no caminho: só dígitos. */
  const requireServiceId = (raw) => {
    const id = parseServiceId(raw);
    if (!id) throw badRequest('Identificador inválido.');
    return id;
  };

  router.get(
    '/api/service/conversations',
    async ({ query }) => ({
      status: 200,
      body: { conversations: await panelConversations.listConversations(query) },
    }),
    svc
  );

  /* Feed de mudanças, arquivar e modelos de resposta (Panel). Declarada antes de /:id. */
  router.get(
    '/api/service/conversations/changes',
    async ({ query }) => ({ status: 200, body: await panelInbox.changes(query) }),
    svc
  );

  router.post(
    '/api/service/conversations/:id/archive',
    async ({ params, body }) => {
      await panelInbox.archive(requireServiceId(params.id), pick(serviceProjectBody(body), ['actorId', 'actorName']));
      return { status: 204 };
    },
    svc
  );

  router.post(
    '/api/service/conversations/:id/unarchive',
    async ({ params, body }) => {
      await panelInbox.unarchive(requireServiceId(params.id), pick(serviceProjectBody(body), ['actorId', 'actorName']));
      return { status: 204 };
    },
    svc
  );

  router.get(
    '/api/service/templates',
    async () => ({ status: 200, body: { templates: await panelInbox.listTemplates() } }),
    svc
  );

  router.post(
    '/api/service/templates',
    async ({ body }) => ({
      status: 201,
      body: {
        template: await panelInbox.createTemplate(
          pick(serviceProjectBody(body), ['title', 'body', 'actorId', 'actorName'])
        ),
      },
    }),
    svc
  );

  router.put(
    '/api/service/templates/:id',
    async ({ params, body }) => {
      const id = requireServiceId(params.id);
      const input = pick(serviceProjectBody(body), ['title', 'body', 'actorId', 'actorName']);
      return { status: 200, body: { template: await panelInbox.updateTemplate(id, input) } };
    },
    svc
  );

  router.delete(
    '/api/service/templates/:id',
    async ({ params, query }) => {
      await panelInbox.deleteTemplate(requireServiceId(params.id), query);
      return { status: 204 };
    },
    svc
  );

  /* Declarada antes de /:id (o roteador casa o primeiro que servir). */
  router.get(
    '/api/service/conversations/unread',
    async () => ({ status: 200, body: { count: await panelConversations.unreadCount() } }),
    svc
  );

  router.get(
    '/api/service/conversations/:id',
    async ({ params }) => ({
      status: 200,
      body: await panelConversations.getConversation(requireServiceId(params.id)),
    }),
    svc
  );

  router.post(
    '/api/service/conversations/:id/read',
    async ({ params }) => {
      await panelConversations.markRead(requireServiceId(params.id));
      return { status: 204 };
    },
    svc
  );

  router.post(
    '/api/service/conversations/:id/messages',
    async ({ params, body }) => {
      /* Sem imagem vale o teto pequeno; com imagem, o do POST autenticado. */
      const limite = body?.attachment ? LIMITS.SERVICE_IMAGE_MAX_BODY_BYTES : LIMITS.SERVICE_MAX_BODY_BYTES;
      if (Buffer.byteLength(JSON.stringify(body ?? {})) > limite) {
        throw new AppError(413, 'CORPO_GRANDE_DEMAIS', 'O corpo da requisição passa do tamanho permitido.');
      }
      const requestId = requireServiceId(params.id);
      /* Só estes campos são lidos: autor, papel ou data no corpo não têm efeito. */
      const input = pick(body, ['body', 'adminId', 'adminName', 'clientMessageId', 'attachment']);
      if (input.attachment && typeof input.attachment === 'object') {
        input.attachment = pick(input.attachment, ['name', 'contentType', 'dataBase64']);
      }
      return {
        status: 201,
        body: { message: await panelConversations.sendMessage(requestId, input) },
      };
    },
    svc
  );

  router.get(
    '/api/service/attachments/:id',
    async ({ params }) => {
      const arquivo = await panelConversations.downloadAttachment(requireServiceId(params.id));
      return {
        status: 200,
        raw: { buffer: arquivo.buffer, contentType: arquivo.mime, filename: arquivo.filename },
      };
    },
    svc
  );

  /* Projetos do site (tela "Site" do Panel). Corpo ≤ 32 KB (o porteiro já limita a
     leitura; aqui vale também para quem chama `handle` direto). */
  const serviceProjectBody = (body) => {
    if (Buffer.byteLength(JSON.stringify(body ?? {})) > LIMITS.SERVICE_MAX_BODY_BYTES) {
      throw new AppError(413, 'CORPO_GRANDE_DEMAIS', 'O corpo da requisição passa do tamanho permitido.');
    }
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  };

  router.get(
    '/api/service/projects',
    async ({ query }) => ({
      status: 200,
      body: { projects: await panelProjects.list(parsePagination(query)) },
    }),
    svc
  );

  router.get(
    '/api/service/projects/:id',
    async ({ params }) => ({
      status: 200,
      body: { project: await panelProjects.get(requireServiceId(params.id)) },
    }),
    svc
  );

  router.post(
    '/api/service/projects',
    async ({ body }) => ({
      status: 201,
      body: { project: await panelProjects.create(serviceProjectBody(body)) },
    }),
    svc
  );

  router.put(
    '/api/service/projects/:id',
    async ({ params, body }) => {
      const id = requireServiceId(params.id);
      return { status: 200, body: { project: await panelProjects.update(id, serviceProjectBody(body)) } };
    },
    svc
  );

  router.post(
    '/api/service/projects/:id/image',
    async ({ params, body }) => {
      if (Buffer.byteLength(JSON.stringify(body ?? {})) > LIMITS.SERVICE_IMAGE_MAX_BODY_BYTES) {
        throw new AppError(413, 'CORPO_GRANDE_DEMAIS', 'O corpo da requisição passa do tamanho permitido.');
      }
      const id = requireServiceId(params.id);
      const input = pick(body, ['actorId', 'actorName', 'name', 'dataBase64']);
      return { status: 200, body: { project: await panelProjects.setImage(id, input) } };
    },
    svc
  );

  router.delete(
    '/api/service/projects/:id',
    async ({ params, query }) => {
      const result = await panelProjects.remove(requireServiceId(params.id), query);
      if (!result.linked) return { status: 204 };
      return {
        status: 409,
        body: {
          error: 'PROJETO_VINCULADO',
          code: 'PROJETO_VINCULADO',
          message: 'Este projeto está ligado a clientes. Oculte-o em vez de excluir.',
          clientCount: result.linked,
        },
      };
    },
    svc
  );

  /* Callback da API da loja → site: aviso por e-mail ao dono da conta do portal
     (pedido mudou de estado, conta aprovada ou bloqueada). Só com X-Service-Key. */
  router.post(
    '/api/service/portal/eventos',
    async ({ body }) => {
      const input = pick(serviceProjectBody(body), ['slug', 'pedidoId', 'agendamentoId', 'inicio', 'contaId', 'tipo', 'estado', 'motivo', 'aviso']);
      return { status: 202, body: await portal.handleEvent(input) };
    },
    svc
  );

  /* Visitas do portal de uma loja, por dia (a API repassa ao PDV dela). */
  router.get(
    '/api/service/portal/visitas',
    async ({ query }) => {
      const dias = await analytics.portalDaily(query.loja, query.de);
      if (!dias) throw badRequest('Informe loja (id) e, se quiser, de (aaaa-mm-dd).');
      return { status: 200, body: { dias } };
    },
    svc
  );

  /* Contas do site, status de solicitações e atividade (telas do Panel). */
  router.get(
    '/api/service/clients',
    async ({ query }) => ({
      status: 200,
      body: { clients: await panelClients.listClients(query) },
    }),
    svc
  );

  /* Antes de /clients/:id: "pending-count" não pode virar um id. */
  router.get(
    '/api/service/clients/pending-count',
    async () => ({ status: 200, body: await panelClients.countPending() }),
    svc
  );

  router.post(
    '/api/service/clients/:id/approve',
    async ({ params, body }) => {
      const id = requireServiceId(params.id);
      const input = pick(serviceProjectBody(body), ['actorId', 'actorName', 'reason']);
      return { status: 200, body: await panelClients.approveClient(id, input) };
    },
    svc
  );

  router.post(
    '/api/service/clients/:id/reject',
    async ({ params, body }) => {
      const id = requireServiceId(params.id);
      const input = pick(serviceProjectBody(body), ['actorId', 'actorName', 'reason']);
      return { status: 200, body: await panelClients.rejectClient(id, input) };
    },
    svc
  );

  router.post(
    '/api/service/clients/:id/reset-2fa',
    async ({ params, body }) => {
      const id = requireServiceId(params.id);
      const input = pick(serviceProjectBody(body), ['actorId', 'actorName']);
      return { status: 200, body: await panelClients.resetTwoFactor(id, input) };
    },
    svc
  );

  router.get(
    '/api/service/clients/:id',
    async ({ params }) => ({
      status: 200,
      body: await panelClients.getClient(requireServiceId(params.id)),
    }),
    svc
  );

  router.post(
    '/api/service/requests/:id/status',
    async ({ params, body }) => {
      const id = requireServiceId(params.id);
      const input = pick(serviceProjectBody(body), ['status', 'actorId', 'actorName']);
      return { status: 200, body: { request: await panelClients.setRequestStatus(id, input) } };
    },
    svc
  );

  router.get(
    '/api/service/audit',
    async ({ query }) => ({
      status: 200,
      body: { entries: await panelClients.listAudit(query) },
    }),
    svc
  );

  /* ------------------------------------------------------------ execução */

  /**
   * `request`: { method, path, query, headers, body }
   * devolve   { status, headers, body }
   */
  async function handle(request) {
    const headers = normalizeHeaders(request.headers);

    /* IP e user agent da requisição ficam disponíveis para a auditoria. */
    return runWithRequest(
      {
        ip: clientAddress(headers, request.remoteAddress),
        userAgent: clipUserAgent(headers['user-agent']),
      },
      () => dispatch(request, headers)
    );
  }

  /**
   * Porteiro dos endpoints de serviço. Ordem: limite por IP, chave configurada
   * (503), pedido de navegador (403) e, por fim, a chave (401 sem detalhe).
   */
  function guardService(headers, remoteAddress) {
    const ip = clientAddress(headers, remoteAddress);
    if (!serviceLimiter.hit(ip)) throw tooManyRequests('Muitas requisições.');

    if (!serviceAuth.enabled) {
      throw new AppError(503, 'SERVICO_DESLIGADO', 'O serviço não está configurado.');
    }

    /* Navegador sempre manda Origin em POST e em fetch entre origens; a API do
       Panel não. Quem manda é página web, e página web não é cliente deste serviço. */
    if (headers.origin !== undefined) throw forbidden('Requisição não permitida.');

    if (!serviceAuth.authorize(headers['x-service-key'])) {
      if (!serviceFailLimiter.hit(ip)) throw tooManyRequests('Muitas requisições.');
      throw unauthorized('Não autorizado.');
    }
  }

  /**
   * Antes de ler o corpo (server.js): decide o teto de leitura.
   * Em /api/service/* a chave é conferida AQUI, sem ler nada; sem chave válida
   * devolve `reject: true` e o corpo nem é lido (quem chamar responde via
   * `handle` com corpo vazio, que devolve 401/503/403/429 pelo porteiro normal).
   * Não consome limite de taxa: quem consome é o `handle` da mesma requisição.
   */
  function bodyPolicy({ path, headers: rawHeaders = {} }) {
    const normalized = normalizeHeaders(rawHeaders);
    const limit = bodyLimitFor(path);
    if (!(path.startsWith('/api/service/') || path === '/api/service')) return { limit, reject: false };
    const ok =
      serviceAuth.enabled &&
      normalized.origin === undefined &&
      serviceAuth.authorize(normalized['x-service-key']);
    if (!ok) return { limit: 0, reject: true };
    return { limit: bodyLimitFor(path, { serviceAuthorized: true }), reject: false };
  }

  async function dispatch(request, headers) {
    try {
      const method = String(request.method ?? 'GET').toUpperCase();
      const path = String(request.path ?? '');

      /* Administração do site desligada: nada de /api/admin/*, nem para saber
         se a rota existe. (A leitura de analytics fica em /api/analytics/report,
         com a própria chave.) */
      if (!adminEnabled && (path === '/api/admin' || path.startsWith('/api/admin/'))) {
        throw new AppError(
          410,
          'ADMIN_DESATIVADO',
          'A administração agora é feita no Panel TODAI. Esta área do site foi desativada.'
        );
      }

      /* Qualquer caminho sob /api/service/ passa pelo porteiro ANTES do roteamento:
         sem a chave nem a existência da rota é revelada. */
      const isService = path.startsWith('/api/service/') || path === '/api/service';
      if (isService) guardService(headers, request.remoteAddress);

      const found = router.match(method, path);
      if (!found) throw notFound('Rota não encontrada.');
      if (found.methodMismatch) {
        throw new AppError(405, 'METODO_NAO_PERMITIDO', 'Método não permitido.');
      }

      const { route, params } = found;

      /* Serviço (já autenticado acima): nem cookie nem Origin entram na conta. */
      if (route.options.service) {
        const result = await route.handler({
          params,
          query: request.query ?? {},
          body: request.body ?? {},
          headers,
          remoteAddress: request.remoteAddress,
        });
        if (result.raw) return respondRaw(result.status ?? 200, result.raw);
        return respond(result.status ?? 200, result.body);
      }

      /* CSRF: requisição que altera estado precisa vir da própria origem
         (Origin, ou Referer, ou Sec-Fetch-Site). Combinado com SameSite=Lax,
         cobre o cenário clássico de CSRF. */
      if (
        MUTATING_METHODS.has(method) &&
        allowedOrigins.length &&
        !isTrustedRequestOrigin(headers, allowedOrigins)
      ) {
        throw forbidden('Origem não autorizada.');
      }

      const token = parseCookies(headers.cookie)[SECURITY.SESSION_COOKIE] ?? null;
      const user = route.options.auth ? await auth.resolveSession(token) : null;

      if (route.options.auth && !user) {
        throw unauthorized();
      }

      /* Autorização por papel — no servidor, sempre. */
      if (route.options.role && user.role !== route.options.role) {
        await ctx.audit.log({
          userId: user.id,
          action: AUDIT_ACTIONS.ACCESS_DENIED,
          resourceType: 'authz',
          details: { rota: path, papel: user.role },
        });
        throw forbidden();
      }

      const result = await route.handler({
        user,
        token,
        params,
        query: request.query ?? {},
        body: request.body ?? {},
        headers,
        remoteAddress: request.remoteAddress,
      });

      if (result.raw) return respondRaw(result.status ?? 200, result.raw);

      return respond(result.status ?? 200, result.body, result.cookies);
    } catch (error) {
      return toErrorResponse(error);
    }
  }

  /**
   * GET /api/events (SSE). Não passa por `handle`: a resposta não termina.
   * Devolve { status, headers, body } para erro (JSON, como `handle`) ou, em
   * caso de sucesso, { status: 200, headers, stream: attach(sink) }, onde
   * `attach` registra o sink {write,end,pendingBytes} e devolve o "detach"
   * que o adaptador HTTP chama quando o socket fecha. Sem corpo, sem limite
   * de corpo; auth só por cookie de sessão (CSRF não se aplica a GET).
   */
  async function openEventStream({ headers: rawHeaders, remoteAddress }) {
    try {
      const headers = normalizeHeaders(rawHeaders);
      if (headers.origin !== undefined && allowedOrigins.length && !allowedOrigins.includes(headers.origin)) {
        throw forbidden('Origem não autorizada.');
      }
      const token = parseCookies(headers.cookie)[SECURITY.SESSION_COOKIE] ?? null;
      const user = await runWithRequest(
        { ip: clientAddress(headers, remoteAddress), userAgent: clipUserAgent(headers['user-agent']) },
        () => auth.resolveSession(token)
      );
      if (!user) throw unauthorized();
      events.assertCanOpen(user.id); // 429 como resposta normal, antes do 200
      return {
        status: 200,
        headers: EVENT_STREAM_HEADERS,
        stream: (sink) => events.open({ userId: user.id, sessionId: user.sessionId }, sink),
      };
    } catch (error) {
      return toErrorResponse(error);
    }
  }

  return { handle, bodyPolicy, openEventStream, events, ctx, maintenance, sendPortalReminders: portal.sendDueReminders, services: { auth, projects, requests, messages } };
}

/* ------------------------------------------------------------- helpers */

function requireId(raw) {
  const id = toId(raw);
  if (!id) throw badRequest('Identificador inválido.');
  return id;
}

function normalizeHeaders(headers = {}) {
  const normalized = {};
  for (const [key, value] of Object.entries(headers)) {
    normalized[key.toLowerCase()] = value;
  }
  return normalized;
}

/**
 * Resposta com bytes (imagem).
 * `nosniff` impede o navegador de adivinhar outro tipo, e `inline` com nome
 * fixo evita download com nome manipulado. Cache privado: a imagem pertence
 * a uma conversa, não pode ficar em cache compartilhado.
 */
function respondRaw(status, { buffer, contentType, filename, cacheControl, etag }) {
  return {
    status,
    isRaw: true,
    buffer,
    headers: {
      'Content-Type': contentType,
      'Content-Length': String(buffer.length),
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': contentDisposition(filename),
      'Cache-Control': cacheControl ?? 'private, no-store',
      'Cross-Origin-Resource-Policy': 'same-origin',
      ...(etag ? { ETag: etag } : {}),
    },
  };
}

/** Cabeçalho só aceita Latin-1: nome ASCII de reserva + `filename*` (UTF-8) para o resto. */
function contentDisposition(filename) {
  const ascii = String(filename).replace(/[^\x20-\x7e]|["\\;]/g, '_').slice(0, 120) || 'imagem';
  const utf8 = encodeURIComponent(String(filename)).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

function respond(status, body, cookies) {
  const headers = { ...JSON_HEADERS };
  if (cookies?.length) headers['Set-Cookie'] = cookies;
  return { status, headers, body };
}

/**
 * Converte exceção em resposta.
 * Erro previsto vira mensagem útil; erro inesperado é registrado no servidor
 * e devolve texto genérico — detalhe interno não vai para o cliente.
 */
function toErrorResponse(error) {
  if (error instanceof AppError) {
    const response = respond(error.status, {
      error: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
      ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
    });
    if (error.retryAfterSeconds) response.headers['Retry-After'] = String(error.retryAfterSeconds);
    return response;
  }

  console.error('[api] erro inesperado:', error?.message, error?.stack);

  return respond(500, {
    error: 'ERRO_INTERNO',
    message: 'Algo deu errado. Tente novamente em instantes.',
  });
}
