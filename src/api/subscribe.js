import { api, withQuery } from './client.js';

/** Cotação da assinatura: cobrado hoje, próximo vencimento e o que está à venda (pode vir estimada). */
export const fetchSubscriptionQuote = ({ devices, billingDay, cycle, method, addons, noTrial }) =>
  api.get(withQuery('/subscribe/quote', {
    devices,
    billingDay,
    cycle: cycle === 'monthly' ? '' : cycle,
    method: method === 'card' ? '' : method,
    addons,
    trial: method === 'card' && !noTrial ? 'true' : '',
  }));

/** Troca do cartão: o código do link vai no corpo, nunca no endereço. */
export const fetchCardUpdate = (token) => api.post('/card-update/summary', { token });
export const sendCardUpdate = (data) => api.post('/card-update', data);

/** "Minha licença": o acesso do resumo vira o link de troca do cartão. */
export const requestCardUpdateLink = (token) => api.post('/account/card-update-link', { token });

/** Situação de uma compra no Pix: `awaiting_pix`, `paid` ou `expired`. */
export const fetchPixStatus = (purchaseId) => api.get(`/subscribe/pix/${encodeURIComponent(purchaseId)}`);
