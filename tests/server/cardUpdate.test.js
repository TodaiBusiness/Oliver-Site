/* Troca do cartão: link, cartão recusado, sucesso e, principalmente, que nem o
   código do link nem o cartão vazam. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from '../../server/db/index.js';
import { bodyLimitFor, createApp } from '../../server/app.js';
import { cardUpdateService } from '../../server/services/cardUpdate.js';
import { capturandoConsole, request } from './helpers.js';

const LICENSING = { baseUrl: 'https://licenciamento.exemplo', serviceKey: 'chave-de-servico-de-teste', timeoutMs: 5000 };
const TOKEN = 'Zm9vYmFyLWNvZGlnby1kby1saW5r_123';
const NUMERO = '4111111111111111';
const CCV = '737';
const LOJA = { storeName: 'Sorveteria Gigi', cardBrand: 'VISA', cardLast4: '4242', overdue: true, amount: 180, expiresAt: '2026-12-31T12:00:00Z' };
const PEDIDO = {
  token: TOKEN,
  card: { holderName: 'JOANA PRADO', number: NUMERO, expiryMonth: '12', expiryYear: String(new Date().getFullYear() + 2), ccv: CCV },
  holder: { postalCode: '12220-000', addressNumber: '100' },
};

async function setup({ status = 200, body = LOJA, fail = null } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), options });
    if (fail) throw fail;
    return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) };
  };
  const db = await createTestDb();
  await db.init();
  const app = createApp(db, { cardUpdate: cardUpdateService({ fetchImpl, licensing: LICENSING }) });
  return { app, calls, close: () => db.close() };
}

const abrir = (app, token = TOKEN) => request(app, 'POST', '/api/card-update/summary', { body: { token } });
const trocar = (app, pedido = PEDIDO, headers) => request(app, 'POST', '/api/card-update', { body: pedido, headers });

test('abre o link: devolve só a loja, o cartão atual e o que está em aberto', async () => {
  const s = await setup({ body: { ...LOJA, customerId: 'cus_1' } });
  try {
    const r = await abrir(s.app);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, LOJA);
    assert.equal(s.calls[0].url, `https://licenciamento.exemplo/api/v1/site/card-update/${TOKEN}`);
    assert.equal(s.calls[0].options.method, 'GET');
  } finally {
    await s.close();
  }
});

test('link malformado nem chega à API; link que não vale responde 404 com o que fazer', async () => {
  const s = await setup({ status: 404, body: {} });
  try {
    for (const ruim of ['', 'curto', '../../admin/customers', `${TOKEN}/x`, 'a'.repeat(201), 42]) {
      assert.equal((await abrir(s.app, ruim)).status, 404, String(ruim));
    }
    assert.equal(s.calls.length, 0);
    const r = await abrir(s.app);
    assert.equal(r.status, 404);
    assert.equal(r.body.error, 'LINK_INVALIDO');
    assert.match(r.body.message, /Peça um novo/);
    assert.equal((await trocar(s.app)).body.error, 'LINK_INVALIDO');
  } finally {
    await s.close();
  }
});

test('troca o cartão, com o IP do visitante, e diz se cobrou', async () => {
  for (const [charged, status, cardBrand] of [[true, 'active', 'VISA'], [false, 'active', 'VISA'], [false, 'pending', null]]) {
    const s = await setup({ body: { cardBrand, cardLast4: '1111', charged, status, card: NUMERO } });
    try {
      const r = await trocar(s.app, PEDIDO, { 'x-forwarded-for': '203.0.113.5' });
      assert.equal(r.status, 200);
      assert.deepEqual(r.body, { cardBrand, cardLast4: '1111', charged, status });
      const enviado = JSON.parse(s.calls[0].options.body);
      assert.equal(enviado.card.number, NUMERO);
      assert.equal(enviado.remoteIp, '203.0.113.5');
      assert.equal('token' in enviado, false);
    } finally {
      await s.close();
    }
  }
});

test('cartão recusado é 402 e cartão mal digitado nem sai daqui', async () => {
  const s = await setup({ status: 402, body: {} });
  try {
    const recusado = await trocar(s.app);
    assert.equal(recusado.status, 402);
    assert.equal(recusado.body.error, 'CARTAO_RECUSADO');
    const errado = await trocar(s.app, { ...PEDIDO, card: { ...PEDIDO.card, number: '4111111111111112' } });
    assert.equal(errado.status, 400);
    assert.ok(errado.body.details['card.number']);
    assert.equal(s.calls.length, 1);
  } finally {
    await s.close();
  }
});

test('a recusa repassa o motivo da API, que diz se o cartão foi salvo, mas nunca um número de cartão', async () => {
  const salvo = 'O cartão novo foi salvo, mas a mensalidade vencida não passou nele: Transação não autorizada.';
  for (const [message, esperado] of [
    [salvo, salvo],
    [`Recusado: ${NUMERO}`, /^O cartão foi recusado/],
    ['Recusado: 4111 1111 1111 1111', /^O cartão foi recusado/],
    ['x'.repeat(401), /^O cartão foi recusado/],
    [{ a: 1 }, /^O cartão foi recusado/],
  ]) {
    const s = await setup({ status: 402, body: { code: 'CARTAO_RECUSADO', message } });
    try {
      const r = await trocar(s.app);
      assert.equal(r.status, 402);
      if (typeof esperado === 'string') assert.equal(r.body.message, esperado);
      else assert.match(r.body.message, esperado);
    } finally {
      await s.close();
    }
  }
});

test('outra troca em andamento é 409, com o que fazer', async () => {
  const s = await setup({ status: 409, body: { title: 'Troca em andamento' } });
  try {
    const r = await trocar(s.app);
    assert.equal(r.status, 409);
    assert.equal(r.body.error, 'TROCA_EM_ANDAMENTO');
  } finally {
    await s.close();
  }
});

test('nem o código do link nem o cartão aparecem no log ou na resposta de erro', async () => {
  const casos = [
    { fail: new Error(`falhou ${TOKEN} ${NUMERO} ${CCV}`) },
    { status: 500, body: { errors: { card: [NUMERO] }, message: TOKEN } },
    { status: 400, body: { errors: { 'card.number': [`O cartão ${NUMERO} não serve`], 'card.ccv': ['Confira o código.'] } } },
    { status: 200, body: { cardLast4: NUMERO } },
  ];
  for (const caso of casos) {
    const s = await setup(caso);
    try {
      let respostas;
      const log = await capturandoConsole(async () => {
        respostas = [await abrir(s.app), await trocar(s.app)];
      });
      const tudo = log + JSON.stringify(respostas);
      for (const segredo of [TOKEN, NUMERO, LICENSING.serviceKey]) assert.equal(tudo.includes(segredo), false, `${caso.status}: ${segredo}`);
    } finally {
      await s.close();
    }
  }
});

test('limites: 8 trocas em 10 minutos, 20 consultas por minuto e corpo de 8 KB', async () => {
  const s = await setup({ status: 402, body: {} });
  try {
    for (let i = 0; i < 8; i += 1) assert.equal((await trocar(s.app)).status, 402);
    assert.equal((await trocar(s.app)).status, 429);
  } finally {
    await s.close();
  }
  const c = await setup();
  try {
    for (let i = 0; i < 20; i += 1) assert.equal((await abrir(c.app)).status, 200);
    assert.equal((await abrir(c.app)).status, 429);
  } finally {
    await c.close();
  }
  assert.equal(bodyLimitFor('/api/card-update'), bodyLimitFor('/api/subscribe'));
});
