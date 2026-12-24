import { api, withQuery } from './client.js';

/** Cotação da assinatura: cobrado hoje, próximo vencimento e o que está à venda (pode vir estimada). */
export const fetchSubscriptionQuote = ({ devices, billingDay, cycle, method, addons }) =>
  api.get(withQuery('/subscribe/quote', {
    devices,
    billingDay,
    cycle: cycle === 'monthly' ? '' : cycle,
    method: method === 'card' ? '' : method,
    addons,
  }));

/** Situação de uma compra no Pix: `awaiting_pix`, `paid` ou `expired`. */
export const fetchPixStatus = (purchaseId) => api.get(`/subscribe/pix/${encodeURIComponent(purchaseId)}`);
