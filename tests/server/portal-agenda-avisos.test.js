/* =========================================================================
   Agendar sem cadastro e avisos por e-mail: limites por WhatsApp, e-mail de
   confirmação (o site avisa o que a API não avisa) e lembrete um dia antes.
   A API da loja é a falsa de scripts/mock-portal-api.mjs; o relógio do site e
   o dela são o mesmo, controlado pelo teste.
   ========================================================================= */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, request } from './helpers.js';
import { portalApiClient } from '../../server/services/portalApi.js';
import { createMockBackend, mockFetch, MOCK_SERVICE_KEY } from '../../scripts/mock-portal-api.mjs';
import { lembreteMessage } from '../../server/services/portalMail.js';

const SERVICE_KEY = 'chave-de-servico-do-panel-0123456789abcdef';
const BARBER = 'barbearia-demo';
const HORA = 3600000;
const DIA = 24 * HORA;

async function comRelogio(run, { falhas = 0, limits } = {}) {
  /* Segunda-feira, 10h em Brasília: a semana inteira tem expediente. */
  const relogio = { t: Date.parse('2026-11-16T10:00:00-03:00') };
  const now = () => relogio.t;
  const mailer = { configured: true, sent: [], falhas, async send(m) {
    if (this.falhas > 0) { this.falhas -= 1; throw new Error('provedor fora do ar'); }
    this.sent.push(m);
  } };
  const backend = createMockBackend({ now });
  const portalApi = portalApiClient({
    fetchImpl: mockFetch(backend),
    licensing: { baseUrl: 'https://api.exemplo', serviceKey: MOCK_SERVICE_KEY, timeoutMs: 5000 },
    cacheMs: 0,
  });
  const t = await createTestApp({ serviceKey: SERVICE_KEY, portalApi, mailer, forgotMinMs: 0, portalOptions: { siteUrl: 'https://todai.exemplo', now, limits } });
  try {
    await run({ ...t, backend, mailer, relogio });
  } finally {
    t.close();
  }
}

const portal = (app, method, path, { body, token, query, ip } = {}) =>
  request(app, method, `/api/portal/${BARBER}${path}`, {
    body,
    query,
    ...(ip ? { remoteAddress: ip } : {}),
    headers: { 'x-portal-request': '1', ...(token ? { cookie: `oi_portal_${BARBER}=${encodeURIComponent(token)}` } : {}) },
  });

const tokenDe = (r) => decodeURIComponent(/^oi_portal_[^=]+=([^;]+)/.exec((r.headers['Set-Cookie'] ?? [])[0])[1]);
const evento = (app, body) => request(app, 'POST', '/api/service/portal/eventos', { body: { slug: BARBER, tipo: 'agendamento', ...body }, headers: { 'x-service-key': SERVICE_KEY } });

async function convidado(app, telefone = '(11) 98888-7777', nome = 'Bia Souza') {
  const r = await portal(app, 'POST', '/convidado', { body: { nome, telefone, acceptPrivacy: true } });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return tokenDe(r);
}

let n = 0;
const marcar = (app, token, inicio, extra = {}) =>
  portal(app, 'POST', '/agendamentos', { token, body: { servicos: ['s-corte'], profissionalId: null, inicio, idempotencyKey: `chave-teste-${++n}`, ...extra } });

/** O aviso sai em segundo plano: espera ele chegar (ou o tempo de dizer que não veio). */
async function ate(condicao) {
  for (let i = 0; i < 100 && !condicao(); i++) await new Promise((r) => setTimeout(r, 5));
}
const contaDe = (backend, id) => backend.state.agendamentos.get(id).contaId;

test('sem cadastro: marca só com nome e WhatsApp e, com e-mail, recebe a confirmação do pedido', () =>
  comRelogio(async ({ app, mailer, db }) => {
    const token = await convidado(app);
    const semEmail = await marcar(app, token, '2026-11-18T09:00:00-03:00');
    assert.equal(semEmail.status, 201, JSON.stringify(semEmail.body));
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(mailer.sent.length, 0, 'sem e-mail, sem aviso');

    const ok = await marcar(app, token, '2026-11-18T11:00:00-03:00', { emailContato: ' Bia@Teste.com ' });
    assert.equal(ok.status, 201);
    await ate(() => mailer.sent.length);
    assert.equal(mailer.sent.length, 1);
    const m = mailer.sent[0];
    assert.equal(m.to, 'bia@teste.com');
    assert.match(m.subject, /^Barbearia Navalha: recebemos o seu pedido de agendamento/);
    for (const trecho of ['Olá, Bia.', 'Corte', 'Profissional: Rafa', 'quarta-feira, 18/11/2026 às 11:00', 'mesmo aparelho', 'ao marcar um horário nesta loja']) assert.ok(m.text.includes(trecho), trecho);
    assert.ok(!m.text.includes('tem conta'));
    const linha = await db.queryOne('SELECT * FROM portal_bookings WHERE booking_id = ?', [ok.body.agendamento.id]);
    assert.equal(linha.phone, '11988887777');
    assert.equal(linha.remind_at, Date.parse('2026-11-17T11:00:00-03:00'));
  }));

test('sem cadastro: e-mail inválido é recusado antes de marcar; quem tem conta não troca o destino do aviso', () =>
  comRelogio(async ({ app, mailer, backend }) => {
    const token = await convidado(app);
    const ruim = await marcar(app, token, '2026-11-18T09:00:00-03:00', { emailContato: 'nao-e-email' });
    assert.equal(ruim.status, 400);
    assert.ok(ruim.body.fields?.emailContato ?? ruim.body.details?.emailContato, JSON.stringify(ruim.body));
    assert.equal(backend.state.agendamentos.size, 0);

    await portal(app, 'POST', '/register', { body: { name: 'Joana Lima', email: 'joana@teste.com', phone: '(12) 99999-1111', password: 'SenhaForte123', acceptPrivacy: true } });
    const conta = tokenDe(await portal(app, 'POST', '/login', { body: { email: 'joana@teste.com', password: 'SenhaForte123' } }));
    assert.equal((await marcar(app, conta, '2026-11-18T10:00:00-03:00', { emailContato: 'vitima@teste.com' })).status, 201);
    await ate(() => mailer.sent.length);
    assert.deepEqual(mailer.sent.map((m) => m.to), ['joana@teste.com']);
    assert.ok(mailer.sent[0].text.includes('tem conta no portal'));
  }));

test('sem cadastro: no máximo 3 horários em aberto por WhatsApp, mesmo em outro aparelho; cancelar abre vaga', () =>
  comRelogio(async ({ app }) => {
    const a = await convidado(app);
    const ids = [];
    for (const h of ['09', '10', '11']) {
      const r = await marcar(app, a, `2026-11-18T${h}:00:00-03:00`);
      assert.equal(r.status, 201);
      ids.push(r.body.agendamento.id);
    }
    const outroAparelho = await convidado(app, '+55 11 98888-7777');
    const barrado = await marcar(app, outroAparelho, '2026-11-19T09:00:00-03:00');
    assert.equal(barrado.status, 409);
    assert.equal(barrado.body.error, 'GUEST_BOOKING_LIMIT');
    const outraPessoa = await convidado(app, '(11) 97777-0000');
    assert.equal((await marcar(app, outraPessoa, '2026-11-19T09:00:00-03:00')).status, 201);

    assert.equal((await portal(app, 'POST', `/agendamentos/${ids[0]}/cancelar`, { token: a, body: {} })).status, 200);
    assert.equal((await marcar(app, outroAparelho, '2026-11-19T10:00:00-03:00')).status, 201);
  }));

test('sem cadastro: teto por endereço de rede; loja que desligou a opção recusa até quem já tinha sessão', () =>
  comRelogio(async ({ app, backend }) => {
    const token = await convidado(app);
    assert.equal((await marcar(app, token, '2026-11-18T09:00:00-03:00', { emailContato: 'a@teste.com' })).status, 201);
    assert.equal((await marcar(app, token, '2026-11-18T10:00:00-03:00')).status, 201);
    assert.equal((await marcar(app, token, '2026-11-18T11:00:00-03:00')).status, 429, 'terceira tentativa do mesmo endereço');
    backend.state.lojas[BARBER].aceitaSemCadastro = false;
    const desligada = await marcar(app, token, '2026-11-18T10:00:00-03:00');
    assert.equal(desligada.status, 403);
    assert.equal(desligada.body.error, 'GUEST_NOT_ALLOWED');
  }, { limits: { guestBooking: [2, HORA] } }));

test('sem cadastro: pedidos simultâneos não furam o limite de 3 por WhatsApp', () =>
  comRelogio(async ({ app, backend }) => {
    const token = await convidado(app);
    const horas = ['09', '10', '11', '13', '14', '15'];
    const r = await Promise.all(horas.map((h) => marcar(app, token, `2026-11-18T${h}:00:00-03:00`)));
    assert.equal(r.filter((x) => x.status === 201).length, 3, r.map((x) => x.status).join());
    assert.equal(backend.state.agendamentos.size, 3);
  }));

test('mesmo envio repetido: devolve o que já existe, sem bater no limite, sem outro aviso e sem trocar o e-mail', () =>
  comRelogio(async ({ app, mailer, db, relogio }) => {
    const token = await convidado(app);
    for (const h of ['09', '10']) assert.equal((await marcar(app, token, `2026-11-18T${h}:00:00-03:00`)).status, 201);
    const envio = { emailContato: 'bia@teste.com', idempotencyKey: 'chave-que-se-repete' };
    const primeiro = await marcar(app, token, '2026-11-18T11:00:00-03:00', envio);
    assert.equal(primeiro.status, 201);
    await ate(() => mailer.sent.length);
    relogio.t += HORA; // já fora da janela que junta avisos iguais
    const outraVez = await marcar(app, token, '2026-11-18T11:00:00-03:00', { ...envio, emailContato: 'vitima@teste.com' });
    assert.equal(outraVez.status, 201, JSON.stringify(outraVez.body));
    assert.equal(outraVez.body.agendamento.id, primeiro.body.agendamento.id);
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual(mailer.sent.map((m) => m.to), ['bia@teste.com']);
    assert.equal((await db.queryOne('SELECT contact_email FROM portal_bookings WHERE booking_id = ?', [primeiro.body.agendamento.id])).contact_email, 'bia@teste.com');
  }));

test('teto de avisos por destinatário: vale para criar e remarcar, não derruba o agendamento e não segura o que a loja decide', () =>
  comRelogio(async ({ app, mailer, backend }) => {
    const token = await convidado(app);
    const { agendamento } = (await marcar(app, token, '2026-11-18T09:00:00-03:00', { emailContato: 'vitima@teste.com' })).body;
    for (const h of ['10', '11', '13']) {
      const r = await portal(app, 'POST', `/agendamentos/${agendamento.id}/remarcar`, { token, body: { novoInicio: `2026-11-18T${h}:00:00-03:00` } });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      await new Promise((ok) => setTimeout(ok, 30));
    }
    assert.equal(mailer.sent.length, 2);
    const outro = await convidado(app, '(11) 97777-0000');
    assert.equal((await marcar(app, outro, '2026-11-18T15:00:00-03:00', { emailContato: 'vitima@teste.com' })).status, 201);
    await new Promise((ok) => setTimeout(ok, 30));
    assert.equal(mailer.sent.length, 2, 'outra sessão não ganha cota nova');
    const recusa = await evento(app, { agendamentoId: agendamento.id, contaId: contaDe(backend, agendamento.id), estado: 'recusado', inicio: '2026-11-18T13:00:00-03:00' });
    assert.equal(recusa.body.sent, true, JSON.stringify(recusa.body));
  }, { limits: { bookingMail: [2, DIA] } }));

test('a loja recusa: a vaga no limite volta mesmo sem provedor de e-mail ou com o envio falhando', () =>
  comRelogio(async ({ app, mailer, backend, db }) => {
    const token = await convidado(app);
    const ids = [];
    for (const h of ['09', '10', '11']) ids.push((await marcar(app, token, `2026-11-18T${h}:00:00-03:00`, { emailContato: 'bia@teste.com' })).body.agendamento.id);
    await ate(() => mailer.sent.length === 3);
    assert.equal((await marcar(app, token, '2026-11-18T14:00:00-03:00')).status, 409);
    const recusar = (id) => evento(app, { agendamentoId: id, contaId: contaDe(backend, id), estado: 'recusado', inicio: '2026-11-18T09:00:00-03:00' });

    mailer.falhas = 1;
    assert.equal((await recusar(ids[0])).status, 503);
    assert.equal((await marcar(app, token, '2026-11-18T14:00:00-03:00')).status, 201);
    assert.equal((await recusar(ids[0])).body.sent, true, 'a nova tentativa da API ainda sabe o e-mail');
    assert.equal(await db.queryOne('SELECT * FROM portal_bookings WHERE booking_id = ?', [ids[0]]), null);

    mailer.configured = false;
    assert.equal((await recusar(ids[1])).body.reason, 'email_indisponivel');
    assert.equal((await marcar(app, token, '2026-11-18T15:00:00-03:00')).status, 201);
  }));

test('sem provedor de e-mail, a loja diz isso à tela, que não promete aviso', () =>
  comRelogio(async ({ app, mailer }) => {
    assert.equal((await portal(app, 'GET', '/vitrine')).body.avisaPorEmail, true);
    mailer.configured = false;
    assert.equal((await portal(app, 'GET', '/vitrine')).body.avisaPorEmail, false);
  }));

test('agenda pública: teto por endereço de rede em cada loja', () =>
  comRelogio(async ({ app }) => {
    for (let i = 0; i < 3; i++) assert.equal((await portal(app, 'GET', '/agenda', { ip: '10.0.0.1' })).status, i < 2 ? 200 : 429);
    assert.equal((await portal(app, 'GET', '/agenda', { ip: '10.0.0.2' })).status, 200);
  }, { limits: { agendaPublica: [2, 60000] } }));

test('nome com cara de endereço não entra no e-mail', () =>
  comRelogio(async ({ app, mailer }) => {
    const token = await convidado(app, '(11) 98888-7777', 'www.premio-falso.com/x Souza');
    assert.equal((await marcar(app, token, '2026-11-18T09:00:00-03:00', { emailContato: 'vitima@teste.com' })).status, 201);
    await ate(() => mailer.sent.length);
    assert.ok(!mailer.sent[0].text.includes('premio-falso') && !mailer.sent[0].html.includes('premio-falso'));
    assert.ok(mailer.sent[0].text.startsWith('Olá.'));
  }));

test('a loja confirma: quem marcou sem cadastro recebe o e-mail com a promessa do lembrete, uma vez só', () =>
  comRelogio(async ({ app, mailer, backend }) => {
    const token = await convidado(app);
    const { agendamento } = (await marcar(app, token, '2026-11-19T15:00:00-03:00', { emailContato: 'bia@teste.com' })).body;
    await ate(() => mailer.sent.length);
    backend.state.agendamentos.get(agendamento.id).estado = 'confirmado';
    const aviso = { agendamentoId: agendamento.id, contaId: contaDe(backend, agendamento.id), estado: 'confirmado', inicio: '2026-11-19T15:00:00-03:00' };
    assert.equal((await evento(app, aviso)).body.sent, true);
    assert.equal((await evento(app, { ...aviso, inicio: '2026-11-19T18:00:00Z' })).body.reason, 'repetido', 'mesmo instante em outro fuso');
    assert.equal(mailer.sent.length, 2);
    assert.match(mailer.sent[1].subject, /foi confirmado/);
    assert.ok(mailer.sent[1].text.includes('Um dia antes, mandamos um lembrete'));
  }));

test('loja que confirma sozinha: um único e-mail, já de confirmado, mesmo com o aviso da API chegando junto', () =>
  comRelogio(async ({ app, mailer, backend }) => {
    const loja = backend.state.lojas[BARBER];
    loja.agenda = { ...loja.agenda, regras: { ...loja.agenda.regras, confirmacaoAuto: true } };
    const token = await convidado(app);
    const { agendamento } = (await marcar(app, token, '2026-11-19T15:00:00-03:00', { emailContato: 'bia@teste.com' })).body;
    assert.equal(agendamento.estado, 'confirmado');
    await evento(app, { agendamentoId: agendamento.id, contaId: contaDe(backend, agendamento.id), estado: 'confirmado', inicio: agendamento.inicio });
    await ate(() => mailer.sent.length);
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(mailer.sent.length, 1);
    assert.match(mailer.sent[0].subject, /foi confirmado/);
  }));

test('lembrete: sai um dia antes, uma vez só, e só do que a loja confirmou', () =>
  comRelogio(async ({ app, mailer, backend, relogio }) => {
    const token = await convidado(app);
    const confirmado = (await marcar(app, token, '2026-11-19T15:00:00-03:00', { emailContato: 'bia@teste.com' })).body.agendamento;
    const semResposta = (await marcar(app, token, '2026-11-19T16:00:00-03:00', { emailContato: 'bia@teste.com' })).body.agendamento;
    await ate(() => mailer.sent.length === 2);
    backend.state.agendamentos.get(confirmado.id).estado = 'confirmado';
    mailer.sent.length = 0;

    relogio.t = Date.parse('2026-11-18T14:50:00-03:00');
    assert.deepEqual(await app.sendPortalReminders(), { sent: 0, skipped: 0, failed: 0 }, 'ainda não deu a hora');
    relogio.t = Date.parse('2026-11-18T16:05:00-03:00');
    const rodadas = await Promise.all([app.sendPortalReminders(), app.sendPortalReminders()]);
    assert.equal(rodadas[0].sent + rodadas[1].sent, 1, 'duas rodadas ao mesmo tempo não repetem');
    assert.equal(mailer.sent.length, 1);
    const m = mailer.sent[0];
    assert.equal(m.to, 'bia@teste.com');
    assert.equal(m.subject, 'Barbearia Navalha: seu horário é amanhã, às 15:00');
    for (const trecho of ['Corte', 'Rafa', 'quinta-feira, 19/11/2026 às 15:00', `/l/${BARBER}/agendamentos/${confirmado.id}`]) assert.ok(m.text.includes(trecho), trecho);
    relogio.t += HORA;
    assert.equal((await app.sendPortalReminders()).sent, 0);
    assert.ok(semResposta.id);
  }));

test('lembrete: provedor fora do ar tenta de novo; cancelado não recebe; horário trocado pela loja vai para a nova véspera', () =>
  comRelogio(async ({ app, mailer, backend, relogio, db }) => {
    const token = await convidado(app);
    const ids = [];
    for (const h of ['15', '16', '17']) ids.push((await marcar(app, token, `2026-11-19T${h}:00:00-03:00`, { emailContato: 'bia@teste.com' })).body.agendamento.id);
    await ate(() => mailer.sent.length === 3);
    mailer.sent.length = 0;
    const [falha, cancelado, trocado] = ids.map((id) => backend.state.agendamentos.get(id));
    falha.estado = 'confirmado';
    cancelado.estado = 'cancelado_loja';
    trocado.estado = 'remarcado';
    trocado.inicioMs += DIA;

    mailer.falhas = 1;
    relogio.t = Date.parse('2026-11-18T17:30:00-03:00');
    assert.deepEqual(await app.sendPortalReminders(), { sent: 0, skipped: 2, failed: 1 });
    relogio.t += 5 * 60000;
    assert.equal((await app.sendPortalReminders()).sent, 0, 'espera antes de repetir');
    relogio.t += 30 * 60000;
    assert.equal((await app.sendPortalReminders()).sent, 1);
    const linha = await db.queryOne('SELECT start_at, remind_at FROM portal_bookings WHERE booking_id = ?', [trocado.id]);
    assert.equal(linha.start_at, Date.parse('2026-11-20T17:00:00-03:00'));
    relogio.t = Date.parse('2026-11-19T17:10:00-03:00');
    assert.equal((await app.sendPortalReminders()).sent, 1);
    assert.equal(mailer.sent.length, 2);
  }));

test('lembrete: provedor fora do ar por 3 horas não perde o aviso', () =>
  comRelogio(async ({ app, mailer, backend, relogio }) => {
    const token = await convidado(app);
    const { id } = (await marcar(app, token, '2026-11-19T15:00:00-03:00', { emailContato: 'bia@teste.com' })).body.agendamento;
    await ate(() => mailer.sent.length === 1);
    backend.state.agendamentos.get(id).estado = 'confirmado';
    mailer.falhas = Infinity;
    relogio.t = Date.parse('2026-11-18T15:01:00-03:00');
    for (let i = 0; i < 18; i++, relogio.t += 10 * 60000) await app.sendPortalReminders();
    assert.equal(mailer.sent.length, 1);
    mailer.falhas = 0;
    let enviados = 0;
    for (let i = 0; i < 6; i++, relogio.t += 10 * 60000) enviados += (await app.sendPortalReminders()).sent;
    assert.equal(enviados, 1);
  }));

test('lembrete: não marca se o horário já está perto; remarcar pelo cliente avisa e muda a véspera; a faxina apaga o passado', () =>
  comRelogio(async ({ app, mailer, db, relogio }) => {
    const token = await convidado(app);
    const perto = (await marcar(app, token, '2026-11-17T11:00:00-03:00', { emailContato: 'bia@teste.com' })).body.agendamento;
    const linha = () => db.queryOne('SELECT * FROM portal_bookings WHERE booking_id = ?', [perto.id]);
    assert.equal((await linha()).remind_at, null, 'faltam 25 h: a confirmação já basta');
    await ate(() => mailer.sent.length === 1);

    const r = await portal(app, 'POST', `/agendamentos/${perto.id}/remarcar`, { token, body: { novoInicio: '2026-11-20T11:00:00-03:00' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    await ate(() => mailer.sent.length === 2);
    assert.ok(mailer.sent[1].text.includes('20/11/2026 às 11:00'));
    const nova = await linha();
    assert.equal(nova.remind_at, Date.parse('2026-11-19T11:00:00-03:00'));
    assert.equal(nova.contact_email, 'bia@teste.com', 'remarcar mantém o e-mail');

    relogio.t = 0;
    await db.execute('UPDATE portal_bookings SET start_at = ?', [Date.now() - 2 * DIA]);
    assert.equal((await app.maintenance.run()).portalBookings, 1);
  }));

test('aviso que falha não derruba o agendamento', () =>
  comRelogio(async ({ app, mailer }) => {
    const token = await convidado(app);
    const r = await marcar(app, token, '2026-11-18T09:00:00-03:00', { emailContato: 'bia@teste.com' });
    assert.equal(r.status, 201);
    await ate(() => mailer.falhas === 0);
    assert.equal(mailer.sent.length, 0);
  }, { falhas: 1 }));

test('texto do lembrete: diz "hoje" quando atrasou e escapa o que vem de fora', () => {
  const agendamento = { inicio: '2026-11-19T15:00:00-03:00', servicos: [{ nome: '<b>Corte</b>' }], profissionalNome: 'Rafa' };
  const base = { store: 'Barbearia <x>', name: 'Bia Souza', agendamento, url: 'https://todai.exemplo/l/x/agendamentos/1' };
  const hoje = lembreteMessage({ ...base, now: Date.parse('2026-11-19T08:00:00-03:00') });
  assert.match(hoje.subject, /seu horário é hoje, às 15:00$/);
  assert.ok(!hoje.html.includes('<b>Corte</b>') && hoje.html.includes('&lt;b&gt;Corte'));
  assert.match(lembreteMessage({ ...base, now: Date.parse('2026-11-18T23:30:00-03:00') }).subject, /amanhã/);
});

test('texto do lembrete: só oferece remarcar ou cancelar se o prazo da loja ainda deixa', () => {
  const base = { store: 'Loja', name: 'Bia', url: 'https://todai.exemplo/l/x/agendamentos/1', convidado: true, now: Date.parse('2026-11-18T15:00:00-03:00') };
  const ag = { inicio: '2026-11-19T15:00:00-03:00', servicos: [{ nome: 'Corte' }], profissionalNome: 'Rafa' };
  assert.match(lembreteMessage({ ...base, agendamento: { ...ag, podeCancelar: true } }).text, /remarque ou cancele/);
  const passou = lembreteMessage({ ...base, agendamento: { ...ag, podeCancelar: false } }).text;
  assert.match(passou, /Fale com a loja o quanto antes/);
  assert.doesNotMatch(passou, /remar|cancel/);
});
