import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchSubscriptionQuote } from '../../api/subscribe.js';
import { monthlyPrice, PLAN } from '../../../shared/plan.js';
import { BILLING_DAYS, nextDueDate } from '../../../shared/billing.js';
import { quoteMatches, sellableAddons } from '../../../shared/subscription.js';
import { hasOffer } from './offer.js';

const DEBOUNCE_MS = 350;

const pad = (n) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Estimativa local, usada enquanto a cotação não chega (a tela nunca fica sem valor). */
function localEstimate(devices, billingDay) {
  const amount = monthlyPrice(devices);
  return {
    estimated: true, amount, firstChargeAmount: amount + PLAN.installPrice, installAmount: PLAN.installPrice, firstChargeDate: today(),
    nextDueDate: nextDueDate(billingDay), billingDay,
  };
}

/**
 * Cotação para a escolha atual, com debounce; resposta de uma escolha antiga é
 * descartada. Antes de a pessoa escolher o dia, consulta com o primeiro dia só
 * para saber o que está à venda (quem usa não mostra data sem dia escolhido).
 *
 * `installOffer`: código do link com a instalação negociada.
 * `enabled` desligado (compra já feita) não consulta nada.
 *
 * Devolve:
 * · quote: sempre um valor utilizável. Enquanto a nova não chega, ou se ela falhar, a última do servidor;
 * · loading: para a tela esmaecer os números em vez de trocá-los por um vazio;
 * · ready: a cotação é mesmo desta escolha, e pode ser confirmada;
 * · failed: chegou, mas não é (servidor fora): a tela pede para tentar de novo;
 * · offer: `{ options, addons }` da última cotação que os trouxe, ou null;
 * · first: ainda não chegou nenhuma;
 * · retry(): consulta de novo.
 */
export default function useQuote({ devices, billingDay, cycle = 'monthly', method = 'card', addons = [], installOffer = '', enabled = true }) {
  const day = billingDay ?? BILLING_DAYS[0];
  const [attempt, setAttempt] = useState(0);
  const list = addons.join(',');
  const key = `${devices}:${day}:${cycle}:${method}:${list}:${installOffer}:${attempt}`;
  const [done, setDone] = useState(null); // { key, quote }
  const [offer, setOffer] = useState(null); // { options, addons, quote }
  const latest = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;
    latest.current = key;
    const timer = setTimeout(async () => {
      let quote;
      try {
        quote = await fetchSubscriptionQuote({ devices, billingDay: day, cycle, method, addons: list, installOffer });
      } catch {
        quote = localEstimate(devices, day);
      }
      if (latest.current !== key) return;
      setDone({ key, quote });
      if (hasOffer(quote)) setOffer({ options: quote.options, addons: sellableAddons(quote.addons), quote });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, key, devices, day, cycle, method, list, installOffer]);

  /* Sair da página descarta a resposta que ainda vier. */
  useEffect(() => () => { latest.current = null; }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const loading = done?.key !== key;
  /* Sem oferta (API antiga), a estimativa local já é a conta certa da escolha nova. */
  const quote = !loading && (!offer || hasOffer(done.quote)) ? done.quote : (offer?.quote ?? localEstimate(devices, day));
  const matches = !loading && quoteMatches(quote, { cycle, method, addons }) && (!offer || hasOffer(done.quote));
  return { quote, loading, ready: matches, failed: !loading && !matches, offer, first: !done, retry };
}
