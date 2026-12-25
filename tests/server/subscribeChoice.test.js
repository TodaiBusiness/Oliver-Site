/* Assinatura com ciclo, Pix, adicionais e instalação: o que vai à API, o que
   volta ao navegador e a convivência com a API antiga. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from '../../server/db/index.js';
import { createApp } from '../../server/app.js';
import { subscribeService } from '../../server/services/subscribe.js';
import { subscribeQuoteService } from '../../server/services/subscribeQuote.js';
import { allowedChoice, methodsFor, quoteMatches, readChoice } from '../../shared/subscription.js';
import { capturandoConsole, request } from './helpers.js';

const LICENSING = { baseUrl: 'https://licenciamento.exemplo', serviceKey: 'chave-de-servico-de-teste', timeoutMs: 5000 };
const NUMERO = '4111111111111111';
const AGORA = Date.parse('2026-12-24T12:00:00Z');

const EMPRESA = {
  companyName: 'Sorveteria Gigi', contactName: 'Joana Prado', taxId: '11.222.333/0001-81', email: 'joana@sorveteria.com',
  phone: '(12) 98888-7777', devices: 2, billingDay: 20, acceptTerms: true,
};
const CARTAO = {
  card: { holderName: 'JOANA PRADO', number: NUMERO, expiryMonth: '12', expiryYear: String(new Date().getFullYear() + 2), ccv: '737' },
  holder: { postalCode: '12220-000', addressNumber: '100' },
};
const QR = `iVBORw0KGgo${'A'.repeat(40)}==`;
const PIX = {
  purchaseId: 'a1b2c3d4-aaaa-bbbb-cccc-1234567890ab', payload: '00020126580014br.gov.bcb.pix0136chave-de-teste', qrCodeImage: QR,
  expiresAt: '2026-12-24T13:00:00Z', amount: 180,
};
const NO_PIX = { status: 'awaiting_pix', billingDay: 20, nextDueDate: '2027-01-20', amount: 180, cycle: 'monthly', method: 'pix', pix: PIX };

const COTACAO = {
  amount: 1800, firstChargeAmount: 1800, firstChargeDate: '2026-12-24', nextDueDate: '2027-12-30', billingDay: 30,
  cycle: 'yearly', method: 'pix', monthlyAmount: 180, yearlySavings: 360,
  addons: [{ kind: 'cardapio_digital', name: 'Cardápio digital', monthlyPrice: 79.9, selected: true }],
  options: { yearly: true, yearlyPaidMonths: 10, pixMonthly: true, pixYearly: true, installPrice: 550, available: true },
};

async function setup({ status = 200, body = {}, responder } = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url: String(url), method: options.method, body: options.body ? JSON.parse(options.body) : null });
    const r = responder?.(String(url)) ?? { status, body };
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => JSON.stringify(r.body) };
  };
  const db = await createTestDb();
  await db.init();
  const app = createApp(db, {
    subscribe: subscribeService({ fetchImpl, licensing: LICENSING, now: () => AGORA }),
    subscribeQuote: subscribeQuoteService({ fetchImpl, licensing: LICENSING }),
  });
  return { app, calls, close: () => db.close() };
}

const assinar = (app, body, headers) => request(app, 'POST', '/api/subscribe', { body, headers });
const situacao = (app, id = PIX.purchaseId) => request(app, 'GET', `/api/subscribe/pix/${id}`);
const cotar = (app, query) => request(app, 'GET', '/api/subscribe/quote', { query });

test('a compra de sempre não manda nenhum campo novo para a API', async () => {
  const s = await setup({ body: { status: 'active', cardBrand: 'VISA', cardLast4: '1111', billingDay: 20, nextDueDate: '2027-01-20', amount: 180 } });
  try {
    assert.equal((await assinar(s.app, { ...EMPRESA, ...CARTAO, cycle: 'monthly', method: 'card', addons: [] })).status, 200);
    for (const campo of ['cycle', 'method', 'addons']) assert.equal(campo in s.calls[0].body, false, campo);
  } finally {
    await s.close();
  }
});

test('anual no cartão, com adicionais e a instalação na primeira cobrança', async () => {
  const s = await setup({
    body: {
      status: 'active', cardBrand: 'VISA', cardLast4: '1111', billingDay: 20, nextDueDate: '2027-01-20', amount: 1800,
      chargedToday: true, firstChargeAmount: 2350, installAmount: 550, cycle: 'yearly', method: 'card', segredo: 'x',
    },
  });
  try {
    const r = await assinar(s.app, { ...EMPRESA, ...CARTAO, cycle: 'yearly', addons: ['pedidos_site', 'cardapio_digital', 'pedidos_site'] });
    assert.equal(r.status, 200);
    assert.deepEqual(s.calls[0].body.addons, ['cardapio_digital', 'pedidos_site']);
    assert.equal(s.calls[0].body.cycle, 'yearly');
    assert.deepEqual(r.body, {
      status: 'active', cardBrand: 'VISA', cardLast4: '1111', billingDay: 20, nextDueDate: '2027-01-20', amount: 1800,
      chargedToday: true, firstChargeAmount: 2350, installAmount: 550, cycle: 'yearly', method: 'card',
    });
  } finally {
    await s.close();
  }
});

test('no Pix não pede cartão, não repassa cartão e devolve o código com a contagem do servidor', async () => {
  const s = await setup({ body: { ...NO_PIX, customerId: 'cus_1' } });
  try {
    const r = await assinar(s.app, { ...EMPRESA, method: 'pix', ...CARTAO }, { 'x-forwarded-for': '203.0.113.5' });
    assert.equal(r.status, 200);
    assert.equal('card' in s.calls[0].body, false);
    assert.equal('holder' in s.calls[0].body, false);
    assert.equal(JSON.stringify(s.calls[0].body).includes(NUMERO), false);
    assert.equal(s.calls[0].body.remoteIp, '203.0.113.5');
    assert.equal(r.body.status, 'awaiting_pix');
    assert.equal(r.body.pix.expiresInSeconds, 3600);
    assert.equal(r.body.pix.qrCodeImage, QR);
    assert.equal(JSON.stringify(r.body).includes('cus_1'), false);
  } finally {
    await s.close();
  }
});

test('Pix com prazo sem fuso vale como UTC; imagem estranha sai e fica o copia e cola', async () => {
  const s = await setup({ body: { ...NO_PIX, pix: { ...PIX, expiresAt: '2026-12-24T12:10:00', qrCodeImage: '<svg onload=alert(1)>' } } });
  try {
    const { body } = await assinar(s.app, { ...EMPRESA, method: 'pix' });
    assert.equal(body.pix.expiresInSeconds, 600);
    assert.equal(body.pix.qrCodeImage, null);
    assert.equal(body.pix.payload, PIX.payload);
  } finally {
    await s.close();
  }
});

test('Pix sem código, sem prazo ou com situação trocada vira 503, nunca uma tela pela metade', async () => {
  const ruins = [
    { ...NO_PIX, pix: undefined },
    { ...NO_PIX, pix: { ...PIX, payload: '' } },
    { ...NO_PIX, pix: { ...PIX, expiresAt: 'amanhã' } },
    { ...NO_PIX, pix: { ...PIX, purchaseId: '../admin' } },
    { ...NO_PIX, pix: { ...PIX, amount: null } },
    { ...NO_PIX, status: 'active' },
  ];
  for (const body of ruins) {
    const s = await setup({ body });
    try {
      await capturandoConsole(async () => assert.equal((await assinar(s.app, { ...EMPRESA, method: 'pix' })).status, 503));
    } finally {
      await s.close();
    }
  }
});

test('escolha inválida é apontada no campo e não chega à API', async () => {
  const s = await setup();
  try {
    for (const [extra, campo] of [
      [{ cycle: 'semanal' }, 'cycle'], [{ method: 'boleto' }, 'method'], [{ addons: ['../x'] }, 'addons'],
      [{ addons: { a: 1 } }, 'addons'], [{ addons: Array.from({ length: 13 }, (_, i) => `a${i}`) }, 'addons'],
    ]) {
      const r = await assinar(s.app, { ...EMPRESA, ...CARTAO, ...extra });
      assert.equal(r.status, 400, campo);
      assert.ok(r.body.details[campo], campo);
    }
    assert.equal(s.calls.length, 0);
  } finally {
    await s.close();
  }
});

test('situação do Pix: só os três estados, código conferido e limite por visitante', async () => {
  const s = await setup({ body: { status: 'paid', loja: 'Sorveteria Gigi' } });
  try {
    assert.deepEqual((await situacao(s.app)).body, { status: 'paid' });
    assert.equal(s.calls[0].url, `https://licenciamento.exemplo/api/v1/site/subscription/pix/${PIX.purchaseId}`);
    assert.equal(s.calls[0].method, 'GET');
    for (const id of ['curto', 'a%2Fb%2Fc%2Fd%2Fe', 'com espaco aqui']) assert.equal((await situacao(s.app, id)).status, 404, id);
    assert.equal(s.calls.length, 1);
    let ultimo;
    for (let i = 0; i < 40; i += 1) ultimo = await situacao(s.app);
    assert.equal(ultimo.status, 429);
  } finally {
    await s.close();
  }
  for (const [status, body, esperado] of [[404, {}, 404], [500, {}, 503], [200, { status: 'outro' }, 503], [429, {}, 429]]) {
    const e = await setup({ status, body });
    try {
      await capturandoConsole(async () => assert.equal((await situacao(e.app)).status, esperado));
    } finally {
      await e.close();
    }
  }
});

test('cotação: manda só o que foge do padrão e devolve a oferta conferida', async () => {
  const s = await setup({ body: { ...COTACAO, interno: 'x', addons: [...COTACAO.addons, { kind: 'RUIM!', name: 'x', monthlyPrice: 1 }, { kind: 'sem_preco', name: 'y' }] } });
  try {
    const r = await cotar(s.app, { devices: '2', billingDay: '30', cycle: 'yearly', method: 'pix', addons: 'cardapio_digital' });
    assert.equal(s.calls[0].url, 'https://licenciamento.exemplo/api/v1/site/subscription/quote?devices=2&billingDay=30&cycle=yearly&method=pix&addons=cardapio_digital');
    assert.deepEqual(r.body, { estimated: false, ...COTACAO });
    await cotar(s.app, { devices: '2', billingDay: '30' });
    assert.equal(s.calls[1].url, 'https://licenciamento.exemplo/api/v1/site/subscription/quote?devices=2&billingDay=30');
    /* O teste saiu de venda: o parâmetro antigo não passa. */
    await cotar(s.app, { devices: '2', billingDay: '30', trial: 'true' });
    assert.equal(s.calls.length, 2);
    assert.equal((await cotar(s.app, { devices: '2', billingDay: '30', cycle: 'x' })).status, 400);
  } finally {
    await s.close();
  }
});

test('cotação: anual sem número de meses fica desligado', async () => {
  const s = await setup({ body: { ...COTACAO, method: 'card', options: { ...COTACAO.options, yearlyPaidMonths: 0 } } });
  try {
    const { body } = await cotar(s.app, { devices: '1', billingDay: '15' });
    assert.equal(body.options.yearly, false);
  } finally {
    await s.close();
  }
});

test('cotação: escolha recusada pela API volta para a de sempre, com o que está à venda', async () => {
  const padrao = { ...COTACAO, cycle: 'monthly', method: 'card', amount: 180, addons: [{ ...COTACAO.addons[0], selected: false }] };
  const s = await setup({ responder: (url) => (url.includes('cycle=yearly') ? { status: 400, body: {} } : { status: 200, body: padrao }) });
  try {
    const { body } = await cotar(s.app, { devices: '2', billingDay: '30', cycle: 'yearly' });
    assert.equal(body.estimated, false);
    assert.equal(body.cycle, 'monthly');
    assert.equal(s.calls.length, 2);
  } finally {
    await s.close();
  }
});

test('escolha: o que o servidor não vende volta para mensal, cartão e sem adicional', () => {
  const { options, addons } = COTACAO;
  const tudo = { cycle: 'yearly', method: 'pix', addons: ['cardapio_digital', 'outro'] };
  assert.deepEqual(allowedChoice(tudo, { options, addons }), { cycle: 'yearly', method: 'pix', addons: ['cardapio_digital'] });
  assert.deepEqual(allowedChoice(tudo, {}), { cycle: 'monthly', method: 'card', addons: [] });
  assert.deepEqual(allowedChoice(tudo, { options: { ...options, pixYearly: false }, addons }).method, 'card');
  assert.deepEqual(methodsFor({ pixMonthly: true, pixYearly: false }, 'yearly'), ['card']);
  assert.deepEqual(readChoice({ addons: 'b,a,b' }).choice.addons, ['a', 'b']);
});

test('cotação estimada só vale para a escolha de sempre', () => {
  const estimada = { estimated: true, amount: 150 };
  assert.equal(quoteMatches(estimada, { cycle: 'monthly', method: 'card', addons: [] }), true);
  assert.equal(quoteMatches(estimada, { cycle: 'yearly', method: 'card', addons: [] }), false);
  assert.equal(quoteMatches(estimada, { cycle: 'monthly', method: 'card', addons: ['cardapio_digital'] }), false);
  assert.equal(quoteMatches(COTACAO, { cycle: 'yearly', method: 'pix', addons: ['cardapio_digital'] }), true);
});

const ATIVA = { status: 'active', cardBrand: 'VISA', cardLast4: '1111', billingDay: 20, nextDueDate: '2027-01-20', amount: 180 };

test('o valor da instalação vai sempre à API: o que a pessoa viu, ou 0', async () => {
  const s = await setup({ body: ATIVA });
  try {
    for (const [installPrice, esperado] of [[550, 550], ['400', 400], [undefined, 0], [null, 0], ['x', 0], [-1, 0]]) {
      const r = await assinar(s.app, { ...EMPRESA, ...CARTAO, installPrice, trial: true });
      assert.equal(r.status, 200);
      const enviado = s.calls.at(-1).body;
      assert.equal(enviado.installPrice, esperado, String(installPrice));
      assert.equal('installOffer' in enviado, false);
      assert.equal('trial' in enviado, false);
    }
    await assinar(s.app, { ...EMPRESA, method: 'pix' });
    assert.equal(s.calls.at(-1).body.installPrice, 0);
  } finally {
    await s.close();
  }
});

test('o código do link é repassado; malfeito não chega à API', async () => {
  const s = await setup({ body: ATIVA });
  try {
    await assinar(s.app, { ...EMPRESA, ...CARTAO, installPrice: 400, installOffer: 'abc.DEF_1-2' });
    assert.equal(s.calls[0].body.installOffer, 'abc.DEF_1-2');
    for (const installOffer of ['a b', '../x/y', 'a'.repeat(201), { a: 1 }]) {
      const r = await assinar(s.app, { ...EMPRESA, ...CARTAO, installPrice: 400, installOffer }, { 'x-forwarded-for': '203.0.113.8' });
      assert.equal(r.status, 409);
      assert.equal(r.body.error, 'OFERTA_VENCIDA');
    }
    assert.equal(s.calls.length, 1);
  } finally {
    await s.close();
  }
});

test('Pix: o total com a instalação chega à tela', async () => {
  const s = await setup({ body: { ...NO_PIX, installAmount: 550, firstChargeAmount: 730, pix: { ...PIX, amount: 730 } } });
  try {
    const { body } = await assinar(s.app, { ...EMPRESA, method: 'pix', installPrice: 550 });
    assert.equal(body.pix.amount, 730);
    assert.equal(body.installAmount, 550);
    assert.equal(body.amount, 180);
  } finally {
    await s.close();
  }
});

test('preço ou código recusado pela API: 409 para conferir, e a cotação guardada cai', async () => {
  for (const [errors, codigo, texto] of [
    [{ installPrice: ['interno'] }, 'INSTALACAO_MUDOU', /O valor da instalação mudou\. Confira o resumo e confirme de novo\./],
    [{ InstallOffer: ['interno'] }, 'OFERTA_VENCIDA', /venceu/],
  ]) {
    const s = await setup({
      responder: (url) => (url.includes('/quote') ? { status: 200, body: { ...COTACAO, method: 'card' } } : { status: 400, body: { errors } }),
    });
    try {
      await cotar(s.app, { devices: '2', billingDay: '30' });
      const r = await assinar(s.app, { ...EMPRESA, ...CARTAO, installPrice: 550 });
      assert.equal(r.status, 409);
      assert.equal(r.body.error, codigo);
      assert.match(r.body.message, texto);
      assert.equal(JSON.stringify(r.body).includes('interno'), false);
      await cotar(s.app, { devices: '2', billingDay: '30' });
      assert.equal(s.calls.length, 3, 'cotou de novo na API');
    } finally {
      await s.close();
    }
  }
});
