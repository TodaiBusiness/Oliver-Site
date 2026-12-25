import { formatBRL } from '../../shared/plan.js';

/* =========================================================================
   O quadro de pagamento de "Minha licença", em texto.
   `billingCycle` só vem da API nova; sem ele, o quadro é o de antes.
   ========================================================================= */

const BILLING = {
  card: 'Cartão, cobrança mensal automática',
  pix: 'Pix',
  manual: 'Pagamento combinado diretamente com a TODAI',
  none: 'Sem assinatura',
};

/** Dia por extenso, sempre no fuso de Brasília: é nele que a cobrança vence. */
export function formatDay(value) {
  if (!value) return '—';
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00-03:00` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'America/Sao_Paulo' }).format(date);
}

/** `{ label, date, lines }`: o título, a data em destaque e as linhas de explicação. */
export function paymentInfo(data, now = Date.now()) {
  const yearly = data.billingCycle === 'yearly';
  const how = BILLING[data.billingMethod] ?? BILLING.none;
  const automatic = data.billingMethod === 'card' || data.billingMethod === 'pix';

  if (!(yearly || data.billingCycle === 'monthly') || !automatic) {
    const price = data.monthlyAmount != null ? `${formatBRL(data.monthlyAmount)} por mês · ` : '';
    return { label: 'Pago até', date: formatDay(data.paidUntil), lines: [price + how] };
  }

  const amount = data.chargeAmount ?? (yearly ? null : data.monthlyAmount);
  const price = amount != null ? `${formatBRL(amount)} por ${yearly ? 'ano' : 'mês'} · ` : '';
  const pix = data.billingMethod === 'pix';
  const card = ['Cartão', data.cardBrand, data.cardLast4 ? `final ${data.cardLast4}` : null].filter(Boolean).join(' ');
  const lines = [price + (pix ? how : `${card}, cobrança ${yearly ? 'anual' : 'mensal'} automática`)];

  if (!data.nextBillingAt) lines.push('Não há próxima cobrança marcada.');
  else if (Date.parse(data.nextBillingAt) > now) {
    const day = formatDay(data.nextBillingAt);
    if (data.trialUntil) lines.push(`Nada foi cobrado ainda. A primeira cobrança é em ${day}.`);
    else if (pix) lines.push(`Próximo pagamento em ${day}. No Pix nada é descontado sozinho: você paga a cada vencimento.`);
    else lines.push(`Próxima cobrança em ${day}.`);
  }
  return data.trialUntil
    ? { label: 'Teste grátis até', date: formatDay(data.trialUntil), lines }
    : { label: 'Pago até', date: formatDay(data.paidUntil), lines };
}
