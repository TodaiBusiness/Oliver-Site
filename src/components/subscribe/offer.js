/* =========================================================================
   O que a tela de /assinar diz sobre a cobrança, a partir da cotação.
   -------------------------------------------------------------------------
   Funções puras. Nenhuma data ou preço é calculado aqui: tudo sai da cotação
   do servidor. A única conta é a prévia do anual enquanto a pessoa ainda está
   no mensal, com os meses pagos que o servidor informou.
   ========================================================================= */

import { formatBRL, monthlyPrice } from '../../../shared/plan.js';
import { formatDueDate } from '../../../shared/billing.js';

/** A cotação traz os campos novos? API antiga não manda `options`, e a tela fica como sempre foi. */
export const hasOffer = (quote) => Boolean(quote?.options);

/** Há mais de um jeito de contratar (anual ou Pix)? */
export const hasPlanOptions = (offer) =>
  Boolean(offer?.options && (offer.options.yearly || offer.options.pixMonthly));

export const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** Mensalidade cheia: a da cotação quando ela já é a da escolha; antes disso, a soma do que está na tela. */
export function monthlyOf({ quote, ready, offer, devices, addons }) {
  if (ready && quote?.monthlyAmount !== undefined) return quote.monthlyAmount;
  const extras = (offer?.addons ?? []).filter((addon) => addons.includes(addon.kind));
  return Math.round((monthlyPrice(devices) + extras.reduce((sum, addon) => sum + addon.monthlyPrice, 0)) * 100) / 100;
}

/** Prévia dos dois ciclos: o escolhido vem da cotação; o outro, dos meses pagos que o servidor informou. */
export function cyclePrices({ quote, ready, offer, monthly }) {
  const paid = offer.options.yearlyPaidMonths;
  const fromQuote = ready && quote.cycle === 'yearly';
  return {
    monthly,
    yearly: fromQuote ? quote.amount : Math.round(monthly * paid * 100) / 100,
    savings: fromQuote ? quote.yearlySavings : Math.round(monthly * (12 - paid) * 100) / 100,
    paid,
  };
}

/**
 * A cobrança em uma estrutura só, para o resumo e as etapas dizerem o mesmo.
 * `today` é o total de hoje; `first`, a parte dele que é mensalidade ou anuidade.
 * `next.date` é null enquanto o dia não foi escolhido.
 */
export function chargesOf(quote, billingDay) {
  const yearly = quote.cycle === 'yearly';
  const install = quote.installAmount ?? 0;
  return {
    yearly,
    pix: quote.method === 'pix',
    today: quote.firstChargeAmount,
    install,
    negotiated: quote.installNegotiated === true,
    first: Math.round((quote.firstChargeAmount - install) * 100) / 100,
    next: { amount: quote.amount, date: billingDay ? quote.nextDueDate : null },
    savings: yearly ? quote.yearlySavings : 0,
  };
}

const cycleName = (yearly) => (yearly ? 'o primeiro ano' : 'a primeira mensalidade');

/** 'R$ 150,00 por mês' (ou por ano). */
export const laterPrice = (amount, yearly) => `${formatBRL(amount)} ${yearly ? 'por ano' : 'por mês'}`;

/** Do que é feito o valor de hoje. */
export const todayParts = ({ yearly, first, install }) =>
  `${yearly ? 'primeiro ano' : 'mensalidade'} ${formatBRL(first)} + instalação (uma vez) ${formatBRL(install)}`;

/** Frase de abertura da página, conforme a escolha. */
export function leadFor({ quote, unknown }) {
  if (unknown) return 'Você vê o valor e as datas antes de confirmar.';
  const { yearly, pix, install } = quote ? chargesOf(quote, null) : {};
  const what = install > 0 ? `${cycleName(yearly)} e a instalação` : cycleName(yearly);
  if (pix) return `Você paga ${what} hoje, no Pix. A loja é liberada quando o pagamento cai.`;
  if (yearly) return `Cobramos ${what} hoje. O ano seguinte, só depois de completar 12 meses, no dia que você escolher.`;
  return `Cobramos ${what} hoje. ${install > 0 ? 'Depois, só a mensalidade: a próxima vem' : 'A segunda, só'} depois de completar 1 mês, no dia que você escolher.`;
}

/** Explicação completa da cobrança, com as datas, para a etapa do vencimento e a do Pix. */
export function chargeText(quote, billingDay) {
  const charges = chargesOf(quote, billingDay);
  const { yearly, pix, today, install, first, next } = charges;
  const how = pix ? 'Você paga hoje, no Pix,' : 'Cobramos hoje';
  const now = install > 0
    ? `${how} ${formatBRL(today)}: ${cycleName(yearly)} (${formatBRL(first)}) e a instalação, uma única vez (${formatBRL(install)}).`
    : `${how} ${cycleName(yearly)} (${formatBRL(today)}).`;
  return `${now} Depois, ${laterPrice(next.amount, yearly)} a partir de ${formatDueDate(next.date)}${yearly ? '' : `, todo dia ${billingDay}`}.`;
}

/** Botão final: diz o que acontece ao clicar. Sem valor confirmado, não cita número. */
export function submitLabel(quote, method) {
  const value = quote && !quote.estimated ? formatBRL(quote.firstChargeAmount) : null;
  if (method === 'pix') return { idle: value ? `Gerar o Pix de ${value}` : 'Gerar o Pix', busy: 'Gerando o Pix…' };
  return { idle: value ? `Assinar e pagar ${value}` : 'Assinar', busy: 'Processando…' };
}
