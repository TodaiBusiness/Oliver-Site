/* Preços e dúvidas: teste, anual, Pix e preço de adicional só aparecem quando o
   servidor diz; sem a cotação, texto neutro. */

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirVite } from './ajuda-render.js';

const COTACAO = {
  estimated: false, amount: 160, monthlyAmount: 160,
  addons: [{ kind: 'pedidos_site', name: 'Pedidos pelo site', monthlyPrice: 49, selected: false }],
  options: { yearly: true, yearlyPaidMonths: 10, pixMonthly: true, pixYearly: true, trialDays: 14 },
};

let vite;
let offerFrom;
before(async () => {
  vite = await abrirVite();
  ({ offerFrom } = await vite.carregar('/src/hooks/useOffer.js'));
});
after(() => vite.fechar());

const texto = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
const precos = async (offer) => texto(vite.html((await vite.carregar('/src/sections/Pricing.jsx')).PricingView, { offer }));
const duvidas = async (offer) => (await vite.carregar('/src/pages/Precos.jsx')).systemFaq(offer);

test('estimativa ou falha não viram promessa', async () => {
  assert.equal(offerFrom(null), null);
  assert.equal(offerFrom({ ...COTACAO, estimated: true }), null);
  const tela = await precos(null);
  assert.doesNotMatch(tela, /grátis|anual|Pix|49/);
  assert.match(tela, /Pedidos pelo site.*valor sob consulta/);
  const faq = JSON.stringify(await duvidas(null));
  assert.doesNotMatch(faq, /grátis|anual|Pix/);
  assert.match(faq, /cartão venceu/);
});

test('API antiga (sem options) mostra só a mensalidade dela', async () => {
  const offer = offerFrom({ estimated: false, amount: 155 });
  assert.deepEqual(offer, { monthly: 155, trialDays: 0, yearly: null, pix: false, pixYearlyOnly: false, addons: [] });
  const tela = await precos(offer);
  assert.match(tela, /a partir de R\$ 155 \/mês/);
  assert.doesNotMatch(tela, /grátis|anual/);
});

test('com a cotação, preços e condições são os do servidor', async () => {
  const offer = offerFrom(COTACAO);
  const tela = await precos(offer);
  assert.match(tela, /a partir de R\$ 160 \/mês/);
  assert.match(tela, /14 dias de teste grátis da assinatura, com cartão cadastrado/);
  assert.match(tela, /você paga 10 meses e usa 12: economia de R\$ 320 por ano/);
  assert.match(tela, /Pagamento no cartão ou no Pix/);
  assert.match(tela, /Pedidos pelo site.*\+ R\$ 49 por mês/);
  assert.match(tela, /No teste grátis a instalação não é cobrada/);
  assert.doesNotMatch(tela, /Pedidos com IA|sob consulta/);
  const faq = JSON.stringify(await duvidas(offer)).replace(/\u00a0/g, ' ');
  assert.match(faq, /usa 14 dias sem pagar/);
  assert.match(faq, /R\$ 320 de economia/);
  assert.match(faq, /Posso pagar com Pix/);
  assert.match(faq, /cancelar no mesmo dia do pagamento, até as 23h59/);
});

test('Pix só no anual é dito assim', async () => {
  const offer = offerFrom({ ...COTACAO, options: { ...COTACAO.options, pixMonthly: false } });
  assert.match(await precos(offer), /ou no Pix no plano anual/);
});

test('os textos legais cobrem teste, anual, Pix e troca do cartão, sem número que o servidor muda', () => {
  const ler = (arquivo) => readFileSync(join(import.meta.dirname, '..', 'src', arquivo), 'utf8');
  const termos = ler('pages/Terms.jsx');
  for (const tema of [/Teste grátis:/, /Plano anual, quando oferecido/, /<strong>Pix:/, /Troca do cartão:/]) assert.match(termos, tema);
  assert.doesNotMatch(termos, /14 dias|10 meses/);
  assert.match(termos, /mesmo dia do pagamento, até as 23h59/);
  assert.match(termos, /desistir em até 7 dias/);
  for (const chave of ['todai-pix', 'todai-troca-cartao']) {
    assert.match(ler('pages/Privacy.jsx'), new RegExp(`'${chave}'`));
    assert.match(ler('components/CookieConsent.jsx'), new RegExp(`'${chave}'`));
  }
});
