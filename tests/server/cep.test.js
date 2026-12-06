/* =========================================================================
   GET /api/cep/:cep — consulta de CEP do formulário de endereço do portal.
   O `fetch` é falso: nada sai para ViaCEP/BrasilAPI de verdade.
   ========================================================================= */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp, request } from './helpers.js';
import { cepService, CEP_FOUND_TTL_MS, CEP_MISSING_TTL_MS } from '../../server/services/cep.js';

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const VIACEP_SE = { cep: '01001-000', logradouro: 'Praça da Sé', complemento: 'lado ímpar', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP', ibge: '3550308' };
const BRASILAPI_SE = { cep: '01001000', state: 'SP', city: 'São Paulo', neighborhood: 'Sé', street: 'Praça da Sé', service: 'correios' };

/** `fetch` falso: cada URL responde pela função dada; guarda as chamadas. */
function stubFetch(routes) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push(String(url));
    for (const [prefix, handler] of Object.entries(routes)) {
      if (String(url).startsWith(prefix)) return handler(url, init);
    }
    throw new Error(`sem rota para ${url}`);
  };
  return { impl, calls };
}

async function appWith(fetchStub, options = {}) {
  const cep = cepService({ fetchImpl: fetchStub.impl, timeoutMs: 50, ...options });
  return createTestApp({ cep });
}

test('CEP: ViaCEP responde e a rota devolve só {cep, rua, bairro, cidade, uf}; a segunda consulta vem do cache', async () => {
  const stub = stubFetch({ 'https://viacep.com.br/ws/01001000/json/': () => jsonResponse(VIACEP_SE) });
  const { app, close } = await appWith(stub);
  try {
    const r = await request(app, 'GET', '/api/cep/01001000');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body, { cep: '01001000', rua: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' });
    const again = await request(app, 'GET', '/api/cep/01001000');
    assert.deepEqual(again.body, r.body);
    assert.equal(stub.calls.length, 1, 'segunda vez sem rede');
  } finally {
    close();
  }
});

test('CEP: ViaCEP fora do ar (erro, 500 ou lento) cai para a BrasilAPI', async () => {
  for (const viacep of [
    () => Promise.reject(new TypeError('fetch failed')),
    () => jsonResponse({}, 500),
    (_url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('abort')))),
  ]) {
    const stub = stubFetch({
      'https://viacep.com.br/': viacep,
      'https://brasilapi.com.br/api/cep/v1/01001000': () => jsonResponse(BRASILAPI_SE),
    });
    const { app, close } = await appWith(stub);
    try {
      const r = await request(app, 'GET', '/api/cep/01001000');
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(r.body, { cep: '01001000', rua: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' });
      assert.deepEqual(stub.calls, ['https://viacep.com.br/ws/01001000/json/', 'https://brasilapi.com.br/api/cep/v1/01001000']);
    } finally {
      close();
    }
  }
});

test('CEP: não encontrado é 404 {code: "cep_not_found"} e fica 1 h no cache; achado fica 7 dias', async () => {
  let t = 1_000_000;
  const stub = stubFetch({
    'https://viacep.com.br/ws/99999999/json/': () => jsonResponse({ erro: 'true' }),
    'https://viacep.com.br/ws/01001000/json/': () => jsonResponse(VIACEP_SE),
  });
  const { app, close } = await appWith(stub, { now: () => t });
  try {
    const r = await request(app, 'GET', '/api/cep/99999999');
    assert.equal(r.status, 404);
    assert.equal(r.body.code, 'cep_not_found');
    await request(app, 'GET', '/api/cep/99999999');
    assert.equal(stub.calls.length, 1);
    t += CEP_MISSING_TTL_MS + 1;
    await request(app, 'GET', '/api/cep/99999999');
    assert.equal(stub.calls.length, 2, 'depois de 1 h pergunta de novo');

    await request(app, 'GET', '/api/cep/01001000');
    t += CEP_FOUND_TTL_MS - 1000;
    await request(app, 'GET', '/api/cep/01001000');
    assert.equal(stub.calls.length, 3, 'achado vale 7 dias');
    t += 2000;
    await request(app, 'GET', '/api/cep/01001000');
    assert.equal(stub.calls.length, 4);
  } finally {
    close();
  }

  /* Não encontrado na BrasilAPI (ViaCEP fora): 404 também. */
  const stub2 = stubFetch({
    'https://viacep.com.br/': () => jsonResponse({}, 502),
    'https://brasilapi.com.br/': () => jsonResponse({ name: 'CepPromiseError', type: 'service_error' }, 404),
  });
  const t2 = await appWith(stub2);
  try {
    const r = await request(t2.app, 'GET', '/api/cep/99999999');
    assert.equal(r.status, 404);
    assert.equal(r.body.code, 'cep_not_found');
  } finally {
    t2.close();
  }
});

test('CEP: formato inválido é 400 sem consultar ninguém; os dois provedores fora é 503 (sem cache)', async () => {
  const stub = stubFetch({ 'https://': () => jsonResponse({}, 500) });
  const { app, close } = await appWith(stub);
  try {
    for (const bad of ['0100100', '010010000', '01001-000', 'abcdefgh', '%2e%2e']) {
      const r = await request(app, 'GET', `/api/cep/${bad}`);
      assert.ok([400, 404].includes(r.status), `${bad}: ${r.status}`);
      if (r.status === 400) assert.equal(r.body.code, 'cep_invalid');
    }
    assert.equal(stub.calls.length, 0);

    const fora = await request(app, 'GET', '/api/cep/01001000');
    assert.equal(fora.status, 503);
    assert.equal(fora.body.code, 'cep_unavailable');
    await request(app, 'GET', '/api/cep/01001000');
    assert.equal(stub.calls.length, 4, 'falha não entra no cache');
  } finally {
    close();
  }
});

test('CEP: resposta estranha do provedor (UF inválida) não passa; teto de consultas por IP', async () => {
  const stub = stubFetch({
    'https://viacep.com.br/': () => jsonResponse({ ...VIACEP_SE, uf: '<b>' }),
    'https://brasilapi.com.br/': () => jsonResponse(BRASILAPI_SE),
  });
  const cep = cepService({ fetchImpl: stub.impl, timeoutMs: 50 });
  const { app, close } = await createTestApp({ cep, cepMaxPerIp: 3 });
  try {
    const r = await request(app, 'GET', '/api/cep/01001000');
    assert.equal(r.body.uf, 'SP', 'caiu para a BrasilAPI');
    const headers = { 'x-forwarded-for': '203.0.113.9' };
    for (let i = 0; i < 3; i += 1) assert.equal((await request(app, 'GET', '/api/cep/01001000', { headers })).status, 200);
    assert.equal((await request(app, 'GET', '/api/cep/01001000', { headers })).status, 429);
  } finally {
    close();
  }
});
