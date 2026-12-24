/* O que a tela de /assinar diz conforme a cotação: valor de hoje, valor de depois
   e datas saem do servidor; sem os campos novos, a tela é a de sempre. */

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirVite } from './ajuda-render.js';
import {
  chargesOf, chargeText, cyclePrices, hasPlanOptions, leadFor, monthlyOf, submitLabel, withoutTrial,
} from '../src/components/subscribe/offer.js';
import { countdown, deadlineLabel, loadPurchase, pollDelay, savePurchase, toPurchase } from '../src/components/subscribe/pixPurchase.js';
import { sellableAddons, toggleAddon } from '../shared/subscription.js';
import { nextDueDate } from '../shared/billing.js';
import { INSTALL_NOTE } from '../shared/plan.js';

const plano = (texto) => texto.replace(/\u00a0/g, ' ');
const OPTIONS = { yearly: true, yearlyPaidMonths: 10, pixMonthly: true, pixYearly: true, trialDays: 14 };
const ADDONS = [
  { kind: 'pedidos_site', name: 'Pedidos pelo site', monthlyPrice: 49, selected: false },
  { kind: 'agendamento_ia', name: 'Agendamento com IA', monthlyPrice: 99, selected: false },
];
const TESTE = {
  estimated: false, amount: 180, firstChargeAmount: 180, firstChargeDate: '2027-01-20', nextDueDate: '2027-02-20', billingDay: 20,
  cycle: 'monthly', method: 'card', monthlyAmount: 180, yearlySavings: 0, trialDays: 14, trialEndsOn: '2027-01-20', addons: ADDONS, options: OPTIONS,
};
const PIX = { ...TESTE, method: 'pix', trialDays: 0, trialEndsOn: null, firstChargeDate: '2026-12-24' };
const ANUAL = { ...PIX, method: 'card', cycle: 'yearly', amount: 1800, firstChargeAmount: 1800, yearlySavings: 360, nextDueDate: '2028-01-20' };
const ANTIGA = { estimated: false, amount: 180, firstChargeAmount: 180, firstChargeDate: '2026-12-24', nextDueDate: '2027-02-20', billingDay: 20 };

let vite;
before(async () => { vite = await abrirVite(); });
after(() => vite.fechar());

const componente = async (nome) => (await vite.carregar(`/src/components/subscribe/${nome}.jsx`));
const texto = (html) => plano(html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' '));

test('teste grátis: hoje R$ 0, e a primeira cobrança na data da cotação', () => {
  const c = chargesOf(TESTE, 20);
  assert.equal(c.today, 0);
  assert.deepEqual(c.next, { amount: 180, date: '2027-01-20' });
  assert.match(plano(chargeText(TESTE, 20)), /^Nada é cobrado hoje\. Você usa grátis até 20\/01\/2027, quando fazemos a primeira cobrança, de R\$ 180,00\. Daí em diante, R\$ 180,00 todo dia 20\./);
  assert.match(leadFor({ quote: TESTE, offer: {} }), /^Use 14 dias sem pagar/);
  assert.equal(submitLabel(TESTE, 'card').idle, 'Começar o teste grátis');
  assert.equal(chargesOf(TESTE, null).next.date, null);
});

test('Pix e anual: hoje o valor cheio, depois a data do servidor', () => {
  assert.match(plano(chargeText(PIX, 20)), /^Você paga hoje, no Pix, a primeira mensalidade \(R\$ 180,00\)\. A próxima cobrança é em 20\/02\/2027/);
  assert.match(plano(chargeText(ANUAL, 20)), /o primeiro ano \(R\$ 1\.800,00\)\. A próxima cobrança é em 20\/01\/2028.*uma vez por ano\.$/);
  assert.equal(submitLabel(PIX, 'pix').idle, 'Gerar o Pix');
});

test('prévia do anual usa os meses pagos do servidor; escolhido, vale a cotação', () => {
  const offer = { options: { ...OPTIONS, yearlyPaidMonths: 11 }, addons: ADDONS };
  assert.deepEqual(cyclePrices({ quote: PIX, ready: true, offer, monthly: 180 }), { monthly: 180, yearly: 1980, savings: 180, paid: 11 });
  assert.equal(cyclePrices({ quote: { ...ANUAL, amount: 1799.5 }, ready: true, offer, monthly: 180 }).yearly, 1799.5);
  assert.equal(monthlyOf({ quote: TESTE, ready: false, offer, devices: 2, addons: ['pedidos_site'] }), 229);
  assert.equal(monthlyOf({ quote: { ...TESTE, monthlyAmount: 300 }, ready: true, offer, devices: 2, addons: [] }), 300);
});

test('quem já usou o teste vê a cobrança de hoje', () => {
  const pago = withoutTrial(TESTE);
  assert.equal(chargesOf(pago, 20).today, 180);
  assert.equal(pago.nextDueDate, nextDueDate(20));
  assert.equal(withoutTrial(PIX), PIX);
  assert.equal(nextDueDate(20, '2026-12-19', 12), '2027-12-20');
  assert.equal(nextDueDate(20, '2026-12-21', 12), '2028-01-20');
});

test('agendamento com IA leva junto o Pedidos pelo site', () => {
  assert.deepEqual(toggleAddon([], 'agendamento_ia', true), ['agendamento_ia', 'pedidos_site']);
  assert.deepEqual(toggleAddon(['agendamento_ia', 'pedidos_site'], 'pedidos_site', false), []);
  assert.deepEqual(sellableAddons([ADDONS[1]]), []);
  assert.equal(sellableAddons(ADDONS).length, 2);
});

test('sem os campos novos não há opção de plano e o resumo é o de sempre', async () => {
  assert.equal(hasPlanOptions(null), false);
  assert.equal(hasPlanOptions({ options: { ...OPTIONS, yearly: false, pixMonthly: false, pixYearly: false } }), false);
  const { default: Summary } = await componente('Summary');
  const antigo = texto(vite.html(Summary, { total: 180, devices: 2, billingDay: 20, number: '', quote: ANTIGA, quoting: false }));
  assert.match(antigo, /Cobrado hoje R\$ 180,00 Depois, todo mês dia 20 Próximo vencimento 20\/02\/2027 Instalação \(uma vez, à parte\) a partir de R\$ 550,00/);
  assert.doesNotMatch(antigo, /grátis|Pix|anual/i);
});

test('resumo: hoje, depois e em que data, com adicionais e a instalação à parte', async () => {
  const { default: Summary } = await componente('Summary');
  const props = { total: 229, devices: 2, billingDay: 20, number: '', addons: [ADDONS[0]], quoting: false };
  const teste = texto(vite.html(Summary, { ...props, quote: { ...TESTE, amount: 229, firstChargeAmount: 229, monthlyAmount: 229 } }));
  assert.match(teste, /14 dias grátis para testar/);
  assert.match(teste, /Pedidos pelo site R\$ 49,00 Cobrado hoje R\$ 0,00 Primeira cobrança \( ?20\/01\/2027 ?\) R\$ 229,00/);
  assert.match(teste, /O teste grátis vale para a assinatura, não para a instalação/);
  assert.ok(teste.includes(plano(INSTALL_NOTE)));
  const anual = texto(vite.html(Summary, { ...props, addons: [], total: 180, quote: ANUAL }));
  assert.match(anual, /R\$ 1\.800,00 por ano Economia de R\$ 360,00 por ano/);
});

test('resumo: preço do servidor diferente da tabela local não vira conta que não fecha', async () => {
  const { default: Summary } = await componente('Summary');
  const html = texto(vite.html(Summary, { total: 200, devices: 2, billingDay: 20, number: '', quote: { ...PIX, monthlyAmount: 200 }, quoting: false }));
  assert.match(html, /Plano com 2 computadores R\$ 200,00/);
  assert.doesNotMatch(html, /R\$ 150,00/);
});

test('valor não confirmado: nenhuma cobrança é mostrada como certa', async () => {
  const { default: Summary } = await componente('Summary');
  const html = texto(vite.html(Summary, { total: 180, devices: 2, billingDay: 20, number: '', quote: TESTE, quoting: false, unknown: true }));
  assert.match(html, /Cobrado hoje a confirmar/);
  assert.doesNotMatch(html, /Primeira cobrança|grátis/);
});

test('opções de plano: só o que o servidor liga', async () => {
  const { default: PlanOptions } = await componente('PlanOptions');
  const props = { quote: TESTE, ready: true, monthly: 180, cycle: 'monthly', method: 'card', onCycle() {}, onMethod() {} };
  const tudo = texto(vite.html(PlanOptions, { ...props, offer: { options: OPTIONS } }));
  assert.match(tudo, /Anual Economize R\$ 360 R\$ 1\.800,00 por ano: paga 10 meses, usa 12/);
  assert.match(tudo, /14 dias grátis.*Pix Sem teste grátis: você paga hoje/);
  const semPix = texto(vite.html(PlanOptions, { ...props, offer: { options: { ...OPTIONS, pixMonthly: false } } }));
  assert.doesNotMatch(semPix, /Pix/);
  const semAnual = texto(vite.html(PlanOptions, { ...props, offer: { options: { ...OPTIONS, yearly: false } } }));
  assert.doesNotMatch(semAnual, /Anual/);
});

test('confirmação: teste, Pix pago, anual e a de sempre', async () => {
  const { successContent } = await componente('Success');
  const base = { cardBrand: 'VISA', cardLast4: '1111', billingDay: 20, nextDueDate: '2027-01-20', amount: 180 };
  const linhas = (r) => plano(successContent(r).rows.filter(Boolean).map((l) => `${l.label}: ${l.value}`).join('; '));
  assert.match(successContent({ ...base, status: 'trial', trialEndsOn: '2027-01-20' }).lead, /Nada foi cobrado hoje. A primeira cobrança é em 20\/01\/2027/);
  assert.match(linhas({ ...base, status: 'trial' }), /Cobrado hoje: R\$ 0,00; Teste grátis até: 20\/01\/2027/);
  assert.match(linhas({ status: 'paid', pixAmount: 1800, amount: 1800, billingDay: 20, cycle: 'yearly' }), /Pago hoje, no Pix: R\$ 1\.800,00; Renovação: uma vez por ano; Valor anual/);
  assert.equal(successContent({ ...base, status: 'active', chargedToday: true }).title, 'Assinatura ativa.');
  assert.match(linhas({ ...base, status: 'active', chargedToday: true }), /Vencimento seguinte: todo dia 20/);
  assert.equal(successContent({ ...base, status: 'pending' }).title, 'Assinatura recebida.');
});

test('Pix: a tela mostra código, valor, prazo e a espera; vencido oferece novo pedido', async () => {
  const { default: PixPayment, PixExpired } = await componente('PixPayment');
  const purchase = { purchaseId: 'compra-0001', payload: '00020126-copia-e-cola', qrCodeImage: 'iVBORw0KGgoAAAA=', pixAmount: 180, deadline: Date.now() + 600_000 };
  const html = vite.html(PixPayment, { purchase, onState() {}, onRestart() {} });
  assert.match(html, /src="data:image\/png;base64,iVBORw0KGgoAAAA="/);
  assert.match(texto(html), /R\$ 180,00 Vale até \d\d:\d\d.*Faltam (10:00|9:59).*00020126-copia-e-cola Copiar o código.*Aguardando o seu pagamento/);
  assert.doesNotMatch(vite.html(PixPayment, { purchase: { ...purchase, qrCodeImage: null }, onState() {}, onRestart() {} }), /<img/);
  assert.match(texto(vite.html(PixPayment, { purchase: { ...purchase, deadline: Date.now() - 1000 }, onState() {}, onRestart() {} })), /Não pague este código agora/);
  assert.match(texto(vite.html(PixExpired, { onRestart() {} })), /Nada foi cobrado.*Fazer um novo pedido/);
  assert.doesNotMatch(texto(vite.html(PixExpired, { onRestart() {}, unsure: true })), /Nada foi cobrado/);
});

test('Pix guardado na aba: volta ao recarregar, sem dado pessoal, e some depois de um dia', (t) => {
  const guardado = new Map();
  globalThis.sessionStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) };
  t.after(() => { delete globalThis.sessionStorage; });
  const agora = Date.now();
  const compra = toPurchase({
    status: 'awaiting_pix', billingDay: 20, amount: 180,
    pix: { purchaseId: 'compra-0001', payload: 'codigo', qrCodeImage: null, expiresAt: 'x', expiresInSeconds: 600, amount: 180 },
  }, agora);
  assert.equal(compra.deadline, agora + 600_000);
  savePurchase(compra);
  assert.deepEqual(loadPurchase(agora), compra);
  assert.deepEqual(Object.keys(compra).sort(), ['amount', 'billingDay', 'createdAt', 'deadline', 'payload', 'pixAmount', 'purchaseId', 'qrCodeImage', 'state', 'status']);
  assert.equal(loadPurchase(agora + 25 * 3600_000), null);
  assert.equal(guardado.size, 0);
  guardado.set('todai-pix', '{"purchaseId":1}');
  assert.equal(loadPurchase(agora), null);
  guardado.set('todai-pix', 'não é json');
  assert.equal(loadPurchase(agora), null);
});

test('contagem e espera do Pix', () => {
  assert.equal(countdown(3_599_000), '59:59');
  assert.equal(countdown(3_661_000), '1:01:01');
  assert.equal(countdown(-5), '0:00');
  assert.deepEqual([0, 1, 2, 3, 9].map(pollDelay), [5000, 10000, 20000, 30000, 30000]);
  const dia = new Date(2026, 11, 24, 9, 0).getTime();
  assert.equal(deadlineLabel(new Date(2026, 11, 24, 10, 30).getTime(), dia), '10:30 de hoje');
  assert.equal(deadlineLabel(new Date(2026, 11, 25, 10, 30).getTime(), dia), '10:30 do dia 25/12');
});
