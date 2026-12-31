/* Visitas do portal de cada loja (/l/:slug): contagem por aparelho e por dia, sem identificar ninguém, e a leitura pela API. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, request } from './helpers.js';
import { portalApiClient } from '../../server/services/portalApi.js';
import { analyticsService, ANALYTICS_LIMITS } from '../../server/services/analytics.js';
import { createTestDb } from '../../server/db/index.js';
import { createMockBackend, mockFetch, MOCK_SERVICE_KEY } from '../../scripts/mock-portal-api.mjs';

const SERVICE_KEY = 'chave-de-servico-do-panel-0123456789abcdef';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1';
const T0 = Date.parse('2026-12-30T15:00:00Z');
const DIA = 24 * 60 * 60 * 1000;

async function portalApp(options = {}) {
  const backend = createMockBackend();
  const portalApi = portalApiClient({
    fetchImpl: mockFetch(backend),
    licensing: { baseUrl: 'https://api.exemplo', serviceKey: MOCK_SERVICE_KEY, timeoutMs: 5000 },
    cacheMs: 0,
  });
  return createTestApp({ serviceKey: SERVICE_KEY, portalApi, ...options });
}

const abrir = (app, slug, { ip = '1.1.1.1', ua = UA, headers = {} } = {}) =>
  request(app, 'GET', `/api/portal/${slug}/vitrine`, { headers: { 'user-agent': ua, 'x-forwarded-for': ip, ...headers } });

const ler = (app, query, key = SERVICE_KEY) =>
  request(app, 'GET', '/api/service/portal/visitas', { query, headers: key ? { 'x-service-key': key } : {} });

/** A contagem não é esperada pela resposta: dá a vez a ela. */
const contar = () => new Promise((resolve) => setTimeout(resolve, 30));

test('abrir a loja conta o aparelho uma vez por dia, e o id da loja não vai ao navegador', async () => {
  const { app, db, close } = await portalApp();
  try {
    const r = await abrir(app, 'loja-demo');
    assert.equal(r.status, 200);
    assert.doesNotMatch(JSON.stringify(r.body), /lojaId|"101"/);
    await contar();
    await abrir(app, 'loja-demo');
    await contar();
    await abrir(app, 'loja-demo', { ip: '2.2.2.2' });
    await contar();
    await abrir(app, 'loja-fechada'); // API que ainda não manda o id: a loja abre e nada é contado
    await abrir(app, 'loja-que-nao-existe');
    await contar();

    const { status, body } = await ler(app, { loja: '101' });
    assert.equal(status, 200);
    assert.deepEqual(body.dias.map((d) => d.visitas), [2]);
    assert.deepEqual((await ler(app, { loja: '102' })).body, { dias: [] });

    /* Só o número por dia e por loja: nada de IP, navegador ou endereço. */
    const linhas = await db.query('SELECT * FROM site_visit_stats');
    assert.equal(linhas.length, 1);
    assert.doesNotMatch(JSON.stringify(linhas), /1\.1\.1\.1|2\.2\.2\.2|iPhone/);
  } finally {
    await close();
  }
});

test('robô, sem navegador, DNT e Sec-GPC não contam', async () => {
  const { app, close } = await portalApp();
  try {
    await abrir(app, 'loja-demo', { ua: 'Googlebot/2.1' });
    await abrir(app, 'loja-demo', { ua: '' });
    await abrir(app, 'loja-demo', { headers: { dnt: '1' } });
    await abrir(app, 'loja-demo', { headers: { 'sec-gpc': '1' } });
    await contar();
    assert.deepEqual((await ler(app, { loja: '101' })).body, { dias: [] });
  } finally {
    await close();
  }
});

test('contagem fora do ar não atrasa nem derruba a loja', async (t) => {
  t.mock.method(console, 'error', () => {});
  const analytics = {
    collectPortal: async () => {
      throw new Error('banco fora');
    },
  };
  const { app, close } = await portalApp({ analytics });
  try {
    assert.equal((await abrir(app, 'loja-demo')).status, 200);
    await contar();
    assert.equal(console.error.mock.callCount(), 1);
  } finally {
    await close();
  }
});

test('a leitura exige a chave de serviço e valida a loja e a data', async () => {
  const { app, close } = await portalApp();
  try {
    assert.equal((await ler(app, { loja: '101' }, null)).status, 401);
    assert.equal((await ler(app, { loja: '101' }, 'errada')).status, 401);
    for (const query of [{}, { loja: '' }, { loja: '0' }, { loja: 'loja-demo' }, { loja: "1' OR '1'='1" }, { loja: '101', de: 'ontem' }]) {
      assert.equal((await ler(app, query)).status, 400, JSON.stringify(query));
    }
  } finally {
    await close();
  }
});

test('separa por loja e por dia, respeita o teto por IP e não entra no relatório do site', async () => {
  const db = await createTestDb();
  await db.init();
  const clock = { now: T0 };
  const analytics = analyticsService(db, { readKey: 'k'.repeat(40), now: () => clock.now });
  const visita = (storeId, ip = '1.1.1.1', ua = UA) =>
    analytics.collectPortal({ storeId, headers: { 'user-agent': ua, 'x-forwarded-for': ip } });
  try {
    await visita('7');
    await visita('8');
    assert.equal((await visita('7')).reason, 'seen');
    clock.now = T0 + DIA;
    await visita('7');
    await visita('7', '9.9.9.9');
    assert.deepEqual(await analytics.portalDaily('7'), [
      { dia: '2026-12-30', visitas: 1 },
      { dia: '2026-12-31', visitas: 2 },
    ]);
    assert.deepEqual(await analytics.portalDaily('7', '2026-12-31'), [{ dia: '2026-12-31', visitas: 2 }]);
    assert.deepEqual(await analytics.portalDaily('8'), [{ dia: '2026-12-30', visitas: 1 }]);

    for (let i = 0; i < ANALYTICS_LIMITS.PORTAL_VISITORS_PER_IP_DAY + 5; i++) await visita('9', '5.5.5.5', `${UA} ${i}`);
    assert.equal((await analytics.portalDaily('9'))[0].visitas, ANALYTICS_LIMITS.PORTAL_VISITORS_PER_IP_DAY);

    const relatorio = await analytics.report(7);
    assert.doesNotMatch(JSON.stringify(relatorio), /portal/);
    assert.equal(relatorio.totals.visits, 0);
  } finally {
    await db.close();
  }
});
