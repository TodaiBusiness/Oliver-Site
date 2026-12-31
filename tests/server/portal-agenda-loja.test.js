/* Horário marcado pela própria loja (PDV ou celular): o site avisa o e-mail do cadastro, com o nome da loja. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, request } from './helpers.js';
import { portalApiClient } from '../../server/services/portalApi.js';
import { createMockBackend, mockFetch, MOCK_SERVICE_KEY } from '../../scripts/mock-portal-api.mjs';

const SERVICE_KEY = 'chave-de-servico-do-panel-0123456789abcdef';
const BARBER = 'barbearia-demo';

async function comSite(run, { configured = true, limits } = {}) {
  const now = () => Date.parse('2026-11-16T10:00:00-03:00');
  const mailer = { configured, sent: [], falhas: 0, async send(m) {
    if (this.falhas > 0) { this.falhas -= 1; throw new Error('provedor fora do ar'); }
    this.sent.push(m);
  } };
  const portalApi = portalApiClient({
    fetchImpl: mockFetch(createMockBackend({ now })),
    licensing: { baseUrl: 'https://api.exemplo', serviceKey: MOCK_SERVICE_KEY, timeoutMs: 5000 },
    cacheMs: 0,
  });
  const t = await createTestApp({ serviceKey: SERVICE_KEY, portalApi, mailer, portalOptions: { siteUrl: 'https://todai.exemplo', now, limits } });
  const avisar = (estado, aviso = {}, extra = {}, headers = { 'x-service-key': SERVICE_KEY }) =>
    request(t.app, 'POST', '/api/service/portal/eventos', { headers, body: {
      slug: BARBER, contaId: '', tipo: 'agenda_loja', estado, inicio: '2026-11-18T11:00:00-03:00',
      aviso: { agendamentoId: '42', estado, inicio: '2026-11-18T11:00:00-03:00', nome: 'Bia Souza', email: ' Bia@Teste.com ', servicos: ['Corte', 'Barba'], profissional: 'Rafa', ...aviso }, ...extra,
    } });
  try {
    await run({ mailer, avisar });
  } finally {
    t.close();
  }
}

test('horário marcado pela loja: e-mail com o nome dela, o serviço e o horário, uma vez só e sem link', () =>
  comSite(async ({ mailer, avisar }) => {
    const r = await avisar('marcado');
    assert.equal(r.status, 202, JSON.stringify(r.body));
    assert.deepEqual(r.body, { sent: true });
    assert.equal((await avisar('marcado')).body.reason, 'repetido');
    assert.equal(mailer.sent.length, 1);
    const m = mailer.sent[0];
    assert.equal(m.to, 'bia@teste.com');
    assert.equal(m.fromName, 'Barbearia Navalha via TODAI');
    assert.equal(m.subject, 'Barbearia Navalha: seu horário está marcado');
    for (const trecho of ['Olá, Bia.', 'Corte, Barba', 'Profissional: Rafa', 'quarta-feira, 18/11/2026 às 11:00', 'no seu cadastro nesta loja']) assert.ok(m.text.includes(trecho), trecho);
    assert.ok(!m.text.includes('http') && !m.html.includes('href'));

    await avisar('remarcado', { inicio: '2026-11-19T15:00:00-03:00' });
    await avisar('cancelado', { inicio: '2026-11-19T15:00:00-03:00' });
    assert.deepEqual(mailer.sent.slice(1).map((x) => x.subject), ['Barbearia Navalha: seu horário mudou', 'Barbearia Navalha: seu horário foi cancelado']);
    assert.ok(mailer.sent[1].text.includes('Novo horário: quinta-feira, 19/11/2026 às 15:00'));
    assert.ok(mailer.sent[2].text.includes('Horário que era') && !mailer.sent[2].text.includes('Rafa'));
  }));

test('horário marcado pela loja: o lembrete diz o dia de verdade', () =>
  comSite(async ({ mailer, avisar }) => {
    for (const inicio of ['2026-11-17T11:00:00-03:00', '2026-11-16T15:00:00-03:00', '2026-11-18T11:00:00-03:00']) assert.deepEqual((await avisar('lembrete', { inicio })).body, { sent: true });
    assert.equal((await avisar('lembrete')).body.reason, 'repetido');
    assert.deepEqual(mailer.sent.map((m) => m.subject), ['Barbearia Navalha: seu horário é amanhã, às 11:00', 'Barbearia Navalha: seu horário é hoje, às 15:00',
      'Barbearia Navalha: lembrete do seu horário: quarta-feira, 18/11 às 11:00']);
    for (const trecho of ['Passando para lembrar do seu horário em Barbearia Navalha.', 'Corte, Barba', 'Profissional: Rafa', 'Avise a loja']) assert.ok(mailer.sent[0].text.includes(trecho), trecho);
  }));

test('horário marcado pela loja: a série vira um e-mail com todas as datas', () =>
  comSite(async ({ mailer, avisar }) => {
    await avisar('marcado', { outros: ['2026-11-25T11:00:00-03:00', '2026-12-02T11:00:00-03:00', 'lixo'] });
    assert.equal(mailer.sent.length, 1);
    for (const dia of ['18/11/2026', '25/11/2026', '02/12/2026']) assert.ok(mailer.sent[0].text.includes(dia), dia);
  }));

test('horário marcado pela loja: passado, sem provedor, dado inválido e sem chave não enviam', async () => {
  await comSite(async ({ mailer, avisar }) => {
    assert.equal((await avisar('marcado', { inicio: '2026-11-16T09:00:00-03:00' })).body.reason, 'passado');
    for (const ruim of [{ email: 'nao-e-email' }, { inicio: 'amanhã' }, { agendamentoId: 'x' }]) assert.equal((await avisar('marcado', ruim)).status, 400, JSON.stringify(ruim));
    assert.equal((await avisar('confirmado')).status, 400);
    assert.equal((await avisar('marcado', {}, { aviso: null })).status, 400);
    assert.equal((await avisar('marcado', {}, { tipo: 'toString' })).status, 400);
    assert.ok([401, 403].includes((await avisar('marcado', {}, {}, {})).status));
    assert.equal(mailer.sent.length, 0);
  });
  await comSite(async ({ avisar }) => assert.equal((await avisar('marcado')).body.reason, 'email_indisponivel'), { configured: false });
});

test('horário marcado pela loja: teto por loja, e falha do provedor não gasta o teto nem perde o aviso', () =>
  comSite(async ({ mailer, avisar }) => {
    mailer.falhas = 1;
    assert.equal((await avisar('marcado')).status, 503);
    assert.equal((await avisar('marcado')).body.sent, true);
    assert.equal((await avisar('marcado', { agendamentoId: '43', email: 'b@teste.com' })).body.sent, true);
    assert.equal((await avisar('marcado', { agendamentoId: '44', email: 'c@teste.com' })).body.reason, 'limite');
    assert.equal(mailer.sent.length, 2);
  }, { limits: { storeMail: [2, 24 * 3600000] } }));
