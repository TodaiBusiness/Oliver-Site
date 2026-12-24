/* =========================================================================
   O que a tela de /assinar diz sobre a cobrança, a partir da cotação.
   -------------------------------------------------------------------------
   Funções puras. Nenhuma data ou preço é calculado aqui: tudo sai da cotação
   do servidor. A única conta é a prévia do anual enquanto a pessoa ainda está
   no mensal, com os meses pagos que o servidor informou.
   ========================================================================= */

import { formatBRL, monthlyPrice } from '../../../shared/plan.js';
import { formatDueDate, nextDueDate } from '../../../shared/billing.js';

/** A cotação traz os campos novos? API antiga não manda `options`, e a tela fica como sempre foi. */
export const hasOffer = (quote) => Boolean(quote?.options);

/** Há mais de um jeito de contratar (anual ou Pix)? */
export const hasPlanOptions = (offer) =>
  Boolean(offer?.options && (offer.options.yearly || offer.options.pixMonthly));

export const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** Dias de teste da escolha atual, ou 0. */
export const trialOf = (quote) => (quote?.trialDays > 0 && quote.trialEndsOn ? quote.trialDays : 0);

/**
 * A cotação para quem já usou o teste grátis e vai pagar hoje. O servidor só
 * descobre isso na compra, então aqui a data seguinte usa a regra comum
 * (shared/billing.js), a mesma da API.
 */
export function withoutTrial(quote) {
  if (!trialOf(quote)) return quote;
  return {
    ...quote,
    trialDays: 0,
    trialEndsOn: null,
    nextDueDate: nextDueDate(quote.billingDay, new Date(), quote.cycle === 'yearly' ? 12 : 1),
  };
}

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
 * `next.date` é null enquanto o dia não foi escolhido.
 */
export function chargesOf(quote, billingDay) {
  const trial = trialOf(quote);
  const yearly = quote.cycle === 'yearly';
  const date = trial ? quote.firstChargeDate : quote.nextDueDate;
  return {
    trial,
    trialEndsOn: trial ? quote.trialEndsOn : null,
    yearly,
    pix: quote.method === 'pix',
    today: trial ? 0 : quote.firstChargeAmount,
    next: { amount: trial ? quote.firstChargeAmount : quote.amount, date: billingDay ? date : null },
    /** Valor de cada ciclo depois da primeira cobrança. */
    amount: quote.amount,
    savings: yearly ? quote.yearlySavings : 0,
  };
}

const cycleName = (yearly) => (yearly ? 'o primeiro ano' : 'a primeira mensalidade');

/** Frase de abertura da página, conforme a escolha. */
export function leadFor({ quote, offer, unknown }) {
  if (unknown) return 'Você vê o valor e as datas antes de confirmar.';
  if (!offer || !quote) {
    return 'Cobramos a primeira mensalidade hoje. A segunda, só depois de completar 1 mês, no dia que você escolher.';
  }
  const { trial, yearly, pix } = chargesOf(quote, null);
  if (trial) {
    return `Use ${plural(trial, 'dia', 'dias')} sem pagar. Depois, ${cycleName(yearly)} é ${yearly ? 'cobrado' : 'cobrada'} no cartão, no dia que você escolher.`;
  }
  if (pix) return `Você paga ${cycleName(yearly)} hoje, no Pix. A loja é liberada quando o pagamento cai.`;
  if (yearly) return 'Você paga o primeiro ano hoje. O seguinte, só depois de completar 12 meses, no dia que você escolher.';
  return 'Cobramos a primeira mensalidade hoje. A segunda, só depois de completar 1 mês, no dia que você escolher.';
}

/** Explicação completa da cobrança, com as datas, para a etapa do vencimento e o rodapé do resumo. */
export function chargeText(quote, billingDay) {
  const { trial, trialEndsOn, yearly, pix, today, next, amount } = chargesOf(quote, billingDay);
  const every = yearly ? 'uma vez por ano' : `todo dia ${billingDay}`;
  if (trial) {
    const until = trialEndsOn === next.date
      ? `Você usa grátis até ${formatDueDate(next.date)}, quando fazemos a primeira cobrança, de ${formatBRL(next.amount)}.`
      : `Você usa grátis até ${formatDueDate(trialEndsOn)}, e a primeira cobrança, de ${formatBRL(next.amount)}, é em ${formatDueDate(next.date)}.`;
    return `Nada é cobrado hoje. ${until} Daí em diante, ${formatBRL(amount)} ${every}. Se cancelar durante o teste, não paga a assinatura.`;
  }
  const how = pix ? 'Você paga hoje, no Pix,' : 'Cobramos hoje';
  return `${how} ${cycleName(yearly)} (${formatBRL(today)}). A próxima cobrança é em ${formatDueDate(next.date)}, de ${formatBRL(next.amount)}. Daí em diante, ${every}.`;
}

/** Botão final: diz o que acontece ao clicar. */
export function submitLabel(quote, method) {
  if (method === 'pix') return { idle: 'Gerar o Pix', busy: 'Gerando o Pix…' };
  if (trialOf(quote)) return { idle: 'Começar o teste grátis', busy: 'Conferindo o cartão…' };
  return { idle: 'Assinar', busy: 'Processando…' };
}
