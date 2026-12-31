/* =========================================================================
   Portal de pedidos v2 (contrato-portal-v2, seções 2 a 6), lado do site:
   lista branca dos campos novos da vitrine, cotação do frete, forma de
   pagamento e troco no pedido, pedido sem cadastro (conta de convidado +
   sessão), "continuar conectado" e endereços salvos.

   Mesma bancada do portal.test.js: API falsa (scripts/mock-portal-api.mjs)
   por um `fetch` falso e SQLite em memória.
   ========================================================================= */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, request } from './helpers.js';
import { portalApiClient } from '../../server/services/portalApi.js';
import { createMockBackend, mockFetch, MOCK_SERVICE_KEY } from '../../scripts/mock-portal-api.mjs';

const SERVICE_KEY = 'chave-de-servico-do-panel-0123456789abcdef';
const SENHA = 'SenhaForte123';
const DIA = 24 * 3600 * 1000;
const SLUG = 'pizzaria-demo';

const fakeMailer = () => {
  const sent = [];
  return { configured: true, sent, async send(m) { sent.push(m); } };
};

async function portalApp() {
  const backend = createMockBackend();
  const portalApi = portalApiClient({
    fetchImpl: mockFetch(backend),
    licensing: { baseUrl: 'https://api.exemplo', serviceKey: MOCK_SERVICE_KEY, timeoutMs: 5000 },
    cacheMs: 0,
  });
  const mailer = fakeMailer();
  const t = await createTestApp({ serviceKey: SERVICE_KEY, portalApi, mailer, forgotMinMs: 0, portalOptions: { siteUrl: 'https://todai.exemplo' } });
  return { ...t, backend, mailer };
}

function portal(app, method, slug, path, { body, token, headers } = {}) {
  return request(app, method, `/api/portal/${slug}${path}`, {
    body,
    headers: {
      'x-portal-request': '1',
      ...(token ? { cookie: `oi_portal_${slug}=${encodeURIComponent(token)}` } : {}),
      ...headers,
    },
  });
}

const cookieOf = (response, slug) => (response.headers['Set-Cookie'] ?? []).find((c) => c.startsWith(`oi_portal_${slug}=`)) ?? null;
const tokenOf = (response, slug) => {
  const m = new RegExp(`^oi_portal_${slug}=([^;]+)`).exec(cookieOf(response, slug) ?? '');
  return m ? decodeURIComponent(m[1]) : null;
};

let n = 0;
async function cadastrarEEntrar(app, slug = SLUG, { remember } = {}) {
  const email = `cliente${++n}@teste.com`;
  const r = await portal(app, 'POST', slug, '/register', {
    body: { name: 'Ana Souza', email, phone: '(11) 98888-7777', password: SENHA, acceptPrivacy: true },
  });
  assert.equal(r.status, 202, JSON.stringify(r.body));
  const login = await portal(app, 'POST', slug, '/login', { body: { email, password: SENHA, ...(remember !== undefined ? { remember } : {}) } });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  return { email, token: tokenOf(login, slug), login };
}

const amanha = () => new Date(Date.now() + DIA).toISOString().slice(0, 10);
const endereco = (extra = {}) => ({ rua: 'Rua das Flores', numero: '120', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP', cep: '01000-000', ...extra });
const pedido = (extra = {}) => ({
  itens: [{ produtoId: 'p-arroz', quantidade: 2 }],
  entrega: { tipo: 'entrega', data: amanha(), faixa: 'Noite', endereco: endereco() },
  pagamento: 'na_entrega',
  idempotencyKey: `chave-${Math.random().toString(36).slice(2, 12)}`,
  ...extra,
});

/* ------------------------------------------------------------ vitrine (§2) */

test('vitrine v2: campos novos passam pela lista branca; coordenadas da loja nunca saem', async () => {
  const { app, close } = await portalApp();
  try {
    const r = await portal(app, 'GET', SLUG, '/vitrine');
    assert.equal(r.status, 200);
    assert.equal(r.body.entregaModo, 'km');
    assert.deepEqual(r.body.entregaKm, { base: 5, porKm: 1.2, maxKm: 8 });
    assert.equal(r.body.aceitaSemCadastro, true);
    assert.deepEqual(r.body.formasPagamento, ['pix', 'cartao', 'dinheiro']);
    assert.ok(!JSON.stringify(r.body).includes('lat'));

    /* Loja (ou API) antiga: comportamento de hoje. */
    const antiga = await portal(app, 'GET', 'loja-demo', '/vitrine');
    assert.equal(antiga.body.entregaModo, 'fixa');
    assert.equal(antiga.body.entregaKm, null);
    assert.equal(antiga.body.aceitaSemCadastro, false);
    assert.equal(antiga.body.formasPagamento, null);
  } finally {
    close();
  }

  const cliente = (corpo) =>
    portalApiClient({
      fetchImpl: async () => new Response(JSON.stringify(corpo), { status: 200, headers: { 'content-type': 'application/json' } }),
      licensing: { baseUrl: 'https://api.exemplo', serviceKey: MOCK_SERVICE_KEY, timeoutMs: 5000 },
      cacheMs: 0,
    });
  const v = await cliente({
    nomePublico: 'X',
    entregaModo: 'km',
    entregaKm: { base: '5', porKm: 1.2, maxKm: 8, lat: -23.5, lon: -46.6, enderecoLoja: 'Rua X', enderecoEncontrado: 'Rua X, SP' },
    aceitaSemCadastro: 'sim',
    formasPagamento: ['pix', 'boleto', 'pix', '<script>'],
  }).vitrine('loja-x');
  assert.deepEqual(v.entregaKm, { base: 5, porKm: 1.2, maxKm: 8 });
  assert.equal(v.aceitaSemCadastro, false, 'só true de verdade liga o convidado');
  assert.deepEqual(v.formasPagamento, ['pix']);
  /* "km" sem os valores não vale: volta para a taxa fixa. */
  const semValores = await cliente({ nomePublico: 'X', entregaModo: 'km', formasPagamento: [] }).vitrine('loja-y');
  assert.equal(semValores.entregaModo, 'fixa');
  assert.equal(semValores.entregaKm, null);
  assert.equal(semValores.formasPagamento, null);
});

/* --------------------------------------------------------------- frete (§3) */

test('frete: repassa a cotação da API sem exigir login; endereço não achado e fora da área chegam claros', async () => {
  const { app, backend, close } = await portalApp();
  try {
    const ok = await portal(app, 'POST', SLUG, '/frete', { body: { endereco: endereco() } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.modo, 'km');
    assert.ok(ok.body.distanciaKm > 0);
    assert.equal(ok.body.taxa, Math.round((5 + 1.2 * ok.body.distanciaKm) * 100) / 100);
    assert.equal(ok.body.foraDaArea, false);
    const chamada = backend.calls.findLast((c) => c.path.endsWith('/frete'));
    assert.equal(chamada.method, 'POST');
    assert.equal(chamada.body.endereco, 'Rua das Flores, 120, Centro, São Paulo - SP, 01000-000');
    /* Tela antiga (objeto em `endereco`): as partes já limpas vão junto. */
    assert.equal(chamada.body.enderecoPartes.cep, '01000000');
    assert.equal(ok.body.aproximado, false);

    const texto = await portal(app, 'POST', SLUG, '/frete', { body: { endereco: 'Rua Y, 45, Bairro, Cidade - UF' } });
    assert.equal(texto.status, 200);

    const longe = await portal(app, 'POST', SLUG, '/frete', { body: { endereco: endereco({ rua: 'Rua Longe Demais' }) } });
    assert.equal(longe.body.foraDaArea, true);

    const nada = await portal(app, 'POST', SLUG, '/frete', { body: { endereco: endereco({ rua: 'Rua Inexistente' }) } });
    assert.equal(nada.status, 400);
    assert.equal(nada.body.error, 'ADDRESS_NOT_FOUND');
    assert.match(nada.body.message, /Não achamos este endereço/);

    const incompleto = await portal(app, 'POST', SLUG, '/frete', { body: { endereco: { rua: 'Rua X' } } });
    assert.equal(incompleto.status, 400);
    assert.ok(incompleto.body.details['endereco.numero']);

    const semCabecalho = await request(app, 'POST', `/api/portal/${SLUG}/frete`, { body: { endereco: endereco() } });
    assert.equal(semCabecalho.status, 403);

    /* Loja de taxa fixa: a API responde o modo fixo, sem localizar. */
    const fixa = await portal(app, 'POST', 'loja-demo', '/frete', { body: { endereco: endereco() } });
    assert.deepEqual(fixa.body, { modo: 'fixa', distanciaKm: null, taxa: 6, foraDaArea: false, aproximado: false });
  } finally {
    close();
  }
});

test('frete: tela nova manda texto + enderecoPartes; o servidor recompõe o texto, repassa as partes e devolve "aproximado"', async () => {
  const { app, backend, close } = await portalApp();
  try {
    const partes = { cep: '01001-000', rua: 'Praça da Sé', numero: '100', complemento: 'apto 3', bairro: 'Sé', cidade: 'São Paulo', uf: 'sp', lixo: 'x' };
    const ok = await portal(app, 'POST', SLUG, '/frete', { body: { endereco: 'texto que o navegador montou', enderecoPartes: partes } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.aproximado, false);
    const chamada = backend.calls.findLast((c) => c.path.endsWith('/frete')).body;
    assert.equal(chamada.endereco, 'Praça da Sé, 100 - apto 3, Sé, São Paulo - SP, 01001-000');
    assert.deepEqual(chamada.enderecoPartes, { cep: '01001000', rua: 'Praça da Sé', numero: '100', complemento: 'apto 3', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' });

    /* Sem número (s/n): a API acha só o bairro e avisa. */
    const sn = await portal(app, 'POST', SLUG, '/frete', { body: { endereco: 'x', enderecoPartes: { ...partes, numero: 's/n' } } });
    assert.equal(sn.status, 200);
    assert.equal(sn.body.aproximado, true);

    const ufRuim = await portal(app, 'POST', SLUG, '/frete', { body: { enderecoPartes: { ...partes, uf: 'XX' } } });
    assert.equal(ufRuim.status, 400);
    assert.ok(ufRuim.body.details['endereco.uf']);
  } finally {
    close();
  }
});

test('pedido: entrega.enderecoPartes vai à API junto do texto; endereço completado substitui o antigo salvo', async () => {
  const { app, backend, close } = await portalApp();
  try {
    const { token } = await cadastrarEEntrar(app);
    const antigo = { rua: 'Rua das Flores', numero: '120', bairro: 'Centro', cidade: 'Sao Paulo' };
    await portal(app, 'POST', SLUG, '/enderecos', { token, body: { enderecos: [antigo] } });
    const partes = { cep: '01000000', rua: 'Rua das Flores', numero: '120', complemento: '', bairro: 'Centro', cidade: 'São Paulo', uf: 'SP' };
    const r = await portal(app, 'POST', SLUG, '/pedidos', {
      token,
      body: pedido({ entrega: { ...pedido().entrega, endereco: 'Rua das Flores, 120, Centro, São Paulo - SP, 01000-000', enderecoPartes: partes } }),
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const enviado = backend.calls.findLast((c) => c.method === 'POST' && c.path.endsWith('/pedidos')).body;
    assert.equal(enviado.entrega.endereco, 'Rua das Flores, 120, Centro, São Paulo - SP, 01000-000');
    assert.deepEqual(enviado.entrega.enderecoPartes, partes);

    const me = await portal(app, 'GET', SLUG, '/me', { token });
    assert.equal(me.body.account.enderecos.length, 1, 'o antigo (sem CEP/UF) deu lugar ao completo');
    assert.equal(me.body.account.enderecos[0].uf, 'SP');
    assert.equal(me.body.account.enderecos[0].cep, '01000000');
  } finally {
    close();
  }
});

/* -------------------------------------------------------------- pedido (§4) */

test('pedido: forma de pagamento e troco vão à API; taxa e distância voltam da API', async () => {
  const { app, backend, close } = await portalApp();
  try {
    const { token } = await cadastrarEEntrar(app);
    const r = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ formaPagamento: 'dinheiro', trocoPara: 200 }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const enviado = backend.calls.findLast((c) => c.method === 'POST' && c.path.endsWith('/pedidos')).body;
    assert.equal(enviado.formaPagamento, 'dinheiro');
    assert.equal(enviado.trocoPara, 200);
    assert.equal(enviado.pagamento, 'na_entrega');

    const detalhe = await portal(app, 'GET', SLUG, `/pedidos/${r.body.pedido.pedidoId}`, { token });
    assert.equal(detalhe.body.pedido.formaPagamento, 'dinheiro');
    assert.equal(detalhe.body.pedido.trocoPara, 200);
    assert.ok(detalhe.body.pedido.entrega.distanciaKm > 0);
    assert.equal(detalhe.body.pedido.entrega.taxa, Math.round((5 + 1.2 * detalhe.body.pedido.entrega.distanciaKm) * 100) / 100);

    const pix = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ formaPagamento: 'pix' }) });
    assert.equal(pix.status, 201);
    assert.equal(backend.calls.findLast((c) => c.method === 'POST' && c.path.endsWith('/pedidos')).body.trocoPara, undefined);

    /* Pedido do jeito antigo (sem forma de pagamento) continua valendo. */
    assert.equal((await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido() })).status, 201);
  } finally {
    close();
  }
});

test('venda por quilo: preparos no cardápio e o peso conferido pela loja no pedido', async () => {
  const { app, backend, close } = await portalApp();
  try {
    const { token } = await cadastrarEEntrar(app);
    const produtos = (await portal(app, 'GET', SLUG, '/catalogo', { token })).body.produtos;
    assert.deepEqual(produtos.find((p) => p.id === 'p-carne').preparos.slice(0, 2), ['Bife fino', 'Bife grosso']);
    assert.equal('preparos' in produtos.find((p) => p.id === 'p-tomate'), false);
    const itens = [{ produtoId: 'p-carne', quantidade: 1.5, observacao: 'Preparo: Moída.' }, { produtoId: 'p-cafe', quantidade: 3 }];
    const r = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ itens }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const ver = async () => (await portal(app, 'GET', SLUG, `/pedidos/${r.body.pedido.pedidoId}`, { token })).body.pedido;
    const antes = await ver();
    assert.equal('totalPesado' in antes, false);
    assert.equal('pesoReal' in antes.itens[0], false);
    backend.handle({ method: 'POST', path: `/__mock/pedidos/${r.body.pedido.pedidoId}/pesagem`, body: { fator: 1.02 } });
    const depois = await ver();
    assert.deepEqual([depois.itens[0].quantidade, depois.itens[0].pesoReal, depois.itens[0].valorReal], [1.5, 1.53, 61.05]);
    assert.equal('pesoReal' in depois.itens[1], false);
    assert.equal(depois.total, antes.total);
    assert.equal(depois.totalPesado, Math.round((antes.total + 1.2) * 100) / 100);
  } finally {
    close();
  }
});

test('cupom: prévia sem login, motivo da loja, desconto no pedido e recusa quando não vale mais', async () => {
  const { app, backend, close } = await portalApp();
  try {
    assert.equal((await portal(app, 'GET', SLUG, '/vitrine')).body.aceitaCupom, true);
    assert.equal((await portal(app, 'GET', 'loja-demo', '/vitrine')).body.aceitaCupom, false);

    const previa = await portal(app, 'POST', SLUG, '/cupom', { body: { codigo: ' bem-vindo 10 ', subtotal: 60, contaId: 'de-outro' } });
    assert.equal(previa.status, 200, JSON.stringify(previa.body));
    assert.deepEqual(previa.body, { codigo: 'BEMVINDO10', desconto: 6, motivo: null });
    assert.equal(backend.calls.findLast((c) => c.path.endsWith('/cupom')).body.contaId, undefined); // sem sessão, o navegador não escolhe a conta
    const naoVale = await portal(app, 'POST', SLUG, '/cupom', { body: { codigo: 'MENOS15', subtotal: 60 } });
    assert.match(naoVale.body.motivo, /a partir de/);
    assert.equal((await portal(app, 'POST', SLUG, '/cupom', { body: { codigo: '', subtotal: 60 } })).status, 400);
    assert.equal((await request(app, 'POST', `/api/portal/${SLUG}/cupom`, { body: { codigo: 'X', subtotal: 1 } })).status, 403);

    const { token } = await cadastrarEEntrar(app);
    const r = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ cupom: 'BEMVINDO10' }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const { pedido: p } = (await portal(app, 'GET', SLUG, `/pedidos/${r.body.pedido.pedidoId}`, { token })).body;
    const itens = p.itens.reduce((s, i) => s + i.quantidade * i.precoUnitario, 0);
    assert.equal(p.cupom, 'BEMVINDO10');
    assert.equal(p.desconto, Math.round(itens * 10) / 100);
    assert.equal(p.total, Math.round((itens - p.desconto + p.entrega.taxa) * 100) / 100);

    /* O segundo pedido da mesma conta: a API recusa e o motivo dela chega à tela. */
    const segundo = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ cupom: 'BEMVINDO10' }) });
    assert.equal(segundo.status, 409);
    assert.equal(segundo.body.error, 'COUPON_INVALID');
    assert.match(segundo.body.message, /primeira compra/);
    const semCupom = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido() });
    assert.equal(semCupom.status, 201);
    assert.equal(backend.calls.findLast((c) => c.method === 'POST' && c.path.endsWith('/pedidos')).body.cupom, undefined);

    let ultima;
    for (let i = 0; i < 41; i += 1) ultima = await portal(app, 'POST', SLUG, '/cupom', { body: { codigo: `CHUTE${i}`, subtotal: 60 } });
    assert.equal(ultima.status, 429);
  } finally {
    close();
  }
});

test('pedido: forma inválida, troco sem dinheiro, troco menor que o total, fora da área e endereço não achado', async () => {
  const { app, backend, close } = await portalApp();
  try {
    const { token } = await cadastrarEEntrar(app);
    const antes = backend.calls.length;
    const boleto = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ formaPagamento: 'boleto' }) });
    assert.equal(boleto.status, 400);
    assert.ok(boleto.body.details.formaPagamento);
    const trocoPix = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ formaPagamento: 'pix', trocoPara: 100 }) });
    assert.equal(trocoPix.status, 400);
    assert.ok(trocoPix.body.details.trocoPara);
    const trocoNegativo = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ formaPagamento: 'dinheiro', trocoPara: -5 }) });
    assert.equal(trocoNegativo.status, 400);
    assert.equal(backend.calls.slice(antes).filter((c) => c.path.endsWith('/pedidos')).length, 0, 'nada inválido chega à API');

    const trocoBaixo = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ formaPagamento: 'dinheiro', trocoPara: 10 }) });
    assert.equal(trocoBaixo.status, 400);
    assert.match(trocoBaixo.body.message, /troco/i);

    const fora = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ entrega: { ...pedido().entrega, endereco: endereco({ rua: 'Rua Longe' }) } }) });
    assert.equal(fora.status, 409);
    assert.match(fora.body.message, /fora da área de entrega/);

    const sumiu = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ entrega: { ...pedido().entrega, endereco: endereco({ rua: 'Rua Inexistente' }) } }) });
    assert.equal(sumiu.status, 400);
    assert.match(sumiu.body.message, /Não achamos este endereço/);

    backend.state.lojas[SLUG].formasPagamento = ['pix'];
    const semDinheiro = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ formaPagamento: 'cartao' }) });
    assert.equal(semDinheiro.status, 409);
    assert.match(semDinheiro.body.message, /não aceita esta forma de pagamento/);
  } finally {
    close();
  }
});

/* ------------------------------------------------- convidado + sessão (§5) */

test('convidado: conta g- na API (convidado: true), sessão lembrada no aparelho e pedido sem senha', async () => {
  const { app, db, backend, close } = await portalApp();
  try {
    const r = await portal(app, 'POST', SLUG, '/convidado', {
      body: { nome: 'Ana Souza', telefone: '(11) 98888-7777', acceptPrivacy: true, endereco: endereco() },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.account.convidado, true);
    assert.equal(r.body.account.email, null);
    assert.equal(r.body.account.nome, 'Ana Souza');
    const cookie = cookieOf(r, SLUG);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, new RegExp(`Max-Age=${60 * 24 * 3600}`));
    const token = tokenOf(r, SLUG);

    const conta = backend.calls.findLast((c) => c.method === 'POST' && c.path.endsWith('/contas')).body;
    assert.equal(conta.convidado, true);
    assert.match(conta.contaId, /^g-[0-9a-f-]{36}$/);
    assert.equal(conta.telefone, '(11) 98888-7777');
    assert.equal(conta.email, undefined);
    assert.equal(conta.endereco.rua, 'Rua das Flores');

    const linha = await db.queryOne('SELECT id, email, password_hash FROM portal_accounts WHERE id = ?', [conta.contaId]);
    assert.ok(linha.email.endsWith('@convidado.invalid'));
    assert.ok(!linha.password_hash.startsWith('scrypt'), 'convidado não tem senha');

    const me = await portal(app, 'GET', SLUG, '/me', { token });
    assert.equal(me.status, 200);
    assert.equal(me.body.account.convidado, true);
    assert.equal(me.body.conta.estado, 'convidado');

    const feito = await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ formaPagamento: 'pix' }) });
    assert.equal(feito.status, 201, JSON.stringify(feito.body));
    assert.equal(backend.calls.findLast((c) => c.method === 'POST' && c.path.endsWith('/pedidos')).body.contaId, conta.contaId);
    const lista = await portal(app, 'GET', SLUG, '/pedidos', { token });
    assert.equal(lista.body.pedidos.length, 1);

    /* Ninguém entra como convidado pelo login (nem com o e-mail interno), nem pede link de senha para ele. */
    const login = await portal(app, 'POST', SLUG, '/login', { body: { email: linha.email, password: SENHA } });
    assert.equal(login.status, 401);
  } finally {
    close();
  }
});

test('convidado: só em loja que aceita, com nome, WhatsApp e aceite; não recebe e-mail de evento', async () => {
  const { app, mailer, close } = await portalApp();
  try {
    const recusada = await portal(app, 'POST', 'loja-demo', '/convidado', { body: { nome: 'Ana', telefone: '11988887777', acceptPrivacy: true } });
    assert.equal(recusada.status, 403);
    assert.equal(recusada.body.error, 'GUEST_NOT_ALLOWED');

    const invalida = await portal(app, 'POST', SLUG, '/convidado', { body: { nome: 'A', telefone: '123', acceptPrivacy: false } });
    assert.equal(invalida.status, 400);
    for (const campo of ['nome', 'telefone', 'acceptPrivacy']) assert.ok(invalida.body.details[campo], campo);

    const semCabecalho = await request(app, 'POST', `/api/portal/${SLUG}/convidado`, { body: { nome: 'Ana', telefone: '11988887777', acceptPrivacy: true } });
    assert.equal(semCabecalho.status, 403);

    const ok = await portal(app, 'POST', SLUG, '/convidado', { body: { nome: 'Ana', telefone: '11988887777', acceptPrivacy: true } });
    const token = tokenOf(ok, SLUG);
    const me = await portal(app, 'GET', SLUG, '/me', { token });
    assert.equal(me.status, 200);
    const contaId = (await app.ctx.portal.findValidSession((await import('../../server/security/tokens.js')).hashToken(token), SLUG)).account_id;
    const evento = await request(app, 'POST', '/api/service/portal/eventos', {
      headers: { 'x-service-key': SERVICE_KEY },
      body: { slug: SLUG, tipo: 'pedido', estado: 'aceito', contaId, pedidoId: 'pedido-12345' },
    });
    assert.equal(evento.status, 202);
    assert.equal(evento.body.reason, 'convidado');
    assert.equal(mailer.sent.length, 0);
  } finally {
    close();
  }
});

test('convidado cria senha e vira conta normal (mesmo contaId); e-mail já usado é recusado', async () => {
  const { app, close } = await portalApp();
  try {
    const existente = await cadastrarEEntrar(app);
    const g = await portal(app, 'POST', SLUG, '/convidado', { body: { nome: 'Bia', telefone: '11977776666', acceptPrivacy: true } });
    const token = tokenOf(g, SLUG);

    const emUso = await portal(app, 'POST', SLUG, '/conta/senha', { token, body: { email: existente.email, password: SENHA } });
    assert.equal(emUso.status, 409);
    assert.equal(emUso.body.error, 'EMAIL_EM_USO');

    const fraca = await portal(app, 'POST', SLUG, '/conta/senha', { token, body: { email: 'bia@teste.com', password: 'curta' } });
    assert.equal(fraca.status, 400);

    const ok = await portal(app, 'POST', SLUG, '/conta/senha', { token, body: { email: 'Bia@Teste.com', password: SENHA } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.account.convidado, false);
    assert.equal(ok.body.account.email, 'bia@teste.com');

    /* A sessão continua e o login com a senha nova funciona. */
    assert.equal((await portal(app, 'GET', SLUG, '/me', { token })).status, 200);
    const login = await portal(app, 'POST', SLUG, '/login', { body: { email: 'bia@teste.com', password: SENHA } });
    assert.equal(login.status, 200);

    const deNovo = await portal(app, 'POST', SLUG, '/conta/senha', { token, body: { email: 'outro@teste.com', password: SENHA } });
    assert.equal(deNovo.status, 400, 'conta com senha não troca e-mail por aqui');

    /* Conta normal não usa a rota do convidado. */
    const normal = await portal(app, 'POST', SLUG, '/conta/senha', { token: existente.token, body: { email: 'x@teste.com', password: SENHA } });
    assert.equal(normal.status, 400);
  } finally {
    close();
  }
});

/* --------------------------------------------------- sessão lembrada (§6) */

test('continuar conectado: cookie de 60 dias, renovado a cada uso; desmarcado vira cookie de sessão', async () => {
  const { app, db, close } = await portalApp();
  try {
    const lembrado = await cadastrarEEntrar(app, SLUG, { remember: true });
    const cookie = cookieOf(lembrado.login, SLUG);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Path=\/api\/portal\/pizzaria-demo/);
    assert.match(cookie, new RegExp(`Max-Age=${60 * 24 * 3600}`));
    const linha = await db.queryOne('SELECT expires_at, created_at, remember FROM portal_sessions');
    assert.equal(Number(linha.remember), 1);
    assert.ok(linha.expires_at - linha.created_at >= 59 * DIA);

    /* Usou de novo depois de um tempo: o prazo anda e o cookie volta com Max-Age. */
    await db.execute('UPDATE portal_sessions SET last_seen_at = ?, expires_at = ?', [Date.now() - 20 * DIA, Date.now() + 40 * DIA]);
    const me = await portal(app, 'GET', SLUG, '/me', { token: lembrado.token });
    assert.equal(me.status, 200, 'sessão lembrada não cai por 20 dias sem uso');
    assert.match(cookieOf(me, SLUG) ?? '', new RegExp(`Max-Age=${60 * 24 * 3600}`));
    assert.equal(tokenOf(me, SLUG), lembrado.token, 'o token é o mesmo; só o prazo muda');
    const depois = await db.queryOne('SELECT expires_at FROM portal_sessions');
    assert.ok(depois.expires_at > Date.now() + 59 * DIA);

    /* A faxina não apaga sessão lembrada parada (só vencida). */
    await db.execute('UPDATE portal_sessions SET last_seen_at = ?', [Date.now() - 10 * DIA]);
    const faxina = await app.maintenance.run();
    assert.equal(faxina.portalSessions, 0);

    /* Uso seguido (menos de 1 minuto): não reenvia cookie à toa. */
    await portal(app, 'GET', SLUG, '/me', { token: lembrado.token });
    const seguido = await portal(app, 'GET', SLUG, '/me', { token: lembrado.token });
    assert.equal(cookieOf(seguido, SLUG), null);

    /* Sair apaga. */
    const saiu = await portal(app, 'POST', SLUG, '/logout', { token: lembrado.token });
    assert.match(cookieOf(saiu, SLUG), /Max-Age=0/);
    assert.equal((await portal(app, 'GET', SLUG, '/me', { token: lembrado.token })).status, 401);

    /* Desmarcado: cookie sem Max-Age (some ao fechar o navegador) e a inatividade de sempre vale. */
    const curto = await cadastrarEEntrar(app, SLUG, { remember: false });
    const c2 = cookieOf(curto.login, SLUG);
    assert.doesNotMatch(c2, /Max-Age/);
    assert.match(c2, /HttpOnly/);
    await db.execute('UPDATE portal_sessions SET last_seen_at = ?', [Date.now() - 8 * DIA]);
    assert.equal((await portal(app, 'GET', SLUG, '/me', { token: curto.token })).status, 401);
  } finally {
    close();
  }
});

/* -------------------------------------------- cardápio público e endereços */

test('cardápio sem conta: só em loja que aceita convidado, com preço de varejo; nas outras, nada de preço', async () => {
  const { app, close } = await portalApp();
  try {
    const r = await portal(app, 'GET', SLUG, '/cardapio');
    assert.equal(r.status, 200);
    const arroz = r.body.produtos.find((p) => p.id === 'p-arroz');
    assert.equal(arroz.preco, 32.9);
    assert.match(arroz.imagemUrl, /^\/api\/portal\/pizzaria-demo\/produtos\/p-arroz\/imagem/);
    const fechada = await portal(app, 'GET', 'loja-demo', '/cardapio');
    assert.equal(fechada.status, 404);
    assert.ok(!JSON.stringify(fechada.body).includes('preco'));
    assert.equal((await portal(app, 'GET', 'loja-demo', '/catalogo')).status, 401);
  } finally {
    close();
  }
});

test('endereços salvos: o do pedido entra na lista, sem repetir; a conta edita a lista', async () => {
  const { app, close } = await portalApp();
  try {
    const { token } = await cadastrarEEntrar(app);
    await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido() });
    await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido() });
    await portal(app, 'POST', SLUG, '/pedidos', { token, body: pedido({ entrega: { ...pedido().entrega, endereco: endereco({ rua: 'Av. Brasil', numero: '9' }) } }) });
    let me = await portal(app, 'GET', SLUG, '/me', { token });
    assert.deepEqual(me.body.account.enderecos.map((e) => e.rua), ['Av. Brasil', 'Rua das Flores']);

    const salvo = await portal(app, 'POST', SLUG, '/enderecos', { token, body: { enderecos: [{ ...endereco(), apelido: 'Casa', lixo: 'x' }] } });
    assert.equal(salvo.status, 200, JSON.stringify(salvo.body));
    me = await portal(app, 'GET', SLUG, '/me', { token });
    assert.equal(me.body.account.enderecos.length, 1);
    assert.equal(me.body.account.enderecos[0].apelido, 'Casa');
    assert.equal(me.body.account.enderecos[0].lixo, undefined);

    const ruim = await portal(app, 'POST', SLUG, '/enderecos', { token, body: { enderecos: [{ rua: 'Só a rua' }] } });
    assert.equal(ruim.status, 400);
    const muitos = await portal(app, 'POST', SLUG, '/enderecos', { token, body: { enderecos: Array.from({ length: 9 }, (_, i) => endereco({ numero: String(i + 1) })) } });
    assert.equal(muitos.status, 400);
    assert.equal((await portal(app, 'POST', SLUG, '/enderecos', { body: { enderecos: [] } })).status, 401);
  } finally {
    close();
  }
});
