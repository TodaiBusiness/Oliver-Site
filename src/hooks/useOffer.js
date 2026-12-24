import { useEffect, useState } from 'react';
import { fetchSubscriptionQuote } from '../api/subscribe.js';
import { BILLING_DAYS } from '../../shared/billing.js';
import { sellableAddons } from '../../shared/subscription.js';

const FRESH_MS = 60 * 1000;
let cached = null; // { at, promise }: a mesma resposta serve para todas as seções e páginas

function load() {
  if (!cached || Date.now() - cached.at > FRESH_MS) {
    cached = { at: Date.now(), promise: fetchSubscriptionQuote({ devices: 1, billingDay: BILLING_DAYS[0] }).then(offerFrom).catch(() => null) };
  }
  return cached.promise;
}

/** O que dá para afirmar na vitrine a partir da cotação de 1 computador, ou null se ela não veio do servidor. */
export function offerFrom(quote) {
  if (!quote || quote.estimated) return null;
  const { options } = quote;
  const monthly = quote.monthlyAmount ?? quote.amount;
  return {
    monthly,
    trialDays: options?.trialDays ?? 0,
    yearly: options?.yearly
      ? { paid: options.yearlyPaidMonths, savings: Math.round(monthly * (12 - options.yearlyPaidMonths) * 100) / 100 }
      : null,
    pix: Boolean(options?.pixMonthly || options?.pixYearly),
    pixYearlyOnly: Boolean(options?.pixYearly && !options?.pixMonthly),
    addons: sellableAddons(quote.addons),
  };
}

/** Preços e condições de hoje, do servidor. Null enquanto não chegam (ou se não chegarem): a tela usa um texto neutro. */
export default function useOffer() {
  const [offer, setOffer] = useState(null);
  useEffect(() => {
    let active = true;
    load().then((value) => active && setOffer(value));
    return () => {
      active = false;
    };
  }, []);
  return offer;
}
