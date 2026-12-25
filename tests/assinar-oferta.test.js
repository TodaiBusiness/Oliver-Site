/* O que a tela de /assinar diz conforme a cotação: valor de hoje, valor de depois
   e datas saem do servidor; sem os campos novos, a tela é a de sempre. */

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirVite } from './ajuda-render.js';
import {
  chargesOf, chargeText, cyclePrices, hasPlanOptions, leadFor, monthlyOf, submitLabel,
} from '../src/components/subscribe/offer.js';
import { countdown, deadlineLabel, loadPurchase, pollDelay, savePurchase, toPurchase } from '../src/components/subscribe/pixPurchase.js';
import { sellableAddons, toggleAddon } from '../shared/subscription.js';
import { CANCEL_NOTE, INSTALL_NOTE, INSTALL_NOTE_SEPARATE } from '../shared/plan.js';

const plano = (texto) => texto.replace(/\u00a0/g, ' ');
const OPTIONS = { yearly: true, yearlyPaidMonths: 10, pixMonthly: true, pixYearly: true, installPrice: 550, available: true };
const ADDONS = [
  { kind: 'pedidos_site', name: 'Pedidos pelo site', monthlyPrice: 49, selected: false },
  { kind: 'agendamento_ia', name: 'Agendamento com IA', monthlyPrice: 99, selected: false },
];
const MENSAL = {
  estimated: false, amount: 150, firstChargeAmount: 700, installAmount: 550, installNegotiated: false,
  firstChargeDate: '2026-12-25', nextDueDate: '2027-02-20', billingDay: 20,
  cycle: 'monthly', method: 'card', monthlyAmount: 150, yearlySavings: 0, addons: ADDONS, options: OPTIONS,
};
const PIX = { ...MENSAL, method: 'pix' };
const ANUAL = { ...MENSAL, cycle: 'yearly', amount: 1500, firstChargeAmount: 2050, yearlySavings: 300, nextDueDate: '2028-01-20' };
const ANTIGA = { estimated: false, amount: 180, firstChargeAmount: 180, firstChargeDate: '2026-12-25', nextDueDate: '2027-02-20', billingDay: 20 };

let vite;
before(async () => { vite = await abrirVite(); });
after(() => vite.fechar());

const componente = async (nome) => (await vite.carregar(`/src/components/subscribe/${nome}.jsx`));
const texto = (html) => plano(html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' '));

test('hoje: mensalidade mais instalação; depois só a mensalidade, na data da cotação', () => {
  const c = chargesOf(MENSAL, 20);
  assert.equal(c.today, 700);
  assert.equal(c.first + c.install, c.today);
  assert.deepEqual(c.next, { amount: 150, date: '2027-02-20' });
  assert.equal(chargesOf(MENSAL, null).next.date, null);
  assert.equal(
    plano(chargeText(MENSAL, 20)),
    'Cobramos hoje R$ 700,00: a primeira mensalidade (R$ 150,00) e a instalação, uma única vez (R$ 550,00). Depois, R$ 150,00 por mês a partir de 20/02/2027, todo dia 20.',
  );
  assert.match(leadFor({ quote: MENSAL }), /^Cobramos a primeira mensalidade e a instalação hoje\./);
  assert.equal(plano(submitLabel(MENSAL, 'card').idle), 'Assinar e pagar R$ 700,00');
  assert.equal(plano(submitLabel(PIX, 'pix').idle), 'Gerar o Pix de R$ 700,00');
  /* Valor estimado ou não confirmado não vai para o botão. */
  assert.equal(submitLabel({ ...MENSAL, estimated: true }, 'card').idle, 'Assinar');
  assert.equal(submitLabel(null, 'pix').idle, 'Gerar o Pix');
});

test('Pix, anual e API antiga (sem instalação na cobrança)', () => {
  assert.match(plano(chargeText(PIX, 20)), /^Você paga hoje, no Pix, R\$ 700,00: a primeira mensalidade/);
  assert.match(plano(chargeText(ANUAL, 20)), /o primeiro ano \(R\$ 1\.500,00\) e a instalação.*R\$ 1\.500,00 por ano a partir de 20\/01\/2028\.$/);
  assert.match(plano(chargeText(ANTIGA, 20)), /^Cobramos hoje a primeira mensalidade \(R\$ 180,00\)\. Depois, R\$ 180,00 por mês a partir de 20\/02\/2027/);
  assert.match(leadFor({ quote: ANTIGA }), /^Cobramos a primeira mensalidade hoje\. A segunda, só depois de completar 1 mês/);
});

test('prévia do anual usa os meses pagos do servidor; escolhido, vale a cotação', () => {
  const offer = { options: { ...OPTIONS, yearlyPaidMonths: 11 }, addons: ADDONS };
  assert.deepEqual(cyclePrices({ quote: PIX, ready: true, offer, monthly: 180 }), { monthly: 180, yearly: 1980, savings: 180, paid: 11 });
  assert.equal(cyclePrices({ quote: { ...ANUAL, amount: 1799.5 }, ready: true, offer, monthly: 180 }).yearly, 1799.5);
  assert.equal(monthlyOf({ quote: MENSAL, ready: false, offer, devices: 2, addons: ['pedidos_site'] }), 229);
  assert.equal(monthlyOf({ quote: { ...MENSAL, monthlyAmount: 300 }, ready: true, offer, devices: 2, addons: [] }), 300);
});

test('agendamento com IA leva junto o Pedidos pelo site', () => {
  assert.deepEqual(toggleAddon([], 'agendamento_ia', true), ['agendamento_ia', 'pedidos_site']);
  assert.deepEqual(toggleAddon(['agendamento_ia', 'pedidos_site'], 'pedidos_site', false), []);
  assert.deepEqual(sellableAddons([ADDONS[1]]), []);
  assert.equal(sellableAddons(ADDONS).length, 2);
});

test('sem os campos novos não há opção de plano, e a instalação fica à parte', async () => {
  assert.equal(hasPlanOptions(null), false);
  assert.equal(hasPlanOptions({ options: { ...OPTIONS, yearly: false, pixMonthly: false, pixYearly: false } }), false);
  const { default: Summary } = await componente('Summary');
  const antigo = texto(vite.html(Summary, { total: 180, devices: 2, billingDay: 20, number: '', quote: ANTIGA, quoting: false }));
  assert.match(antigo, /Hoje R\$ 180,00 Depois, a partir de 20\/02\/2027 R\$ 180,00 por mês Vencimento todo dia 20/);
  assert.ok(antigo.includes(INSTALL_NOTE_SEPARATE));
  assert.doesNotMatch(antigo, /Pix|anual/i);
});

test('resumo: hoje com a instalação, depois a mensalidade e a data, com adicionais', async () => {
  const { default: Summary } = await componente('Summary');
  const props = { total: 229, devices: 2, billingDay: 20, number: '', addons: [ADDONS[0]], quoting: false };
  const tela = texto(vite.html(Summary, { ...props, quote: { ...MENSAL, amount: 229, firstChargeAmount: 779, monthlyAmount: 229 } }));
  assert.match(tela, /Pedidos pelo site R\$ 49,00 Hoje R\$ 779,00 Mensalidade R\$ 229,00 Instalação \(uma vez\) R\$ 550,00 Depois, a partir de 20\/02\/2027 R\$ 229,00 por mês/);
  assert.ok(tela.includes(plano(INSTALL_NOTE)));
  assert.ok(tela.includes(plano(CANCEL_NOTE)));
  const anual = texto(vite.html(Summary, { ...props, addons: [], total: 180, quote: ANUAL }));
  assert.match(anual, /R\$ 1\.500,00 por ano Economia de R\$ 300,00 por ano/);
  assert.match(anual, /Hoje R\$ 2\.050,00 Primeiro ano R\$ 1\.500,00 Instalação \(uma vez\) R\$ 550,00/);
  const combinada = texto(vite.html(Summary, {
    ...props, total: 150, devices: 1, addons: [], quote: { ...MENSAL, installAmount: 400, installNegotiated: true, firstChargeAmount: 550 },
  }));
  assert.match(combinada, /Hoje R\$ 550,00 Mensalidade R\$ 150,00 Instalação com valor combinado \(uma vez\) R\$ 400,00/);
  assert.doesNotMatch(combinada, /R\$ 550\b(?!,00)/);
});

test('resumo: preço do servidor diferente da tabela local não vira conta que não fecha', async () => {
  const { default: Summary } = await componente('Summary');
  const html = texto(vite.html(Summary, { total: 200, devices: 2, billingDay: 20, number: '', quote: { ...PIX, amount: 200, monthlyAmount: 200, firstChargeAmount: 750 }, quoting: false }));
  assert.match(html, /Plano com 2 computadores R\$ 200,00/);
  assert.doesNotMatch(html, /R\$ 150,00/);
});

test('valor não confirmado: nenhuma cobrança é mostrada como certa', async () => {
  const { default: Summary } = await componente('Summary');
  const html = texto(vite.html(Summary, { total: 180, devices: 2, billingDay: 20, number: '', quote: MENSAL, quoting: false, unknown: true }));
  assert.match(html, /Hoje a confirmar/);
  assert.doesNotMatch(html, /R\$ 700|Depois, a partir/);
});

test('opções de plano: só o que o servidor liga', async () => {
  const { default: PlanOptions } = await componente('PlanOptions');
  const props = { quote: MENSAL, ready: true, monthly: 180, cycle: 'monthly', method: 'card', onCycle() {}, onMethod() {} };
  const tudo = texto(vite.html(PlanOptions, { ...props, offer: { options: OPTIONS } }));
  assert.match(tudo, /Anual Economize R\$ 360 R\$ 1\.800,00 por ano: paga 10 meses, usa 12/);
  assert.match(tudo, /Pix Você paga hoje/);
  const semPix = texto(vite.html(PlanOptions, { ...props, offer: { options: { ...OPTIONS, pixMonthly: false } } }));
  assert.doesNotMatch(semPix, /Pix/);
  const semAnual = texto(vite.html(PlanOptions, { ...props, offer: { options: { ...OPTIONS, yearly: false } } }));
  assert.doesNotMatch(semAnual, /Anual/);
});

test('etapas do cartão e do Pix dizem o total de hoje e do que ele é feito', async () => {
  const { default: StepCard } = await componente('StepCard');
  const card = { number: '', holderName: '', expiry: '', ccv: '', postalCode: '', addressNumber: '' };
  const cartao = texto(vite.html(StepCard, { card, setCard() {}, serverErrors: {}, quote: MENSAL, billingDay: 20 }));
  assert.match(cartao, /Hoje: R\$ 700,00 = mensalidade R\$ 150,00 \+ instalação \(uma vez\) R\$ 550,00 ?\. Depois: R\$ 150,00 por mês a partir de 20\/02\/2027\./);
  const { default: StepPix } = await componente('StepPix');
  const pix = texto(vite.html(StepPix, { quote: PIX, billingDay: 20 }));
  assert.match(pix, /Você paga hoje, no Pix R\$ 700,00 = mensalidade R\$ 150,00 \+ instalação \(uma vez\) R\$ 550,00/);
  assert.match(pix, /Depois: R\$ 150,00 por mês a partir de 20\/02\/2027\./);
});

test('confirmação: Pix pago, cartão e pendente mostram hoje, instalação e o que vem depois', async () => {
  const { successContent } = await componente('Success');
  const base = { cardBrand: 'VISA', cardLast4: '1111', billingDay: 20, nextDueDate: '2027-01-20', amount: 150, installAmount: 550, firstChargeAmount: 700 };
  const linhas = (r) => plano(successContent(r).rows.filter(Boolean).map((l) => `${l.label}: ${l.value}`).join('; '));
  assert.equal(
    linhas({ ...base, status: 'active', chargedToday: true }),
    'Cartão: VISA ****1111; Hoje: R$ 700,00; Mensalidade: R$ 150,00; Instalação (uma vez): R$ 550,00; Depois, a partir de 20/01/2027: R$ 150,00 por mês; Vencimento: todo dia 20',
  );
  assert.match(successContent({ ...base, status: 'active', chargedToday: true }).lead, /a primeira mensalidade e a instalação/);
  assert.equal(successContent({ ...base, status: 'active', chargedToday: true }).title, 'Assinatura ativa.');
  assert.match(linhas({ ...base, status: 'pending' }), /Hoje: R\$ 700,00/);
  assert.equal(successContent({ ...base, status: 'pending' }).title, 'Assinatura recebida.');
  assert.match(
    linhas({ status: 'paid', pixAmount: 2050, amount: 1500, installAmount: 550, billingDay: 20, cycle: 'yearly', nextDueDate: '2027-12-20' }),
    /^Pago hoje, no Pix: R\$ 2\.050,00; Primeiro ano: R\$ 1\.500,00; Instalação \(uma vez\): R\$ 550,00; Depois, a partir de 20\/12\/2027: R\$ 1\.500,00 por ano; Renovação: uma vez por ano$/,
  );
  assert.doesNotMatch(linhas({ ...base, status: 'active', chargedToday: true, installAmount: undefined, firstChargeAmount: 150 }), /Instalação/);
});

/* A página inteira, com a cotação trocada por uma fixa (o `renderToStaticMarkup` não busca nada). */
async function pagina(quotation, rota = '/assinar') {
  const falsa = await abrirVite([{
    name: 'cotacao-fixa',
    enforce: 'pre',
    load: (id) => (id.endsWith('/components/subscribe/useQuote.js') ? 'export default () => globalThis.__cotacao;' : null),
  }]);
  globalThis.__cotacao = { loading: false, ready: true, failed: false, offer: { options: OPTIONS, addons: [] }, first: false, retry() {}, ...quotation };
  try {
    const { default: Assinar } = await falsa.carregar('/src/pages/Assinar.jsx');
    return falsa.html(Assinar, {}, rota);
  } finally {
    delete globalThis.__cotacao;
    await falsa.fechar();
  }
}

test('assinatura desligada no servidor: nenhum formulário, só o WhatsApp e /comprar', async () => {
  const html = await pagina({ quote: { ...MENSAL, options: { ...OPTIONS, available: false } } });
  assert.doesNotMatch(html, /<form|<input|sub-empresa|sub-cc-/);
  assert.match(texto(html), /quase pronta.*WhatsApp/);
  assert.match(html, /href="\/comprar"/);
  assert.doesNotMatch(texto(html), /7 dias para testar/);
});

test('assinatura ligada: formulário e a devolução em 7 dias; link vencido avisa', async () => {
  const html = await pagina({ quote: MENSAL });
  assert.match(html, /<form/);
  assert.match(texto(html), /7 dias para testar: se não gostar, devolvemos tudo/);
  assert.doesNotMatch(texto(html), /venceu/);
  const vencida = await pagina({ quote: { ...MENSAL, offerExpired: true } }, '/assinar?oferta=velho');
  assert.match(texto(vencida), /O link com o valor combinado venceu.*Pedir um link novo no WhatsApp/);
  assert.match(vencida, /<form/);
  /* Antes da primeira resposta não se sabe se está ligada: nada de formulário ainda. */
  assert.doesNotMatch(await pagina({ quote: MENSAL, first: true }), /<form/);
});

test('Pix: a tela mostra código, valor, prazo e a espera; vencido oferece novo pedido', async () => {
  const { default: PixPayment, PixExpired } = await componente('PixPayment');
  const purchase = { purchaseId: 'compra-0001', payload: '00020126-copia-e-cola', qrCodeImage: 'iVBORw0KGgoAAAA=', pixAmount: 180, deadline: Date.now() + 600_000 };
  const html = vite.html(PixPayment, { purchase, onState() {}, onRestart() {} });
  assert.match(html, /src="data:image\/png;base64,iVBORw0KGgoAAAA="/);
  assert.match(texto(html), /R\$ 180,00 Vale até \d\d:\d\d.*Faltam (10:00|9:59).*00020126-copia-e-cola Copiar o código.*Aguardando o seu pagamento/);
  assert.doesNotMatch(vite.html(PixPayment, { purchase: { ...purchase, qrCodeImage: null }, onState() {}, onRestart() {} }), /<img/);
  assert.match(texto(vite.html(PixPayment, { purchase: { ...purchase, deadline: Date.now() - 1000 }, onState() {}, onRestart() {} })), /Não pague este código agora/);
  assert.match(texto(vite.html(PixExpired, { onRestart() {} })), /nenhuma assinatura foi criada.*Fazer um novo pedido/);
  assert.doesNotMatch(texto(vite.html(PixExpired, { onRestart() {}, unsure: true })), /nenhuma assinatura/);
});

test('Pix guardado na aba: volta ao recarregar, sem dado pessoal, e some depois de dois dias', (t) => {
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
  assert.equal(loadPurchase(agora + 49 * 3600_000), null);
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
