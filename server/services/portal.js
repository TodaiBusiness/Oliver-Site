/* =========================================================================
   Portal de pedidos da loja (/l/:slug): o BFF entre o navegador e a API.
   -------------------------------------------------------------------------
   · Contas e senhas ficam AQUI (tabelas portal_*), sempre presas à loja
     (`store_slug`). Nunca se reaproveita `users`/`oi_session`: conta do portal
     não entra em /cliente nem em /admin, e a sessão de uma loja não vale em outra.
   · Preço, pedido, aprovação e fiado ficam na API da loja. Este arquivo só
     autentica a pessoa e repassa, sempre com o `contaId` DA SESSÃO — nunca um
     id vindo do navegador (sem IDOR).
   · Quem não entrou não vê preço de PRODUTO: o catálogo exige sessão e a vitrine
     pública não carrega nenhum valor. Já a agenda (serviços, preços e horários
     livres) é pública: quem quer marcar um horário decide vendo o preço.
   · Entrar, cadastrar e recuperar senha respondem sem revelar se um e-mail
     tem conta (ver docs/PORTAL_LOJA.md).
   ========================================================================= */

import { randomBytes, randomUUID } from 'node:crypto';
import { LIMITS, LOGIN_DISABLED_HASH, PORTAL, config } from '../config.js';
import { AppError, badRequest, notFound, tooManyRequests, unauthorized } from '../http/errors.js';
import { parseCookies, portalCookieName } from '../http/cookies.js';
import { createRateLimiter } from '../http/rateLimit.js';
import { createValidator, normalizeEmail } from '../http/validation.js';
import { hashPassword, verifyPassword } from '../security/password.js';
import { createSessionToken, hashToken } from '../security/tokens.js';
import { isValidTaxId, onlyDigits } from '../../shared/taxId.js';
import { horaDoLembrete } from '../../shared/agendaLembrete.js';
import { SERVICOS_MAX, VAGAS_DIAS_MAX } from '../../shared/agendaLimites.js';
import { comporEndereco, normalizarNome, ufValida } from '../../shared/endereco.js';
import { cleanDisplayName } from './mailer.js';
import { eventMessage, agendamentoMessage, agendaLojaMessage, lembreteMessage, resetMessage, duplicateMessage, instanteBrasilia } from './portalMail.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
/* O que a API aceita (PortalRules.ProductIdPattern: letras, números, . _ ~ -) e ":" de ids antigos. */
const PRODUCT_ID = /^[A-Za-z0-9_.:~-]{1,64}$/;
const PHOTO_HASH = /^[A-Za-z0-9]{8,64}$/;
/* Observação de um item montado e quantas opções ele aceita (os limites da API). */
const ITEM_NOTE_MAX = 140;
const CHOICES_MAX = 300;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/* Início do atendimento como a API informou nos horários (com ou sem fuso). */
/* E-mail que a loja digitou no cadastro do cliente. */
const STORE_EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;
const START_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/;
const PORTES = ['P', 'M', 'G'];
/* Portal v2: forma de pagamento (paga na entrega ou na retirada) e troco. */
const FORMAS_PAGAMENTO = ['pix', 'cartao', 'dinheiro'];
const TROCO_MAX = 100000;
const GUEST_EMAIL_SUFFIX = `@${PORTAL.GUEST_EMAIL_DOMAIN}`;
/** Conta de convidado que ainda não criou senha (e-mail interno, nunca recebe nada). */
const isGuest = (row) => typeof row?.email === 'string' && row.email.endsWith(GUEST_EMAIL_SUFFIX);

const EVENT_STATES = {
  pedido: ['recebido', 'aceito', 'em_preparo', 'pronto', 'entregue', 'recusado', 'cancelado'],
  conta: ['ativa', 'bloqueada', 'pendente'],
  agendamento: ['solicitado', 'confirmado', 'recusado', 'cancelado_cliente', 'cancelado_loja', 'remarcado', 'concluido', 'nao_compareceu'],
  /* Horário que a própria loja marcou (balcão ou celular): não existe no portal e não tem conta. */
  agenda_loja: ['marcado', 'remarcado', 'cancelado', 'lembrete'],
};

/* Estados do agendamento que viram e-mail (concluído e falta não geram aviso). */
const AGENDAMENTO_AVISA = new Set(['solicitado', 'confirmado', 'recusado', 'cancelado_cliente', 'cancelado_loja', 'remarcado']);

/* Estados em que o horário deixou de existir para o site: não conta no limite nem gera lembrete. */
const AGENDAMENTO_ENCERRADO = new Set(['recusado', 'cancelado_cliente', 'cancelado_loja', 'concluido', 'nao_compareceu']);
/* Só lembra do que a loja já aceitou. */
const AGENDAMENTO_LEMBRA = new Set(['confirmado', 'remarcado']);

/** WhatsApp só em dígitos e sem o 55, para "(11) 98888-7777" e "+55 11 98888-7777" serem o mesmo número. */
const phoneKey = (value) => {
  const digits = onlyDigits(String(value ?? ''));
  return digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits;
};

const GENERIC_LOGIN_ERROR = 'E-mail ou senha incorretos.';

/** Texto de endereço: uma linha, sem controle, com teto. */
const line = (value, max) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
/** Texto de várias linhas (observação do pedido): mantém as quebras de linha (uma por item), tira os outros caracteres de controle. */
const multiline = (value, max) =>
  typeof value === 'string'
    ? value
        .replace(/\r\n?/g, '\n')
        .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, max)
    : '';

export function portalService(
  ctx,
  {
    api,
    mailer,
    siteUrl = config.site.publicUrl,
    minDurationMs = 1200,
    now = () => Date.now(),
    limits = {},
  }
) {
  const baseUrl = (siteUrl || 'http://localhost:5173').replace(/\/+$/, '');
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const L = {
    loginIp: [20, 10 * MIN],
    loginAccount: [5, 15 * MIN],
    register: [5, 10 * MIN],
    registerHour: [15, HOUR],
    registerEmail: [2, HOUR],
    forgotIp: [5, 10 * MIN],
    forgotEmail: [3, HOUR],
    reset: [10, 10 * MIN],
    read: [600, MIN],
    write: [60, 10 * MIN],
    order: [20, HOUR],
    coupon: [40, 10 * MIN], // o bastante para montar o carrinho com um cupom; pouco para sair adivinhando código
    booking: [20, HOUR],
    guestBooking: [10, HOUR],
    /* Páginas públicas da agenda: bem abaixo da cota da loja na API (600/min para todo o site). */
    agendaPublica: [90, MIN], // cada escolha de serviço ou profissional faz duas consultas: os horários do dia e as vagas do período
    /* Avisos de agendamento por destinatário: o e-mail não é verificado, então pode ser o de outra pessoa. */
    bookingMail: [8, 24 * HOUR],
    /* O provedor tem um teto por dia para TODAS as lojas (100 no plano grátis): uma loja sozinha não gasta tudo. */
    storeMail: [60, 24 * HOUR],
    ...limits,
  };
  const limiter = (key) => createRateLimiter({ max: L[key][0], windowMs: L[key][1] });
  const limiters = Object.fromEntries(Object.keys(L).map((key) => [key, limiter(key)]));
  const hit = (name, key, message) => {
    if (!limiters[name].hit(key)) {
      throw tooManyRequests(message ?? 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
    }
  };

  /* Hash de uma senha qualquer: login de e-mail inexistente gasta o mesmo scrypt. */
  let dummyHash = null;
  const getDummyHash = () => (dummyHash ??= hashPassword(randomBytes(12).toString('hex') + 'a1'));

  const seenEvents = new Map();

  /* -------------------------------------------------------------- helpers */

  function assertSlug(slug) {
    if (typeof slug !== 'string' || !PORTAL.SLUG_PATTERN.test(slug)) {
      throw new AppError(404, 'PORTAL_INATIVO', 'Esta loja não está disponível.');
    }
    return slug;
  }

  const publicAccount = (row) => ({
    nome: row.name,
    email: isGuest(row) ? null : row.email,
    telefone: row.phone,
    estabelecimento: row.business_name ?? null,
    endereco: parseAddress(row.address),
    enderecos: parseAddresses(row.addresses),
    convidado: isGuest(row),
  });

  /** Endereços salvos: lista JSON; qualquer coisa estranha vira lista vazia. */
  function parseAddresses(text) {
    try {
      const value = JSON.parse(text ?? '[]');
      return Array.isArray(value) ? value.filter((a) => a && typeof a === 'object').slice(0, PORTAL.ADDRESSES_MAX) : [];
    } catch {
      return [];
    }
  }

  function parseAddress(text) {
    try {
      const value = JSON.parse(text ?? '{}');
      return value && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  }

  function cleanAddress(raw, validator, { required }) {
    const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const address = {
      cep: onlyDigits(String(input.cep ?? '')).slice(0, 8),
      rua: line(input.rua, 120),
      numero: line(input.numero, 20),
      complemento: line(input.complemento, 80),
      bairro: line(input.bairro, 80),
      cidade: line(input.cidade, 80),
      uf: line(input.uf, 2).toUpperCase(),
    };
    if (required) {
      for (const [field, label] of [['rua', 'a rua'], ['numero', 'o número'], ['bairro', 'o bairro'], ['cidade', 'a cidade']]) {
        if (!address[field]) validator.fail(`endereco.${field}`, `Informe ${label}.`);
      }
    }
    if (address.cep && address.cep.length !== 8) validator.fail('endereco.cep', 'O CEP precisa ter 8 números.');
    if (address.uf && !ufValida(address.uf)) validator.fail('endereco.uf', 'Use a sigla do estado, como SP.');
    return address;
  }

  /**
   * O endereço de entrega segue como UMA linha de texto (contrato da API: texto de até 400) no formato
   * "Rua, 120 - apto 3, Bairro, Cidade - UF, 00000-000" (shared/endereco.js); as partes vão junto em `enderecoPartes`.
   */
  function addressLine(a) {
    /* A API aceita até 400 caracteres: com todos os campos no máximo, passaria disso. */
    return comporEndereco(a).slice(0, 400);
  }

  const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

  /** Só navegador do próprio site escreve: cabeçalho próprio (cross-origin exigiria CORS, que não existe). */
  function assertWrite(headers) {
    if (headers['x-portal-request'] !== '1') throw new AppError(403, 'SEM_PERMISSAO', 'Requisição não permitida.');
    if (headers['sec-fetch-site'] === 'cross-site') throw new AppError(403, 'SEM_PERMISSAO', 'Requisição não permitida.');
  }

  /* ---------------------------------------------------------------- sessão */

  /** Conta logada NESTA loja, ou null. Cookie, banco e loja da URL precisam bater. */
  async function authenticate(slug, cookieHeader) {
    const token = parseCookies(cookieHeader)[portalCookieName(slug)];
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    const id = hashToken(token);
    const row = await ctx.portal.findValidSession(id, slug, now());
    if (!row) return null;
    const remember = Number(row.remember) === 1;
    /* Sessão lembrada: o prazo (60 dias) é renovado a cada uso, então não cai por inatividade curta. */
    if (!remember && now() - row.last_seen_at > PORTAL.SESSION_IDLE_MS) {
      await ctx.portal.deleteSession(id);
      return null;
    }
    let renew = null;
    if (now() - row.last_seen_at > PORTAL.SESSION_TOUCH_MS) {
      if (remember) {
        await ctx.portal.touchSession(id, now(), now() + PORTAL.SESSION_REMEMBER_MS);
        /* O cookie volta com o prazo novo (quem chama, em app.js, reenvia). */
        renew = { token, maxAgeMs: PORTAL.SESSION_REMEMBER_MS };
      } else {
        await ctx.portal.touchSession(id, now());
      }
    }
    return { ...row, id: row.account_id, sessionId: id, renew };
  }

  async function requireAccount(slug, headers) {
    assertSlug(slug);
    const account = await authenticate(slug, headers.cookie);
    if (!account) throw unauthorized('Entre na sua conta para continuar.');
    return account;
  }

  /**
   * `remember`: true = "Continuar conectado" (60 dias, renovados a cada uso; cookie com Max-Age);
   * false = só enquanto o navegador estiver aberto (cookie de sessão; no servidor, o prazo de sempre);
   * ausente = como antes (30 dias, 7 de inatividade).
   */
  async function openSession(slug, accountId, meta, remember) {
    const token = createSessionToken();
    const ttl = remember === true ? PORTAL.SESSION_REMEMBER_MS : PORTAL.SESSION_TTL_MS;
    const expiresAt = now() + ttl;
    await ctx.portal.createSession({ id: hashToken(token), slug, accountId, expiresAt, remember: remember === true, ...meta });
    return { token, expiresAt, cookieMaxAgeMs: remember === false ? null : ttl };
  }

  /* -------------------------------------------------------------- cadastro */

  function validateRegistration(input) {
    const v = createValidator();
    v.text('name', input.name, { min: 2, max: LIMITS.NAME_MAX, label: 'seu nome' });
    v.email('email', input.email);
    const phoneDigits = onlyDigits(String(input.phone ?? ''));
    if (typeof input.phone !== 'string' || phoneDigits.length < 8 || phoneDigits.length > 15) {
      v.fail('phone', 'Informe o telefone com DDD.');
    }
    v.password('password', input.password);
    if (input.acceptPrivacy !== true) v.fail('acceptPrivacy', 'Aceite a política de privacidade para criar a conta.');

    const reseller = input.type === 'revenda';
    if (input.type !== undefined && !['consumidor', 'revenda'].includes(input.type)) v.fail('type', 'Tipo de cadastro inválido.');
    let business = null;
    if (reseller) {
      v.text('business', input.business, { min: 2, max: LIMITS.COMPANY_MAX, label: 'o nome do estabelecimento' });
      business = typeof input.business === 'string' ? line(input.business, LIMITS.COMPANY_MAX) : null;
    }
    let document = null;
    if (typeof input.document === 'string' && input.document.trim()) {
      if (!isValidTaxId(input.document)) v.fail('document', 'Confira o CPF ou o CNPJ.');
      else document = onlyDigits(input.document);
    }
    const address = cleanAddress(input.address, v, { required: reseller });
    if (typeof input.email === 'string' && input.email.trim().toLowerCase().endsWith(GUEST_EMAIL_SUFFIX)) v.fail('email', 'Use o seu e-mail.');
    v.assert();

    return {
      name: line(input.name, LIMITS.NAME_MAX),
      email: normalizeEmail(input.email),
      phone: line(input.phone, LIMITS.PHONE_MAX),
      password: input.password,
      business,
      document,
      address,
    };
  }

  async function register(slug, input, { ip, headers }) {
    assertSlug(slug);
    assertWrite(headers);
    hit('register', ip, 'Muitos cadastros deste endereço agora há pouco. Aguarde alguns minutos.');
    hit('registerHour', ip, 'Muitos cadastros deste endereço. Tente novamente mais tarde.');
    const data = validateRegistration(input);

    const started = Date.now();
    const passwordHash = await hashPassword(data.password);
    const existing = await ctx.portal.findByEmail(slug, data.email);

    if (existing) {
      /* Mesma resposta de um cadastro novo: quem já tem conta recebe o aviso por e-mail. */
      await notifyDuplicate(slug, existing);
    } else {
      const id = randomUUID();
      try {
        await ctx.portal.createAccount({
          id,
          slug,
          name: data.name,
          email: data.email,
          phone: data.phone,
          document: data.document,
          businessName: data.business,
          address: data.address,
          passwordHash,
          consentAt: now(),
        });
      } catch (error) {
        /* Corrida com outro cadastro do mesmo e-mail: a restrição UNIQUE decide. */
        if (!(await ctx.portal.findByEmail(slug, data.email))) throw error;
        await settle(started);
        return { ok: true };
      }
      try {
        await api.criarConta(slug, {
          contaId: id,
          nome: data.name,
          email: data.email,
          telefone: data.phone,
          ...(data.document ? { documento: data.document } : {}),
          ...(data.business ? { estabelecimento: data.business } : {}),
          endereco: data.address,
        });
      } catch (error) {
        /* A loja não recebeu a conta: não deixa conta órfã no site. */
        await ctx.portal.deleteAccount(slug, id);
        throw error;
      }
    }
    await settle(started);
    return { ok: true };
  }

  /** Piso de tempo: cadastro novo e e-mail repetido demoram o mesmo. */
  async function settle(started) {
    const rest = minDurationMs - (Date.now() - started);
    if (rest > 0) await sleep(rest);
  }

  async function storeName(slug) {
    try {
      return (await api.vitrine(slug)).nomePublico;
    } catch {
      return null;
    }
  }

  async function notifyDuplicate(slug, account) {
    if (!mailer.configured || !limiters.registerEmail.hit(`${slug}|${account.email}`)) return;
    try {
      const store = await storeName(slug);
      await mailer.send({
        to: account.email,
        fromName: store ? `${store} via TODAI` : undefined,
        ...duplicateMessage({ store, name: account.name, loginUrl: `${baseUrl}/l/${slug}/entrar`, resetUrl: `${baseUrl}/l/${slug}/esqueci-senha` }),
      });
    } catch (error) {
      console.error('[portal] aviso de cadastro repetido falhou:', error?.message);
    }
  }

  /* ----------------------------------------------------------------- login */

  async function login(slug, input, { ip, userAgent, headers }) {
    assertSlug(slug);
    assertWrite(headers);
    hit('loginIp', ip, 'Muitas tentativas de login deste endereço. Aguarde alguns minutos e tente novamente.');
    const email = normalizeEmail(input.email);
    const password = typeof input.password === 'string' ? input.password : '';
    if (!email || !password || email.length > LIMITS.EMAIL_MAX || password.length > 200) throw unauthorized(GENERIC_LOGIN_ERROR);
    hit('loginAccount', `${slug}|${email}|${ip}`, 'Muitas tentativas com este e-mail. Aguarde alguns minutos e tente novamente.');

    const account = await ctx.portal.findByEmail(slug, email);
    const ok = await verifyPassword(password, account ? account.password_hash : await getDummyHash());
    if (!account || !ok) throw unauthorized(GENERIC_LOGIN_ERROR);

    const remember = typeof input.remember === 'boolean' ? input.remember : undefined;
    const session = await openSession(slug, account.id, { ip, userAgent }, remember);
    return { ...session, account: publicAccount(account) };
  }

  /* ------------------------------------------------- pedido sem cadastro */

  /**
   * Conta de convidado (contrato v2 §5): só nome e WhatsApp. Nasce aqui (e-mail interno, senha
   * impossível) e na API (`convidado: true`, `contaId` com prefixo `g-`), e já sai com a sessão
   * aberta (cookie lembrado): o mesmo aparelho continua vendo e acompanhando os pedidos.
   */
  async function guest(slug, input, { ip, userAgent, headers }) {
    assertSlug(slug);
    assertWrite(headers);
    hit('register', ip, 'Muitos cadastros deste endereço agora há pouco. Aguarde alguns minutos.');
    hit('registerHour', ip, 'Muitos cadastros deste endereço. Tente novamente mais tarde.');
    const v = createValidator();
    v.text('nome', input.nome, { min: 2, max: LIMITS.NAME_MAX, label: 'seu nome' });
    const phoneDigits = onlyDigits(String(input.telefone ?? ''));
    if (typeof input.telefone !== 'string' || phoneDigits.length < 10 || phoneDigits.length > 13) {
      v.fail('telefone', 'Informe o WhatsApp com DDD.');
    }
    if (input.acceptPrivacy !== true) v.fail('acceptPrivacy', 'Aceite a política de privacidade para pedir.');
    const hasAddress = input.endereco && typeof input.endereco === 'object';
    const address = hasAddress ? cleanAddress(input.endereco, v, { required: false }) : {};
    v.assert();

    const loja = await api.vitrine(slug);
    if (!loja.aceitaSemCadastro) {
      throw new AppError(403, 'GUEST_NOT_ALLOWED', 'Esta loja pede cadastro para fazer pedidos. Crie a sua conta ou entre.');
    }

    const id = `${PORTAL.GUEST_PREFIX}${randomUUID()}`;
    const name = line(input.nome, LIMITS.NAME_MAX);
    const phone = line(input.telefone, LIMITS.PHONE_MAX);
    await ctx.portal.createAccount({
      id,
      slug,
      name,
      email: `${id}${GUEST_EMAIL_SUFFIX}`,
      phone,
      address,
      passwordHash: LOGIN_DISABLED_HASH,
      consentAt: now(),
    });
    try {
      await api.criarConta(slug, {
        contaId: id,
        convidado: true,
        nome: name,
        telefone: phone,
        ...(Object.values(address).some(Boolean) ? { endereco: address } : {}),
      });
    } catch (error) {
      await ctx.portal.deleteAccount(slug, id);
      throw error;
    }
    const remember = typeof input.remember === 'boolean' ? input.remember : true;
    const session = await openSession(slug, id, { ip, userAgent }, remember);
    return { ...session, account: publicAccount(await ctx.portal.findById(slug, id)) };
  }

  /**
   * Convidado cria senha e vira conta normal: ganha e-mail e senha aqui; o `contaId` (g-...) continua o
   * mesmo, então os pedidos seguem com ele. (Na API a conta segue "convidado": o contrato v2 não tem
   * rota para promover; quando tiver, é chamada aqui.)
   */
  async function upgradeGuest(slug, account, input, { headers }) {
    assertWrite(headers);
    hit('write', account.id);
    if (!isGuest(account)) throw badRequest('Esta conta já tem senha.');
    const v = createValidator();
    v.email('email', input.email);
    v.password('password', input.password);
    v.assert();
    const email = normalizeEmail(input.email);
    if (email.endsWith(GUEST_EMAIL_SUFFIX)) throw badRequest('Use o seu e-mail.');
    hit('registerEmail', `${slug}|${email}`, 'Muitas tentativas com este e-mail. Tente novamente mais tarde.');
    if (await ctx.portal.findByEmail(slug, email)) {
      throw new AppError(409, 'EMAIL_EM_USO', 'Este e-mail já tem conta nesta loja. Entre com ele e a sua senha.');
    }
    const passwordHash = await hashPassword(input.password);
    try {
      await ctx.portal.updateCredentials(slug, account.id, { email, passwordHash });
    } catch {
      throw new AppError(409, 'EMAIL_EM_USO', 'Este e-mail já tem conta nesta loja. Entre com ele e a sua senha.');
    }
    return { account: publicAccount(await ctx.portal.findById(slug, account.id)) };
  }

  /* ---------------------------------------------------- endereços salvos */

  /* Mesmo lugar = mesma rua, número, complemento, bairro e cidade (sem acento/maiúscula). CEP e UF ficam de fora:
     completar um endereço antigo (sem CEP/UF) substitui o antigo em vez de duplicar. */
  const placeKey = (a) => ['rua', 'numero', 'complemento', 'bairro', 'cidade'].map((k) => normalizarNome(a?.[k])).join('|');
  const sameAddress = (a, b) => placeKey(a) === placeKey(b);

  function cleanSavedAddress(raw, v, index) {
    const sub = createValidator();
    const address = cleanAddress(raw, sub, { required: true });
    const apelido = line(raw?.apelido, 30);
    try {
      sub.assert();
    } catch {
      v.fail(`enderecos.${index}`, 'Confira rua, número, bairro e cidade deste endereço.');
    }
    return apelido ? { ...address, apelido } : address;
  }

  /** Troca a lista inteira (a tela manda a lista já editada: incluir, apelidar, remover). */
  async function saveAddresses(slug, account, input, { headers }) {
    assertWrite(headers);
    hit('write', account.id);
    const v = createValidator();
    const list = Array.isArray(input.enderecos) ? input.enderecos : null;
    if (!list) v.fail('enderecos', 'Lista de endereços inválida.');
    else if (list.length > PORTAL.ADDRESSES_MAX) v.fail('enderecos', `Guarde até ${PORTAL.ADDRESSES_MAX} endereços.`);
    const clean = (list ?? []).slice(0, PORTAL.ADDRESSES_MAX).map((a, i) => cleanSavedAddress(a, v, i));
    v.assert();
    const unique = clean.filter((a, i) => clean.findIndex((b) => sameAddress(a, b)) === i);
    await ctx.portal.updateAddresses(slug, account.id, unique);
    return { enderecos: unique };
  }

  /** Endereço de um pedido entregue vai para o topo da lista (sem repetir). Falha aqui não derruba o pedido. */
  async function rememberAddress(slug, account, address) {
    try {
      const list = parseAddresses(account.addresses);
      const main = parseAddress(account.address);
      /* O do cadastro já é este (inclusive CEP e UF): nada a guardar. */
      if (main.rua && addressLine(main).toLowerCase() === addressLine(address).toLowerCase()) return;
      const old = list.find((a) => sameAddress(a, address));
      const next = [{ ...address, ...(old?.apelido ? { apelido: old.apelido } : {}) }, ...list.filter((a) => !sameAddress(a, address))];
      await ctx.portal.updateAddresses(slug, account.id, next.slice(0, PORTAL.ADDRESSES_MAX));
    } catch (error) {
      console.error('[portal] não foi possível guardar o endereço:', error?.message);
    }
  }

  /* --------------------------------------------------- frete (contrato §3) */

  async function frete(slug, input, { ip, headers }) {
    assertSlug(slug);
    assertWrite(headers);
    hit('write', ip);
    const v = createValidator();
    let endereco = '';
    let partes = null;
    /* Tela nova: texto + partes (o texto é recomposto aqui, das partes já limpas). Tela antiga: objeto ou só texto. */
    const raw = isObject(input.enderecoPartes) ? input.enderecoPartes : isObject(input.endereco) ? input.endereco : null;
    if (raw) {
      partes = cleanAddress(raw, v, { required: true });
      endereco = addressLine(partes);
    } else {
      endereco = line(input.endereco, 400);
      if (endereco.length < 8) v.fail('endereco', 'Informe o endereço de entrega.');
    }
    v.assert();
    return api.frete(slug, endereco, partes);
  }

  /* ------------------------------------------------------- cupom (prévia) */

  async function cupom(slug, input, { ip, headers }) {
    assertSlug(slug);
    assertWrite(headers);
    hit('coupon', `${slug}|${ip}`, 'Muitas tentativas de cupom. Aguarde alguns minutos.');
    const v = createValidator();
    const codigo = couponCode(input.codigo);
    const subtotal = Number(input.subtotal);
    if (!codigo) v.fail('codigo', 'Digite o código do cupom.');
    if (!Number.isFinite(subtotal) || subtotal < 0 || subtotal > 10_000_000) v.fail('subtotal', 'Confira o carrinho.');
    v.assert();
    const account = await authenticate(slug, headers.cookie);
    return api.cupom(slug, { contaId: account?.id ?? null, codigo, subtotal: Math.round(subtotal * 100) / 100 });
  }

  async function logout(slug, headers) {
    assertSlug(slug);
    assertWrite(headers);
    const token = parseCookies(headers.cookie)[portalCookieName(slug)];
    if (typeof token === 'string' && token.length <= 100) await ctx.portal.deleteSession(hashToken(token));
    return { ok: true };
  }

  /* ----------------------------------------------------------- recuperação */

  async function requestReset(slug, rawEmail, { ip, headers }) {
    assertSlug(slug);
    assertWrite(headers);
    hit('forgotIp', ip, 'Muitos pedidos deste endereço. Aguarde alguns minutos e tente novamente.');
    if (typeof rawEmail === 'string' && rawEmail.trim().toLowerCase().endsWith(GUEST_EMAIL_SUFFIX)) rawEmail = '';
    if (!mailer.configured) {
      throw new AppError(503, 'EMAIL_INDISPONIVEL', 'A recuperação de senha está indisponível. Fale com a loja.');
    }
    const started = Date.now();
    const email = normalizeEmail(rawEmail);
    const allowed = limiters.forgotEmail.hit(`${slug}|${email || 'vazio'}`);

    const work = async () => {
      if (!(allowed && email && email.length <= LIMITS.EMAIL_MAX)) return;
      try {
        const account = await ctx.portal.findByEmail(slug, email);
        if (!account) return;
        const token = randomBytes(32).toString('base64url');
        await ctx.portal.replaceReset({
          id: hashToken(token),
          slug,
          accountId: account.id,
          expiresAt: now() + PORTAL.RESET_TTL_MS,
        });
        const store = await storeName(slug);
        await mailer.send({
          to: account.email,
          fromName: store ? `${store} via TODAI` : undefined,
          ...resetMessage({ store, name: account.name, link: `${baseUrl}/l/${slug}/redefinir-senha#token=${token}` }),
        });
      } catch (error) {
        console.error('[portal] falha ao enviar a recuperação:', error?.message);
      }
    };

    /* Mesmo tempo com conta ou sem: o envio lento termina em segundo plano. */
    await Promise.race([work(), sleep(minDurationMs)]);
    await settle(started);
    return { ok: true };
  }

  async function resetPassword(slug, { token, password }, { ip, headers }) {
    assertSlug(slug);
    assertWrite(headers);
    hit('reset', ip, 'Muitas tentativas deste endereço. Aguarde alguns minutos e tente novamente.');
    const v = createValidator();
    v.password('password', password);
    v.assert();
    const invalid = () => badRequest('Este link é inválido ou já expirou. Peça um novo.');
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) throw invalid();

    const id = hashToken(token);
    const row = await ctx.portal.findValidReset(id, slug, now());
    if (!row) throw invalid();
    const passwordHash = await hashPassword(password);
    if (!(await ctx.portal.consumeReset(id, slug, now()))) throw invalid();

    await ctx.portal.updatePasswordHash(slug, row.account_id, passwordHash);
    await ctx.portal.deleteSessionsForAccount(slug, row.account_id);
    await ctx.portal.deleteResetsForAccount(slug, row.account_id);
    return { ok: true };
  }

  /* --------------------------------------------------------------- vitrine */

  function publicVitrine(slug, v) {
    const { _logoUrl, _lojaId, emailContato, temLogo, pagina, ...rest } = v;
    const imagem = (hash) => (hash ? `/api/portal/${slug}/pagina/${hash}` : null);
    return {
      ...rest,
      pagina: pagina && {
        ...pagina,
        capa: imagem(pagina.capa),
        banners: pagina.banners.map((b) => ({ ...b, imagem: imagem(b.imagem) })),
        equipe: pagina.equipe.map((e) => ({ ...e, foto: imagem(e.foto) })),
      },
      slug,
      avisaPorEmail: Boolean(mailer.configured),
      logoUrl: temLogo ? `/api/portal/${slug}/logo` : null,
    };
  }

  /** `onVisit(idDaLoja)`: a loja existe e foi aberta por alguém. */
  async function vitrine(slug, ip, onVisit = () => {}) {
    assertSlug(slug);
    hit('read', ip);
    const loja = await api.vitrine(slug);
    onVisit(loja._lojaId);
    return publicVitrine(slug, loja);
  }

  async function logo(slug, ip) {
    assertSlug(slug);
    hit('read', ip);
    return api.logo(slug);
  }

  async function productImage(slug, productId, ip) {
    assertSlug(slug);
    hit('read', ip);
    if (!PRODUCT_ID.test(productId)) throw notFound();
    return api.imagem(slug, productId);
  }

  /** Uma foto extra da galeria. O hash muda quando a foto muda. */
  async function productPhoto(slug, productId, hash, ip) {
    assertSlug(slug);
    hit('read', ip);
    if (!PRODUCT_ID.test(productId) || !PHOTO_HASH.test(hash)) throw notFound();
    return api.imagem(slug, productId, hash);
  }

  async function pageImage(slug, hash, ip) {
    assertSlug(slug);
    hit('read', ip);
    if (!PHOTO_HASH.test(hash)) throw notFound();
    return api.imagemDaPagina(slug, hash);
  }

  /* ------------------------------------------------- conta, catálogo, pedido */

  async function me(slug, account) {
    hit('read', account.id);
    let conta = null;
    try {
      conta = await api.conta(slug, account.id);
    } catch (error) {
      if (error.code === 'PORTAL_INATIVO') throw error;
    }
    return { account: publicAccount(account), conta };
  }

  /**
   * Cardápio sem conta (preços de varejo) para loja que aceita pedido sem cadastro: o cliente vê o
   * cardápio antes de dizer o nome. Depende de a API responder o catálogo sem `contaId`; se não
   * responder (API antiga), 404 e a tela pede nome e WhatsApp (ou login) antes dos preços.
   * Loja que não aceita convidado continua sem preço para quem não entrou.
   */
  async function cardapio(slug, ip) {
    assertSlug(slug);
    hit('read', ip);
    const loja = await api.vitrine(slug);
    const fechado = () => new AppError(404, 'CARDAPIO_FECHADO', 'Entre ou informe seu nome e WhatsApp para ver os preços.');
    if (!loja.aceitaSemCadastro) throw fechado();
    let result;
    try {
      result = await api.catalogo(slug, undefined);
    } catch (error) {
      if (error.code === 'PORTAL_INATIVO') throw error;
      throw fechado();
    }
    return catalogView(slug, result);
  }

  async function catalogo(slug, account) {
    hit('read', account.id);
    return catalogView(slug, await api.catalogo(slug, account.id));
  }

  function catalogView(slug, result) {
    return {
      versao: result.versao,
      atualizadoEm: result.atualizadoEm,
      pedidoMinimo: result.pedidoMinimo ?? null,
      produtos: result.produtos.map(({ imagemHash, fotos, ...p }) => ({
        ...p,
        imagemUrl: imagemHash
          ? `/api/portal/${slug}/produtos/${encodeURIComponent(p.id)}/imagem?v=${encodeURIComponent(imagemHash)}`
          : null,
        ...(fotos ? { fotosUrls: fotos.map((hash) => `/api/portal/${slug}/produtos/${encodeURIComponent(p.id)}/fotos/${hash}`) } : {}),
      })),
    };
  }

  /** O código como a pessoa digitou, só limpo; quem compara (sem acento, espaço ou maiúscula) é a API. */
  const couponCode = (value) => (typeof value === 'string' && value.length <= 60 ? line(value, 40) : '');

  const toIsoDay = (date) => date.toISOString().slice(0, 10);

  function validateOrder(input) {
    const v = createValidator();

    const items = new Map();
    /* Cada montagem é um item próprio: dois açaís com adicionais diferentes não se somam. */
    const montados = [];
    if (!Array.isArray(input.itens) || input.itens.length === 0) v.fail('itens', 'Adicione ao menos um item ao carrinho.');
    else if (input.itens.length > PORTAL.ITEMS_MAX) v.fail('itens', `O pedido aceita até ${PORTAL.ITEMS_MAX} itens.`);
    else {
      for (const item of input.itens) {
        const productId = typeof item?.produtoId === 'string' ? item.produtoId : '';
        const quantity = Number(item?.quantidade);
        if (!PRODUCT_ID.test(productId) || !Number.isFinite(quantity) || quantity <= 0 || quantity > PORTAL.QUANTITY_MAX) {
          v.fail('itens', 'Há um item com quantidade inválida. Confira o carrinho.');
          break;
        }
        const rounded = Math.round(quantity * 1000) / 1000;
        if (Array.isArray(item.escolhas)) {
          const escolhas = item.escolhas.map((e) => ({ opcaoId: e?.opcaoId, quantidade: Number(e?.quantidade) }));
          if (escolhas.length > CHOICES_MAX || escolhas.some((e) => typeof e.opcaoId !== 'string' || !PRODUCT_ID.test(e.opcaoId) || !Number.isInteger(e.quantidade) || e.quantidade < 1 || e.quantidade > 999)) {
            v.fail('itens', 'Há uma opção inválida em um dos itens. Escolha de novo.');
            break;
          }
          const obs = line(item.observacao, ITEM_NOTE_MAX);
          montados.push({ produtoId: productId, quantidade: rounded, escolhas, ...(obs ? { observacao: obs } : {}) });
          continue;
        }
        items.set(productId, Math.round(((items.get(productId) ?? 0) + rounded) * 1000) / 1000);
      }
    }

    const delivery = input.entrega && typeof input.entrega === 'object' ? input.entrega : {};
    if (!['retirada', 'entrega'].includes(delivery.tipo)) v.fail('entrega.tipo', 'Escolha retirada ou entrega.');
    let address = null;
    /* Partes do endereço: `enderecoPartes` (tela nova, junto do texto) ou o objeto em `endereco` (tela antiga). */
    if (delivery.tipo === 'entrega') address = cleanAddress(isObject(delivery.enderecoPartes) ? delivery.enderecoPartes : delivery.endereco, v, { required: true });

    let date = null;
    if (typeof delivery.data !== 'string' || !DATE.test(delivery.data) || Number.isNaN(Date.parse(delivery.data))) {
      v.fail('entrega.data', 'Escolha a data.');
    } else {
      /* Folga de um dia para fuso: quem decide o prazo de verdade é a loja. */
      const min = toIsoDay(new Date(now() - 24 * HOUR));
      const max = toIsoDay(new Date(now() + 60 * 24 * HOUR));
      if (delivery.data < min || delivery.data > max) v.fail('entrega.data', 'Escolha uma data a partir de hoje.');
      else date = delivery.data;
    }
    const band = line(delivery.faixa, 40);

    const payment = input.pagamento;
    if (!['na_entrega', 'na_retirada', 'fiado'].includes(payment)) v.fail('pagamento', 'Escolha a forma de pagamento.');
    else if (delivery.tipo === 'retirada' && payment === 'na_entrega') v.fail('pagamento', 'Na retirada, pague na retirada ou no fiado.');
    else if (delivery.tipo === 'entrega' && payment === 'na_retirada') v.fail('pagamento', 'Na entrega, pague na entrega ou no fiado.');

    /* v2: Pix, cartão ou dinheiro (com troco). Quem confere se a loja aceita e se o troco cobre o total é a API. */
    let method = null;
    if (input.formaPagamento !== undefined && input.formaPagamento !== null && input.formaPagamento !== '') {
      if (!FORMAS_PAGAMENTO.includes(input.formaPagamento)) v.fail('formaPagamento', 'Escolha Pix, cartão ou dinheiro.');
      else if (payment !== 'fiado') method = input.formaPagamento;
    }
    let change = null;
    if (input.trocoPara !== undefined && input.trocoPara !== null && input.trocoPara !== '') {
      const value = Number(input.trocoPara);
      if (method !== 'dinheiro') v.fail('trocoPara', 'Troco só vale para pagamento em dinheiro.');
      else if (!Number.isFinite(value) || value <= 0 || value > TROCO_MAX) v.fail('trocoPara', 'Informe o valor para o troco.');
      else change = Math.round(value * 100) / 100;
    }
    const coupon = couponCode(input.cupom);

    const note = typeof input.observacao === 'string' ? multiline(input.observacao, PORTAL.NOTE_MAX) : '';
    if (typeof input.observacao === 'string' && input.observacao.length > PORTAL.NOTE_MAX) {
      v.fail('observacao', `A observação pode ter no máximo ${PORTAL.NOTE_MAX} caracteres.`);
    }
    if (typeof input.idempotencyKey !== 'string' || !IDEMPOTENCY_KEY.test(input.idempotencyKey)) {
      v.fail('idempotencyKey', 'Pedido sem identificador. Recarregue a página.');
    }
    v.assert();

    return {
      order: {
        itens: [...[...items].map(([produtoId, quantidade]) => ({ produtoId, quantidade })), ...montados],
        entrega: {
          tipo: delivery.tipo,
          ...(address ? { endereco: addressLine(address), enderecoPartes: address } : {}),
          data: date,
          ...(band ? { faixa: band } : {}),
        },
        pagamento: payment,
        ...(method ? { formaPagamento: method } : {}),
        ...(change ? { trocoPara: change } : {}),
        ...(coupon ? { cupom: coupon } : {}),
        observacao: note,
        idempotencyKey: input.idempotencyKey,
      },
      address,
    };
  }

  async function createOrder(slug, account, input, { headers }) {
    assertWrite(headers);
    const { order, address } = validateOrder(input);
    hit('order', account.id, 'Você enviou muitos pedidos em pouco tempo. Aguarde antes de enviar outro.');
    /* `contaId` SEMPRE o da sessão: o corpo do navegador não escolhe de quem é o pedido. */
    const pedido = await api.criarPedido(slug, { contaId: account.id, ...order });
    if (address) await rememberAddress(slug, account, address);
    return pedido;
  }

  function requireOrderId(id) {
    if (typeof id !== 'string' || !REQUEST_ID.test(id)) throw notFound('Pedido não encontrado.');
    return id;
  }

  async function listOrders(slug, account) {
    hit('read', account.id);
    return { pedidos: await api.pedidos(slug, account.id) };
  }

  async function getOrder(slug, account, id) {
    hit('read', account.id);
    return { pedido: await api.pedido(slug, requireOrderId(id), account.id) };
  }

  async function cancelOrder(slug, account, id, { headers }) {
    assertWrite(headers);
    hit('write', account.id);
    return api.cancelar(slug, requireOrderId(id), account.id);
  }

  async function fiado(slug, account) {
    hit('read', account.id);
    const loja = await api.vitrine(slug);
    /* Loja sem fiado: a aba não existe, nem para quem pedir o endereço na mão. */
    if (!loja.fiadoAtivo) throw notFound('Esta loja não usa fiado no portal.');
    return { fiado: await api.fiado(slug, account.id) };
  }

  /* ----------------------------------------------------------------- agenda */

  /** Lista de serviços: ids distintos, de 1 a SERVICOS_MAX. Devolve `null` se inválida. */
  function parseServiceIds(value, { csv = false } = {}) {
    const raw = Array.isArray(value) ? value : csv && typeof value === 'string' ? value.split(',') : [];
    if (raw.length === 0 || raw.length > SERVICOS_MAX) return null;
    const ids = [];
    for (const item of raw) {
      if (typeof item !== 'string' || !PRODUCT_ID.test(item)) return null;
      if (!ids.includes(item)) ids.push(item);
    }
    return ids;
  }

  const professionalOrNull = (value, v, field = 'profissionalId') => {
    if (value === undefined || value === null || value === '' || value === 'qualquer') return null;
    if (typeof value !== 'string' || !PRODUCT_ID.test(value)) {
      v.fail(field, 'Profissional inválido.');
      return null;
    }
    return value;
  };

  function validStart(value, v, field, label) {
    if (typeof value !== 'string' || !START_AT.test(value) || Number.isNaN(Date.parse(value.length === 16 ? `${value}:00Z` : value))) {
      v.fail(field, `Escolha ${label}.`);
      return null;
    }
    return value;
  }

  /* Pública (sem sessão): o teto é por endereço de rede. */
  async function agenda(slug, ip) {
    assertSlug(slug);
    hit('agendaPublica', `${slug}|${ip}`);
    return { agenda: await api.agenda(slug) };
  }

  /** O que as consultas de horários e de vagas têm em comum. `campo` é o nome do dia em cada uma (`data` ou `de`). */
  function parseSlotsQuery(query, v, campo) {
    const servicos = parseServiceIds(query?.servicos, { csv: true });
    if (!servicos) v.fail('servicos', 'Escolha ao menos um serviço.');
    const profissionalId = professionalOrNull(query?.profissionalId, v);
    const dia = query?.[campo];
    const data = typeof dia === 'string' && DATE.test(dia) && !Number.isNaN(Date.parse(dia)) ? dia : null;
    if (!data) v.fail(campo, 'Escolha a data.');
    let porte;
    if (query?.porte !== undefined && query.porte !== '') {
      if (PORTES.includes(query.porte)) porte = query.porte;
      else v.fail('porte', 'Escolha o porte do pet.');
    }
    return { servicos, profissionalId, [campo]: data, porte };
  }

  async function horarios(slug, ip, query) {
    assertSlug(slug);
    hit('agendaPublica', `${slug}|${ip}`);
    const v = createValidator();
    const consulta = parseSlotsQuery(query, v, 'data');
    v.assert();
    return api.horarios(slug, consulta);
  }

  async function vagas(slug, ip, query) {
    assertSlug(slug);
    hit('agendaPublica', `${slug}|${ip}`);
    const v = createValidator();
    const consulta = parseSlotsQuery(query, v, 'de');
    const dias = /^\d{1,2}$/.test(query?.dias) ? Number(query.dias) : 0;
    if (dias < 1 || dias > VAGAS_DIAS_MAX) v.fail('dias', `Consulte de 1 a ${VAGAS_DIAS_MAX} dias por vez.`);
    v.assert();
    return api.vagas(slug, { ...consulta, dias });
  }

  function cleanPet(raw, v) {
    if (raw === undefined || raw === null) return null;
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      v.fail('pet', 'Dados do pet inválidos.');
      return null;
    }
    const pet = {
      nome: line(raw.nome, 60),
      especie: line(raw.especie, 30),
      raca: line(raw.raca, 60),
      porte: raw.porte,
    };
    if (!pet.nome) v.fail('pet.nome', 'Informe o nome do pet.');
    if (!pet.especie) v.fail('pet.especie', 'Informe a espécie do pet.');
    if (!PORTES.includes(pet.porte)) v.fail('pet.porte', 'Escolha o porte do pet.');
    return pet;
  }

  function validateBooking(input) {
    const v = createValidator();
    const servicos = parseServiceIds(input.servicos);
    if (!servicos) v.fail('servicos', 'Escolha ao menos um serviço.');
    const profissionalId = professionalOrNull(input.profissionalId, v);
    const inicio = validStart(input.inicio, v, 'inicio', 'o dia e o horário');
    const pet = cleanPet(input.pet, v);
    let porte = null;
    if (input.porte !== undefined && input.porte !== null && input.porte !== '') {
      if (PORTES.includes(input.porte)) porte = input.porte;
      else v.fail('porte', 'Escolha o porte do pet.');
    }
    if (pet && porte && pet.porte !== porte) v.fail('pet.porte', 'O porte do pet não confere.');
    const note = typeof input.observacao === 'string' ? line(input.observacao, PORTAL.NOTE_MAX) : '';
    if (typeof input.observacao === 'string' && input.observacao.length > PORTAL.NOTE_MAX) {
      v.fail('observacao', `A observação pode ter no máximo ${PORTAL.NOTE_MAX} caracteres.`);
    }
    if (typeof input.idempotencyKey !== 'string' || !IDEMPOTENCY_KEY.test(input.idempotencyKey)) {
      v.fail('idempotencyKey', 'Pedido sem identificador. Recarregue a página.');
    }
    v.assert();
    return {
      servicos,
      profissionalId,
      inicio,
      ...(pet ? { pet } : {}),
      ...(porte || pet ? { porte: porte ?? pet.porte } : {}),
      observacao: note,
      idempotencyKey: input.idempotencyKey,
    };
  }

  /** E-mail (opcional) de quem marca sem cadastro: serve só para os avisos deste horário. */
  function cleanContactEmail(value) {
    if (value === undefined || value === null || value === '') return null;
    const v = createValidator();
    v.email('emailContato', value);
    v.assert();
    const email = normalizeEmail(value);
    if (email.endsWith(GUEST_EMAIL_SUFFIX)) throw badRequest('Use o seu e-mail.');
    return email;
  }

  async function createBooking(slug, account, input, { headers, ip }) {
    assertWrite(headers);
    const booking = validateBooking(input);
    const guestAccount = isGuest(account);
    const contactEmail = guestAccount ? cleanContactEmail(input.emailContato) : null;
    hit('booking', account.id, 'Você enviou muitos agendamentos em pouco tempo. Aguarde antes de enviar outro.');
    if (guestAccount) {
      const loja = await api.vitrine(slug);
      if (!loja.aceitaSemCadastro) {
        throw new AppError(403, 'GUEST_NOT_ALLOWED', 'Esta loja pede cadastro para agendar. Crie a sua conta ou entre.');
      }
    }
    /* Um de cada vez por WhatsApp: pedidos simultâneos passariam juntos pela contagem. */
    return emFila(guestAccount ? `${slug}|${phoneKey(account.phone)}` : account.id, async () => {
      /* Mesmo envio de novo (a resposta se perdeu no caminho): a API devolve o que já existe, sem limite nem aviso novo. */
      const repetido = Boolean(await ctx.portal.findBookingByRequest(slug, account.id, booking.idempotencyKey));
      if (guestAccount && !repetido) {
        hit('guestBooking', `${slug}|${ip}`, 'Muitos agendamentos deste endereço agora há pouco. Aguarde ou fale com a loja.');
        const abertos = await ctx.portal.countOpenGuestBookings(slug, phoneKey(account.phone), PORTAL.GUEST_PREFIX, now());
        if (abertos >= PORTAL.GUEST_OPEN_BOOKINGS_MAX) {
          throw new AppError(409, 'GUEST_BOOKING_LIMIT', `Este WhatsApp já tem ${abertos} horários marcados nesta loja. Cancele um deles ou fale com a loja.`);
        }
      }
      /* `contaId` SEMPRE o da sessão. */
      const agendamento = await api.criarAgendamento(slug, { contaId: account.id, ...booking });
      const { id, estado } = agendamento;
      const inicio = agendamento.inicio ?? booking.inicio;
      if (!repetido && !AGENDAMENTO_ENCERRADO.has(estado)) {
        await quietly(() => rememberBooking(slug, account, { id, inicio, contactEmail, requestKey: booking.idempotencyKey }));
        announceBooking(slug, account, { id, estado, inicio });
      }
      return agendamento;
    });
  }

  const filas = new Map();

  /** Roda as tarefas da mesma chave uma depois da outra (por processo, como os limites). */
  async function emFila(chave, tarefa) {
    const atual = (filas.get(chave) ?? Promise.resolve()).then(tarefa);
    const fim = atual.catch(() => {});
    filas.set(chave, fim);
    try {
      return await atual;
    } finally {
      if (filas.get(chave) === fim) filas.delete(chave);
    }
  }

  /* ----------------------------- avisos do agendamento (e-mail e lembrete) */

  /** Aviso nunca derruba o agendamento: o horário já está marcado na loja. */
  async function quietly(task) {
    try {
      await task();
    } catch (error) {
      console.error('[portal] aviso do agendamento falhou:', error?.message);
    }
  }

  /** Guarda o que é preciso para avisar e marca o lembrete da véspera. Devolve a hora dele (ou `null`). */
  async function rememberBooking(slug, account, { id, inicio, contactEmail = null, requestKey = null }) {
    const startAt = instanteBrasilia(inicio);
    if (!id || startAt === null) return null;
    const agendado = horaDoLembrete(startAt, now());
    await ctx.portal.saveBooking({
      slug,
      id,
      accountId: account.id,
      phone: phoneKey(account.phone),
      contactEmail,
      requestKey,
      startAt,
      remindAt: agendado,
      now: now(),
    });
    return agendado;
  }

  /**
   * A API só avisa o que a LOJA faz. O pedido que acabou de entrar (ou de ser remarcado pelo cliente) é
   * avisado daqui, em segundo plano. Nascido confirmado, os dois avisam: `seenEvents` deixa passar um só.
   */
  function announceBooking(slug, account, { id, estado, inicio }) {
    if (!id || !['solicitado', 'confirmado'].includes(estado)) return;
    void quietly(() => bookingEvent({ slug, account, id, estado, inicio }));
  }

  async function listBookings(slug, account) {
    hit('read', account.id);
    return { agendamentos: await api.agendamentos(slug, account.id) };
  }

  async function getBooking(slug, account, id) {
    hit('read', account.id);
    return { agendamento: await api.agendamento(slug, requireBookingId(id), account.id) };
  }

  function requireBookingId(id) {
    if (typeof id !== 'string' || !REQUEST_ID.test(id)) throw notFound('Agendamento não encontrado.');
    return id;
  }

  async function cancelBooking(slug, account, id, { headers }) {
    assertWrite(headers);
    hit('write', account.id);
    const bookingId = requireBookingId(id);
    const result = await api.cancelarAgendamento(slug, bookingId, account.id);
    await quietly(() => ctx.portal.deleteBooking(slug, bookingId, account.id));
    return result;
  }

  async function rescheduleBooking(slug, account, id, input, { headers }) {
    assertWrite(headers);
    const bookingId = requireBookingId(id);
    const v = createValidator();
    const novoInicio = validStart(input?.novoInicio, v, 'novoInicio', 'o novo dia e horário');
    const profissionalId = professionalOrNull(input?.profissionalId, v);
    v.assert();
    hit('booking', account.id, 'Você alterou agendamentos vezes demais. Aguarde antes de tentar de novo.');
    const result = await api.remarcarAgendamento(slug, bookingId, account.id, {
      novoInicio,
      ...(profissionalId ? { profissionalId } : {}),
    });
    const inicio = result.inicio ?? novoInicio;
    await quietly(() => rememberBooking(slug, account, { id: bookingId, inicio }));
    announceBooking(slug, account, { id: bookingId, estado: result.estado, inicio });
    return result;
  }

  /* ---------------------------------------------- callback da API → e-mail */

  async function handleEvent(input) {
    const v = createValidator();
    const slug = typeof input.slug === 'string' ? input.slug : '';
    if (!PORTAL.SLUG_PATTERN.test(slug)) v.fail('slug', 'slug inválido.');
    if (typeof input.tipo !== 'string' || !Object.hasOwn(EVENT_STATES, input.tipo)) v.fail('tipo', 'tipo inválido.');
    else if (!EVENT_STATES[input.tipo].includes(input.estado)) v.fail('estado', 'estado inválido.');
    const daLoja = input.tipo === 'agenda_loja';
    if (!daLoja && (typeof input.contaId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(input.contaId))) v.fail('contaId', 'contaId inválido.');
    if (input.pedidoId !== undefined && input.pedidoId !== null && !REQUEST_ID.test(String(input.pedidoId))) {
      v.fail('pedidoId', 'pedidoId inválido.');
    }
    if (input.tipo === 'agendamento') {
      if (typeof input.agendamentoId !== 'string' || !REQUEST_ID.test(input.agendamentoId)) v.fail('agendamentoId', 'agendamentoId inválido.');
      if (input.inicio !== undefined && input.inicio !== null && (typeof input.inicio !== 'string' || !START_AT.test(input.inicio))) {
        v.fail('inicio', 'inicio inválido.');
      }
    }
    const aviso = daLoja ? validStoreNotice(input.aviso, v) : null;
    v.assert();
    if (aviso) return storeBookingEvent({ slug, estado: input.estado, aviso });

    const motivo = typeof input.motivo === 'string' ? line(input.motivo, 300) : '';
    const account = await ctx.portal.findById(slug, input.contaId);
    /* Conta que não existe aqui: nada a avisar (e nada a retentar). */
    if (!account) return { sent: false, reason: 'conta_desconhecida' };
    if (input.tipo === 'agendamento') {
      return bookingEvent({ slug, account, id: input.agendamentoId, estado: input.estado, inicio: input.inicio ?? null, motivo });
    }
    /* Convidado sem e-mail: o aviso é pelo WhatsApp, pelo PDV (contrato v2 §7). */
    if (isGuest(account)) return { sent: false, reason: 'convidado' };

    const key = `${slug}|${input.tipo}|${input.pedidoId ?? input.contaId}|${input.estado}`;
    if (alreadySeen(key)) return { sent: false, reason: 'repetido' };
    if (!mailer.configured) return { sent: false, reason: 'email_indisponivel' };

    let vitrine = null;
    try {
      vitrine = await api.vitrine(slug);
    } catch {
      /* Sem nome da loja o aviso sai mesmo assim. */
    }
    let pedido = null;
    if (input.tipo === 'pedido' && input.pedidoId) {
      try {
        pedido = await api.pedido(slug, String(input.pedidoId), account.id);
      } catch {
        /* Sem detalhe do pedido o aviso sai só com o estado. */
      }
    }

    const message = eventMessage({
      store: vitrine?.nomePublico ?? null,
      name: account.name,
      tipo: input.tipo,
      estado: input.estado,
      motivo,
      pedido,
      url: input.tipo === 'pedido' && input.pedidoId
        ? `${baseUrl}/l/${slug}/pedidos/${encodeURIComponent(input.pedidoId)}`
        : `${baseUrl}/l/${slug}/catalogo`,
    });
    return sendOnce(key, () => sendFromStore(vitrine, account.email, message));
  }

  function alreadySeen(key) {
    const t = now();
    for (const [k, until] of seenEvents) if (until <= t) seenEvents.delete(k);
    return seenEvents.has(key);
  }

  const sendFromStore = (vitrine, to, message) =>
    mailer.send({
      to,
      fromName: vitrine?.nomePublico ? `${cleanDisplayName(vitrine.nomePublico, 40)} via TODAI` : undefined,
      replyTo: vitrine?.emailContato ?? undefined,
      ...message,
    });

  /** Marca ANTES de enviar (dois avisos iguais ao mesmo tempo viram um) e desmarca se falhar, para poder repetir. */
  async function sendOnce(key, send) {
    if (alreadySeen(key)) return { sent: false, reason: 'repetido' };
    seenEvents.set(key, now() + PORTAL.EVENT_DEDUPE_MS);
    try {
      await send();
    } catch (error) {
      seenEvents.delete(key);
      console.error('[portal] aviso por e-mail falhou:', error?.message);
      /* 503: a API pode tentar de novo. */
      throw new AppError(503, 'EMAIL_INDISPONIVEL', 'Não foi possível enviar o e-mail agora.');
    }
    return { sent: true };
  }

  const bookingUrl = (slug, id) => `${baseUrl}/l/${slug}/agendamentos/${encodeURIComponent(id)}`;

  /** Mudança de um agendamento: atualiza o lembrete e avisa a pessoa por e-mail. */
  async function bookingEvent({ slug, account, id, estado, inicio = null, motivo = '' }) {
    const saved = await ctx.portal.findBooking(slug, id, account.id);
    const convidado = isGuest(account);
    const to = convidado ? saved?.contact_email : account.email;
    const encerrado = Boolean(saved) && AGENDAMENTO_ENCERRADO.has(estado);
    /* A vaga no limite volta já; a linha (com o e-mail do convidado) só some depois que o aviso sai. */
    if (encerrado) await ctx.portal.closeBooking(slug, id, account.id, now());
    const forget = async () => {
      if (encerrado) await ctx.portal.deleteBooking(slug, id, account.id);
    };
    /* Convidado sem e-mail: o aviso é pelo WhatsApp, pelo PDV (contrato v2 §7). */
    if (!to || !AGENDAMENTO_AVISA.has(estado) || !mailer.configured) {
      await forget();
      return { sent: false, reason: !to ? 'convidado' : mailer.configured ? 'sem_aviso' : 'email_indisponivel' };
    }
    /* O início entra na chave: remarcar duas vezes gera dois avisos (horários diferentes). */
    const key = `${slug}|agendamento|${id}|${estado}|${instanteBrasilia(inicio) ?? ''}`;
    if (alreadySeen(key)) return { sent: false, reason: 'repetido' };

    const [vitrine, agendamento] = await Promise.all([
      /* Sem nome da loja ou sem o detalhe, o aviso sai mesmo assim (estado e horário do evento). */
      api.vitrine(slug).catch(() => null),
      api.agendamento(slug, id, account.id).catch(() => null),
    ]);
    const quando = inicio ?? agendamento?.inicio ?? null;
    let remindAt = null;
    if (AGENDAMENTO_LEMBRA.has(estado)) await quietly(async () => { remindAt = await rememberBooking(slug, account, { id, inicio: quando }); });

    const message = agendamentoMessage({
      store: vitrine?.nomePublico ?? null,
      name: account.name,
      estado,
      motivo,
      agendamento,
      inicio: quando,
      url: bookingUrl(slug, id),
      convidado,
      lembrete: remindAt !== null,
    });
    /* Quem marca provoca estes dois sozinho (marcando, remarcando): têm teto. O que a loja decide sai sempre. */
    const comTeto = estado === 'solicitado' || estado === 'confirmado';
    if (comTeto && !limiters.bookingMail.hit(to)) return { sent: false, reason: 'limite' };
    let result = null;
    try {
      result = await sendOnce(key, () => sendFromStore(vitrine, to, message));
    } finally {
      if (comTeto && !result?.sent) limiters.bookingMail.undo(to);
    }
    await quietly(forget);
    return result;
  }

  function validStoreNotice(value, v) {
    const raw = value && typeof value === 'object' ? value : {};
    const id = String(raw.agendamentoId ?? '');
    if (!/^\d{1,20}$/.test(id)) v.fail('agendamentoId', 'agendamentoId inválido.');
    if (typeof raw.inicio !== 'string' || !START_AT.test(raw.inicio)) v.fail('inicio', 'inicio inválido.');
    const email = normalizeEmail(raw.email);
    if (!STORE_EMAIL.test(email) || email.length > 254) v.fail('email', 'email inválido.');
    return {
      id,
      email,
      inicio: raw.inicio,
      outros: (Array.isArray(raw.outros) ? raw.outros : []).filter((o) => typeof o === 'string' && START_AT.test(o)).slice(0, 60),
      nome: line(raw.nome ?? '', 150),
      servicos: (Array.isArray(raw.servicos) ? raw.servicos : []).map((s) => line(s ?? '', 200)).filter(Boolean).slice(0, 20),
      profissional: line(raw.profissional ?? '', 150),
    };
  }

  /** A própria loja marcou, remarcou ou cancelou (balcão ou celular): avisa o e-mail do cadastro dela. Nada é gravado aqui. */
  async function storeBookingEvent({ slug, estado, aviso }) {
    if (!mailer.configured) return { sent: false, reason: 'email_indisponivel' };
    if (!(instanteBrasilia(aviso.inicio) > now())) return { sent: false, reason: 'passado' };
    /* Dois computadores da loja podem mandar o mesmo aviso: a chave é a mesma. */
    const key = `${slug}|agenda_loja|${aviso.id}|${estado}|${instanteBrasilia(aviso.inicio)}`;
    if (alreadySeen(key)) return { sent: false, reason: 'repetido' };
    const vitrine = await api.vitrine(slug).catch(() => null);
    /* Sem o nome da loja o e-mail não diz quem marcou: a API tenta de novo. */
    if (!vitrine?.nomePublico) throw new AppError(503, 'LOJA_INDISPONIVEL', 'Não foi possível ler o nome da loja agora.');
    if (!limiters.storeMail.hit(slug)) return { sent: false, reason: 'limite' };
    let result = null;
    try {
      if (!limiters.bookingMail.hit(aviso.email)) return { sent: false, reason: 'limite' };
      try {
        result = await sendOnce(key, () => sendFromStore(vitrine, aviso.email, agendaLojaMessage({ store: vitrine.nomePublico, estado, now: now(), ...aviso })));
      } finally {
        if (!result?.sent) limiters.bookingMail.undo(aviso.email);
      }
    } finally {
      if (!result?.sent) limiters.storeMail.undo(slug);
    }
    return result;
  }

  /**
   * Lembretes da véspera. O servidor chama de tempos em tempos. Antes de cada envio o agendamento é relido
   * na API: cancelado, recusado ou ainda sem resposta da loja não recebe lembrete, e horário trocado é reagendado.
   */
  async function sendDueReminders() {
    const result = { sent: 0, skipped: 0, failed: 0 };
    if (!mailer.configured) return result;
    const at = now();
    const retryBefore = at - PORTAL.REMINDER_RETRY_MS;
    const due = await ctx.portal.dueReminders({ now: at, retryBefore, attemptsMax: PORTAL.REMINDER_ATTEMPTS_MAX });
    for (const row of due) {
      const { store_slug: slug, booking_id: id } = row;
      if (!(await ctx.portal.claimReminder(slug, id, { now: at, retryBefore }))) continue;
      try {
        const account = { id: row.account_id, name: row.name, phone: row.phone };
        const convidado = isGuest(row);
        const to = convidado ? row.contact_email : row.email;
        const agendamento = to ? await api.agendamento(slug, id, account.id) : null;
        const startAt = instanteBrasilia(agendamento?.inicio);
        if (agendamento && AGENDAMENTO_LEMBRA.has(agendamento.estado) && startAt !== null && startAt !== Number(row.start_at)) {
          await rememberBooking(slug, account, { id, inicio: agendamento.inicio });
          result.skipped += 1;
          continue;
        }
        if (!agendamento || startAt === null || !AGENDAMENTO_LEMBRA.has(agendamento.estado)) {
          await ctx.portal.finishReminder(slug, id, at);
          result.skipped += 1;
          continue;
        }
        const vitrine = await api.vitrine(slug).catch(() => null);
        await sendFromStore(vitrine, to, lembreteMessage({
          store: vitrine?.nomePublico ?? null,
          name: row.name,
          agendamento,
          url: bookingUrl(slug, id),
          convidado,
          now: at,
        }));
        await ctx.portal.finishReminder(slug, id, at);
        result.sent += 1;
      } catch (error) {
        /* Fica reservado e volta à fila depois de REMINDER_RETRY_MS. */
        result.failed += 1;
        console.error('[portal] lembrete falhou:', error?.message);
      }
    }
    return result;
  }

  return {
    assertSlug,
    authenticate,
    requireAccount,
    register,
    login,
    guest,
    upgradeGuest,
    saveAddresses,
    frete,
    cupom,
    cardapio,
    logout,
    requestReset,
    resetPassword,
    vitrine,
    logo,
    productImage,
    productPhoto,
    pageImage,
    me,
    catalogo,
    createOrder,
    listOrders,
    getOrder,
    cancelOrder,
    fiado,
    agenda,
    horarios,
    vagas,
    createBooking,
    listBookings,
    getBooking,
    cancelBooking,
    rescheduleBooking,
    handleEvent,
    sendDueReminders,
    get available() {
      return mailer.configured;
    },
  };
}
