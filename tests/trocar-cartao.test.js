/* Troca do cartão: cada situação da página e, principalmente, que o código do
   link não vai para canonical, Referer, cache nem medição. */

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { abrirVite } from './ajuda-render.js';
import { applySeo, isSecretPath, seoFor, seoHeadFor, sitemapXml } from '../shared/seo.js';
import { pageHeaders } from '../server/http/securityHeaders.js';
import { statusDaSpa } from '../server/http/static.js';
import { isCardToken, tokenFromLink } from '../src/utils/cardUpdateToken.js';

const TOKEN = 'Zm9vYmFyLWNvZGlnby1kby1saW5r_123';
const ROTA = `/trocar-cartao/${TOKEN}`;

let vite;
before(async () => { vite = await abrirVite(); });
after(() => vite.fechar());

test('o código do link não entra no HTML, no canonical nem no sitemap', async () => {
  const index = await readFile(join(import.meta.dirname, '..', 'index.html'), 'utf8');
  for (const rota of [ROTA, `${ROTA}/`, `/Trocar-Cartao/${TOKEN}`]) {
    const html = applySeo(index, rota);
    assert.equal(html.toLowerCase().includes(TOKEN.toLowerCase()), false, rota);
    assert.match(html, /<meta name="robots" content="noindex" \/>/);
    assert.equal(seoHeadFor(rota, 'https://x').url, 'https://x/trocar-cartao');
    assert.equal(statusDaSpa(rota), 200);
  }
  assert.equal(seoFor('/trocar-cartao').title, 'Trocar o cartão | TODAI');
  assert.equal(sitemapXml('https://x').includes('trocar-cartao'), false);
});

test('a página do link não manda Referer nem fica em cache; as outras seguem iguais', () => {
  assert.equal(pageHeaders(ROTA)['Referrer-Policy'], 'no-referrer');
  assert.equal(pageHeaders(ROTA)['Cache-Control'], 'no-store');
  assert.equal(pageHeaders('/assinar')['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.equal(pageHeaders('/assinar')['Cache-Control'], 'no-cache');
  assert.equal(isSecretPath('/trocar-cartao-antigo'), false);
});

test('só aceita link do próprio formato', () => {
  assert.equal(tokenFromLink(`https://todaibusiness.com${ROTA}`), TOKEN);
  assert.equal(tokenFromLink(ROTA), TOKEN);
  for (const ruim of [undefined, '', 'javascript:alert(1)', `https://x.com/outra/${TOKEN}`, '/trocar-cartao/curto', `${ROTA}?a=1`]) {
    assert.equal(tokenFromLink(ruim), null, String(ruim));
  }
  assert.equal(isCardToken('a/../b'.repeat(5)), false);
});

test('cada situação da página diz o que aconteceu e o que fazer', async () => {
  const { CardUpdateView } = await vite.carregar('/src/pages/TrocarCartao.jsx');
  const texto = (view) => vite.html(CardUpdateView, { view, token: TOKEN, onInvalid() {}, onDone() {}, onRetry() {} })
    .replace(/<[^>]+>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
  const data = { storeName: 'Sorveteria Gigi', cardBrand: 'VISA', cardLast4: '4242', overdue: false, amount: 180, expiresAt: '2026-12-31T12:00:00Z' };

  assert.match(texto({ state: 'loading' }), /Conferindo o seu link/);
  assert.match(texto({ state: 'invalid' }), /Este link não vale mais.*Pedir um link novo/);
  assert.match(texto({ state: 'error', message: 'Fora do ar.' }), /Fora do ar\. Tentar de novo/);
  assert.match(texto({ state: 'form', data }), /Sorveteria Gigi.*VISA final 4242.*Nada é cobrado agora.*Trocar o cartão Este link vale até 31\/12\/2026/);
  assert.match(texto({ state: 'form', data: { ...data, overdue: true } }), /cobrança em aberto de R\$ 180,00.*uma única vez.*Trocar e pagar R\$ 180,00/);
  const pago = { cardBrand: 'VISA', cardLast4: '1111', charged: true };
  assert.match(texto({ state: 'done', data: { ...data, overdue: true }, result: pago }), /Cartão trocado.*foi paga.*Cobrado agora R\$ 180,00/);
  assert.match(texto({ state: 'done', data, result: { ...pago, charged: false } }), /Nada foi cobrado agora.*Cobrado agora R\$ 0,00/);
  assert.match(texto({ state: 'done', data: { ...data, overdue: true }, result: { ...pago, charged: false } }), /está sendo confirmado/);
});

test('Minha licença só mostra o botão quando a API manda o link', async () => {
  const { Summary } = await vite.carregar('/src/pages/MyLicense.jsx');
  const conta = { companyName: 'Gigi', contactFirstName: 'Joana', licenseState: 'Active', billingMethod: 'card', activeDevices: 1, allowedDevices: 1, devices: [] };
  assert.doesNotMatch(vite.html(Summary, { data: conta, onLeave() {} }), /Trocar cartão/);
  assert.doesNotMatch(vite.html(Summary, { data: { ...conta, cardUpdateUrl: 'https://outro.com/x' }, onLeave() {} }), /Trocar cartão/);
  assert.match(vite.html(Summary, { data: { ...conta, cardUpdateUrl: `https://todaibusiness.com${ROTA}` }, onLeave() {} }), new RegExp(`href="${ROTA}"[^>]*>Trocar cartão`));
});
